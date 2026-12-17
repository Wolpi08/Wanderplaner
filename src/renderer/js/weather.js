// Wetter entlang der Route zur passenden Uhrzeit, Klimawerte für fernere Termine, "Bester Tag".
import { call } from './api.js';
import { h, put, fmtInt, fmt1, fmtTime, fmtDate, hourKey, daysBetween, localIsoDate, addDays } from './util.js';
import { $t, LOCALE } from './i18n.js';

const WMO = {
  0: [$t('Klar'), '☀️'], 1: [$t('Überwiegend klar'), '🌤️'], 2: [$t('Teils bewölkt'), '⛅'], 3: [$t('Bedeckt'), '☁️'],
  45: [$t('Nebel'), '🌫️'], 48: [$t('Nebel mit Reif'), '🌫️'],
  51: [$t('Leichter Niesel'), '🌦️'], 53: [$t('Niesel'), '🌦️'], 55: [$t('Starker Niesel'), '🌧️'],
  56: [$t('Gefrierender Niesel'), '🌧️'], 57: [$t('Gefrierender Niesel'), '🌧️'],
  61: [$t('Leichter Regen'), '🌦️'], 63: [$t('Regen'), '🌧️'], 65: [$t('Starker Regen'), '🌧️'],
  66: [$t('Gefrierender Regen'), '🌧️'], 67: [$t('Gefrierender Regen'), '🌧️'],
  71: [$t('Leichter Schneefall'), '🌨️'], 73: [$t('Schneefall'), '🌨️'], 75: [$t('Starker Schneefall'), '❄️'], 77: [$t('Schneegriesel'), '🌨️'],
  80: [$t('Regenschauer'), '🌦️'], 81: [$t('Regenschauer'), '🌧️'], 82: [$t('Heftige Schauer'), '🌧️'],
  85: [$t('Schneeschauer'), '🌨️'], 86: [$t('Starke Schneeschauer'), '❄️'],
  95: [$t('Gewitter'), '⛈️'], 96: [$t('Gewitter mit Hagel'), '⛈️'], 99: [$t('Schweres Gewitter mit Hagel'), '⛈️'],
};
export const wmoText = (c) => WMO[c]?.[0] ?? '–';
export const wmoIcon = (c) => WMO[c]?.[1] ?? '❔';

// Punkte, für die das Wetter abgefragt wird: je Etappe Start, höchster Punkt und Ankunft
export function weatherPoints(track, stages, pois) {
  const peakName = (idx) => {
    const peak = (pois || []).filter((p) => p.kind === 'peak' && p.index != null)
      .sort((a, b) => Math.abs(a.index - idx) - Math.abs(b.index - idx))[0];
    return peak && Math.abs(track.d[peak.index] - track.d[idx]) < 400 ? peak.name : $t('Höchster Punkt');
  };
  const multi = stages.length > 1;
  const pts = [];
  stages.forEach((st, k) => {
    const pre = multi ? $t('Tag {0} · ', k + 1) : '';
    const win = { stage: k, from: st.start, to: st.end };
    if (k === 0 || stages.length <= 4) pts.push({ ...win, key: 'start', label: pre + (k === 0 ? $t('Start') : $t('Start {0}', st.startName)), i: st.i0, time: st.start });
    if (st.maxIdx > st.i0 + 5 && st.maxIdx < st.i1 - 5) pts.push({ ...win, key: 'top', label: pre + peakName(st.maxIdx), i: st.maxIdx, time: new Date(track.time[st.maxIdx]) });
    pts.push({ ...win, key: 'end', label: pre + (st.stay ? $t('Ankunft {0}', st.endName) : $t('Ziel')), place: st.endName, i: st.i1, time: st.end, stay: st.stay,
      nightTo: stages[k + 1]?.start || (st.stay ? new Date(st.end.getTime() + 14 * 3600000) : null) });
  });
  return pts.map((p) => ({ ...p, lat: track.lat[p.i], lon: track.lon[p.i], ele: track.ele[p.i] }));
}

function thunderLevel(code, cape, prob) {
  if (code >= 95) return 2;
  if (cape >= 800 && prob >= 30) return 2;
  if (cape >= 400 && prob >= 20) return 1;
  return 0;
}

export async function loadWeather(stages, pts) {
  const today = localIsoDate();
  const firstDate = stages[0].date;
  const lastTime = pts.reduce((m, p) => Math.max(m, (p.nightTo || p.time).getTime()), 0);
  const endDate = localIsoDate(new Date(lastTime));
  const daysAhead = daysBetween(today, firstDate);
  const nightsWanted = pts.filter((p) => p.key === 'end' && p.stay);
  if (daysBetween(today, endDate) > 15) {
    const top = pts.reduce((a, b) => (b.ele > a.ele ? b : a), pts[0]);
    const clim = await call('weather:climate', { points: [pts[0], top].map(({ lat, lon, ele }) => ({ lat, lon, ele })), date: firstDate });
    const nights = nightsWanted.map((p) => ({ label: p.place || p.label, ele: p.ele, minTemp: clim.points[1]?.tminMean ?? null, typical: true }));
    return { mode: 'climate', daysAhead, climate: clim, labels: [pts[0].label, top.label], eles: [pts[0].ele, top.ele], nights };
  }
  if (daysAhead < -85) return { mode: 'none', daysAhead };

  const res = await call('weather:forecast', {
    points: pts.map(({ lat, lon, ele }) => ({ lat, lon, ele })),
    date: firstDate < today && daysAhead >= -85 ? firstDate : firstDate,
    endDate: endDate > firstDate ? endDate : firstDate,
  });
  const agg = { minFeels: Infinity, minTemp: Infinity, maxTemp: -Infinity, maxPrecProb: 0, precSum: 0, maxGust: 0,
    maxCape: 0, thunder: 0, thunderFrom: null, minFreezing: Infinity, maxSnow: 0, maxUv: 0 };
  const num = (x) => (typeof x === 'number' ? x : null);

  const points = pts.map((p, k) => {
    const H = res.points[k]?.hourly;
    if (!H) return { ...p, missing: true };
    const idx = H.time.indexOf(hourKey(p.time));
    const v = (name) => (idx >= 0 ? H[name][idx] : null);
    return {
      ...p, temp: v('temperature_2m'), feels: v('apparent_temperature'), precProb: v('precipitation_probability'),
      prec: v('precipitation'), code: v('weather_code'), wind: v('wind_speed_10m'), gust: v('wind_gusts_10m'),
      freezing: v('freezing_level_height'), cape: v('cape'), uv: v('uv_index'), snow: v('snow_depth'),
      vis: v('visibility'), cloud: v('cloud_cover'),
    };
  });

  // Werte über die Gehzeit der jeweiligen Etappe an allen Punkten
  const firstOfStage = new Set();
  pts.forEach((p, k) => {
    const H = res.points[k]?.hourly;
    if (!H) return;
    const from = hourKey(new Date(p.from.getTime() - 30 * 60000));
    const to = hourKey(new Date(p.to.getTime() + 30 * 60000));
    const countPrec = !firstOfStage.has(p.stage);
    firstOfStage.add(p.stage);
    H.time.forEach((t, i) => {
      if (t < from || t > to) return;
      const feels = num(H.apparent_temperature[i]);
      const temp = num(H.temperature_2m[i]);
      if (feels != null) agg.minFeels = Math.min(agg.minFeels, feels);
      if (temp != null) { agg.minTemp = Math.min(agg.minTemp, temp); agg.maxTemp = Math.max(agg.maxTemp, temp); }
      agg.maxPrecProb = Math.max(agg.maxPrecProb, num(H.precipitation_probability[i]) ?? 0);
      if (countPrec) agg.precSum += num(H.precipitation[i]) ?? 0;
      agg.maxGust = Math.max(agg.maxGust, num(H.wind_gusts_10m[i]) ?? 0);
      agg.maxCape = Math.max(agg.maxCape, num(H.cape[i]) ?? 0);
      const fl = num(H.freezing_level_height[i]);
      if (fl != null) agg.minFreezing = Math.min(agg.minFreezing, fl);
      agg.maxSnow = Math.max(agg.maxSnow, num(H.snow_depth[i]) ?? 0);
      agg.maxUv = Math.max(agg.maxUv, num(H.uv_index[i]) ?? 0);
      const lvl = thunderLevel(H.weather_code[i], H.cape[i] ?? 0, H.precipitation_probability[i] ?? 0);
      if (lvl > agg.thunder) agg.thunder = lvl;
      if (lvl > 0 && (!agg.thunderFrom || t < agg.thunderFrom)) agg.thunderFrom = t;
    });
  });

  // Nächte an den Übernachtungsorten: tiefste Temperatur zwischen Ankunft und Aufbruch
  const nights = [];
  pts.forEach((p, k) => {
    if (p.key !== 'end' || !p.stay || !p.nightTo) return;
    const H = res.points[k]?.hourly;
    if (!H) return;
    const from = hourKey(p.time);
    const to = hourKey(p.nightTo);
    let min = Infinity;
    H.time.forEach((t, i) => { if (t >= from && t <= to && num(H.temperature_2m[i]) != null) min = Math.min(min, H.temperature_2m[i]); });
    if (min < Infinity) nights.push({ label: p.place || p.label, ele: p.ele, minTemp: min, stage: p.stage });
  });

  // Tagesverlauf am höchsten Punkt jeder Etappe (Stundentabelle)
  const hoursList = [];
  stages.forEach((st, s) => {
    const cand = pts.map((p, k) => ({ p, k })).filter(({ p }) => p.stage === s);
    const pick = cand.find(({ p }) => p.key === 'top') || cand[cand.length - 1];
    const H = res.points[pick?.k]?.hourly;
    if (!H) return;
    const hours = [];
    H.time.forEach((t, i) => {
      if (!t.startsWith(st.date)) return;
      const hr = Number(t.slice(11, 13));
      if (hr < 5 || hr > 21) return;
      hours.push({ t, hr, temp: H.temperature_2m[i], prob: H.precipitation_probability[i], code: H.weather_code[i], gust: H.wind_gusts_10m[i] });
    });
    hoursList.push({ label: pick.p.label, date: st.date, hours });
  });
  return { mode: 'forecast', daysAhead, fetchedAt: res.fetchedAt, points, agg, hoursList, nights, multi: stages.length > 1 };
}

// ----------------------------------------------------------------- Darstellung
const val = (v, unit, digits = 0) => (v == null ? '–' : `${digits ? fmt1(v) : fmtInt(v)}${unit}`);

export function renderWeather(box, wx, ctx) {
  box.replaceChildren();
  if (!wx) { put(box, h('p.muted', $t('Noch keine Route geplant.'))); return; }
  if (wx.loading) { put(box, h('p.muted', $t('Wetter wird geladen …'))); return; }
  if (wx.error) {
    put(box, h('div.warn.bad', $t('Wetter konnte nicht geladen werden: {0}', wx.error)));
    if (ctx?.onRefresh) put(box, h('button.btn.small', { onclick: ctx.onRefresh }, $t('↻ Nochmal versuchen')));
    return;
  }
  if (wx.mode === 'none') {
    put(box, h('p.muted', $t('Für Termine, die länger als ~3 Monate zurückliegen, gibt es hier keine Wetterdaten.')));
    return;
  }
  if (wx.mode === 'climate') {
    const c = wx.climate;
    put(box, 
      h('div.note', $t('Die Tour ist in {0} Tagen – eine Vorhersage gibt es erst 16 Tage vorher. ', wx.daysAhead)
        + $t('Hier stehen deshalb typische Werte aus den letzten {0} Jahren für diese Jahreszeit (± 1 Woche).', c.years)),
    );
    c.points.forEach((p, k) => {
      put(box, h('div.wx-card',
        h('div.wx-head', h('b', wx.labels[k]), h('span.muted', `${fmtInt(wx.eles[k])} m`)),
        h('div.wx-grid',
          cell($t('Tageshöchstwert'), val(p.tmaxMean, ' °C', 1)),
          cell($t('Tiefstwert (Nacht)'), val(p.tminMean, ' °C', 1)),
          cell($t('Regentage'), p.rainDays == null ? '–' : `${fmtInt(p.rainDays * 100)} %`),
          cell($t('Tage mit Neuschnee'), p.snowDays == null ? '–' : `${fmtInt(p.snowDays * 100)} %`),
          cell($t('Böen (Mittel)'), val(p.gustMean, ' km/h')),
          cell($t('Kältester Wert (10 %)'), val(p.tminP10, ' °C', 1)),
        )));
    });
    put(box, h('p.muted.small', $t('Quelle: Open-Meteo, ERA5-Reanalyse (Copernicus/ECMWF). Für die genaue Planung kurz vorher die Vorhersage prüfen.')));
    return;
  }

  // Vorhersage
  if (wx.daysAhead > 7) put(box, h('div.note', $t('Vorhersage für {0} Tage im Voraus – noch recht unsicher. Kurz vorher nochmal prüfen.', wx.daysAhead)));
  if (wx.daysAhead < 0) put(box, h('div.note', $t('Rückblick: Wetter, wie es an diesem Tag war bzw. vorhergesagt wurde.')));
  for (const p of wx.points) {
    if (p.missing) continue;
    put(box, h('div.wx-card',
      h('div.wx-head', h('b', p.label), h('span.muted', $t('{0} Uhr · {1} m', fmtTime(p.time), fmtInt(p.ele)))),
      h('div.wx-main', h('span.wx-icon', wmoIcon(p.code)), h('span.wx-temp', val(p.temp, '°', 0)),
        h('span', h('div', wmoText(p.code)), h('div.muted', $t('gefühlt {0}', val(p.feels, ' °C'))))),
      h('div.wx-grid',
        cell($t('Regen'), `${val(p.precProb, ' %')} · ${val(p.prec, ' mm', 1)}`),
        cell($t('Wind / Böen'), `${val(p.wind, '')} / ${val(p.gust, ' km/h')}`),
        cell($t('Nullgradgrenze'), val(p.freezing, ' m')),
        cell('UV-Index', val(p.uv, '', 1)),
        cell($t('Gewitterenergie'), p.cape == null ? '–' : `${fmtInt(p.cape)} J/kg`),
        cell($t('Schneehöhe'), p.snow ? `${fmtInt(p.snow * 100)} cm` : '–'),
      )));
  }
  for (const hl of wx.hoursList || []) {
    if (!hl.hours.length) continue;
    const tbl = h('table.wx-hours');
    tbl.append(h('tr', h('th', $t('Uhr')), ...hl.hours.map((x) => h('th', String(x.hr)))));
    tbl.append(h('tr', h('td', ''), ...hl.hours.map((x) => h('td.ic', { title: wmoText(x.code) }, wmoIcon(x.code)))));
    tbl.append(h('tr', h('td', '°C'), ...hl.hours.map((x) => h('td', fmtInt(x.temp)))));
    tbl.append(h('tr', h('td', $t('Regen %')), ...hl.hours.map((x) => h(`td${x.prob >= 50 ? '.hi' : ''}`, fmtInt(x.prob)))));
    tbl.append(h('tr', h('td', $t('Böen')), ...hl.hours.map((x) => h(`td${x.gust >= 50 ? '.hi' : ''}`, fmtInt(x.gust)))));
    put(box, h('h4', $t('Tagesverlauf {0}{1}', hl.label, wx.multi ? ` (${fmtDate(hl.date)})` : '')), h('div.scroll-x', tbl));
  }
  if (wx.nights?.length) {
    put(box, h('h4', $t('🌙 Nächte')), wx.nights.map((n) => h('div.wx-card',
      h('div.wx-head', h('b', n.label), h('span.muted', `${fmtInt(n.ele)} m`)),
      h('div', $t('Tiefste Temperatur in der Nacht: '), h('b', `${fmt1(n.minTemp)} °C`)))));
  }
  put(box, h('p.muted.small', $t('Quelle: Open-Meteo (DWD, ECMWF u. a.), höhenangepasst. Stand: {0} Uhr.', fmtTime(new Date(wx.fetchedAt)))));
  if (ctx?.onRefresh) put(box, h('button.btn.small', { onclick: ctx.onRefresh }, $t('↻ Wetter neu laden')));
}

function cell(label, value) { return h('div.wx-cell', h('span.muted', label), h('b', value)); }

// ----------------------------------------------------------------- Bester Tag (nächste 16 Tage)
export async function loadBestDays(track, startHHMM, durationH, span = 1) {
  const top = { lat: track.lat[track.maxIdx], lon: track.lon[track.maxIdx], ele: track.maxEle };
  const st = { lat: track.lat[0], lon: track.lon[0], ele: track.ele[0] };
  const res = await call('weather:days', { points: [st, top] });
  const [sh, sm] = startHHMM.split(':').map(Number);
  const startH = sh + sm / 60;
  const endH = startH + durationH;
  const days = [];
  const today = localIsoDate();
  for (let k = 0; k < 16; k++) {
    const date = addDays(today, k);
    let maxProb = 0; let sumPrec = 0; let maxGust = 0; let thunder = 0; let minFeels = Infinity; let minFreezing = Infinity;
    let worst = 0;
    res.points.forEach((pt, j) => {
      const H = pt.hourly;
      H.time.forEach((t, i) => {
        if (!t.startsWith(date)) return;
        const hr = Number(t.slice(11, 13));
        if (hr < Math.floor(startH) || hr > Math.ceil(endH)) return;
        maxProb = Math.max(maxProb, H.precipitation_probability[i] ?? 0);
        if (j === 1) sumPrec += H.precipitation[i] ?? 0;
        maxGust = Math.max(maxGust, H.wind_gusts_10m[i] ?? 0);
        minFeels = Math.min(minFeels, H.apparent_temperature[i] ?? 99);
        minFreezing = Math.min(minFreezing, H.freezing_level_height[i] ?? 9999);
        thunder = Math.max(thunder, thunderLevel(H.weather_code[i], H.cape[i] ?? 0, H.precipitation_probability[i] ?? 0));
        if ((H.weather_code[i] ?? 0) > worst) worst = H.weather_code[i];
      });
    });
    if (minFeels === Infinity) continue;
    let score = 100;
    score -= maxProb * 0.45;
    score -= Math.min(30, sumPrec * 4);
    score -= Math.max(0, maxGust - 35) * 0.8;
    score -= thunder === 2 ? 30 : thunder === 1 ? 12 : 0;
    if (minFreezing < track.maxEle) score -= 10;
    if (minFeels < -5) score -= 10;
    score = Math.max(0, Math.min(100, Math.round(score)));
    days.push({ date, score, maxProb, sumPrec, maxGust, thunder, minFeels, worst, uncertain: k > 7 });
  }
  if (span <= 1) return days;
  // Mehrtagestour: alle Tage ab dem Starttag zählen, der schlechteste Tag besonders stark
  const out = [];
  for (let k = 0; k + span <= days.length; k++) {
    const win = days.slice(k, k + span);
    const mean = win.reduce((a, d) => a + d.score, 0) / span;
    const min = Math.min(...win.map((d) => d.score));
    const worstDay = win.reduce((a, d) => (d.score < a.score ? d : a), win[0]);
    out.push({ ...worstDay, date: days[k].date, score: Math.round(0.5 * mean + 0.5 * min), span,
      thunder: Math.max(...win.map((d) => d.thunder)), maxProb: Math.max(...win.map((d) => d.maxProb)),
      maxGust: Math.max(...win.map((d) => d.maxGust)), uncertain: k + span - 1 > 7 });
  }
  return out;
}

export function renderBestDays(box, days, selectedDate, onPick) {
  box.replaceChildren();
  if (!days) return;
  if (days.loading) { put(box, h('p.muted', $t('Vergleiche die nächsten 16 Tage …'))); return; }
  if (days.error) { put(box, h('div.warn.bad', days.error)); return; }
  const row = h('div.bestdays');
  for (const d of days) {
    const cls = d.score >= 70 ? 'good' : d.score >= 45 ? 'mid' : 'bad';
    const dt = new Date(`${d.date}T12:00:00`);
    put(row, h(`button.bd.${cls}${d.date === selectedDate ? '.sel' : ''}${d.uncertain ? '.unc' : ''}`, {
      title: $t('{0}: Regenrisiko {1} %, Böen bis {2} km/h', fmtDate(d.date), fmtInt(d.maxProb), fmtInt(d.maxGust))
        + `${d.thunder ? $t(', Gewitterrisiko') : ''}${d.uncertain ? $t(' (unsichere Vorhersage)') : ''}`,
      onclick: () => onPick(d.date),
    },
    h('span.bd-wd', dt.toLocaleDateString(LOCALE, { weekday: 'short' })),
    h('span.bd-day', `${dt.getDate()}.${dt.getMonth() + 1}.`),
    h('span.bd-ic', d.thunder === 2 ? '⛈️' : wmoIcon(d.worst)),
    h('span.bd-score', String(d.score))));
  }
  const span = days[0]?.span || 1;
  put(box, row, h('p.muted.small', span > 1
    ? $t('Punkte 0–100 für alle {0} Tourentage ab diesem Starttag (der schlechteste Tag zählt doppelt). Grün = gut. Blass = unsichere Vorhersage. Klick setzt den Starttag.', span)
    : $t('Punkte 0–100 für dein Zeitfenster (Regen, Wind, Gewitter, Kälte). Grün = gut. Ab Tag 8 unsicher (blass). Klick setzt das Datum.')));
}
