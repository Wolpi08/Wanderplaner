// Höhenmodell: liest Höhen aus Geländekacheln (Österreich ~10 m, Deutschland ~30 m Raster)
// und berechnet daraus Hangneigungen.
import { tileUrl, call } from './api.js';
import { $t } from './i18n.js';

const Z = 14;
const SIZE = 256;
const cache = new Map();

function worldPx(lon, lat, z = Z) {
  const n = 2 ** z * SIZE;
  const latR = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return [((lon + 180) / 360) * n, ((1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2) * n];
}

async function decodeTile(z, x, y) {
  const url = tileUrl('terrain').replace('{z}', z).replace('{x}', x).replace('{y}', y);
  const res = await fetch(url);
  if (!res.ok) return null;
  const bmp = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const cv = new OffscreenCanvas(SIZE, SIZE);
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  const px = ctx.getImageData(0, 0, SIZE, SIZE).data;
  const out = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < out.length; i++) out[i] = px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768;
  return out;
}

export function getTile(z, x, y) {
  const n = 2 ** z;
  if (y < 0 || y >= n) return Promise.resolve(null);
  const xx = ((x % n) + n) % n;
  const key = `${z}/${xx}/${y}`;
  if (!cache.has(key)) {
    cache.set(key, decodeTile(z, xx, y).catch(() => null));
    if (cache.size > 600) cache.delete(cache.keys().next().value);
  }
  return cache.get(key);
}

// lonlats: Array von [lon, lat]. Ergebnis: Array von Höhen (oder null, wenn keine Daten).
export async function sampleElevations(lonlats) {
  const pos = lonlats.map(([lon, lat]) => worldPx(lon, lat));
  const need = new Set();
  for (const [px, py] of pos) {
    const fx = Math.floor(px - 0.5);
    const fy = Math.floor(py - 0.5);
    for (const gx of [fx, fx + 1]) for (const gy of [fy, fy + 1]) need.add(`${Math.floor(gx / SIZE)}/${Math.floor(gy / SIZE)}`);
  }
  const loaded = new Map();
  const keys = [...need];
  for (let i = 0; i < keys.length; i += 8) {
    await Promise.all(keys.slice(i, i + 8).map(async (k) => {
      const [x, y] = k.split('/').map(Number);
      loaded.set(k, await getTile(Z, x, y));
    }));
  }
  const at = (gx, gy) => {
    const t = loaded.get(`${Math.floor(gx / SIZE)}/${Math.floor(gy / SIZE)}`);
    if (!t) return null;
    const v = t[(((gy % SIZE) + SIZE) % SIZE) * SIZE + (((gx % SIZE) + SIZE) % SIZE)];
    return v < -500 || v > 9000 ? null : v;
  };
  return pos.map(([px, py]) => {
    const fx = px - 0.5;
    const fy = py - 0.5;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const a = at(x0, y0); const b = at(x0 + 1, y0); const c = at(x0, y0 + 1); const d = at(x0 + 1, y0 + 1);
    if (a == null || b == null || c == null || d == null) return a ?? b ?? c ?? d ?? null;
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
  });
}

// Geländeneigung (Grad) an Punkten: Höhenunterschied über ±15 m in Ost-West- und Nord-Süd-Richtung
export async function sampleSlopes(lonlats) {
  const D = 15;
  const pts = [];
  for (const [lon, lat] of lonlats) {
    const dLat = D / 111320;
    const dLon = D / (111320 * Math.cos((lat * Math.PI) / 180));
    pts.push([lon + dLon, lat], [lon - dLon, lat], [lon, lat + dLat], [lon, lat - dLat]);
  }
  const e = await sampleElevations(pts);
  return lonlats.map((_, i) => {
    const [ea, eb, ec, ed] = e.slice(i * 4, i * 4 + 4);
    if ([ea, eb, ec, ed].some((v) => v == null)) return null;
    const gx = (ea - eb) / (2 * D);
    const gy = (ec - ed) / (2 * D);
    return (Math.atan(Math.hypot(gx, gy)) * 180) / Math.PI;
  });
}

// ------------------------------------------------------------------ Hangneigungs-Kacheln für die Karte
export const SLOPE_CLASSES = [
  { min: 30, color: [250, 220, 40, 150], label: '30–35°' },
  { min: 35, color: [255, 140, 0, 165], label: '35–40°' },
  { min: 40, color: [225, 40, 40, 175], label: '40–45°' },
  { min: 45, color: [140, 40, 170, 180], label: $t('über 45°') },
];

async function coarseSlope(z, x, y) {
  const tiles = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) tiles.push(getTile(z, x + dx, y + dy));
  const T = await Promise.all(tiles);
  const center = T[4];
  const out = new Uint8ClampedArray(SIZE * SIZE * 4);
  if (center) {
    // Höhe an Pixel (px, py) relativ zur Kachel; Randpixel aus den Nachbarkacheln
    const H = (px, py) => {
      let tx = 1; let ty = 1; let lx = px; let ly = py;
      if (lx < 0) { tx = 0; lx += SIZE; } else if (lx >= SIZE) { tx = 2; lx -= SIZE; }
      if (ly < 0) { ty = 0; ly += SIZE; } else if (ly >= SIZE) { ty = 2; ly -= SIZE; }
      const t = T[ty * 3 + tx];
      if (t) return t[ly * SIZE + lx];
      // Nachbarkachel fehlt: nächstes Randpixel der Mittelkachel
      return center[Math.min(SIZE - 1, Math.max(0, py)) * SIZE + Math.min(SIZE - 1, Math.max(0, px))];
    };
    const n = 2 ** z;
    for (let py = 0; py < SIZE; py++) {
      const lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + (py + 0.5) / SIZE)) / n)));
      const cell = (40075016.686 * Math.cos(lat)) / (SIZE * n);
      for (let px = 0; px < SIZE; px++) {
        const a = H(px - 1, py - 1); const b = H(px, py - 1); const c = H(px + 1, py - 1);
        const d = H(px - 1, py); const f = H(px + 1, py);
        const g = H(px - 1, py + 1); const hh = H(px, py + 1); const i = H(px + 1, py + 1);
        const dzdx = ((c + 2 * f + i) - (a + 2 * d + g)) / (8 * cell);
        const dzdy = ((g + 2 * hh + i) - (a + 2 * b + c)) / (8 * cell);
        const s = (Math.atan(Math.hypot(dzdx, dzdy)) * 180) / Math.PI;
        let cls = null;
        for (const k of SLOPE_CLASSES) if (s >= k.min) cls = k;
        if (cls) out.set(cls.color, (py * SIZE + px) * 4);
      }
    }
  }
  return out;
}

const coarseCache = new Map();
function coarseCached(z, x, y) {
  const key = `${z}/${x}/${y}`;
  if (!coarseCache.has(key)) {
    coarseCache.set(key, coarseSlope(z, x, y));
    if (coarseCache.size > 64) coarseCache.delete(coarseCache.keys().next().value);
  }
  return coarseCache.get(key);
}

// Hangneigungs-Kachel: grob aus dem Geländemodell (Zoom bis 14, darüber vergrößert),
// in Bayern dort, wo schon geladen, genau aus dem 1-m-Modell (DGM1).
export async function slopeTile(z, x, y) {
  let out;
  if (z <= 14) {
    out = await coarseCached(z, x, y);
  } else {
    const k = 2 ** (z - 14);
    const parent = await coarseCached(14, Math.floor(x / k), Math.floor(y / k));
    out = new Uint8ClampedArray(SIZE * SIZE * 4);
    const ox = (x % k) * (SIZE / k);
    const oy = (y % k) * (SIZE / k);
    for (let py = 0; py < SIZE; py++) {
      for (let px = 0; px < SIZE; px++) {
        const src = (Math.floor(oy + py / k) * SIZE + Math.floor(ox + px / k)) * 4;
        out.set(parent.subarray(src, src + 4), (py * SIZE + px) * 4);
      }
    }
  }
  if (z >= 13) {
    try {
      const fine = await call('dgm1:slopeTile', { z, x, y });
      if (fine) {
        out = new Uint8ClampedArray(out);
        for (let i = 0; i < SIZE * SIZE; i++) {
          if (fine.mask[i]) out.set(fine.rgba.subarray(i * 4, i * 4 + 4), i * 4);
        }
      }
    } catch { /* ohne Bayern-Daten */ }
  }
  const cv = new OffscreenCanvas(SIZE, SIZE);
  cv.getContext('2d').putImageData(new ImageData(out, SIZE, SIZE), 0, 0);
  const blob = await cv.convertToBlob({ type: 'image/png' });
  return blob.arrayBuffer();
}
