// Kartenkacheln: Weiterleitung an die Kartendienste mit Zwischenspeicher auf der Festplatte.
// Jede Kachel wird nur einmal geladen und danach von der Platte gelesen (schneller, schont die Dienste,
// und bereits angesehene Gebiete funktionieren auch ohne Internet).
import { net } from 'electron';
import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { USER_AGENT, Limiter } from './util.js';

const DAY = 24 * 3600 * 1000;

// Kartenquellen. {z}/{x}/{y} = Standard-Kachelschema; manche Dienste erwarten {y} vor {x}.
export const LAYERS = {
  otm: {
    url: 'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
    maxzoom: 17, maxAge: 60 * DAY, type: 'image/png',
  },
  bmap: {
    url: 'https://mapsneu.wien.gv.at/basemap/bmaphidpi/normal/google3857/{z}/{y}/{x}.jpeg',
    maxzoom: 19, maxAge: 60 * DAY, type: 'image/jpeg',
  },
  bmapgelaende: {
    url: 'https://mapsneu.wien.gv.at/basemap/bmapgelaende/grau/google3857/{z}/{y}/{x}.jpeg',
    maxzoom: 17, maxAge: 180 * DAY, type: 'image/jpeg',
  },
  bmaportho: {
    url: 'https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/{z}/{y}/{x}.jpeg',
    maxzoom: 19, maxAge: 180 * DAY, type: 'image/jpeg',
  },
  topplus: {
    url: 'https://sgx.geodatenzentrum.de/wmts_topplus_open/tile/1.0.0/web/default/WEBMERCATOR/{z}/{y}/{x}.png',
    maxzoom: 18, maxAge: 90 * DAY, type: 'image/png',
  },
  s2: {
    url: 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg',
    maxzoom: 15, maxAge: 365 * DAY, type: 'image/jpeg',
  },
  hiking: {
    url: 'https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png',
    maxzoom: 18, maxAge: 30 * DAY, type: 'image/png',
  },
  terrain: {
    url: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
    maxzoom: 15, maxAge: 3650 * DAY, type: 'image/png',
  },
};

const limiters = new Map();
function limiterFor(host) {
  if (!limiters.has(host)) limiters.set(host, new Limiter(host.includes('opentopomap') ? 4 : 6));
  return limiters.get(host);
}

const inflight = new Map();

export function createTileHandler(cacheDir) {
  return async function handleTile(layerId, z, x, y) {
    const layer = LAYERS[layerId];
    if (!layer || !Number.isInteger(z) || !Number.isInteger(x) || !Number.isInteger(y) || z < 0 || z > layer.maxzoom) {
      return new Response(null, { status: 404 });
    }
    const n = 2 ** z;
    if (x < 0 || y < 0 || x >= n || y >= n) return new Response(null, { status: 404 });

    const dir = join(cacheDir, 'tiles', layerId, String(z), String(x));
    const file = join(dir, `${y}.bin`);
    const missFile = join(dir, `${y}.404`);
    const headers = { 'Content-Type': layer.type, 'Cache-Control': 'max-age=86400' };

    // 1) Aus dem Zwischenspeicher, wenn frisch genug
    let cached = null;
    try {
      const st = await stat(file);
      cached = { age: Date.now() - st.mtimeMs };
      if (cached.age < layer.maxAge) return new Response(await readFile(file), { headers });
    } catch { /* nicht vorhanden */ }
    try {
      const st = await stat(missFile);
      if (Date.now() - st.mtimeMs < 7 * DAY) return new Response(null, { status: 404 });
    } catch { /* nicht vorhanden */ }

    // 2) Aus dem Netz (gleiche Kachel nur einmal gleichzeitig)
    const key = `${layerId}/${z}/${x}/${y}`;
    if (!inflight.has(key)) {
      const url = layer.url.replace('{z}', z).replace('{x}', x).replace('{y}', y);
      const host = new URL(url).host;
      const p = limiterFor(host).run(async () => {
        const res = await net.fetch(url, { headers: { 'User-Agent': USER_AGENT } });
        if (res.status === 404 || res.status === 204) return { status: 404 };
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = Buffer.from(await res.arrayBuffer());
        await mkdir(dir, { recursive: true });
        await writeFile(file, buf);
        return { status: 200, buf };
      }).finally(() => inflight.delete(key));
      inflight.set(key, p);
    }
    const pending = inflight.get(key);
    try {
      const r = await pending;
      if (r.status === 404) {
        mkdir(dir, { recursive: true }).then(() => writeFile(missFile, '')).catch(() => {});
        return new Response(null, { status: 404 });
      }
      return new Response(r.buf, { headers });
    } catch (err) {
      // 3) Offline oder Dienst gestört: alte Kachel ist besser als keine
      if (cached) return new Response(await readFile(file), { headers });
      return new Response(null, { status: 503, statusText: String(err.message || err) });
    }
  };
}

// ------------------------------------------------------------------ Tourgebiet offline speichern
// Lädt alle Kacheln in einem Streifen um die Route (wie beim normalen Ansehen, nur vorab).
// Bewusst begrenzt, um die kostenlosen Kartendienste nicht zu überlasten.
export const OFFLINE_LIMIT = 5000;

function tilesForLine(line, z, marginM) {
  const n = 2 ** z;
  const set = new Set();
  for (const [lat, lon] of line) {
    const tileM = (40075016.686 * Math.cos((lat * Math.PI) / 180)) / n;
    const m = Math.max(1, Math.ceil(marginM / tileM));
    const tx = Math.floor(((lon + 180) / 360) * n);
    const latR = (lat * Math.PI) / 180;
    const ty = Math.floor(((1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2) * n);
    for (let dx = -m; dx <= m; dx++) for (let dy = -m; dy <= m; dy++) {
      const x = tx + dx; const y = ty + dy;
      if (x >= 0 && y >= 0 && x < n && y < n) set.add(`${z}/${x}/${y}`);
    }
  }
  return set;
}

// Ehrenamtlich betriebene Kartenserver (OpenTopoMap, Waymarked Trails) bitten darum, keine großen Mengen
// vorab zu laden. Für sie nur ein schmaler Streifen und höchstens 600 Kacheln.
const COMMUNITY = new Set(['otm', 'hiking']);

export function planPrefetch({ line, layers, zmin = 10, zmax = 16, marginM = 1000 }) {
  const jobs = [];
  for (const id of layers) {
    const layer = LAYERS[id];
    if (!layer) continue;
    const community = COMMUNITY.has(id);
    const top = Math.min(zmax, layer.maxzoom, id === 'terrain' ? 14 : 99, community ? 15 : 99);
    const mine = [];
    for (let z = zmin; z <= top; z++) {
      const margin = community ? 300 : z >= 15 ? Math.min(marginM, 500) : marginM;
      for (const t of tilesForLine(line, z, margin)) mine.push(`${id}/${t}`);
    }
    jobs.push(...(community ? mine.slice(0, 600) : mine));
  }
  return jobs;
}

export async function prefetchTiles(handleTile, args, send) {
  const jobs = planPrefetch(args).slice(0, OFFLINE_LIMIT);
  let done = 0; let failed = 0;
  const worker = async () => {
    while (jobs.length) {
      const [layer, z, x, y] = jobs.shift().split('/');
      try {
        const res = await handleTile(layer, Number(z), Number(x), Number(y));
        if (res.status >= 500) failed++;
      } catch { failed++; }
      done++;
      if (done % 10 === 0 || !jobs.length) send?.('offline:progress', { done, total: done + jobs.length, failed });
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return { done, failed };
}
