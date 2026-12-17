// Anbindung an die kostenlosen Online-Dienste: Routing (BRouter), Wetter & Klima (Open-Meteo),
// Hütten/Gipfel/Wasser (OpenStreetMap über Overpass), Ortssuche (Nominatim).
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { Limiter, fetchJson, fetchWithTimeout, sleep } from './util.js';
import { tm, getLang } from './lang.js';

let cacheDir = null;
export function initServices(dir) { cacheDir = dir; }

const hash = (s) => createHash('sha1').update(s).digest('hex').slice(0, 20);

async function diskCache(kind, key, maxAgeMs, producer) {
  const dir = join(cacheDir, kind);
  const file = join(dir, `${hash(key)}.json`);
  try {
    const st = await stat(file);
    if (Date.now() - st.mtimeMs < maxAgeMs) return JSON.parse(await readFile(file, 'utf8'));
  } catch { /* kein Cache */ }
  const value = await producer();
  await mkdir(dir, { recursive: true });
  await writeFile(file, JSON.stringify(value));
  return value;
}

// ---------------------------------------------------------------- Routing (BRouter)
// Der öffentliche BRouter-Server bricht eine laufende Anfrage ab, wenn vom selben Rechner
// eine neue kommt. Deshalb strikt nacheinander.
const brouterQueue = new Limiter(1);
const legCache = new Map();

const SAC = {
  hiking: 1, mountain_hiking: 2, demanding_mountain_hiking: 3,
  alpine_hiking: 4, demanding_alpine_hiking: 5, difficult_alpine_hiking: 6,
};

function parseTags(str) {
  const tags = {};
  for (const part of (str || '').split(' ')) {
    const i = part.indexOf('=');
    if (i > 0) tags[part.slice(0, i)] = part.slice(i + 1);
  }
  return tags;
}

function parseBrouter(data) {
  const f = data?.features?.[0];
  if (!f) throw new Error(tm('Keine Route erhalten'));
  const coords = f.geometry.coordinates.map(([lon, lat, ele]) => [lon, lat, ele ?? null]);
  const msgs = f.properties.messages || [];
  const segs = [];
  let ptr = 0;
  let prevIdx = 0;
  for (const row of msgs.slice(1)) {
    const lon = Number(row[0]) / 1e6;
    const lat = Number(row[1]) / 1e6;
    let idx = -1;
    let best = Infinity;
    for (let i = ptr; i < coords.length; i++) {
      const d = Math.abs(coords[i][0] - lon) + Math.abs(coords[i][1] - lat);
      if (d < best) { best = d; idx = i; }
      if (d < 2e-6) break;
    }
    if (idx < 0) continue;
    const t = parseTags(row[9]);
    segs.push({
      i0: prevIdx, i1: idx,
      sac: SAC[t.sac_scale] || 0,
      hw: t.highway || '',
      surface: t.surface || '',
      ferrata: t.highway === 'via_ferrata' || t.via_ferrata_scale !== undefined,
      fscale: t.via_ferrata_scale !== undefined ? Number(t.via_ferrata_scale) : (t.highway === 'via_ferrata' ? -1 : null),
      vis: t.trail_visibility || '',
      name: t.name || '',
    });
    prevIdx = idx;
    ptr = idx;
  }
  if (prevIdx < coords.length - 1) segs.push({ i0: prevIdx, i1: coords.length - 1, sac: 0, hw: '', surface: '', ferrata: false, vis: '' });
  return {
    coords, segs,
    length: Number(f.properties['track-length']) || null,
    ascend: Number(f.properties['filtered ascend']) || null,
  };
}

// Standard: öffentlicher BRouter-Server; in den Einstellungen kann ein eigener (z. B. lokaler) eingetragen werden
const DEFAULT_ROUTER = 'https://brouter.de/brouter';
export async function routeLeg({ from, to, sacLimit = 3, ferrata = -1, alt = 0, server }) {
  const base = typeof server === 'string' && /^https?:\/\/[^\s?#]+$/.test(server.trim()) ? server.trim().replace(/\/$/, '') : DEFAULT_ROUTER;
  const key = [from.lat, from.lon, to.lat, to.lon].map((v) => v.toFixed(6)).join(',') + `|${sacLimit}|${ferrata}|${alt}|${base}`;
  if (legCache.has(key)) return legCache.get(key);
  const url = `${base}?lonlats=`
    + `${from.lon.toFixed(6)},${from.lat.toFixed(6)}|${to.lon.toFixed(6)},${to.lat.toFixed(6)}`
    + `&profile=hiking-mountain&alternativeidx=${alt}&format=geojson`
    + `&profile:SAC_scale_limit=${sacLimit}`
    + `&profile:via_ferrata_scale_limit=${ferrata}`;
  const result = await brouterQueue.run(async () => {
    let lastErr;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const res = await fetchWithTimeout(url, {}, 60000);
        const text = await res.text();
        if (text.trimStart().startsWith('{')) return parseBrouter(JSON.parse(text));
        lastErr = new Error(text.trim().slice(0, 300));
        // "killed by thread-priority-watchdog" = Server beschäftigt -> kurz warten und erneut versuchen
        if (!/watchdog|killed|timeout|busy/i.test(text)) break;
      } catch (e) { lastErr = e; }
      if (attempt < 3) await sleep(1500 * (attempt + 1));
    }
    throw lastErr;
  });
  legCache.set(key, result);
  return result;
}

// ---------------------------------------------------------------- Wetter (Open-Meteo)
const HOURLY = [
  'temperature_2m', 'apparent_temperature', 'precipitation_probability', 'precipitation',
  'weather_code', 'cloud_cover', 'wind_speed_10m', 'wind_gusts_10m', 'freezing_level_height',
  'cape', 'uv_index', 'snow_depth', 'visibility',
];
const memCache = new Map();

// Ein kurzer Aussetzer soll nicht gleich zum Fehler führen: einmal kurz warten und erneut versuchen
async function fetchJsonRetry(url, opts, timeoutMs, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try { return await fetchJson(url, opts, timeoutMs); } catch (e) {
      lastErr = e;
      if (/limit exceeded|invalid|out of allowed range/i.test(e.message)) break;
      await sleep(1200 * (i + 1));
    }
  }
  throw lastErr;
}

function listParam(points, f) { return points.map(f).join(','); }

export async function forecast({ points, date, endDate }) {
  const url = 'https://api.open-meteo.com/v1/forecast?'
    + `latitude=${listParam(points, (p) => p.lat.toFixed(4))}`
    + `&longitude=${listParam(points, (p) => p.lon.toFixed(4))}`
    + `&elevation=${listParam(points, (p) => Math.round(p.ele ?? 0))}`
    + `&hourly=${HOURLY.join(',')}`
    + '&daily=sunrise,sunset,weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_gusts_10m_max'
    + `&timezone=auto&start_date=${date}&end_date=${endDate || date}`;
  const hit = memCache.get(url);
  if (hit && Date.now() - hit.t < 20 * 60 * 1000) return hit.v;
  const data = await fetchJsonRetry(url, {}, 30000);
  const arr = Array.isArray(data) ? data : [data];
  const v = { fetchedAt: Date.now(), points: arr.map((d) => ({ elevation: d.elevation, hourly: d.hourly, daily: d.daily })) };
  memCache.set(url, { t: Date.now(), v });
  return v;
}

// Tagesübersicht der nächsten 16 Tage an einem Punkt (für den "Bester Tag"-Vergleich)
export async function forecastDays({ points }) {
  const url = 'https://api.open-meteo.com/v1/forecast?'
    + `latitude=${listParam(points, (p) => p.lat.toFixed(4))}`
    + `&longitude=${listParam(points, (p) => p.lon.toFixed(4))}`
    + `&elevation=${listParam(points, (p) => Math.round(p.ele ?? 0))}`
    + '&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_gusts_10m,cape,freezing_level_height'
    + '&timezone=auto&forecast_days=16';
  const hit = memCache.get(url);
  if (hit && Date.now() - hit.t < 30 * 60 * 1000) return hit.v;
  const data = await fetchJsonRetry(url, {}, 30000);
  const arr = Array.isArray(data) ? data : [data];
  const v = { fetchedAt: Date.now(), points: arr.map((d) => ({ elevation: d.elevation, hourly: d.hourly })) };
  memCache.set(url, { t: Date.now(), v });
  return v;
}

// Klimawerte: wie war das Wetter an diesem Ort in den letzten 10 Jahren rund um diesen Kalendertag?
// Für Touren, die weiter als 16 Tage in der Zukunft liegen (Vorhersage gibt es dann noch nicht).
function isoDate(d) { return d.toISOString().slice(0, 10); }

export async function climate({ points, date }) {
  const [, mm, dd] = date.split('-').map(Number);
  const key = JSON.stringify({ p: points.map((p) => [p.lat.toFixed(2), p.lon.toFixed(2), Math.round((p.ele ?? 0) / 50) * 50]), mm, dd });
  return diskCache('climate', key, 180 * 24 * 3600 * 1000, async () => {
    const thisYear = new Date().getUTCFullYear();
    const per = points.map(() => ({ tmax: [], tmin: [], prec: [], snow: [], gust: [] }));
    let ok = 0;
    let lastErr = null;
    for (let y = thisYear - 10; y <= thisYear - 1; y++) {
      const center = new Date(Date.UTC(y, mm - 1, Math.min(dd, 28)));
      const start = new Date(center.getTime() - 7 * 86400000);
      const end = new Date(center.getTime() + 7 * 86400000);
      const url = 'https://archive-api.open-meteo.com/v1/archive?'
        + `latitude=${listParam(points, (p) => p.lat.toFixed(4))}`
        + `&longitude=${listParam(points, (p) => p.lon.toFixed(4))}`
        + `&elevation=${listParam(points, (p) => Math.round(p.ele ?? 0))}`
        + `&start_date=${isoDate(start)}&end_date=${isoDate(end)}`
        + '&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum,wind_gusts_10m_max&timezone=auto';
      try {
        const data = await fetchJsonRetry(url, {}, 30000, 2);
        const arr = Array.isArray(data) ? data : [data];
        arr.forEach((d, i) => {
          const s = per[i];
          s.tmax.push(...d.daily.temperature_2m_max);
          s.tmin.push(...d.daily.temperature_2m_min);
          s.prec.push(...d.daily.precipitation_sum);
          s.snow.push(...d.daily.snowfall_sum);
          s.gust.push(...d.daily.wind_gusts_10m_max);
        });
        ok++;
      } catch (e) { lastErr = e; }
      await sleep(250);
    }
    if (ok < 3) throw lastErr || new Error(tm('Keine Klimadaten verfügbar'));
    const clean = (a) => a.filter((v) => typeof v === 'number' && Number.isFinite(v));
    const mean = (a) => { const c = clean(a); return c.length ? c.reduce((s, v) => s + v, 0) / c.length : null; };
    const share = (a, f) => { const c = clean(a); return c.length ? c.filter(f).length / c.length : null; };
    const pct = (a, q) => { const c = clean(a).sort((x, y) => x - y); return c.length ? c[Math.floor(q * (c.length - 1))] : null; };
    return {
      years: ok,
      points: per.map((s) => ({
        tmaxMean: mean(s.tmax), tminMean: mean(s.tmin),
        tmaxP90: pct(s.tmax, 0.9), tminP10: pct(s.tmin, 0.1),
        rainDays: share(s.prec, (v) => v >= 1),
        heavyRainDays: share(s.prec, (v) => v >= 10),
        snowDays: share(s.snow, (v) => v >= 1),
        gustMean: mean(s.gust), stormDays: share(s.gust, (v) => v >= 60),
      })),
    };
  });
}

// ---------------------------------------------------------------- Hütten, Gipfel, Wasser (Overpass)
const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

// Gletscher-Umrisse: Wege und Multipolygone zu geschlossenen Ringen zusammensetzen
const samePt = (a, b) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;
function assembleRings(parts) {
  const pool = parts.filter((p) => p.length >= 2).map((p) => p.slice());
  const rings = [];
  while (pool.length) {
    let ring = pool.shift();
    for (let guard = 0; guard < 2000 && !samePt(ring[0], ring[ring.length - 1]); guard++) {
      const end = ring[ring.length - 1];
      const k = pool.findIndex((w) => samePt(w[0], end) || samePt(w[w.length - 1], end));
      if (k < 0) break;
      const w = pool.splice(k, 1)[0];
      if (!samePt(w[0], end)) w.reverse();
      ring = ring.concat(w.slice(1));
    }
    if (ring.length >= 4) rings.push(ring);
  }
  return rings;
}
function glacierShape(el) {
  const geo = (g) => (g || []).filter((p) => p).map((p) => [p.lon, p.lat]);
  if (el.type === 'way') return { outer: assembleRings([geo(el.geometry)]), inner: [] };
  const members = el.members || [];
  return {
    outer: assembleRings(members.filter((m) => m.type === 'way' && m.role !== 'inner').map((m) => geo(m.geometry))),
    inner: assembleRings(members.filter((m) => m.type === 'way' && m.role === 'inner').map((m) => geo(m.geometry))),
  };
}

export async function pois({ bbox, line }) {
  // Nur für automatische Tests: feste Beispieldaten statt Online-Abfrage
  if (process.env.WP_FAKE_POIS) {
    const fake = JSON.parse(await readFile(process.env.WP_FAKE_POIS, 'utf8'));
    return Array.isArray(fake) ? { pois: fake, glaciers: [] } : fake;
  }
  const [s, w, n, e] = bbox.map((v) => v.toFixed(5));
  const lineStr = line.map(([lat, lon]) => `${lat.toFixed(5)},${lon.toFixed(5)}`).join(',');
  const query = `[out:json][timeout:90][bbox:${s},${w},${n},${e}];
(
  node["natural"="peak"];
  node["natural"="saddle"]["name"];
  nwr["tourism"~"^(alpine_hut|wilderness_hut)$"];
  nwr["amenity"="shelter"];
  node["amenity"="drinking_water"];
  node["natural"="spring"];
  nwr["amenity"~"^(restaurant|cafe|biergarten)$"];
  node["highway"="bus_stop"];
  node["railway"~"^(station|halt)$"];
  nwr["aerialway"="station"];
);
out center tags;
(
  way(around:60,${lineStr})["natural"="glacier"];
  relation(around:60,${lineStr})["natural"="glacier"];
);
out geom;`;
  return diskCache('pois2', query, 7 * 24 * 3600 * 1000, async () => {
    let lastErr;
    for (const url of OVERPASS) {
      try {
        const data = await fetchJson(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: `data=${encodeURIComponent(query)}`,
        }, 100000);
        const elements = data.elements || [];
        const glaciers = elements
          .filter((el) => el.tags?.natural === 'glacier' && (el.geometry || el.members))
          .map((el) => ({ id: `${el.type}/${el.id}`, name: el.tags.name || null, tags: el.tags, ...glacierShape(el) }))
          .filter((g) => g.outer.length);
        const list = elements.filter((el) => !(el.tags?.natural === 'glacier')).map((el) => ({
          id: `${el.type}/${el.id}`,
          lat: el.lat ?? el.center?.lat,
          lon: el.lon ?? el.center?.lon,
          tags: el.tags || {},
        })).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
        return { pois: list, glaciers };
      } catch (e) { lastErr = e; }
    }
    throw lastErr;
  });
}

// ---------------------------------------------------------------- Ortssuche (Nominatim)
const geoQueue = new Limiter(1);
export async function geocode({ q }) {
  return geoQueue.run(async () => {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&accept-language=${getLang()}`
      + '&viewbox=5.5,49.8,17.5,45.5&bounded=0'
      + `&q=${encodeURIComponent(q)}`;
    const data = await fetchJson(url, {}, 20000);
    await sleep(1000); // Nutzungsregel: höchstens eine Anfrage pro Sekunde
    return data.map((r) => ({
      name: r.display_name, lat: Number(r.lat), lon: Number(r.lon),
      type: r.type, category: r.category,
    }));
  });
}
