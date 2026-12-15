// Wetter entlang der Route zur passenden Uhrzeit, Klimawerte für fernere Termine, "Bester Tag".
import { call } from './api.js';
import { h, put, fmtInt, fmt1, fmtTime, fmtDate, hourKey, daysBetween, localIsoDate, addDays } from './util.js';

const WMO = {
  0: ['Klar', '☀️'], 1: ['Überwiegend klar', '🌤️'], 2: ['Teils bewölkt', '⛅'], 3: ['Bedeckt', '☁️'],
  45: ['Nebel', '🌫️'], 48: ['Nebel mit Reif', '🌫️'],
  51: ['Leichter Niesel', '🌦️'], 53: ['Niesel', '🌦️'], 55: ['Starker Niesel', '🌧️'],
  56: ['Gefrierender Niesel', '🌧️'], 57: ['Gefrierender Niesel', '🌧️'],
  61: ['Leichter Regen', '🌦️'], 63: ['Regen', '🌧️'], 65: ['Starker Regen', '🌧️'],
  66: ['Gefrierender Regen', '🌧️'], 67: ['Gefrierender Regen', '🌧️'],
  71: ['Leichter Schneefall', '🌨️'], 73: ['Schneefall', '🌨️'], 75: ['Starker Schneefall', '❄️'], 77: ['Schneegriesel', '🌨️'],
  80: ['Regenschauer', '🌦️'], 81: ['Regenschauer', '🌧️'], 82: ['Heftige Schauer', '🌧️'],
  85: ['Schneeschauer', '🌨️'], 86: ['Starke Schneeschauer', '❄️'],
  95: ['Gewitter', '⛈️'], 96: ['Gewitter mit Hagel', '⛈️'], 99: ['Schweres Gewitter mit Hagel', '⛈️'],
};
export const wmoText = (c) => WMO[c]?.[0] ?? '–';
export const wmoIcon = (c) => WMO[c]?.[1] ?? '❔';

// Punkte, für die das Wetter abgefragt wird: Start, höchster Punkt, Ziel (+ Hütten bei Übernachtung)
export function weatherPoints(track, start, pois) {
  const at = (i) => new Date(start.getTime() + track.clock[i] * 3600000);
  const peak = (pois || []).filter((p) => p.kind === 'peak' && p.index != null)
    .sort((a, b) => Math.abs(a.index - track.maxIdx) - Math.abs(b.index - track.maxIdx))[0];
  const summitName = peak && Math.abs(track.d[peak.index] - track.d[track.maxIdx]) < 400 ? peak.name : 'Höchster Punkt';
  const pts = [{ key: 'start', label: 'Start', i: 0 }];
  if (track.maxIdx > 5 && track.maxIdx < track.n - 6) pts.push({ key: 'top', label: summitName, i: track.maxIdx });
  pts.push({ key: 'end', label: 'Ziel', i: track.n - 1 });
  return pts.map((p) => ({ ...p, lat: track.lat[p.i], lon: track.lon[p.i], ele: track.ele[p.i], time: at(p.i) }));
}

function thunderLevel(code, cape, prob) {
  if (code >= 95) return 2;
  if (cape >= 800 && prob >= 30) return 2;
  if (cape >= 400 && prob >= 20) return 1;
  return 0;
}

export async function loadWeather(tourDate, start, track, pts) {
  const today = localIsoDate();
  const daysAhead = daysBetween(today, tourDate);
  if (daysAhead > 15) {
    const top = pts.find((p) => p.key === 'top') || pts[pts.length - 1];
    const clim = await call('weather:climate', { points: [pts[0], top].map(({ lat, lon, ele }) => ({ lat, lon, ele })), date: tourDate });
    return { mode: 'climate', daysAhead, climate: clim, labels: [pts[0].label, top.label], eles: [pts[0].ele, top.ele] };
  }
  if (daysAhead < -85) return { mode: 'none', daysAhead };

  const endDate = localIsoDate(pts[pts.length - 1].time);
  const res = await call('weather:forecast', {
    points: pts.map(({ lat, lon, ele }) => ({ lat, lon, ele })),
    date: tourDate,
    endDate: endDate > tourDate ? endDate : tourDate,
  });
  const endTime = pts[pts.length - 1].time;
  const agg = { minFeels: Infinity, minTemp: Infinity, maxTemp: -Infinity, maxPrecProb: 0, precSum: 0, maxGust: 0,
    maxCape: 0, thunder: 0, thunderFrom: null, minFreezing: Infinity, maxSnow: 0, maxUv: 0 };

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

  // Werte über den ganzen Tourzeitraum (Start bis Ziel) an allen Punkten
  pts.forEach((p, k) => {
    const H = res.points[k]?.hourly;
    if (!H) return;
    const from = hourKey(new Date(pts[0].time.getTime() - 30 * 60000));
    const to = hourKey(new Date(endTime.getTime() + 30 * 60000));
    H.time.forEach((t, i) => {
      if (t < from || t > to) return;
      const num = (x) => (typeof x === 'number' ? x : null);
      const feels = num(H.apparent_temperature[i]);
      const temp = num(H.temperature_2m[i]);
      if (feels != null) agg.minFeels = Math.min(agg.minFeels, feels);
      if (temp != null) { agg.minTemp = Math.min(agg.minTemp, temp); agg.maxTemp = Math.max(agg.maxTemp, temp); }
      agg.maxPrecProb = Math.max(agg.maxPrecProb, num(H.precipitation_probability[i]) ?? 0);
      if (k === 0) agg.precSum += num(H.precipitation[i]) ?? 0;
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

  // Tagesverlauf am höchsten Punkt (für die Stundentabelle)
  const topK = pts.findIndex((p) => p.key === 'top');
  const Ht = res.points[topK >= 0 ? topK : 0]?.hourly;
  const hours = [];
  if (Ht) {
    Ht.time.forEach((t, i) => {
      if (!t.startsWith(tourDate)) return;
      const hr = Number(t.slice(11, 13));
      if (hr < 5 || hr > 21) return;
      hours.push({ t, hr, temp: Ht.temperature_2m[i], feels: Ht.apparent_temperature[i], prob: Ht.precipitation_probability[i],
        code: Ht.weather_code[i], gust: Ht.wind_gusts_10m[i], cape: Ht.cape[i] });
    });
  }
  const daily = res.points[0]?.daily;
  return { mode: 'forecast', daysAhead, fetchedAt: res.fetchedAt, points, agg, hours, hoursLabel: pts[topK >= 0 ? topK : 0].label, daily };
}

// ----------------------------------------------------------------- Darstellung
const val = (v, unit, digits = 0) => (v == null ? '–' : `${digits ? fmt1(v) : fmtInt(v)}${unit}`);

export function renderWeather(box, wx, ctx) {
  box.replaceChildren();
  if (!wx) { put(box, h('p.muted', 'Noch keine Route geplant.')); return; }
  if (wx.loading) { put(box, h('p.muted', 'Wetter wird geladen …')); return; }
  if (wx.error) {
    put(box, h('div.warn.bad', `Wetter konnte nicht geladen werden: ${wx.error}`));
    if (ctx?.onRefresh) put(box, h('button.btn.small', { onclick: ctx.onRefresh }, '↻ Nochmal versuchen'));
    return;
  }
  if (wx.mode === 'none') {
    put(box, h('p.muted', 'Für Termine, die länger als ~3 Monate zurückliegen, gibt es hier keine Wetterdaten.'));
    return;
  }
  if (wx.mode === 'climate') {
    const c = wx.climate;
    put(box, 
      h('div.note', `Die Tour ist in ${wx.daysAhead} Tagen – eine Vorhersage gibt es erst 16 Tage vorher. `
        + `Hier stehen deshalb typische Werte aus den letzten ${c.years} Jahren für diese Jahreszeit (± 1 Woche).`),
    );
    c.points.forEach((p, k) => {
      put(box, h('div.wx-card',
        h('div.wx-head', h('b', wx.labels[k]), h('span.muted', `${fmtInt(wx.eles[k])} m`)),
        h('div.wx-grid',
          cell('Tageshöchstwert', val(p.tmaxMean, ' °C', 1)),
          cell('Tiefstwert (Nacht)', val(p.tminMean, ' °C', 1)),
          cell('Regentage', p.rainDays == null ? '–' : `${fmtInt(p.rainDays * 100)} %`),
          cell('Tage mit Neuschnee', p.snowDays == null ? '–' : `${fmtInt(p.snowDays * 100)} %`),
          cell('Böen (Mittel)', val(p.gustMean, ' km/h')),
          cell('Kältester Wert (10 %)', val(p.tminP10, ' °C', 1)),
        )));
    });
    put(box, h('p.muted.small', 'Quelle: Open-Meteo, ERA5-Reanalyse (Copernicus/ECMWF). Für die genaue Planung kurz vorher die Vorhersage prüfen.'));
    return;
  }

  // Vorhersage
  if (wx.daysAhead > 7) put(box, h('div.note', `Vorhersage für ${wx.daysAhead} Tage im Voraus – noch recht unsicher. Kurz vorher nochmal prüfen.`));
  if (wx.daysAhead < 0) put(box, h('div.note', 'Rückblick: Wetter, wie es an diesem Tag war bzw. vorhergesagt wurde.'));
  for (const p of wx.points) {
    if (p.missing) continue;
    put(box, h('div.wx-card',
      h('div.wx-head', h('b', p.label), h('span.muted', `${fmtTime(p.time)} Uhr · ${fmtInt(p.ele)} m`)),
      h('div.wx-main', h('span.wx-icon', wmoIcon(p.code)), h('span.wx-temp', val(p.temp, '°', 0)),
        h('span', h('div', wmoText(p.code)), h('div.muted', `gefühlt ${val(p.feels, ' °C')}`))),
      h('div.wx-grid',
        cell('Regen', `${val(p.precProb, ' %')} · ${val(p.prec, ' mm', 1)}`),
        cell('Wind / Böen', `${val(p.wind, '')} / ${val(p.gust, ' km/h')}`),
        cell('Nullgradgrenze', val(p.freezing, ' m')),
        cell('UV-Index', val(p.uv, '', 1)),
        cell('Gewitterenergie', p.cape == null ? '–' : `${fmtInt(p.cape)} J/kg`),
        cell('Schneehöhe', p.snow ? `${fmtInt(p.snow * 100)} cm` : '–'),
      )));
  }
  if (wx.hours?.length) {
    const tbl = h('table.wx-hours');
    tbl.append(h('tr', h('th', 'Uhr'), ...wx.hours.map((x) => h('th', String(x.hr)))));
    tbl.append(h('tr', h('td', ''), ...wx.hours.map((x) => h('td.ic', { title: wmoText(x.code) }, wmoIcon(x.code)))));
    tbl.append(h('tr', h('td', '°C'), ...wx.hours.map((x) => h('td', fmtInt(x.temp)))));
    tbl.append(h('tr', h('td', 'Regen %'), ...wx.hours.map((x) => h(`td${x.prob >= 50 ? '.hi' : ''}`, fmtInt(x.prob)))));
    tbl.append(h('tr', h('td', 'Böen'), ...wx.hours.map((x) => h(`td${x.gust >= 50 ? '.hi' : ''}`, fmtInt(x.gust)))));
    put(box, h('h4', `Tagesverlauf ${wx.hoursLabel}`), h('div.scroll-x', tbl));
  }
  put(box, h('p.muted.small', `Quelle: Open-Meteo (DWD, ECMWF u. a.), höhenangepasst. Stand: ${fmtTime(new Date(wx.fetchedAt))} Uhr.`));
  if (ctx?.onRefresh) put(box, h('button.btn.small', { onclick: ctx.onRefresh }, '↻ Wetter neu laden'));
}

function cell(label, value) { return h('div.wx-cell', h('span.muted', label), h('b', value)); }

// ----------------------------------------------------------------- Bester Tag (nächste 16 Tage)
export async function loadBestDays(track, startHHMM, durationH) {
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
  return days;
}

export function renderBestDays(box, days, selectedDate, onPick) {
  box.replaceChildren();
  if (!days) return;
  if (days.loading) { put(box, h('p.muted', 'Vergleiche die nächsten 16 Tage …')); return; }
  if (days.error) { put(box, h('div.warn.bad', days.error)); return; }
  const row = h('div.bestdays');
  for (const d of days) {
    const cls = d.score >= 70 ? 'good' : d.score >= 45 ? 'mid' : 'bad';
    const dt = new Date(`${d.date}T12:00:00`);
    put(row, h(`button.bd.${cls}${d.date === selectedDate ? '.sel' : ''}${d.uncertain ? '.unc' : ''}`, {
      title: `${fmtDate(d.date)}: Regenrisiko ${fmtInt(d.maxProb)} %, Böen bis ${fmtInt(d.maxGust)} km/h`
        + `${d.thunder ? ', Gewitterrisiko' : ''}${d.uncertain ? ' (unsichere Vorhersage)' : ''}`,
      onclick: () => onPick(d.date),
    },
    h('span.bd-wd', dt.toLocaleDateString('de-DE', { weekday: 'short' })),
    h('span.bd-day', `${dt.getDate()}.${dt.getMonth() + 1}.`),
    h('span.bd-ic', d.thunder === 2 ? '⛈️' : wmoIcon(d.worst)),
    h('span.bd-score', String(d.score))));
  }
  put(box, row, h('p.muted.small', 'Punkte 0–100 für dein Zeitfenster (Regen, Wind, Gewitter, Kälte). Grün = gut. Ab Tag 8 unsicher (blass). Klick setzt das Datum.'));
}
