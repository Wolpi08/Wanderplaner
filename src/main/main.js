// Wanderplaner – Hauptprozess (Fenster, Datenzugriff, Online-Dienste)
import { app, BrowserWindow, protocol, ipcMain, dialog, shell } from 'electron';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { join, dirname, normalize, extname, basename } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createTileHandler, prefetchTiles } from './tiles.js';
import * as services from './services.js';
import * as storage from './storage.js';
import * as garmin from './garmin.js';
import { initAvalanche, avalancheReport } from './avalanche.js';
import * as dgm1 from './dgm1.js';
import { APP_VERSION } from './util.js';

const here = dirname(fileURLToPath(import.meta.url));
const rendererDir = join(here, '..', 'renderer');

if (process.env.WP_USER_DATA) app.setPath('userData', process.env.WP_USER_DATA);
app.setName('Wanderplaner');
// Die Karte braucht WebGL. Manche (ältere) Grafiktreiber stehen bei Chromium auf einer Sperrliste,
// obwohl sie für Karten problemlos funktionieren.
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('lang', 'de-DE');

protocol.registerSchemesAsPrivileged([{
  scheme: 'wp',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
}]);

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8',
};
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "worker-src blob:",
  "child-src blob:",
  "connect-src 'self'",
  "font-src 'self' data:",
].join('; ');

function cacheRoot() {
  if (process.env.WP_CACHE) return process.env.WP_CACHE;
  return join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'wanderplaner');
}

async function serveStatic(pathname) {
  const rel = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '').replace(/^[/\\]+/, '') || 'index.html';
  const file = join(rendererDir, rel);
  if (!file.startsWith(rendererDir)) return new Response(null, { status: 403 });
  try {
    const body = await readFile(file);
    const headers = { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' };
    if (file.endsWith('.html')) headers['Content-Security-Policy'] = CSP;
    return new Response(body, { headers });
  } catch {
    return new Response(null, { status: 404 });
  }
}

let tileHandler = null;

function handle(channel, fn) {
  ipcMain.handle(channel, async (e, arg) => {
    const send = (ch, payload) => { if (!e.sender.isDestroyed()) e.sender.send(ch, payload); };
    try {
      return { ok: true, data: await fn(arg ?? {}, send) };
    } catch (err) {
      console.error(`[${channel}]`, err?.message || err);
      return { ok: false, error: String(err?.message || err) };
    }
  });
}

function registerIpc(win) {
  handle('route:leg', services.routeLeg);
  handle('weather:forecast', services.forecast);
  handle('weather:days', services.forecastDays);
  handle('weather:climate', services.climate);
  handle('pois:query', services.pois);
  handle('geo:search', services.geocode);
  handle('avalanche:get', avalancheReport);
  handle('dgm1:profile', (a, send) => dgm1.profile(a, send));
  handle('dgm1:slopeTile', (a) => dgm1.slopeTile(a));
  handle('offline:prefetch', async (a, send) => {
    const tiles = await prefetchTiles(tileHandler, a, send);
    let dgm = null;
    if (a.dgm1 && a.points) dgm = await dgm1.prefetch(a.points, send);
    return { tiles, dgm: dgm ? { tiles: dgm.tiles, available: dgm.available } : null };
  });
  handle('backup:export', async () => {
    const data = await storage.backupData();
    const res = await dialog.showSaveDialog(win, {
      title: 'Datensicherung speichern',
      defaultPath: join(app.getPath('documents'), `Wanderplaner-Sicherung_${new Date().toISOString().slice(0, 10)}.json`),
      filters: [{ name: 'Wanderplaner-Sicherung', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    await writeFile(res.filePath, JSON.stringify(data));
    return { path: res.filePath, tours: data.tours.length };
  });
  handle('backup:read', async () => {
    const res = await dialog.showOpenDialog(win, {
      title: 'Datensicherung öffnen', filters: [{ name: 'Wanderplaner-Sicherung', extensions: ['json'] }], properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return { canceled: true };
    const data = JSON.parse(await readFile(res.filePaths[0], 'utf8'));
    if (data?.app !== 'Wanderplaner') throw new Error('Das ist keine Wanderplaner-Sicherung.');
    return { data, summary: { tours: data.tours?.length || 0, created: data.created, gear: data.gear?.length || 0, activities: data.activities?.length || 0 } };
  });
  handle('backup:apply', ({ data }) => storage.restoreData(data));

  handle('tours:list', () => storage.listTours());
  handle('tours:load', ({ id }) => storage.loadTour(id));
  handle('tours:save', (tour) => storage.saveTour(tour));
  handle('tours:delete', ({ id }) => storage.deleteTour(id));
  handle('gear:load', () => storage.loadGear());
  handle('gear:save', (g) => storage.saveGear(g));
  handle('settings:load', () => storage.loadSettings());
  handle('settings:save', (s) => storage.saveSettings(s));
  handle('activities:load', () => storage.loadActivities());
  handle('activities:save', (a) => storage.saveActivities(a));
  handle('activities:device', (a) => garmin.deviceActivities(a));
  handle('activities:files', async () => {
    const res = await dialog.showOpenDialog(win, {
      title: 'Aufzeichnungen auswählen (FIT oder GPX)',
      filters: [{ name: 'Garmin-Aufzeichnungen', extensions: ['fit', 'FIT', 'gpx', 'GPX'] }],
      properties: ['openFile', 'multiSelections'],
    });
    if (res.canceled) return { canceled: true, files: [] };
    const files = [];
    for (const p of res.filePaths.slice(0, 60)) {
      try { files.push(await garmin.readTrackFile(p)); } catch (e) { files.push({ file: basename(p), error: e.message }); }
    }
    return { files };
  });

  handle('export:fit', (course) => garmin.buildFitCourse(course));
  handle('garmin:detect', () => garmin.detectGarmin());
  handle('garmin:copy', (a) => garmin.copyToGarmin(a));

  handle('file:save', async ({ defaultName, data, filters }) => {
    const res = await dialog.showSaveDialog(win, {
      title: 'Speichern unter',
      defaultPath: join(app.getPath('downloads'), defaultName || 'tour'),
      filters: filters || [],
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    await writeFile(res.filePath, typeof data === 'string' ? data : Buffer.from(data));
    return { path: res.filePath };
  });
  handle('file:openGpx', async () => {
    const res = await dialog.showOpenDialog(win, {
      title: 'Track öffnen (GPX oder FIT)',
      filters: [{ name: 'GPX- oder FIT-Dateien', extensions: ['gpx', 'GPX', 'fit', 'FIT'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return { canceled: true };
    return garmin.readTrackFile(res.filePaths[0]);
  });
  handle('print:pdf', async ({ html, defaultName }) => {
    const res = await dialog.showSaveDialog(win, {
      title: 'Als PDF speichern',
      defaultPath: join(app.getPath('documents'), defaultName || 'Tourenzettel.pdf'),
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    const tmp = join(app.getPath('temp'), `wanderplaner-zettel-${Date.now()}.html`);
    await writeFile(tmp, html);
    const pw = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
    try {
      await pw.loadFile(tmp);
      const pdf = await pw.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { marginType: 'custom', top: 0.5, bottom: 0.5, left: 0.55, right: 0.55 } });
      await writeFile(res.filePath, pdf);
    } finally {
      pw.destroy();
      unlink(tmp).catch(() => {});
    }
    shell.openPath(res.filePath);
    return { path: res.filePath };
  });
  handle('shell:open', ({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return true;
  });
  handle('app:info', () => ({ version: APP_VERSION, dataDir: storage.dataDir(), cacheDir: cacheRoot() }));
}

async function createWindow() {
  const win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 1000, minHeight: 640,
    title: 'Wanderplaner',
    backgroundColor: '#f4f1ea',
    autoHideMenuBar: true,
    icon: join(here, '..', 'renderer', 'icon.png'),
    webPreferences: {
      preload: join(here, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  win.removeMenu();
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('wp://app/')) { e.preventDefault(); if (/^https?:\/\//.test(url)) shell.openExternal(url); }
  });
  registerIpc(win);
  await win.loadURL('wp://app/index.html');
  return win;
}

app.whenReady().then(async () => {
  const cache = cacheRoot();
  services.initServices(cache);
  initAvalanche(cache);
  await storage.initStorage(join(app.getPath('userData'), 'daten'));
  tileHandler = createTileHandler(cache);
  dgm1.initDgm1(cache);

  protocol.handle('wp', async (req) => {
    const url = new URL(req.url);
    if (url.host !== 'app') return new Response(null, { status: 404 });
    const m = url.pathname.match(/^\/_tiles\/([a-z0-9]+)\/(\d+)\/(\d+)\/(\d+)$/);
    if (m) return tileHandler(m[1], Number(m[2]), Number(m[3]), Number(m[4]));
    return serveStatic(url.pathname);
  });

  await createWindow();
});

app.on('window-all-closed', () => app.quit());
