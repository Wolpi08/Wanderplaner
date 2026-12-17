// Bayerisches Geländemodell DGM1 (1 m Raster, Open Data der Bayerischen Vermessungsverwaltung, CC BY 4.0).
// Kacheln zu 1 × 1 km im Koordinatensystem UTM 32 (EPSG:25832). Geladen wird nur, was entlang der Route
// gebraucht wird; die Dateien bleiben im Zwischenspeicher (~2,6 MB pro km²).
import { fromArrayBuffer } from 'geotiff';
import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fetchWithTimeout, Limiter } from './util.js';
import { toUtm32 } from './utm.js';
import { tm } from './lang.js';

let cacheDir = null;
export function initDgm1(dir) { cacheDir = join(dir, 'dgm1'); }

const URLS = ['https://download1.bayernwolke.de/a/dgm/dgm1/', 'https://download2.bayernwolke.de/a/dgm/dgm1/'];
const inBavariaBox = (lat, lon) => lon >= 8.9 && lon <= 13.95 && lat >= 47.2 && lat <= 50.6;
const downloads = new Limiter(3);
const mem = new Map(); // Schlüssel -> Float32Array | null
const pending = new Map();

function remember(key, v) {
  mem.set(key, v);
  if (mem.size > 20) mem.delete(mem.keys().next().value);
}

async function decode(buf) {
  const tiff = await fromArrayBuffer(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const img = await tiff.getImage();
  if (img.getWidth() !== 1000 || img.getHeight() !== 1000) return null;
  const [r] = await img.readRasters();
  return r instanceof Float32Array ? r : Float32Array.from(r);
}

// Liefert die Kachel (Float32Array 1000×1000, Zeile 0 = Norden), null wenn es dort keine Daten gibt,
// oder undefined, wenn sie noch nicht geladen ist und nicht geladen werden soll.
async function tile(e, n, download) {
  const key = `${e}_${n}`;
  if (mem.has(key)) return mem.get(key);
  if (pending.has(key)) return pending.get(key);
  const file = join(cacheDir, `${key}.tif`);
  const none = join(cacheDir, `${key}.none`);
  const p = (async () => {
    try { const v = await decode(await readFile(file)); remember(key, v); return v; } catch { /* nicht im Cache */ }
    try { const st = await stat(none); if (Date.now() - st.mtimeMs < 60 * 86400000) { remember(key, null); return null; } } catch { /* unbekannt */ }
    if (!download) return undefined;
    const buf = await downloads.run(async () => {
      for (const base of URLS) {
        try {
          const res = await fetchWithTimeout(`${base}${key}.tif`, {}, 90000);
          if (res.status === 404) return null;
          if (res.ok) return Buffer.from(await res.arrayBuffer());
        } catch { /* nächster Server */ }
      }
      throw new Error(tm('Download fehlgeschlagen'));
    });
    await mkdir(cacheDir, { recursive: true });
    if (!buf) { await writeFile(none, ''); remember(key, null); return null; }
    await writeFile(file, buf);
    const v = await decode(buf);
    remember(key, v);
    return v;
  })().finally(() => pending.delete(key));
  pending.set(key, p);
  return p;
}

function sampler(tiles) {
  return (x, y) => {
    const e = Math.floor(x / 1000); const n = Math.floor(y / 1000);
    const t = tiles.get(`${e}_${n}`);
    if (!t) return null;
    const col = Math.min(998.999, Math.max(0, x - e * 1000 - 0.5));
    const row = Math.min(998.999, Math.max(0, (n + 1) * 1000 - y - 0.5));
    const c0 = Math.floor(col); const r0 = Math.floor(row);
    const tx = col - c0; const ty = row - r0;
    const i = r0 * 1000 + c0;
    const a = t[i]; const b = t[i + 1]; const c = t[i + 1000]; const d = t[i + 1001];
    if (a < -100 || b < -100 || c < -100 || d < -100) return null;
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
  };
}
function slopeAt(H, x, y, d) {
  const e1 = H(x + d, y); const e2 = H(x - d, y); const n1 = H(x, y + d); const n2 = H(x, y - d);
  if (e1 == null || e2 == null || n1 == null || n2 == null) return null;
  return (Math.atan(Math.hypot((e1 - e2) / (2 * d), (n1 - n2) / (2 * d))) * 180) / Math.PI;
}

// Höhen und Geländeneigung (über 20 m gemessen) entlang der Route; lädt fehlende Kacheln
export async function profile({ points, corridor = 250 }, send) {
  const inside = points.filter(([lon, lat]) => inBavariaBox(lat, lon));
  if (!inside.length) return { available: false };
  const utm = points.map(([lon, lat]) => (inBavariaBox(lat, lon) ? toUtm32(lat, lon) : null));
  const keys = new Set();
  for (const p of utm) {
    if (!p) continue;
    for (const dx of [-corridor, 0, corridor]) for (const dy of [-corridor, 0, corridor]) {
      keys.add(`${Math.floor((p[0] + dx) / 1000)}_${Math.floor((p[1] + dy) / 1000)}`);
    }
  }
  const list = [...keys];
  const tiles = new Map();
  let done = 0;
  let failed = 0;
  await Promise.all(list.map(async (k) => {
    const [e, n] = k.split('_').map(Number);
    try { tiles.set(k, await tile(e, n, true)); } catch { failed++; }
    done++;
    send?.('dgm1:progress', { done, total: list.length });
  }));
  const H = sampler(tiles);
  const ele = utm.map((p) => (p ? H(p[0], p[1]) : null));
  // Neigung über 20 m gemessen: Hangneigung wie bei der Lawinenbeurteilung, ohne Wegböschungen
  const slope = utm.map((p) => (p ? slopeAt(H, p[0], p[1], 10) : null));
  const covered = ele.filter((v) => v != null).length;
  return { available: covered > 0, ele, slope, tiles: [...tiles.values()].filter(Boolean).length, failed, covered };
}

// Hangneigungs-Kachel aus bereits geladenen DGM1-Daten (lädt nichts nach).
// Ergebnis: RGBA-Pixel und Maske (1 = Pixel mit DGM1-Daten), oder null.
const CLASSES = [[30, [250, 220, 40, 150]], [35, [255, 140, 0, 165]], [40, [225, 40, 40, 175]], [45, [140, 40, 170, 180]]];
export async function slopeTile({ z, x, y }) {
  if (z < 13) return null;
  const n = 2 ** z;
  const lonOf = (px) => ((x + px / 256) / n) * 360 - 180;
  const latOf = (py) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + py / 256)) / n))) * 180) / Math.PI;
  if (!inBavariaBox(latOf(128), lonOf(128))) return null;
  const corners = [[0, 0], [256, 0], [0, 256], [256, 256]].map(([px, py]) => toUtm32(latOf(py), lonOf(px)));
  const e0 = Math.floor(Math.min(...corners.map((c) => c[0])) / 1000) - 1;
  const e1 = Math.floor(Math.max(...corners.map((c) => c[0])) / 1000) + 1;
  const n0 = Math.floor(Math.min(...corners.map((c) => c[1])) / 1000) - 1;
  const n1 = Math.floor(Math.max(...corners.map((c) => c[1])) / 1000) + 1;
  const tiles = new Map();
  let any = false;
  for (let e = e0; e <= e1; e++) for (let nn = n0; nn <= n1; nn++) {
    const t = await tile(e, nn, false);
    if (t) { tiles.set(`${e}_${nn}`, t); any = true; }
  }
  if (!any) return null;
  const H = sampler(tiles);
  const pxSize = (40075016.686 * Math.cos((latOf(128) * Math.PI) / 180)) / (256 * n);
  const d = Math.max(5, pxSize);
  const rgba = new Uint8Array(256 * 256 * 4);
  const mask = new Uint8Array(256 * 256);
  let covered = 0;
  for (let py = 0; py < 256; py++) {
    const lat = latOf(py + 0.5);
    for (let px = 0; px < 256; px++) {
      const [ux, uy] = toUtm32(lat, lonOf(px + 0.5));
      const s = slopeAt(H, ux, uy, d);
      if (s == null) continue;
      mask[py * 256 + px] = 1;
      covered++;
      let col = null;
      for (const [min, c] of CLASSES) if (s >= min) col = c;
      if (col) rgba.set(col, (py * 256 + px) * 4);
    }
  }
  return covered ? { rgba, mask } : null;
}

// Für "Offline speichern": Kacheln entlang der Route laden
export async function prefetch(points, send) {
  return profile({ points, corridor: 400 }, send);
}
