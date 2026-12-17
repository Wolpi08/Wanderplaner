// Etappenplanung: Übernachtungspunkte teilen die Tour in Tage. Jeder Tag hat ein eigenes Datum
// und eine eigene Startzeit; daraus ergeben sich die Uhrzeiten an jedem Punkt der Route.
import { addDays, startDateTime } from './util.js';
import { climb } from './analysis.js';
import { $t } from './i18n.js';

export const STAYS = {
  huette: { label: $t('Hütte (bewirtschaftet)'), icon: '🏠' },
  winterraum: { label: $t('Winterraum / Selbstversorgerhütte'), icon: '🏚️' },
  biwak: { label: $t('Biwak / Zelt'), icon: '⛺' },
};

// Etappe jeder Teilstrecke (leg j beginnt an Punkt j)
export function legStages(tour) {
  const out = [];
  let s = 0;
  for (let j = 0; j < tour.legs.length; j++) {
    if (j > 0 && tour.points[j]?.overnight) s++;
    out.push(s);
  }
  return out;
}

export function stageStartTime(tour, s) {
  return s === 0 ? tour.startTime : (tour.stageTimes?.[s] || tour.startTime);
}

// Ergänzt track.time (Uhrzeit in ms je Punkt) und track.stage; liefert die Etappenliste
export function applySchedule(track, tour) {
  const ls = legStages(tour);
  const n = track.n;
  track.stage = new Int16Array(n);
  track.time = new Float64Array(n);
  const stages = [];
  let cur = -1; let base = 0; let startMs = 0;
  for (let i = 0; i < n; i++) {
    const s = ls[track.leg[i]] ?? 0;
    if (s !== cur) {
      const i0 = i === 0 ? 0 : i - 1; // Übergangspunkt = Ende des Vortags und Start des neuen Tags
      cur = s;
      base = track.clock[i0];
      const date = addDays(tour.date, s);
      const st = stageStartTime(tour, s);
      startMs = startDateTime(date, st).getTime();
      if (stages.length) stages[stages.length - 1].i1 = i0;
      stages.push({ index: s, i0, date, startTime: st, start: new Date(startMs) });
    }
    track.stage[i] = s;
    track.time[i] =startMs + (track.clock[i] - base) * 3600000;
  }
  stages[stages.length - 1].i1 = n - 1;
  // Übergangspunkt gehört zur Ankunft des Vortags
  for (let k = 1; k < stages.length; k++) {
    const i0 = stages[k].i0;
    track.stage[i0] = k - 1;
    track.time[i0] = stages[k - 1].start.getTime() + (track.clock[i0] - track.clock[stages[k - 1].i0]) * 3600000;
  }

  // Übernachtungspunkte in Reihenfolge
  const nights = tour.points.map((p, i) => ({ p, i })).filter(({ p, i }) => i > 0 && i < tour.points.length - 1 && p.overnight);
  stages.forEach((st, k) => {
    const { i0, i1 } = st;
    const ele = track.ele.slice(i0, i1 + 1);
    const { up, down } = climb(ele, 3);
    let maxIdx = i0;
    for (let i = i0; i <= i1; i++) if (track.ele[i] > track.ele[maxIdx]) maxIdx = i;
    const night = nights[k];
    Object.assign(st, {
      dist: track.d[i1] - track.d[i0], up, down,
      walkHours: track.walk[i1] - track.walk[i0], totalHours: track.clock[i1] - track.clock[i0],
      maxIdx, maxEle: track.ele[maxIdx],
      end: new Date(track.time[i1]),
      endName: night ? (night.p.name || $t('Übernachtung {0}', k + 1)) : (tour.points[tour.points.length - 1]?.name || $t('Ziel')),
      stay: night ? (night.p.stay || 'huette') : (tour.overnight ? 'huette' : null),
      startName: k === 0 ? (tour.points[0]?.name || $t('Start')) : (nights[k - 1]?.p.name || $t('Übernachtung {0}', k)),
    });
  });
  return stages;
}

// Sonnenstand je Etappe: Puffer bis Sonnenuntergang, spätester Start, Umkehrzeit
export function stageSun(track, st) {
  if (!window.SunCalc) return null;
  const times = SunCalc.getTimes(new Date(`${st.date}T12:00:00`), track.lat[st.i0], track.lon[st.i0]);
  if (Number.isNaN(times.sunset?.getTime())) return null;
  const margin = 30 * 60000;
  const total = st.totalHours * 3600000;
  const toTop = (track.clock[st.maxIdx] - track.clock[st.i0]) * 3600000;
  return {
    sunrise: times.sunrise, sunset: times.sunset, end: st.end,
    bufferMin: (times.sunset - st.end) / 60000,
    latestStart: new Date(times.sunset.getTime() - margin - total),
    turnaround: new Date(times.sunset.getTime() - margin - (total - toTop)),
    topTime: new Date(st.start.getTime() + toTop),
    startBeforeSunrise: st.start < times.sunrise,
  };
}

// Übernachtungsarten der Tour (für Packliste und Proviant)
export function stays(stages) {
  return stages.map((s) => s.stay).filter(Boolean);
}
