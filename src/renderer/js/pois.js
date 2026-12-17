// Gipfel, Hütten, Wasserstellen usw. entlang der Route (Daten: OpenStreetMap).
import { call } from './api.js';
import { nearestIndex, simplifiedLine } from './analysis.js';
import { h, fmtInt, fmtKm, fmtTime, esc } from './util.js';
import { $t } from './i18n.js';

const MAX_DIST = { peak: 120, saddle: 60, hut: 150, shelter: 80, water: 60, spring: 60, food: 80, bus: 500, train: 700, lift: 400 };

function classify(t) {
  if (t.natural === 'peak') return 'peak';
  if (t.natural === 'saddle') return 'saddle';
  if (t.tourism === 'alpine_hut' || t.tourism === 'wilderness_hut') return 'hut';
  if (t.amenity === 'shelter') return 'shelter';
  if (t.amenity === 'drinking_water') return 'water';
  if (t.natural === 'spring') return 'spring';
  if (['restaurant', 'cafe', 'biergarten'].includes(t.amenity)) return 'food';
  if (t.highway === 'bus_stop') return 'bus';
  if (t.railway === 'station' || t.railway === 'halt') return 'train';
  if (t.aerialway === 'station') return 'lift';
  if (t.natural === 'glacier') return 'glacier';
  return null;
}

export const KIND_NAME = {
  peak: $t('Gipfel'), saddle: $t('Sattel/Joch'), hut: $t('Hütte'), shelter: $t('Unterstand'), water: $t('Trinkwasser'), spring: $t('Quelle'),
  food: $t('Einkehr'), bus: $t('Bushaltestelle'), train: $t('Bahnhof'), lift: $t('Seilbahn'), glacier: $t('Gletscher'),
};

export async function loadPois(track) {
  const pad = 0.005;
  const [s, w, n, e] = track.bbox;
  const res = await call('pois:query', { bbox: [s - pad, w - pad, n + pad, e + pad], line: simplifiedLine(track, 150) });
  const raw = Array.isArray(res) ? res : res.pois || [];
  const glaciers = Array.isArray(res) ? [] : res.glaciers || [];
  const out = [];
  for (const p of raw) {
    const kind = classify(p.tags);
    if (!kind || kind === 'glacier') continue;
    const near = nearestIndex(track, p.lat, p.lon);
    if (near.dist > (MAX_DIST[kind] ?? 100)) continue;
    const name = p.tags.name || (kind === 'water' ? $t('Trinkwasser') : kind === 'spring' ? $t('Quelle') : KIND_NAME[kind]);
    out.push({ ...p, kind, name, index: near.index, off: near.dist, ele: Number(p.tags.ele) || null });
  }
  out.sort((a, b) => a.index - b.index || a.off - b.off);
  const dedup = [];
  for (const p of out) {
    if (dedup.some((q) => q.kind === p.kind && q.name === p.name && Math.abs(q.index - p.index) < 15)) continue;
    dedup.push(p);
  }
  return { list: dedup, glaciers };
}

// Längster Abschnitt ohne sichere Wasserstelle (Hütte, Einkehr, Trinkwasserbrunnen) in Stunden
export function waterGap(track, pois, extra = []) {
  const idx = [0, ...extra, ...pois.filter((p) => ['hut', 'water', 'food'].includes(p.kind)).map((p) => p.index), track.n - 1].sort((a, b) => a - b);
  let best = { hours: 0, from: 0, to: track.n - 1 };
  for (let k = 1; k < idx.length; k++) {
    const hrs = track.clock[idx[k]] - track.clock[idx[k - 1]];
    if (hrs > best.hours) best = { hours: hrs, from: idx[k - 1], to: idx[k] };
  }
  return best;
}

export function poiPopup(p, track, onStay) {
  const t = p.tags;
  const time = track?.time && p.index != null ? new Date(track.time[p.index]) : null;
  const rows = [];
  if (t.ele) rows.push([$t('Höhe'), `${fmtInt(Number(t.ele))} m`]);
  if (p.index != null) rows.push([$t('Auf der Route'), $t('bei {0}', fmtKm(track.d[p.index])) + `${time ? $t(', ca. {0} Uhr', fmtTime(time)) : ''}`]);
  if (t.opening_hours) rows.push([$t('Geöffnet'), t.opening_hours]);
  if (t.seasonal) rows.push([$t('Saison'), t.seasonal]);
  if (t.beds || t.capacity) rows.push([$t('Schlafplätze'), t.beds || t.capacity]);
  if (t.operator) rows.push([$t('Betreiber'), t.operator]);
  if (t.phone || t['contact:phone']) rows.push([$t('Telefon'), t.phone || t['contact:phone']]);
  if (p.kind === 'spring') rows.push([$t('Hinweis'), $t('Quellwasser ist nicht garantiert trinkbar.')]);
  if (p.kind === 'water' && t.seasonal === 'yes') rows.push([$t('Hinweis'), $t('Nur saisonal in Betrieb.')]);
  let web = t.website || t['contact:website'] || t.url;
  if (web && !/^https?:\/\//.test(web)) web = `https://${web}`;
  return h('div.poi-pop',
    h('div.poi-kind', KIND_NAME[p.kind] || ''),
    h('h4', p.name),
    h('table', rows.map(([k, v]) => h('tr', h('td.muted', k), h('td', v)))),
    web ? h('a', { href: web, target: '_blank', html: `${esc(web.replace(/^https?:\/\//, '').slice(0, 40))} ↗` }) : null,
    onStay && ['hut', 'shelter'].includes(p.kind)
      ? h('div.row', h('button.btn.small.primary', { onclick: () => onStay(p) }, $t('🛏️ Hier übernachten (Etappenende)'))) : null,
    h('div.muted.small', $t('Angaben aus OpenStreetMap – vor der Tour prüfen.')));
}

// ------------------------------------------------------------------ Notausstiege
// Wo kann man die Tour abbrechen? Haltestellen, Bergbahnen, Hütten und Stellen mit Straßenanschluss.
const ROAD = new Set(['residential', 'unclassified', 'tertiary', 'secondary', 'primary', 'living_street', 'service']);
const BAIL_ICON = { bus: '🚌', train: '🚆', lift: '🚡', hut: '🏠', shelter: '🛖', road: '🚗' };
const BAIL_TEXT = {
  bus: $t('Bushaltestelle'), train: $t('Bahnhof'), lift: $t('Bergbahn (Betriebszeiten prüfen)'), hut: $t('Hütte (Hilfe, Telefon, Unterkunft)'),
  shelter: $t('Unterstand (Schutz bei Unwetter)'), road: $t('befahrbare Straße (Abholung möglich)'),
};

export function bailouts(track, pois) {
  const out = [];
  for (const p of pois || []) {
    if (!['bus', 'train', 'lift', 'hut', 'shelter'].includes(p.kind) || p.index == null) continue;
    out.push({ i: p.index, kind: p.kind, name: p.name, off: p.off });
  }
  // Straßenanschluss: Beginn jedes Abschnitts auf einer befahrbaren Straße
  let onRoad = false;
  for (let i = 0; i < track.n; i++) {
    const r = ROAD.has(track.hw?.[i]);
    if (r && !onRoad) out.push({ i, kind: 'road', name: track.wn?.[i] || $t('Straße'), off: 0 });
    onRoad = r;
  }
  out.sort((a, b) => a.i - b.i);
  // je Art höchstens ein Eintrag pro 500 m Weg
  const keep = [];
  for (const b of out) {
    if (track.d[b.i] < 300 || track.dist - track.d[b.i] < 300) continue; // Start und Ziel selbst
    if (keep.some((k) => k.kind === b.kind && Math.abs(track.d[k.i] - track.d[b.i]) < 500)) continue;
    keep.push({ ...b, icon: BAIL_ICON[b.kind], what: BAIL_TEXT[b.kind] });
  }
  // längster Abschnitt ohne Ausstieg (in Gehzeit)
  const idx = [0, ...keep.map((b) => b.i), track.n - 1].sort((a, b) => a - b);
  let gap = { hours: 0, from: 0, to: 0 };
  for (let k = 1; k < idx.length; k++) {
    const hrs = track.clock[idx[k]] - track.clock[idx[k - 1]];
    if (hrs > gap.hours) gap = { hours: hrs, from: idx[k - 1], to: idx[k] };
  }
  return { list: keep, gap };
}
