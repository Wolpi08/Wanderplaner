// Export für die Garmin (FIT-Kurs oder GPX) und Import von GPX-Dateien.
import { call } from './api.js';
import { esc, asciiName } from './util.js';
import { STEP } from './analysis.js';

const FIT_TYPE = { peak: 'summit', saddle: 'generic', hut: 'shelter', shelter: 'shelter', water: 'water', spring: 'water', food: 'food', lift: 'transport', bus: 'transport', train: 'transport' };
const GPX_SYM = { peak: 'Summit', saddle: 'Summit', hut: 'Lodge', shelter: 'Lodge', water: 'Drinking Water', spring: 'Drinking Water', food: 'Restaurant', lift: 'Ski Resort', bus: 'Ground Transportation', train: 'Ground Transportation' };
const EXPORT_KINDS = new Set(['peak', 'saddle', 'hut', 'shelter', 'water', 'spring', 'food']);

// Punkte für den Export: höchstens alle ~40 m ein Punkt, Höhen geglättet
function exportPoints(track) {
  const k = Math.max(1, Math.round(40 / STEP));
  const pts = [];
  for (let i = 0; i < track.n; i += k) pts.push(i);
  if (pts[pts.length - 1] !== track.n - 1) pts.push(track.n - 1);
  return pts.map((i) => ({ lat: track.lat[i], lon: track.lon[i], ele: Math.round(track.ele[i] * 10) / 10, d: track.d[i], t: track.clock[i] * 3600 }));
}

export function coursePoints(track, pois, points, turnaround) {
  const out = [];
  for (const p of pois || []) {
    if (!EXPORT_KINDS.has(p.kind) || p.index == null) continue;
    out.push({ lat: p.lat, lon: p.lon, d: track.d[p.index], t: track.clock[p.index] * 3600, name: p.name, type: FIT_TYPE[p.kind] || 'generic', kind: p.kind });
  }
  // eigene benannte Zwischenpunkte
  (points || []).forEach((p, i) => {
    if (!p.name || i === 0) return;
    let best = 0; let bd = Infinity;
    for (let j = 0; j < track.n; j++) {
      const dd = (track.lat[j] - p.lat) ** 2 + (track.lon[j] - p.lon) ** 2;
      if (dd < bd) { bd = dd; best = j; }
    }
    out.push({ lat: track.lat[best], lon: track.lon[best], d: track.d[best], t: track.clock[best] * 3600, name: p.name, type: 'generic', kind: 'user' });
  });
  // höchster Punkt, falls dort kein Gipfel eingetragen ist
  if (!out.some((c) => c.kind === 'peak' && Math.abs(c.d - track.d[track.maxIdx]) < 300)) {
    const i = track.maxIdx;
    out.push({ lat: track.lat[i], lon: track.lon[i], d: track.d[i], t: track.clock[i] * 3600, name: turnaround ? `Top bis ${turnaround}` : 'Hoechster Pkt', type: 'summit', kind: 'top' });
  }
  return out.sort((a, b) => a.d - b.d);
}

export function buildGpx(name, track, cps, desc) {
  const pts = exportPoints(track);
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

export async function buildFit(name, track, cps, startDate) {
  const data = await call('export:fit', {
    name, startTime: startDate.getTime(), points: exportPoints(track),
    coursePoints: cps.map(({ lat, lon, d, t, name: n, type }) => ({ lat, lon, d, t, name: asciiName(n).replace(/_/g, ' '), type })),
    ascent: track.up, descent: track.down,
  });
  return data;
}

// GPX lesen: Track- oder Routenpunkte (mehrere Segmente werden aneinandergehängt)
export function parseGpx(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Die Datei ist keine gültige GPX-Datei.');
  let nodes = [...doc.getElementsByTagName('trkpt')];
  if (!nodes.length) nodes = [...doc.getElementsByTagName('rtept')];
  if (nodes.length < 2) throw new Error('In der Datei wurde kein Track gefunden.');
  const coords = nodes.map((n) => {
    const ele = n.getElementsByTagName('ele')[0];
    return [Number(n.getAttribute('lon')), Number(n.getAttribute('lat')), ele ? Number(ele.textContent) : null];
  }).filter((c) => Number.isFinite(c[0]) && Number.isFinite(c[1]));
  const nameEl = doc.querySelector('trk > name') || doc.querySelector('metadata > name') || doc.querySelector('rte > name');
  return { coords, name: nameEl?.textContent?.trim() || null };
}
