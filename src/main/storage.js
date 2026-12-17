// Speichert Touren, Ausrüstung und Einstellungen als gut lesbare JSON-Dateien
// im Benutzerordner (~/.config/Wanderplaner/daten).
import { mkdir, readFile, writeFile, readdir, rename, unlink, copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tm } from './lang.js';

let base = null;
export async function initStorage(dir) {
  base = dir;
  await mkdir(join(base, 'touren'), { recursive: true });
}
export const dataDir = () => base;

async function readJson(file, fallback) {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch { return fallback; }
}
async function writeJson(file, value) {
  const tmp = `${file}.tmp`;
  await writeFile(tmp, JSON.stringify(value, null, 2));
  try { await copyFile(file, `${file}.bak`); } catch { /* erste Speicherung */ }
  await rename(tmp, file);
}
const safeId = (id) => String(id).replace(/[^a-zA-Z0-9_-]/g, '');

export async function listTours() {
  const dir = join(base, 'touren');
  const files = (await readdir(dir)).filter((f) => f.endsWith('.json'));
  const tours = await Promise.all(files.map((f) => readJson(join(dir, f), null)));
  return tours.filter(Boolean).map((t) => ({
    id: t.id, name: t.name, date: t.date, updated: t.updated, summary: t.summary || null,
  })).sort((a, b) => (b.updated || 0) - (a.updated || 0));
}
export async function loadTour(id) { return readJson(join(base, 'touren', `${safeId(id)}.json`), null); }
export async function saveTour(tour) {
  tour.updated = Date.now();
  await writeJson(join(base, 'touren', `${safeId(tour.id)}.json`), tour);
  return { ok: true, updated: tour.updated };
}
export async function deleteTour(id) {
  const f = join(base, 'touren', `${safeId(id)}.json`);
  await unlink(f).catch(() => {});
  await unlink(`${f}.bak`).catch(() => {});
  return { ok: true };
}
export async function loadGear() { return readJson(join(base, 'ausruestung.json'), null); }
export async function saveGear(gear) { await writeJson(join(base, 'ausruestung.json'), gear); return { ok: true }; }
export async function loadSettings() { return readJson(join(base, 'einstellungen.json'), {}); }
export async function saveSettings(s) { await writeJson(join(base, 'einstellungen.json'), s); return { ok: true }; }
export async function loadActivities() { return readJson(join(base, 'aufzeichnungen.json'), []); }
export async function saveActivities(a) { await writeJson(join(base, 'aufzeichnungen.json'), a); return { ok: true }; }

// ------------------------------------------------------------------ Datensicherung
export async function backupData() {
  const dir = join(base, 'touren');
  const files = (await readdir(dir)).filter((f) => f.endsWith('.json'));
  const tours = (await Promise.all(files.map((f) => readJson(join(dir, f), null)))).filter(Boolean);
  return {
    app: 'Wanderplaner', format: 1, created: new Date().toISOString(),
    tours, gear: await loadGear(), settings: await loadSettings(), activities: await loadActivities(),
  };
}

export async function restoreData(data) {
  if (data?.app !== 'Wanderplaner' || !Array.isArray(data.tours)) throw new Error(tm('Das ist keine Wanderplaner-Sicherung.'));
  let tours = 0;
  for (const t of data.tours) {
    if (!t?.id) continue;
    await writeJson(join(base, 'touren', `${safeId(t.id)}.json`), t);
    tours++;
  }
  if (Array.isArray(data.gear) && data.gear.length) await saveGear(data.gear);
  if (data.settings && typeof data.settings === 'object') await saveSettings(data.settings);
  if (Array.isArray(data.activities)) {
    const cur = await loadActivities();
    const ids = new Set(cur.map((a) => a.id));
    await saveActivities([...cur, ...data.activities.filter((a) => !ids.has(a.id))]);
  }
  return { tours };
}
