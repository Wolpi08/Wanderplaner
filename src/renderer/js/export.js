// Export für die Garmin (FIT-Kurs oder GPX) und Import von GPX-Dateien.
import { call } from './api.js';
import { esc, asciiName } from './util.js';
import { STEP } from './analysis.js';
import { $t } from './i18n.js';

const FIT_TYPE = { peak: 'summit', saddle: 'generic', hut: 'shelter', shelter: 'shelter', water: 'water', spring: 'water', food: 'food', lift: 'transport', bus: 'transport', train: 'transport' };
const GPX_SYM = { peak: 'Summit', saddle: 'Summit', hut: 'Lodge', shelter: 'Lodge', water: 'Drinking Water', spring: 'Drinking Water', food: 'Restaurant', lift: 'Ski Resort', bus: 'Ground Transportation', train: 'Ground Transportation', danger: 'Danger Area' };
const EXPORT_KINDS = new Set(['peak', 'saddle', 'hut', 'shelter', 'water', 'spring', 'food']);

// Bereich der Route für den Export: ganze Tour oder eine Etappe
export function fullRange(track) { return { i0: 0, i1: track.n - 1, t0: track.time[0] }; }
export function stageRange(st) { return { i0: st.i0, i1: st.i1, t0: st.start.getTime() }; }

// Punkte: höchstens alle ~40 m, Strecke und Zeit ab Beginn des Bereichs
function exportPoints(track, r) {
  const k = Math.max(1, Math.round(40 / STEP));
  const idx = [];
  for (let i = r.i0; i <= r.i1; i += k) idx.push(i);
  if (idx[idx.length - 1] !== r.i1) idx.push(r.i1);
  return idx.map((i) => ({
    lat: track.lat[i], lon: track.lon[i], ele: Math.round(track.ele[i] * 10) / 10,
    d: track.d[i] - track.d[r.i0], t: i === r.i0 ? 0 : Math.max(0, (track.time[i] - r.t0) / 1000),
  }));
}

export function coursePoints(track, pois, points, turnaround, r = fullRange(track), sections = []) {
  const inR = (i) => i >= r.i0 && i <= r.i1;
  const at = (i) => ({ lat: track.lat[i], lon: track.lon[i], d: track.d[i] - track.d[r.i0], t: Math.max(0, (track.time[i] - r.t0) / 1000) });
  const out = [];
  for (const p of pois || []) {
    if (!EXPORT_KINDS.has(p.kind) || p.index == null || !inR(p.index)) continue;
    out.push({ ...at(p.index), lat: p.lat, lon: p.lon, name: p.name, type: FIT_TYPE[p.kind] || 'generic', kind: p.kind });
  }
  // eigene benannte Zwischenpunkte: Punkt k liegt genau am Anfang von Teilstrecke k
  (points || []).forEach((p, k) => {
    if (!p.name || k === 0) return;
    let idx = track.n - 1;
    if (k < points.length - 1) {
      for (let i = 0; i < track.n; i++) if (track.leg[i] === k) { idx = Math.max(0, i - 1); break; }
    }
    if (!inR(idx)) return; // Punkt liegt in einer anderen Etappe
    const c = at(idx);
    if (out.some((o) => o.name === p.name && Math.abs(o.d - c.d) < 300)) return; // schon als Hütte/Gipfel drin
    out.push({ ...c, name: p.name, type: p.overnight ? 'shelter' : 'generic', kind: 'user' });
  });
  // Beginn von Gletscher- und Klettersteigabschnitten als Warnpunkt
  for (const s of sections) {
    if (!inR(s.i0) || !['glacier', 'ferrata'].includes(s.kind)) continue;
    out.push({ ...at(s.i0), name: s.kind === 'glacier' ? $t('Gletscher') : $t('Klettersteig{0}', s.grade ? ` ${s.grade}` : ''), type: 'danger', kind: 'danger' });
  }
  // höchster Punkt des Bereichs, falls dort kein Gipfel eingetragen ist
  let top = r.i0;
  for (let i = r.i0; i <= r.i1; i++) if (track.ele[i] > track.ele[top]) top = i;
  const topD = track.d[top] - track.d[r.i0];
  if (!out.some((c) => c.kind === 'peak' && Math.abs(c.d - topD) < 300)) {
    out.push({ ...at(top), name: turnaround ? $t('Top bis {0}', turnaround) : $t('Hoechster Pkt'), type: 'summit', kind: 'top' });
  }
  return out.sort((a, b) => a.d - b.d);
}

export function buildGpx(name, track, cps, desc, r = fullRange(track)) {
  const pts = exportPoints(track, r);
  const wpts = cps.map((c) => `  <wpt lat="${c.lat.toFixed(6)}" lon="${c.lon.toFixed(6)}"><name>${esc(c.name)}</name><sym>${GPX_SYM[c.kind] || 'Flag, Blue'}</sym></wpt>`).join('\n');
  const trkpts = pts.map((p) => `      <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"><ele>${p.ele.toFixed(1)}</ele></trkpt>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Wanderplaner" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>${esc(name)}</name>${desc ? `<desc>${esc(desc)}</desc>` : ''}</metadata>
${wpts}
  <trk>
    <name>${esc(name)}</name>
    <type>hiking</type>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>
`;
}

export async function buildFit(name, track, cps, r = fullRange(track), ascent = track.up, descent = track.down) {
  return call('export:fit', {
    name, startTime: r.t0, points: exportPoints(track, r),
    coursePoints: cps.map(({ lat, lon, d, t, name: n, type }) => ({ lat, lon, d, t, name: asciiName(n).replace(/_/g, ' '), type })),
    ascent, descent,
  });
}

// GPX lesen: Track- oder Routenpunkte (mehrere Segmente werden aneinandergehängt), mit Zeit falls vorhanden
export function parseGpx(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error($t('Die Datei ist keine gültige GPX-Datei.'));
  let nodes = [...doc.getElementsByTagName('trkpt')];
  if (!nodes.length) nodes = [...doc.getElementsByTagName('rtept')];
  if (nodes.length < 2) throw new Error($t('In der Datei wurde kein Track gefunden.'));
  const coords = nodes.map((n) => {
    const ele = n.getElementsByTagName('ele')[0];
    const time = n.getElementsByTagName('time')[0];
    const t = time ? Date.parse(time.textContent) : NaN;
    return [Number(n.getAttribute('lon')), Number(n.getAttribute('lat')), ele ? Number(ele.textContent) : null, Number.isFinite(t) ? t : null];
  }).filter((c) => Number.isFinite(c[0]) && Number.isFinite(c[1]));
  const nameEl = doc.querySelector('trk > name') || doc.querySelector('metadata > name') || doc.querySelector('rte > name');
  return { coords, name: nameEl?.textContent?.trim() || null };
}
