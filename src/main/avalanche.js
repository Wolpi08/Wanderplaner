// Lawinenlagebericht der europäischen Lawinenwarndienste (EAWS):
// Region der Route bestimmen und den passenden Bericht (CAAML) auf Deutsch laden.
import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fetchWithTimeout } from './util.js';
import { getLang } from './lang.js';

let cacheDir = null;
export function initAvalanche(dir) { cacheDir = dir; }

// Ungefähre Ausdehnung der Warnregionen (Länder/Bundesländer), um nur Nötiges zu laden
const REGIONS = {
  'DE-BY': [9.96, 47.26, 13.1, 47.83],
  'AT-02': [12.65, 46.37, 15.07, 47.14],
  'AT-03': [14.46, 47.42, 16.38, 48.17],
  'AT-04': [13.43, 47.46, 14.78, 48.03],
  'AT-05': [12.07, 46.94, 14.0, 47.83],
  'AT-06': [13.56, 46.64, 16.18, 47.83],
  'AT-07': [10.09, 46.65, 12.97, 47.75],
  'AT-08': [9.53, 46.84, 10.24, 47.6],
  'IT-32-BZ': [10.38, 46.21, 12.48, 47.1],
  'IT-32-TN': [10.45, 45.67, 11.97, 46.54],
  'CH': [5.95, 45.81, 10.5, 47.81],
  'SI': [13.37, 45.42, 16.08, 46.67],
};
const BASE = 'https://static.avalanche.report/eaws_bulletins';
const REGION_URL = (c) => `https://regions.avalanches.org/micro-regions/${c}_micro-regions.geojson.json`;

async function cachedJson(name, url, maxAgeMs) {
  const dir = join(cacheDir, 'lawine');
  const file = join(dir, name);
  try {
    const st = await stat(file);
    if (Date.now() - st.mtimeMs < maxAgeMs) return JSON.parse(await readFile(file, 'utf8'));
  } catch { /* nicht im Cache */ }
  const res = await fetchWithTimeout(url, {}, 40000);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  await mkdir(dir, { recursive: true });
  await writeFile(file, text);
  return JSON.parse(text);
}

function inRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function inGeometry(lon, lat, g) {
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  return polys.some((rings) => inRing(lon, lat, rings[0]) && !rings.slice(1).some((r) => inRing(lon, lat, r)));
}
function bboxOf(g) {
  let w = 180; let s = 90; let e = -180; let n = -90;
  const walk = (c) => {
    if (typeof c[0] === 'number') { w = Math.min(w, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1]); n = Math.max(n, c[1]); return; }
    c.forEach(walk);
  };
  walk(g.coordinates);
  return [w, s, e, n];
}

const regionCache = new Map();
async function regionFeatures(code) {
  if (!regionCache.has(code)) {
    regionCache.set(code, cachedJson(`regionen-${code}.json`, REGION_URL(code), 30 * 86400000).then((d) => (d?.features || []).map((f) => ({
      id: f.properties.id, start: f.properties.start_date || null, end: f.properties.end_date || null,
      geometry: f.geometry, bbox: bboxOf(f.geometry),
    }))).catch((e) => { regionCache.delete(code); throw e; }));
  }
  return regionCache.get(code);
}

const bulletinCache = new Map();
async function bulletinFile(code, date) {
  const key = `${code}|${date}|${getLang()}`;
  const hit = bulletinCache.get(key);
  if (hit && Date.now() - hit.t < 20 * 60000) return hit.v;
  let v = null;
  for (const suffix of getLang() === 'en' ? ['.en.json', '.json'] : ['.de.json', '.json']) {
    const res = await fetchWithTimeout(`${BASE}/${date}/${date}-${code}${suffix}`, {}, 40000);
    if (res.status === 404) continue;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    v = await res.json();
    break;
  }
  bulletinCache.set(key, { t: Date.now(), v });
  return v;
}

const LEVEL = { low: 1, moderate: 2, considerable: 3, high: 4, very_high: 5 };
const bound = (b) => (b == null ? null : b === 'treeline' ? 'treeline' : Number(b));

function normalize(b, wantedIds) {
  const text = (o) => (typeof o === 'string' ? o : o?.comment || o?.highlights || null);
  return {
    id: b.bulletinID,
    lang: b.lang,
    regions: (b.regions || []).filter((r) => wantedIds.has(r.regionID)).map((r) => ({ id: r.regionID, name: r.name })),
    provider: b.source?.provider?.name || null,
    website: b.source?.provider?.website || null,
    published: b.publicationTime,
    validFrom: b.validTime?.startTime, validTo: b.validTime?.endTime,
    danger: (b.dangerRatings || []).map((d) => ({
      level: LEVEL[d.mainValue] || 0, value: d.mainValue,
      lower: bound(d.elevation?.lowerBound), upper: bound(d.elevation?.upperBound),
      period: d.validTimePeriod || 'all_day',
    })),
    problems: (b.avalancheProblems || []).map((p) => ({
      type: p.problemType, aspects: p.aspects || [],
      lower: bound(p.elevation?.lowerBound), upper: bound(p.elevation?.upperBound),
      period: p.validTimePeriod || 'all_day', size: p.avalancheSize || null, frequency: p.frequency || null,
      comment: p.comment || null,
    })),
    highlights: b.highlights || null,
    activity: text(b.avalancheActivity),
    activityTitle: b.avalancheActivity?.highlights || null,
    snowpack: text(b.snowpackStructure),
    travel: text(b.travelAdvisory),
    tendency: (b.tendency || []).map((t) => t.highlights || t.comment).filter(Boolean).join(' '),
  };
}

function isoDay(d) { return d.toISOString().slice(0, 10); }

// line: [[lat, lon], ...], date: 'YYYY-MM-DD' (Tag der Tour)
export async function avalancheReport({ line, date }) {
  const lons = line.map((p) => p[1]);
  const lats = line.map((p) => p[0]);
  const box = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
  const codes = Object.entries(REGIONS)
    .filter(([, b]) => !(b[0] > box[2] || b[2] < box[0] || b[1] > box[3] || b[3] < box[1]))
    .map(([c]) => c);
  if (!codes.length) return { status: 'outside' };

  // Welche Mikroregionen berührt die Route?
  const hits = new Map(); // regionId -> Anzahl Punkte
  for (const code of codes) {
    let feats;
    try { feats = await regionFeatures(code); } catch { continue; }
    const valid = feats.filter((f) => (!f.start || f.start <= date) && (!f.end || f.end > date));
    for (const [lat, lon] of line) {
      for (const f of valid) {
        const [w, s, e, n] = f.bbox;
        if (lon < w || lon > e || lat < s || lat > n) continue;
        if (inGeometry(lon, lat, f.geometry)) { hits.set(f.id, (hits.get(f.id) || 0) + 1); break; }
      }
    }
  }
  if (!hits.size) return { status: 'outside' };
  const ids = new Set(hits.keys());
  const countries = [...new Set([...ids].map((id) => codes.find((c) => id.startsWith(`${c}-`) || id === c)).filter(Boolean))];

  // Bericht für den Tourentag; gibt es (noch) keinen, den von heute nehmen
  const today = isoDay(new Date());
  const tries = date > today ? [date, today] : [date];
  for (const d of tries) {
    const found = [];
    for (const c of countries) {
      const file = await bulletinFile(c, d);
      for (const b of file?.bulletins || []) {
        if ((b.regions || []).some((r) => ids.has(r.regionID))) found.push(normalize(b, ids));
      }
    }
    if (found.length) return { status: d === date ? 'ok' : 'current', date: d, requested: date, bulletins: found, regionIds: [...ids] };
  }
  return { status: 'none', requested: date, regionIds: [...ids] };
}
