// Höhenmodell: liest Höhen aus Geländekacheln (Österreich ~10 m, Deutschland ~30 m Raster).
import { tileUrl } from './api.js';

const Z = 14;
const SIZE = 256;
const cache = new Map();

function worldPx(lon, lat) {
  const n = 2 ** Z * SIZE;
  const latR = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return [((lon + 180) / 360) * n, ((1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2) * n];
}

async function decodeTile(x, y) {
  const url = tileUrl('terrain').replace('{z}', Z).replace('{x}', x).replace('{y}', y);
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

function getTile(x, y) {
  const key = `${x}/${y}`;
  if (!cache.has(key)) {
    cache.set(key, decodeTile(x, y).catch(() => null));
    if (cache.size > 400) cache.delete(cache.keys().next().value);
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
    for (const [ax, ay] of [[fx, fy], [fx + 1, fy + 1]]) {
      need.add(`${Math.floor(ax / SIZE)}/${Math.floor(fy / SIZE)}`);
      need.add(`${Math.floor(ax / SIZE)}/${Math.floor(ay / SIZE)}`);
      need.add(`${Math.floor(fx / SIZE)}/${Math.floor(ay / SIZE)}`);
    }
  }
  const loaded = new Map();
  const keys = [...need];
  for (let i = 0; i < keys.length; i += 8) {
    await Promise.all(keys.slice(i, i + 8).map(async (k) => {
      const [x, y] = k.split('/').map(Number);
      loaded.set(k, await getTile(x, y));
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
