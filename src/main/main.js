// Wanderplaner – Hauptprozess (Fenster, Datenzugriff, Online-Dienste)
import { app, BrowserWindow, protocol, ipcMain, dialog, shell, Menu, session } from 'electron';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join, dirname, normalize, extname, basename } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createTileHandler, prefetchTiles } from './tiles.js';
import * as services from './services.js';
import * as storage from './storage.js';
import * as garmin from './garmin.js';
import { initAvalanche, avalancheReport } from './avalanche.js';
import * as dgm1 from './dgm1.js';
import * as cache from './cache.js';
import { APP_VERSION } from './util.js';
import { setLang, getLang, tm } from './lang.js';

const here = dirname(fileURLToPath(import.meta.url));
const rendererDir = join(here, '..', 'renderer');

if (process.env.WP_USER_DATA) app.setPath('userData', process.env.WP_USER_DATA);
app.setName('Wanderplaner');
// Die Karte braucht WebGL. Manche (ältere) Grafiktreiber stehen bei Chromium auf einer Sperrliste,
// obwohl sie für Karten problemlos funktionieren.
app.commandLine.appendSwitch('ignore-gpu-blocklist');

// Sprache: Einstellung "auto" folgt dem System (Deutsch, sonst Englisch)
function startupLang() {
  let pref = 'auto';
  try { pref = JSON.parse(readFileSync(join(app.getPath('userData'), 'daten', 'einstellungen.json'), 'utf8')).lang || 'auto'; } catch { /* erster Start */ }
  if (pref === 'de' || pref === 'en') return pref;
  // Linux: Umgebungsvariablen; Windows/Mac (vom Desktop gestartet): bevorzugte Systemsprache
  let sysLangs = '';
  try { sysLangs = app.getPreferredSystemLanguages()[0] || ''; } catch { /* ältere Systeme */ }
  const sys = process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || sysLangs || Intl.DateTimeFormat().resolvedOptions().locale || '';
  return /^de/i.test(sys) ? 'de' : 'en';
}
setLang(startupLang());
app.commandLine.appendSwitch('lang', getLang() === 'de' ? 'de-DE' : 'en-GB');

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

// Zwischenspeicher am üblichen Ort des jeweiligen Systems
function cacheRoot() {
  if (process.env.WP_CACHE) return process.env.WP_CACHE;
  if (process.platform === 'win32') return join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'Wanderplaner', 'Cache');
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Caches', 'Wanderplaner');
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
      title: tm('Datensicherung speichern'),
      defaultPath: join(app.getPath('documents'), `${tm('Wanderplaner-Sicherung_')}${new Date().toISOString().slice(0, 10)}.json`),
      filters: [{ name: tm('Wanderplaner-Sicherung'), extensions: ['json'] }],
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    await writeFile(res.filePath, JSON.stringify(data));
    return { path: res.filePath, tours: data.tours.length };
  });
  handle('backup:read', async () => {
    const res = await dialog.showOpenDialog(win, {
      title: tm('Datensicherung öffnen'), filters: [{ name: tm('Wanderplaner-Sicherung'), extensions: ['json'] }], properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return { canceled: true };
    const data = JSON.parse(await readFile(res.filePaths[0], 'utf8'));
    if (data?.app !== 'Wanderplaner') throw new Error(tm('Das ist keine Wanderplaner-Sicherung.'));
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
  handle('activities:files', async () => {
    const res = await dialog.showOpenDialog(win, {
      title: tm('Aufzeichnungen auswählen (FIT, GPX oder ZIP aus Garmin Connect)'),
      filters: [{ name: tm('Garmin-Aufzeichnungen'), extensions: ['fit', 'FIT', 'gpx', 'GPX', 'zip', 'ZIP'] }],
      properties: ['openFile', 'multiSelections'],
    });
    if (res.canceled) return { canceled: true, files: [] };
    const files = [];
    for (const p of res.filePaths.slice(0, 100)) {
      try { files.push(...(await garmin.readTrackFiles(p))); } catch (e) { files.push({ file: basename(p), error: e.message }); }
    }
    return { files };
  });

  handle('export:fit', (course) => garmin.buildFitCourse(course));

  handle('file:save', async ({ defaultName, data, filters }) => {
    const res = await dialog.showSaveDialog(win, {
      title: tm('Speichern unter'),
      defaultPath: join(app.getPath('downloads'), defaultName || 'tour'),
      filters: filters || [],
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    await writeFile(res.filePath, typeof data === 'string' ? data : Buffer.from(data));
    return { path: res.filePath };
  });
  // Mehrere Kursdateien (z. B. alle Etappen) in einen Ordner speichern
  handle('file:saveMany', async ({ files }) => {
    const res = await dialog.showOpenDialog(win, {
      title: tm('Ordner für die Kursdateien wählen'), defaultPath: app.getPath('downloads'),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || !res.filePaths[0]) return { canceled: true };
    const paths = [];
    for (const f of files) {
      const target = join(res.filePaths[0], basename(f.name));
      await writeFile(target, typeof f.data === 'string' ? f.data : Buffer.from(f.data));
      paths.push(target);
    }
    return { dir: res.filePaths[0], paths };
  });
  handle('file:openGpx', async () => {
    const res = await dialog.showOpenDialog(win, {
      title: tm('Track öffnen (GPX, FIT oder ZIP aus Garmin Connect)'),
      filters: [{ name: tm('GPX-, FIT- oder ZIP-Dateien'), extensions: ['gpx', 'GPX', 'fit', 'FIT', 'zip', 'ZIP'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return { canceled: true };
    const list = (await garmin.readTrackFiles(res.filePaths[0])).filter((f) => !f.error);
    if (!list.length) throw new Error(tm('In der ZIP-Datei ist keine .fit- oder .gpx-Datei.'));
    return list.sort((a, b) => (b.points?.length || b.text?.length || 0) - (a.points?.length || a.text?.length || 0))[0];
  });
  // Zwischenspeicher anzeigen und leeren (Touren und Einstellungen bleiben unberührt)
  handle('cache:info', () => cache.cacheInfo(cacheRoot()));
  handle('cache:clear', async () => {
    const before = await cache.cacheInfo(cacheRoot());
    await cache.clearCache(cacheRoot());
    await session.defaultSession.clearCache().catch(() => {});
    return { freed: before.total, ...(await cache.cacheInfo(cacheRoot())) };
  });
  handle('shell:showItem', ({ path }) => { if (typeof path === 'string' && path) shell.showItemInFolder(path); return true; });
  handle('app:setLang', ({ lang }) => { setLang(lang); return getLang(); });
  handle('app:relaunch', () => { app.relaunch(); app.exit(0); return true; });
  handle('print:pdf', async ({ html, defaultName }) => {
    const res = await dialog.showSaveDialog(win, {
      title: tm('Als PDF speichern'),
      defaultPath: join(app.getPath('documents'), defaultName || `${tm('Tourenzettel')}.pdf`),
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
  handle('app:info', () => ({ version: APP_VERSION, dataDir: storage.dataDir(), cacheDir: cacheRoot(), lang: getLang(), platform: process.platform }));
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
  if (process.platform === 'darwin') {
    // Auf dem Mac braucht es ein Menü, sonst funktionieren Kopieren/Einfügen in Textfeldern nicht
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]));
  } else {
    win.removeMenu();
  }
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('wp://app/')) { e.preventDefault(); if (/^https?:\/\//.test(url)) shell.openExternal(url); }
  });
  registerIpc(win);
  await win.loadURL(`wp://app/index.html?lang=${getLang()}`);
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
