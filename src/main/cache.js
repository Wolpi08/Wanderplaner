// Zwischenspeicher: Größe ermitteln und leeren.
// Gelöscht werden nur die bekannten Unterordner der App, nie der ganze Ordner.
import { readdir, stat, rm } from 'node:fs/promises';
import { join } from 'node:path';

const GROUPS = {
  tiles: 'maps', // Kartenkacheln
  dgm1: 'dem', // Höhendaten Bayern (1 m)
  lawine: 'other', // Grenzen der Lawinenregionen
  pois2: 'other', // Hütten, Gipfel, Wasser entlang der Route
  pois: 'other', // ältere Versionen
  climate: 'other', // Klimawerte
};

async function dirSize(dir) {
  let entries;
  try { entries = await readdir(dir, { recursive: true, withFileTypes: true }); } catch { return { bytes: 0, files: 0 }; }
  const files = entries.filter((e) => e.isFile());
  let bytes = 0;
  for (let i = 0; i < files.length; i += 256) {
    const sizes = await Promise.all(files.slice(i, i + 256)
      .map((e) => stat(join(e.parentPath ?? e.path, e.name)).then((s) => s.size, () => 0)));
    for (const s of sizes) bytes += s;
  }
  return { bytes, files: files.length };
}

export async function cacheInfo(root) {
  const out = { dir: root, maps: 0, dem: 0, other: 0, total: 0, files: 0 };
  for (const [sub, group] of Object.entries(GROUPS)) {
    const r = await dirSize(join(root, sub));
    out[group] += r.bytes;
    out.total += r.bytes;
    out.files += r.files;
  }
  return out;
}

export async function clearCache(root) {
  for (const sub of Object.keys(GROUPS)) {
    await rm(join(root, sub), { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
  }
}
