// Auswertung der Route: gleichmäßige Punkte, Höhen, Auf-/Abstieg, Gehzeit nach DIN 33466.
import { haversine } from './util.js';
import { sampleElevations } from './dem.js';

export const STEP = 20; // Abstand der Auswertungspunkte in Metern

// Fügt alle Teilstrecken zu einer Linie zusammen und merkt sich pro Punkt Schwierigkeit usw.
function concatLegs(legs) {
  const out = []; // {lon, lat, ele, sac, fer, line, leg}
  legs.forEach((leg, li) => {
    if (!leg?.coords?.length) return;
    const attr = new Array(leg.coords.length);
    for (const s of leg.segs || []) {
      for (let i = Math.max(0, s.i0); i <= Math.min(leg.coords.length - 1, s.i1); i++) {
        if (i > s.i0 || attr[i] === undefined) attr[i] = s;
      }
    }
    leg.coords.forEach((c, i) => {
      if (i === 0 && out.length) {
        const p = out[out.length - 1];
        if (Math.abs(p.lon - c[0]) < 1e-7 && Math.abs(p.lat - c[1]) < 1e-7) return;
      }
      const a = attr[i] || {};
      out.push({
        lon: c[0], lat: c[1], ele: Number.isFinite(c[2]) ? c[2] : null,
        sac: a.sac || 0, fer: !!a.ferrata, line: leg.mode === 'line' || !!leg.fallback, leg: li,
      });
    });
  });
  return out;
}

function resample(verts) {
  const P = { lon: [], lat: [], src: [], d: [], sac: [], fer: [], line: [], leg: [] };
  if (verts.length === 0) return P;
  const push = (lon, lat, ele, d, v) => {
    P.lon.push(lon); P.lat.push(lat); P.src.push(ele); P.d.push(d);
    P.sac.push(v.sac); P.fer.push(v.fer); P.line.push(v.line); P.leg.push(v.leg);
  };
  push(verts[0].lon, verts[0].lat, verts[0].ele, 0, verts[0]);
  let dist = 0;
  let next = STEP;
  for (let i = 1; i < verts.length; i++) {
    const a = verts[i - 1];
    const b = verts[i];
    const seg = haversine(a.lat, a.lon, b.lat, b.lon);
    if (seg <= 0) continue;
    while (next < dist + seg) {
      const t = (next - dist) / seg;
      const ele = a.ele != null && b.ele != null ? a.ele + (b.ele - a.ele) * t : (a.ele ?? b.ele);
      push(a.lon + (b.lon - a.lon) * t, a.lat + (b.lat - a.lat) * t, ele, next, b);
      next += STEP;
    }
    dist += seg;
  }
  const last = verts[verts.length - 1];
  if (dist - P.d[P.d.length - 1] > 1) push(last.lon, last.lat, last.ele, dist, last);
  return P;
}

function smooth(arr, radius) {
  const out = new Array(arr.length);
  for (let i = 0; i < arr.length; i++) {
    let s = 0; let w = 0;
    for (let k = -radius; k <= radius; k++) {
      const j = i + k;
      if (j < 0 || j >= arr.length) continue;
      const wk = radius + 1 - Math.abs(k);
      s += arr[j] * wk; w += wk;
    }
    out[i] = s / w;
  }
  return out;
}

// Auf-/Abstieg mit Schwelle, damit kleine Messschwankungen nicht mitgezählt werden
export function climb(ele, threshold = 3) {
  let up = 0; let down = 0; let ref = ele[0];
  for (const v of ele) {
    if (v - ref >= threshold) { up += v - ref; ref = v; } else if (ref - v >= threshold) { down += ref - v; ref = v; }
  }
  return { up, down };
}

// Gehzeit nach DIN 33466 / Alpenverein: 4 km/h waagrecht, 300 Hm/h bergauf, 500 Hm/h bergab;
// größerer Wert + halber kleinerer Wert. tempo: 1 = Normtempo, 1.2 = 20 % schneller.
export function dinHours(distM, upM, downM, tempo = 1) {
  const th = distM / 1000 / 4;
  const tv = upM / 300 + downM / 500;
  return (Math.max(th, tv) + Math.min(th, tv) / 2) / tempo;
}

export async function analyse(legs, { tempo = 1, pausePerHour = 10 } = {}) {
  const verts = concatLegs(legs);
  if (verts.length < 2) return null;
  const P = resample(verts);
  const n = P.d.length;

  // Höhen aus dem Geländemodell; wo keins vorhanden ist, Höhen aus dem Routing
  let dem = [];
  try { dem = await sampleElevations(P.lon.map((lon, i) => [lon, P.lat[i]])); } catch { dem = []; }
  let raw = P.src.map((s, i) => (dem[i] != null ? dem[i] : s));
  // Lücken auffüllen
  let lastKnown = raw.find((v) => v != null) ?? 0;
  raw = raw.map((v) => { if (v == null) return lastKnown; lastKnown = v; return v; });
  const ele = smooth(raw, 3);

  const { up, down } = climb(ele, 3);
  const walk = new Array(n).fill(0);
  for (let i = 1; i < n; i++) {
    const dh = ele[i] - ele[i - 1];
    walk[i] = walk[i - 1] + dinHours(P.d[i] - P.d[i - 1], Math.max(dh, 0), Math.max(-dh, 0), tempo);
  }
  const pauseFactor = 1 + (pausePerHour || 0) / 60;
  const clock = walk.map((w) => w * pauseFactor);

  let maxIdx = 0; let minIdx = 0;
  ele.forEach((v, i) => { if (v > ele[maxIdx]) maxIdx = i; if (v < ele[minIdx]) minIdx = i; });

  const sacDist = new Array(7).fill(0);
  let ferrataDist = 0; let lineDist = 0; let sacMax = 0;
  for (let i = 1; i < n; i++) {
    const dd = P.d[i] - P.d[i - 1];
    sacDist[P.sac[i]] += dd;
    if (P.fer[i]) ferrataDist += dd;
    if (P.line[i]) lineDist += dd;
    if (P.sac[i] > sacMax) sacMax = P.sac[i];
  }

  // steilste 100-m-Abschnitte (für Hinweise)
  let steepest = 0;
  const w = Math.max(1, Math.round(100 / STEP));
  for (let i = w; i < n; i++) {
    const g = Math.abs(ele[i] - ele[i - w]) / (P.d[i] - P.d[i - w] || 1);
    if (g > steepest) steepest = g;
  }

  const bbox = [Math.min(...P.lat), Math.min(...P.lon), Math.max(...P.lat), Math.max(...P.lon)];
  return {
    n, lon: P.lon, lat: P.lat, d: P.d, ele, sac: P.sac, fer: P.fer, line: P.line, leg: P.leg,
    walk, clock,
    dist: P.d[n - 1], up, down,
    walkHours: walk[n - 1], totalHours: clock[n - 1], pauseFactor,
    maxIdx, minIdx, maxEle: ele[maxIdx], minEle: ele[minIdx],
    sacDist, sacMax, ferrataDist, lineDist, steepest, bbox,
    demOk: dem.some((v) => v != null),
  };
}

// Nächster Auswertungspunkt zu einer Koordinate (für Hütten, Gipfel usw. entlang der Route)
export function nearestIndex(track, lat, lon) {
  let best = -1; let bestD = Infinity;
  for (let i = 0; i < track.n; i++) {
    const dLat = (track.lat[i] - lat) * 111320;
    const dLon = (track.lon[i] - lon) * 111320 * Math.cos((lat * Math.PI) / 180);
    const d2 = dLat * dLat + dLon * dLon;
    if (d2 < bestD) { bestD = d2; best = i; }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

export function gradeAt(track, i, span = 50) {
  const k = Math.max(1, Math.round(span / STEP));
  const a = Math.max(0, i - k);
  const b = Math.min(track.n - 1, i + k);
  const dd = track.d[b] - track.d[a];
  return dd > 0 ? ((track.ele[b] - track.ele[a]) / dd) * 100 : 0;
}

// Vereinfachte Linie (für Abfragen): ca. alle `every` Meter ein Punkt
export function simplifiedLine(track, every = 200) {
  const out = [];
  const k = Math.max(1, Math.round(every / STEP));
  for (let i = 0; i < track.n; i += k) out.push([track.lat[i], track.lon[i]]);
  out.push([track.lat[track.n - 1], track.lon[track.n - 1]]);
  return out;
}
