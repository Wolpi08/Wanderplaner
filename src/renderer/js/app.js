// Wanderplaner – Hauptsteuerung der Oberfläche
import { call } from './api.js';
import {
  h, put, toast, debounce, uid, fmtKm, fmtM, fmtInt, fmtDur, fmtTime, fmtDate, localIsoDate, addDays,
  startDateTime, SAC_INFO, FERRATA_COLOR, asciiName, esc,
} from './util.js';
import { MapView, BASES } from './map.js';
import { Profile } from './profile.js';
import { analyse, nearestIndex } from './analysis.js';
import { weatherPoints, loadWeather, renderWeather, loadBestDays, renderBestDays, wmoText, wmoIcon } from './weather.js';
import { loadPois, waterGap, poiPopup, KIND_NAME } from './pois.js';
import { DEFAULT_GEAR, buildContext, evaluate, waterPlan, renderGear, inventoryEditor } from './gear.js';
import { coursePoints, buildGpx, buildFit, parseGpx } from './export.js';

const $ = (id) => document.getElementById(id);
const clone = (o) => JSON.parse(JSON.stringify(o));

const DEFAULT_SETTINGS = {
  base: 'otm', hiking: true, hillshade: false, terrain3d: false, center: [11.05, 47.45], zoom: 10,
  tempo: 1, pausePerHour: 10, sacLimit: 3, ferrata: -1, startTime: '08:00', newMode: 'route',
  person: '', phone: '', contact: '',
};

const S = {
  settings: { ...DEFAULT_SETTINGS },
  gear: [],
  tour: null,
  track: null,
  pois: [],
  poisState: 'none', // none | loading | ok | error
  glacier: false,
  wx: null,
  best: null,
  history: [],
  gen: 0,
  devices: null,
};
let map;
let profile;

// ------------------------------------------------------------------ Hilfen
let busyCount = 0;
function busy(text) {
  busyCount++;
  $('status').hidden = false;
  $('status-text').textContent = text;
  return () => { busyCount--; if (busyCount <= 0) { busyCount = 0; $('status').hidden = true; } };
}
const field = (label, input) => h('label.field', h('span', label), input);
const saveSettings = debounce(() => call('settings:save', S.settings).catch(() => {}), 500);

function newTour() {
  return {
    id: uid(), name: 'Neue Tour', date: addDays(localIsoDate(), 1), startTime: S.settings.startTime,
    points: [], legs: [], tempo: S.settings.tempo, pausePerHour: S.settings.pausePerHour,
    sacLimit: S.settings.sacLimit, ferrata: S.settings.ferrata, overnight: false, notes: '',
    gear: { selected: {} }, created: Date.now(),
  };
}
const startOf = () => startDateTime(S.tour.date, S.tour.startTime);

function tourSummary() {
  const t = S.track;
  return t ? { dist: t.dist, up: t.up, down: t.down, hours: t.totalHours, maxEle: t.maxEle } : null;
}

async function saveNow() {
  const T = S.tour;
  if (!T || (T.points.length === 0 && T.name === 'Neue Tour')) return;
  T.summary = tourSummary();
  try {
    await call('tours:save', T);
    if (S.settings.lastTourId !== T.id) { S.settings.lastTourId = T.id; saveSettings(); }
  } catch (e) { toast(`Speichern fehlgeschlagen: ${e.message}`, 'error'); }
}
const saveSoon = debounce(saveNow, 700);

// ------------------------------------------------------------------ Punkte & Teilstrecken
function pushHistory() {
  S.history.push(JSON.stringify({ points: S.tour.points, legs: S.tour.legs }));
  if (S.history.length > 40) S.history.shift();
}
function newLeg(mode) { return { mode, coords: null, segs: null, dirty: true }; }

function addPoint(ll) {
  pushHistory();
  const T = S.tour;
  T.points.push({ id: uid(), lat: ll.lat, lon: ll.lng });
  if (T.points.length > 1) T.legs.push(newLeg(S.settings.newMode));
  recompute();
}

function insertPoint(ll) {
  const T = S.tour;
  if (!S.track) return addPoint(ll);
  const near = nearestIndex(S.track, ll.lat, ll.lng);
  const legIdx = S.track.leg[near.index];
  const leg = T.legs[legIdx];
  if (!leg) return addPoint(ll);
  if (leg.mode === 'track') { toast('Ein importierter Track kann nicht geteilt werden. Neue Punkte bitte am Ende anhängen.'); return; }
  pushHistory();
  T.points.splice(legIdx + 1, 0, { id: uid(), lat: ll.lat, lon: ll.lng });
  T.legs.splice(legIdx, 1, newLeg(leg.mode), newLeg(leg.mode));
  recompute();
}

function movePoint(i, ll) {
  pushHistory();
  const T = S.tour;
  Object.assign(T.points[i], { lat: ll.lat, lon: ll.lng });
  if (T.legs[i - 1]) T.legs[i - 1].dirty = true;
  if (T.legs[i]) T.legs[i].dirty = true;
  recompute();
}

function deletePoint(i) {
  pushHistory();
  const T = S.tour;
  T.points.splice(i, 1);
  if (T.points.length < 2) T.legs = [];
  else if (i === 0) T.legs.shift();
  else if (i >= T.points.length) T.legs.pop();
  else {
    const mode = T.legs[i - 1].mode === 'track' ? 'route' : T.legs[i - 1].mode;
    T.legs.splice(i - 1, 2, newLeg(mode));
  }
  recompute();
}

function setLegMode(legIdx, mode) {
  pushHistory();
  const leg = S.tour.legs[legIdx];
  leg.mode = mode;
  leg.dirty = true;
  recompute();
}

function straight(a, b) {
  return { coords: [[a.lon, a.lat, null], [b.lon, b.lat, null]], segs: [{ i0: 0, i1: 1, sac: 0 }] };
}

function undo() {
  const snap = S.history.pop();
  if (!snap) { toast('Nichts mehr rückgängig zu machen.'); return; }
  const s = JSON.parse(snap);
  S.tour.points = s.points;
  S.tour.legs = s.legs;
  recompute();
}

function reverseRoute() {
  const T = S.tour;
  if (T.points.length < 2) return;
  pushHistory();
  T.points.reverse();
  T.legs.reverse();
  for (const leg of T.legs) {
    if (!leg.coords) continue;
    const n = leg.coords.length;
    leg.coords.reverse();
    leg.segs = (leg.segs || []).map((s) => ({ ...s, i0: n - 1 - s.i1, i1: n - 1 - s.i0 })).reverse();
  }
  recompute();
}

function closeLoop() {
  const T = S.tour;
  if (T.points.length < 2) { toast('Erst Start und mindestens ein Ziel setzen.'); return; }
  const s = T.points[0];
  addPoint({ lat: s.lat, lng: s.lon });
}

function clearAll() {
  if (!S.tour.points.length) return;
  pushHistory();
  S.tour.points = [];
  S.tour.legs = [];
  recompute();
  toast('Route gelöscht – mit „↶ Zurück“ wiederherstellbar.');
}

// ------------------------------------------------------------------ Berechnung
async function recompute(opts = {}) {
  const gen = ++S.gen;
  const T = S.tour;
  map.setPoints(T.points, T.legs.map((l) => l.mode));
  $('map-hint').hidden = T.points.length > 0;
  map.closePopup();

  const dirty = T.legs.filter((l) => l.dirty).length;
  if (dirty) {
    const done = busy(dirty > 1 ? `Route wird berechnet (${dirty} Abschnitte) …` : 'Route wird berechnet …');
    try {
      for (let i = 0; i < T.legs.length; i++) {
        const leg = T.legs[i];
        if (!leg.dirty) continue;
        const a = T.points[i];
        const b = T.points[i + 1];
        if (leg.mode === 'route') {
          try {
            const r = await call('route:leg', { from: a, to: b, sacLimit: T.sacLimit, ferrata: T.ferrata });
            if (gen !== S.gen) return;
            Object.assign(leg, { coords: r.coords, segs: r.segs, fallback: false, error: null });
          } catch (e) {
            if (gen !== S.gen) return;
            Object.assign(leg, straight(a, b), { fallback: true, error: e.message });
            toast(`Abschnitt als Luftlinie eingezeichnet: ${shortErr(e.message)}.`, 'error', 9000);
          }
        } else if (leg.mode === 'line') {
          Object.assign(leg, straight(a, b), { fallback: false, error: null });
        }
        leg.dirty = false;
      }
    } finally { done(); }
  }
  if (gen !== S.gen) return;

  const done = busy('Höhenprofil wird berechnet …');
  try {
    S.track = T.legs.length ? await analyse(T.legs, { tempo: T.tempo, pausePerHour: T.pausePerHour }) : null;
  } catch (e) {
    console.error(e);
    toast(`Auswertung fehlgeschlagen: ${e.message}`, 'error');
    S.track = null;
  } finally { done(); }
  if (gen !== S.gen) return;

  map.setTrack(S.track);
  reindexPois();
  renderAll();
  if (opts.fit && S.track) map.fitBbox(S.track.bbox);
  else if (opts.fit && T.points.length === 1) map.flyTo(T.points[0].lon, T.points[0].lat, 13);
  if (!opts.noSave) saveSoon();
  if (opts.keepExtras) return;
  S.wx = S.track ? { loading: true } : null;
  scheduleExtras();
}

function shortErr(msg) {
  if (/not mapped|not found|no route|position/i.test(msg)) return 'Punkt liegt zu weit weg von einem Weg';
  if (/watchdog|killed/i.test(msg)) return 'kein passender Wanderweg gefunden – Ziel evtl. schwer erreichbar oder schwieriger als eingestellt. Tipp: Zwischenpunkt auf einen Weg setzen oder unter „Tempo, Pausen & Wegwahl“ schwierigere Wege erlauben';
  if (/minutely.*limit/i.test(msg)) return 'zu viele Anfragen in kurzer Zeit – in einer Minute nochmal versuchen';
  if (/(daily|hourly).*limit/i.test(msg)) return 'Tageslimit des Dienstes erreicht – morgen wieder verfügbar';
  if (/timeout|busy|aborted/i.test(msg)) return 'Routing-Server antwortet nicht – später nochmal versuchen';
  if (/net::|fetch|ENOTFOUND|ECONN/i.test(msg)) return 'keine Internetverbindung';
  return msg.slice(0, 80);
}

// Nur Zeiten neu berechnen (Tempo/Pausen geändert) – ohne neues Routing
async function retime() {
  const T = S.tour;
  if (!T.legs.length) { renderAll(); return; }
  S.track = await analyse(T.legs, { tempo: T.tempo, pausePerHour: T.pausePerHour });
  map.setTrack(S.track);
  reindexPois();
  renderAll();
  saveSoon();
  scheduleWeather();
}

function reindexPois() {
  if (!S.track) { S.pois = []; map.setPois([]); return; }
  S.pois = S.pois.map((p) => ({ ...p, ...(() => { const n = nearestIndex(S.track, p.lat, p.lon); return { index: n.index, off: n.dist }; })() }))
    .filter((p) => p.off < 300);
}

const scheduleExtras = debounce(async () => {
  await refreshPois();
  await refreshWeather();
  refreshBest();
}, 500);
const scheduleWeather = debounce(() => { refreshWeather(); }, 400);

async function refreshPois() {
  const gen = S.gen;
  if (!S.track) { S.pois = []; S.poisState = 'none'; map.setPois([]); return; }
  S.poisState = 'loading';
  const done = busy('Hütten, Gipfel und Wasserstellen werden gesucht …');
  try {
    const r = await loadPois(S.track);
    if (gen !== S.gen) return;
    S.pois = r.list;
    S.glacier = r.glacier;
    S.poisState = 'ok';
    // Tourname automatisch aus dem Gipfel, solange noch "Neue Tour"
    if (S.tour.name === 'Neue Tour') {
      const peak = S.pois.filter((p) => p.kind === 'peak' && p.tags.name)
        .sort((a, b) => Math.abs(a.index - S.track.maxIdx) - Math.abs(b.index - S.track.maxIdx))[0];
      if (peak && Math.abs(S.track.d[peak.index] - S.track.d[S.track.maxIdx]) < 500) {
        S.tour.name = peak.name;
        $('tour-name').value = peak.name;
        document.title = `${peak.name} – Wanderplaner`;
        saveSoon();
      }
    }
  } catch (e) {
    if (gen !== S.gen) return;
    S.poisState = 'error';
    S.poisError = e.message;
    console.warn('POIs', e);
  } finally { done(); }
  map.setPois(S.pois);
  renderAll();
}

async function refreshWeather() {
  const gen = S.gen;
  if (!S.track) { S.wx = null; renderAll(); return; }
  S.wx = { loading: true };
  renderWeatherTab();
  const done = busy('Wetter wird geladen …');
  try {
    const pts = weatherPoints(S.track, startOf(), S.pois);
    const wx = await loadWeather(S.tour.date, startOf(), S.track, pts);
    if (gen !== S.gen) return;
    S.wx = wx;
  } catch (e) {
    if (gen !== S.gen) return;
    S.wx = { error: shortErr(e.message) };
  } finally { done(); }
  renderAll();
}

async function refreshBest() {
  const gen = S.gen;
  if (!S.track) { S.best = null; return; }
  S.best = { loading: true };
  renderWeatherTab();
  try {
    const days = await loadBestDays(S.track, S.tour.startTime, S.track.totalHours);
    if (gen !== S.gen) return;
    S.best = days;
  } catch (e) {
    if (gen !== S.gen) return;
    S.best = { error: `Vergleich nicht möglich: ${shortErr(e.message)}` };
  }
  renderWeatherTab();
}

// ------------------------------------------------------------------ Sonne & Hinweise
function sunInfo() {
  const tr = S.track;
  if (!tr || !window.SunCalc) return null;
  const start = startOf();
  const times = SunCalc.getTimes(new Date(`${S.tour.date}T12:00:00`), tr.lat[0], tr.lon[0]);
  if (Number.isNaN(times.sunset?.getTime())) return null;
  const end = new Date(start.getTime() + tr.totalHours * 3600000);
  const margin = 30 * 60000;
  return {
    sunrise: times.sunrise, sunset: times.sunset, dusk: times.dusk, end,
    bufferMin: (times.sunset - end) / 60000,
    latestStart: new Date(times.sunset.getTime() - margin - tr.totalHours * 3600000),
    turnaround: new Date(times.sunset.getTime() - margin - (tr.totalHours - tr.clock[tr.maxIdx]) * 3600000),
    topTime: new Date(start.getTime() + tr.clock[tr.maxIdx] * 3600000),
    startBeforeSunrise: start < times.sunrise,
  };
}

function warnings(sun) {
  const W = [];
  const tr = S.track;
  const add = (kind, text) => W.push({ kind, text });
  if (sun) {
    if (sun.bufferMin < 0) add('bad', `Ankunft (${fmtTime(sun.end)}) erst nach Sonnenuntergang (${fmtTime(sun.sunset)})! Spätestens um ${fmtTime(sun.latestStart)} starten.`);
    else if (sun.bufferMin < 45) add('warn', `Knapp: nur ${fmtInt(sun.bufferMin)} min bis Sonnenuntergang. Stirnlampe mitnehmen.`);
    if (sun.startBeforeSunrise) add('info', `Start vor Sonnenaufgang (${fmtTime(sun.sunrise)}) – Stirnlampe nötig.`);
  }
  const wx = S.wx;
  if (wx?.mode === 'forecast') {
    const a = wx.agg;
    const from = a.thunderFrom ? ` ab ca. ${Number(a.thunderFrom.slice(11, 13))} Uhr` : '';
    if (a.thunder === 2) add('bad', `⚡ Gewitterrisiko${from}. Früher starten, vorher wieder in sicherem Gelände sein – oder Tour verschieben.`);
    else if (a.thunder === 1) add('warn', `⚡ Gewitter nicht ausgeschlossen${from}. Wetter beobachten.`);
    if (a.maxGust >= 60) add('bad', `💨 Sturmböen bis ${fmtInt(a.maxGust)} km/h – auf Graten gefährlich.`);
    else if (a.maxGust >= 45) add('warn', `💨 Böen bis ${fmtInt(a.maxGust)} km/h.`);
    if (a.minFreezing < tr.maxEle) add('warn', `❄️ Nullgradgrenze bei ${fmtInt(a.minFreezing)} m – darüber Schnee/Eis möglich.`);
    if (a.maxSnow > 0.03) add('warn', `❄️ Schnee am Weg (bis ${fmtInt(a.maxSnow * 100)} cm).`);
    if (a.minFeels <= -10) add('warn', `🥶 Gefühlt bis ${fmtInt(a.minFeels)} °C.`);
    if (a.maxTemp >= 28) add('warn', `🥵 Hitze bis ${fmtInt(a.maxTemp)} °C – früh starten, viel trinken.`);
  }
  if (S.glacier) add('bad', '🧊 Die Route führt über oder dicht an einen Gletscher – das ist eine Hochtour (Seil, Steigeisen, Erfahrung).');
  if (tr.ferrataDist > 0) add('warn', `🧗 ${fmtInt(tr.ferrataDist)} m Klettersteig auf der Route – Ausrüstung und Erfahrung nötig.`);
  if (tr.sacMax >= 4) add('warn', `⚠️ Abschnitte ${SAC_INFO[tr.sacMax].short} (${fmtKm(tr.sacDist.slice(4).reduce((s, v) => s + v, 0))}): weglos/ausgesetzt, Hände nötig.`);
  else if (tr.sacMax === 3) add('info', `T3-Abschnitte (${fmtKm(tr.sacDist[3])}): Trittsicherheit und Schwindelfreiheit nötig.`);
  if (tr.lineDist > 0) add('info', `${fmtKm(tr.lineDist)} als Luftlinie ohne Weg – Strecke und Zeit sind dort nur grob.`);
  if (S.tour.legs.some((l) => l.fallback)) add('warn', 'Für mindestens einen Abschnitt wurde kein Weg gefunden (gestrichelt). Punkt näher an einen Weg setzen.');
  if (tr.totalHours > 10) add('warn', `Sehr lange Tour (${fmtDur(tr.totalHours)}). Übernachtung oder Abkürzung einplanen?`);
  if (!tr.demOk) add('info', 'Keine Geländedaten geladen – Höhen stammen nur aus dem Routing.');
  return W;
}

// ------------------------------------------------------------------ Darstellung
function renderAll() {
  renderPlan();
  renderWeatherTab();
  renderGearTab();
  renderExport();
  profile.set(S.track, S.tour ? startOf() : null, S.pois);
}

function schedule() {
  const tr = S.track;
  const start = startOf();
  const rows = [];
  const at = (i) => new Date(start.getTime() + tr.clock[i] * 3600000);
  rows.push({ i: 0, icon: '🟢', name: S.tour.points[0]?.name || 'Start' });
  for (const p of S.pois) {
    if (['bus', 'train', 'lift', 'spring'].includes(p.kind)) continue;
    rows.push({ i: p.index, icon: { peak: '⛰️', saddle: '⛰', hut: '🏠', shelter: '🛖', water: '🚰', food: '🍽️' }[p.kind] || '•', name: p.name, ele: Number(p.tags.ele) || null });
  }
  S.tour.points.forEach((p, k) => {
    if (!p.name || k === 0 || k === S.tour.points.length - 1) return;
    rows.push({ i: nearestIndex(tr, p.lat, p.lon).index, icon: '📍', name: p.name });
  });
  const topNearEnds = tr.d[tr.maxIdx] < 200 || tr.dist - tr.d[tr.maxIdx] < 200;
  if (!topNearEnds && !rows.some((r) => r.icon === '⛰️' && Math.abs(tr.d[r.i] - tr.d[tr.maxIdx]) < 300)) rows.push({ i: tr.maxIdx, icon: '▲', name: 'Höchster Punkt' });
  rows.push({ i: tr.n - 1, icon: '🔴', name: S.tour.points[S.tour.points.length - 1]?.name || 'Ziel' });
  rows.sort((a, b) => a.i - b.i);
  return rows.map((r) => ({ ...r, d: tr.d[r.i], eleR: r.ele ?? tr.ele[r.i], time: at(r.i) }));
}

function renderPlan() {
  const box = $('tab-plan');
  const scroll = box.scrollTop;
  box.replaceChildren();
  const T = S.tour;
  const tr = S.track;
  put(box, 
    h('div.row',
      field('Datum', h('input', { type: 'date', value: T.date, onchange: (e) => { if (e.target.value) { T.date = e.target.value; onTimeChange(); } } })),
      field('Start um', h('input', { type: 'time', value: T.startTime, step: 300, onchange: (e) => { if (e.target.value) { T.startTime = e.target.value; S.settings.startTime = e.target.value; saveSettings(); onTimeChange(); } } }))),
    h('label.check', h('input', { type: 'checkbox', checked: T.overnight, onchange: (e) => { T.overnight = e.target.checked; saveSoon(); renderGearTab(); } }),
      'Mit Hüttenübernachtung (Packliste wird angepasst)'),
  );
  if (!tr) {
    put(box, h('div.note', 'Noch keine Route. Klicke in die Karte, um den Startpunkt zu setzen, und dann auf dein Ziel. '
      + 'Oder öffne eine GPX-Datei („⤓ GPX öffnen“).'));
    put(box, settingsCard());
    box.scrollTop = scroll;
    return;
  }
  const sun = sunInfo();
  const sacTotal = tr.sacDist.reduce((s, v) => s + v, 0) || 1;
  put(box, h('div.stats',
    stat('Strecke', fmtKm(tr.dist)),
    stat('Aufstieg', `↗ ${fmtM(tr.up)}`),
    stat('Abstieg', `↘ ${fmtM(tr.down)}`),
    stat('Gehzeit', fmtDur(tr.walkHours), 'reine Gehzeit nach DIN 33466 (Alpenverein), mit deinem Tempo'),
    stat('mit Pausen', fmtDur(tr.totalHours)),
    stat('Ankunft', sun ? `${fmtTime(sun.end)}` : '–'),
    stat('Höchster Punkt', fmtM(tr.maxEle)),
    stat('Tiefster Punkt', fmtM(tr.minEle)),
    stat('Schwierigkeit', tr.ferrataDist > 0 ? 'Klettersteig' : tr.sacMax ? SAC_INFO[tr.sacMax].short : 'Wege'),
    h('div.stat.wide',
      h('span', 'Anteil nach Schwierigkeit'),
      h('div.sacbar', tr.sacDist.map((v, k) => (v > 0 ? h('i', { title: `${SAC_INFO[k].label}: ${fmtKm(v)}`, style: { width: `${(v / sacTotal) * 100}%`, background: SAC_INFO[k].color } }) : null))),
    ),
  ));

  if (sun) {
    put(box, h('div.card',
      h('div.sun',
        h('div', h('span.muted', '🌅 Aufgang'), h('b', fmtTime(sun.sunrise))),
        h('div', h('span.muted', '🌇 Untergang'), h('b', fmtTime(sun.sunset))),
        h('div', h('span.muted', 'Puffer'), h('b', sun.bufferMin >= 0 ? fmtDur(sun.bufferMin / 60) : 'keiner!')),
        h('div', h('span.muted', 'Spätester Start'), h('b', fmtTime(sun.latestStart))),
        h('div', h('span.muted', 'Oben um'), h('b', `${fmtTime(sun.topTime)}`)),
        h('div', h('span.muted', 'Umkehrzeit'), h('b', fmtTime(sun.turnaround))),
      ),
      h('div.muted.small', { style: { marginTop: '6px' } }, 'Umkehrzeit: Wer bis dahin nicht am höchsten Punkt ist, sollte umdrehen, um vor Sonnenuntergang (minus 30 min) zurück zu sein.'),
    ));
  }

  const W = warnings(sun);
  if (W.length) put(box, h('h4', 'Hinweise'), W.map((w) => h(`div.warn.${w.kind === 'warn' ? '' : w.kind}`, w.text)));
  else put(box, h('div.warn.ok', 'Keine besonderen Hinweise für diese Tour.'));
  if (T.legs.some((l) => l.fallback)) {
    put(box, h('button.btn.small', { onclick: () => { for (const l of T.legs) if (l.fallback) l.dirty = true; recompute(); } }, '↻ Gestrichelte Abschnitte nochmal als Wanderweg berechnen'));
  }

  // Zeitplan
  const sched = schedule();
  put(box, h('h4', 'Zeitplan'),
    h('table.sched',
      h('tr', h('th', ''), h('th', 'Ort'), h('th.r', 'km'), h('th.r', 'Höhe'), h('th.r', 'Uhrzeit')),
      sched.map((r) => h('tr.clickable', {
        onclick: () => { map.flyTo(S.track.lon[r.i], S.track.lat[r.i], 14); profile.showIndex(r.i); map.setHover([S.track.lon[r.i], S.track.lat[r.i]]); },
      }, h('td', r.icon), h('td', r.name), h('td.r', fmtKm(r.d).replace(' km', '')), h('td.r', fmtInt(r.eleR)), h('td.r', fmtTime(r.time))))),
    S.poisState === 'loading' ? h('p.muted.small', 'Suche Hütten, Gipfel und Wasserstellen …') : null,
    S.poisState === 'error' ? h('p.muted.small', `Hütten/Gipfel konnten nicht geladen werden (${shortErr(S.poisError || '')}).`) : null,
  );
  put(box, settingsCard());
  put(box, h('h4', 'Notizen'),
    h('textarea.notes', { rows: 4, style: { width: '100%' }, placeholder: 'z. B. Parkplatz, Hüttennummer, Abkürzungen …', value: T.notes || '', oninput: (e) => { T.notes = e.target.value; saveSoon(); } }));
  box.scrollTop = scroll;
}

function stat(label, value, title) { return h('div.stat', { title }, h('span', label), h('b', value)); }

function settingsCard() {
  const T = S.tour;
  const sel = (value, options, onchange) => h('select', { onchange: (e) => onchange(Number(e.target.value)) },
    options.map(([v, label]) => h('option', { value: v, selected: Number(v) === Number(value) }, label)));
  return h('details.card',
    h('summary', '⚙️ Tempo, Pausen & Wegwahl'),
    h('div.row',
      field('Mein Tempo', sel(T.tempo, [[0.7, 'gemütlich (−30 %)'], [0.85, 'etwas langsamer (−15 %)'], [1, 'Normtempo (Alpenverein)'], [1.15, 'zügig (+15 %)'], [1.3, 'sportlich (+30 %)']],
        (v) => { T.tempo = v; S.settings.tempo = v; saveSettings(); retime(); })),
      field('Pausen', sel(T.pausePerHour, [[0, 'keine'], [5, '5 min pro Stunde'], [10, '10 min pro Stunde'], [15, '15 min pro Stunde'], [20, '20 min pro Stunde']],
        (v) => { T.pausePerHour = v; S.settings.pausePerHour = v; saveSettings(); retime(); }))),
    h('div.row',
      field('Schwierigste Wege für die Route', sel(T.sacLimit, [[1, 'T1 – Wanderweg'], [2, 'T2 – Bergweg'], [3, 'T3 – anspruchsvoller Bergweg'], [4, 'T4 – Alpinweg'], [5, 'T5'], [6, 'T6']],
        (v) => { T.sacLimit = v; S.settings.sacLimit = v; saveSettings(); rerouteAll(); })),
      field('Klettersteige', sel(T.ferrata, [[-1, 'vermeiden'], [1, 'bis A'], [2, 'bis B'], [3, 'bis C'], [4, 'bis D'], [6, 'alle']],
        (v) => { T.ferrata = v; S.settings.ferrata = v; saveSettings(); rerouteAll(); }))),
    h('p.muted.small', 'Gehzeit nach DIN 33466 (Alpenverein): 4 km/h waagrecht, 300 Höhenmeter/h bergauf, 500 Hm/h bergab – '
      + 'der größere Wert plus die Hälfte des kleineren. Das Tempo passt das an dich an.'),
  );
}

function rerouteAll() {
  pushHistory();
  for (const l of S.tour.legs) if (l.mode === 'route') l.dirty = true;
  recompute();
}

function onTimeChange() {
  saveSoon();
  renderAll();
  S.wx = { loading: true };
  scheduleWeather();
}

function renderWeatherTab() {
  const box = $('tab-weather');
  const scroll = box.scrollTop;
  box.replaceChildren();
  if (!S.track) { put(box, h('p.muted', 'Plane zuerst eine Route – dann zeige ich das Wetter am Start, am Gipfel und am Ziel, jeweils zur geplanten Uhrzeit.')); return; }
  put(box, h('div.note', `${fmtDate(S.tour.date)}, Start ${S.tour.startTime} Uhr – das Wetter wird für jeden Ort zur geplanten Ankunftszeit und für seine Höhe berechnet.`));
  const wxBox = h('div');
  renderWeather(wxBox, S.wx, { onRefresh: () => refreshWeather() });
  const bestBox = h('div');
  renderBestDays(bestBox, S.best, S.tour.date, (date) => { S.tour.date = date; onTimeChange(); });
  put(box, wxBox, h('h4', 'Bester Tag in den nächsten 16 Tagen'), bestBox);
  box.scrollTop = scroll;
}

function renderGearTab() {
  const box = $('tab-gear');
  const scroll = box.scrollTop;
  const T = S.tour;
  let evalRes = null;
  let water = null;
  if (S.track) {
    const wx = S.wx && !S.wx.loading && !S.wx.error && S.wx.mode !== 'none' ? S.wx : null;
    const ctx = buildContext({ track: S.track, wx, sun: sunInfo(), pois: S.pois, glacier: S.glacier, overnight: T.overnight, date: T.date });
    evalRes = evaluate(ctx, S.gear);
    const gap = S.poisState === 'ok' ? waterGap(S.track, S.pois) : null;
    water = waterPlan(ctx, gap);
    if (gap) {
      const nameAt = (i) => (i === 0 ? 'Start' : i === S.track.n - 1 ? 'Ziel' : (S.pois.find((p) => p.index === i)?.name || 'Wasserstelle'));
      water.gapText = gap.from === 0 && gap.to === S.track.n - 1
        ? 'Unterwegs keine sichere Wasserstelle gefunden – alles ab Start mitnehmen.'
        : `Längster Abschnitt ohne Wasserstelle: ${fmtDur(gap.hours)} (${nameAt(gap.from)} → ${nameAt(gap.to)}). Hütten/Brunnen zum Auffüllen eingerechnet.`;
    } else {
      water.gapText = 'Wasserstellen unterwegs sind noch nicht bekannt – gerechnet für die ganze Tour.';
    }
  }
  renderGear(box, {
    gear: S.gear, tourGear: T.gear, evalRes, water,
    onToggle: (id, key, value) => {
      const sel = T.gear.selected;
      const it = S.gear.find((g) => g.id === id);
      const currentOn = sel[id]?.on ?? (it.always || evalRes?.suggested.has(id));
      sel[id] = { on: currentOn, packed: !!sel[id]?.packed, [key]: value };
      if (key === 'on' && !value) sel[id].packed = false;
      saveSoon();
      renderGearTab();
    },
    onEditInventory: openInventory,
    onAddMissing: openInventory,
  });
  if (!S.track) box.prepend(h('div.note', 'Plane eine Route, dann schlage ich passende Ausrüstung vor – je nach Wetter, Jahreszeit, Höhe und Gelände.'));
  box.scrollTop = scroll;
}

function openInventory() {
  const ed = inventoryEditor(S.gear);
  openModal('Mein Ausrüstungsinventar', ed.body, [
    h('button.btn', { onclick: closeModal }, 'Abbrechen'),
    h('button.btn.primary', { onclick: async () => {
      S.gear = ed.getItems().filter((g) => g.name.trim());
      await call('gear:save', S.gear);
      closeModal();
      renderGearTab();
      toast('Inventar gespeichert.', 'ok');
    } }, 'Speichern'),
  ]);
}

// ------------------------------------------------------------------ Garmin & Export
function exportName() { return S.tour.name || 'Tour'; }
function turnaroundText() { const s = sunInfo(); return s ? fmtTime(s.turnaround) : null; }

async function fitBytes() {
  const cps = coursePoints(S.track, S.pois, S.tour.points, turnaroundText());
  return buildFit(exportName(), S.track, cps, startOf());
}

async function detectDevices() {
  S.devices = 'searching';
  renderExport();
  try { S.devices = await call('garmin:detect'); } catch { S.devices = []; }
  renderExport();
}

async function sendToDevice(dev) {
  const done = busy('Übertrage auf die Uhr …');
  try {
    const data = await fitBytes();
    const r = await call('garmin:copy', { dir: dev.path, fileName: `${asciiName(exportName())}.fit`, data });
    toast(`Auf die Uhr kopiert: ${r.path.split('/').slice(-3).join('/')}. Nach dem Abstecken unter „Kurse“ zu finden.`, 'ok', 8000);
  } catch (e) {
    toast(`Übertragung fehlgeschlagen: ${e.message}`, 'error', 8000);
  } finally { done(); }
}

async function saveFile(kind) {
  try {
    if (kind === 'fit') {
      const data = await fitBytes();
      const r = await call('file:save', { defaultName: `${asciiName(exportName())}.fit`, data, filters: [{ name: 'Garmin-Kurs (FIT)', extensions: ['fit'] }] });
      if (r.path) toast(`Gespeichert: ${r.path}`, 'ok', 6000);
    } else {
      const cps = coursePoints(S.track, S.pois, S.tour.points, turnaroundText());
      const gpx = buildGpx(exportName(), S.track, cps, `Geplant mit Wanderplaner: ${fmtKm(S.track.dist)}, ${fmtInt(S.track.up)} Hm`);
      const r = await call('file:save', { defaultName: `${asciiName(exportName())}.gpx`, data: gpx, filters: [{ name: 'GPX-Track', extensions: ['gpx'] }] });
      if (r.path) toast(`Gespeichert: ${r.path}`, 'ok', 6000);
    }
  } catch (e) { toast(`Speichern fehlgeschlagen: ${e.message}`, 'error'); }
}

function renderExport() {
  const box = $('tab-export');
  const scroll = box.scrollTop;
  box.replaceChildren();
  if (!S.track) { put(box, h('p.muted', 'Plane zuerst eine Route – dann kannst du sie hier auf deine Garmin übertragen.')); return; }
  const cps = coursePoints(S.track, S.pois, S.tour.points, turnaroundText());

  put(box, h('h4', 'Direkt auf die Uhr'));
  if (S.devices === null || S.devices === 'searching') {
    put(box, h('p.muted', S.devices === 'searching' ? 'Suche angeschlossene Garmin …' : ''));
    if (S.devices === null) detectDevices();
  } else if (S.devices.length) {
    for (const dev of S.devices) {
      put(box, h('div.device', h('span', '⌚ ', h('b', dev.label)), h('button.btn.primary.small', { onclick: () => sendToDevice(dev) }, 'An Uhr senden')));
    }
  } else {
    put(box, h('p.muted.small', 'Keine Garmin gefunden. Uhr per USB anschließen, im Dateimanager einmal öffnen, dann „Uhr suchen“ klicken.'));
  }
  put(box, h('button.btn.small', { onclick: detectDevices }, '🔄 Uhr suchen'));

  put(box, h('h4', 'Als Datei speichern'),
    h('div.row',
      h('button.btn.primary', { onclick: () => saveFile('fit') }, '⌚ Garmin-Kurs (.fit)'),
      h('button.btn', { onclick: () => saveFile('gpx') }, 'GPX-Datei (.gpx)')),
    h('p.muted.small', 'Die FIT-Datei ist für Garmin am besten: Gipfel, Hütten und Wasserstellen erscheinen als Wegpunkte mit Entfernungsangabe, '
      + 'und ClimbPro zeigt die Anstiege. GPX geht auch mit anderen Apps.'));

  put(box, h('details.card', { open: true },
    h('summary', 'So kommt die Tour auf die Uhr'),
    h('ol.howto',
      h('li', 'Uhr mit dem USB-Kabel an den PC anschließen.'),
      h('li', 'Oben auf „An Uhr senden“ klicken. Die Datei landet im Ordner GARMIN/NewFiles.'),
      h('li', 'Uhr abstecken. Die Tour findest du dann unter Navigation → Kurse.')),
    h('p.small', 'Ohne Kabel: „.fit“ speichern, auf ', h('a', { href: 'https://connect.garmin.com/modern/courses', target: '_blank' }, 'connect.garmin.com'),
      ' unter Training & Planung → Kurse → „Kurs importieren“ hochladen und die Uhr synchronisieren.')));

  put(box, h('h4', `Wegpunkte auf der Uhr (${cps.length})`),
    cps.length ? h('table.sched', cps.map((c) => h('tr', h('td', c.name), h('td.r', fmtKm(c.d)), h('td.r', fmtTime(new Date(startOf().getTime() + c.t * 1000)))))) : h('p.muted.small', 'Keine.'));

  put(box, h('h4', 'Tourenzettel für Angehörige'),
    h('p.small', 'Ein Blatt mit Karte, Höhenprofil, Zeitplan, geplanter Rückkehr und Notrufnummern – zum Ausdrucken oder Verschicken.'),
    h('div.row',
      field('Dein Name', h('input', { value: S.settings.person, oninput: (e) => { S.settings.person = e.target.value; saveSettings(); } })),
      field('Deine Handynummer', h('input', { value: S.settings.phone, oninput: (e) => { S.settings.phone = e.target.value; saveSettings(); } }))),
    field('Mit dabei / Notfallkontakt', h('input', { value: S.settings.contact, oninput: (e) => { S.settings.contact = e.target.value; saveSettings(); } })),
    h('div.row', h('button.btn', { onclick: makeSheet }, '🖨️ Tourenzettel als PDF')));
  box.scrollTop = scroll;
}

async function snapshot(canvas, before) {
  if (before) await before();
  return canvas.toDataURL('image/png');
}

async function makeSheet() {
  const tr = S.track;
  const done = busy('Tourenzettel wird erstellt …');
  try {
    map.fitBbox(tr.bbox, { duration: 0 });
    await new Promise((r) => map.map.once('idle', r));
    const mapImg = await new Promise((resolve) => {
      map.map.once('render', () => resolve(map.map.getCanvas().toDataURL('image/jpeg', 0.85)));
      map.map.triggerRepaint();
    });
    const profImg = await snapshot($('profile'));
    const sun = sunInfo();
    const sched = schedule();
    const T = S.tour;
    const huts = S.pois.filter((p) => p.kind === 'hut');
    const html = `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>${esc(T.name)}</title>
<style>body{font-family:system-ui,sans-serif;font-size:11pt;color:#222;margin:0}h1{font-size:18pt;margin:0 0 2mm}
.meta{color:#555;margin-bottom:4mm}img{width:100%;border:1px solid #ccc;border-radius:2mm}
table{border-collapse:collapse;width:100%;margin:2mm 0}td,th{border-bottom:1px solid #ddd;padding:1.2mm 2mm;text-align:left}
.r{text-align:right}.box{border:2px solid #b3261e;border-radius:2mm;padding:3mm;margin:4mm 0}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:2mm;margin:3mm 0}.grid div{background:#f3f1ec;padding:2mm;border-radius:1.5mm}
.grid b{display:block;font-size:13pt}h2{font-size:12pt;margin:5mm 0 1mm}</style></head><body>
<h1>${esc(T.name)}</h1>
<div class="meta">${esc(fmtDate(T.date))} · Start ${esc(T.startTime)} Uhr · geplante Rückkehr <b>ca. ${esc(fmtTime(sun?.end))} Uhr</b></div>
<div class="grid"><div>Strecke<b>${esc(fmtKm(tr.dist))}</b></div><div>Aufstieg<b>${esc(fmtM(tr.up))}</b></div>
<div>Gehzeit inkl. Pausen<b>${esc(fmtDur(tr.totalHours))}</b></div><div>Höchster Punkt<b>${esc(fmtM(tr.maxEle))}</b></div></div>
<div class="box"><b>Wer ist unterwegs:</b> ${esc(S.settings.person || '_______________')} · Handy: ${esc(S.settings.phone || '_______________')}<br>
<b>Mit dabei / Kontakt:</b> ${esc(S.settings.contact || '_______________')}<br>
<b>Wenn bis ca. ${esc(fmtTime(sun ? new Date(sun.end.getTime() + 2 * 3600000) : null))} Uhr keine Nachricht kam:</b> anrufen, dann Notruf.<br>
<b>Notruf:</b> 112 (Europa, Bayern: Bergwacht) · <b>Österreich Alpinnotruf: 140</b> · Schweiz Rega: 1414</div>
<img src="${mapImg}" style="height:88mm;object-fit:cover">
<img src="${profImg}" style="margin-top:2mm;height:34mm;object-fit:fill">
<h2>Zeitplan</h2><table><tr><th>Ort</th><th class="r">km</th><th class="r">Höhe</th><th class="r">Uhrzeit</th></tr>
${sched.map((r) => `<tr><td>${esc(r.name)}</td><td class="r">${esc(fmtKm(r.d))}</td><td class="r">${esc(fmtInt(r.eleR))} m</td><td class="r">${esc(fmtTime(r.time))}</td></tr>`).join('')}</table>
${huts.length ? `<h2>Hütten unterwegs</h2><p>${huts.map((p) => `${esc(p.name)}${p.tags.phone ? ` (Tel. ${esc(p.tags.phone)})` : ''}`).join(' · ')}</p>` : ''}
${T.notes ? `<h2>Notizen</h2><p>${esc(T.notes).replace(/\n/g, '<br>')}</p>` : ''}
<p style="color:#888;font-size:8pt">Erstellt mit Wanderplaner. Kartendaten © OpenStreetMap-Mitwirkende u. a. Zeiten sind Schätzungen.</p>
</body></html>`;
    const r = await call('print:pdf', { html, defaultName: `Tourenzettel_${asciiName(T.name)}.pdf` });
    if (r.path) toast(`PDF gespeichert: ${r.path}`, 'ok', 6000);
  } catch (e) {
    toast(`Tourenzettel fehlgeschlagen: ${e.message}`, 'error');
  } finally { done(); }
}

// ------------------------------------------------------------------ Touren öffnen / Bibliothek / GPX
function openTour(t, opts = {}) {
  S.tour = t;
  t.gear ||= { selected: {} };
  t.legs ||= [];
  t.points ||= [];
  S.track = null; S.pois = []; S.poisState = 'none'; S.glacier = false; S.wx = null; S.best = null; S.history = [];
  $('tour-name').value = t.name;
  document.title = `${t.name} – Wanderplaner`;
  map.setPois([]);
  recompute({ fit: true, noSave: !opts.save });
}

async function openLibrary() {
  const body = h('div', h('p.muted', 'Lade …'));
  openModal('Meine Touren', body, []);
  let tours = [];
  try { tours = await call('tours:list'); } catch (e) { body.replaceChildren(h('div.warn.bad', e.message)); return; }
  const render = () => {
    body.replaceChildren();
    if (!tours.length) { put(body, h('p.muted', 'Noch keine gespeicherten Touren.')); return; }
    for (const t of tours) {
      const s = t.summary;
      let confirmDel = false;
      const delBtn = h('button.btn.small.danger', { onclick: async () => {
        if (!confirmDel) { confirmDel = true; delBtn.textContent = 'Wirklich löschen?'; return; }
        await call('tours:delete', { id: t.id });
        tours = tours.filter((x) => x.id !== t.id);
        if (S.tour.id === t.id) openTour(newTour());
        render();
      } }, 'Löschen');
      put(body, h('div.lib-row',
        h('div', h('div.lib-name', { onclick: async () => { closeModal(); const full = await call('tours:load', { id: t.id }); if (full) openTour(full); } }, t.name || 'Ohne Namen'),
          h('div.muted.small', `${fmtDate(t.date)}${s ? ` · ${fmtKm(s.dist)} · ↗ ${fmtM(s.up)} · ${fmtDur(s.hours)} · max. ${fmtM(s.maxEle)}` : ''}`)),
        h('button.btn.small', { onclick: async () => {
          const full = await call('tours:load', { id: t.id });
          if (!full) return;
          full.id = uid(); full.name = `${full.name} (Kopie)`; full.created = Date.now();
          await call('tours:save', full);
          tours = await call('tours:list');
          render();
        } }, 'Kopieren'),
        delBtn));
    }
  };
  render();
}

async function importGpx() {
  try {
    const r = await call('file:openGpx');
    if (r.canceled) return;
    const g = parseGpx(r.text);
    const t = newTour();
    t.name = g.name || r.name;
    const a = g.coords[0];
    const b = g.coords[g.coords.length - 1];
    t.points = [{ id: uid(), lat: a[1], lon: a[0] }, { id: uid(), lat: b[1], lon: b[0] }];
    t.legs = [{ mode: 'track', coords: g.coords, segs: [{ i0: 0, i1: g.coords.length - 1, sac: 0 }], dirty: false }];
    openTour(t, { save: true });
    toast(`„${t.name}“ geöffnet (${g.coords.length} Punkte). Schwierigkeitsgrade sind bei importierten Tracks nicht bekannt.`, 'ok', 7000);
  } catch (e) { toast(`GPX konnte nicht gelesen werden: ${e.message}`, 'error'); }
}

// ------------------------------------------------------------------ Dialog
function openModal(title, body, foot) {
  $('modal-title').textContent = title;
  $('modal-body').replaceChildren(body);
  $('modal-foot').replaceChildren(...(foot || []));
  $('modal').hidden = false;
}
function closeModal() { $('modal').hidden = true; }

// ------------------------------------------------------------------ Start
function pointPopup(i) {
  const T = S.tour;
  const p = T.points[i];
  const last = T.points.length - 1;
  const legIn = T.legs[i - 1];
  const content = h('div.pt-pop',
    h('b', i === 0 ? 'Start' : i === last ? 'Ziel' : `Zwischenpunkt ${i}`),
    field('Name (erscheint auf der Garmin)', h('input', { type: 'text', value: p.name || '', placeholder: 'z. B. Abzweig Steig',
      onchange: (e) => { p.name = e.target.value.trim(); saveSoon(); renderAll(); } })),
    legIn && legIn.mode !== 'track' ? h('div.row',
      h('span.muted.small', 'Weg hierher:'),
      h(`button.btn.small${legIn.mode === 'route' ? '.primary' : ''}`, { onclick: () => setLegMode(i - 1, 'route') }, 'Wanderweg'),
      h(`button.btn.small${legIn.mode === 'line' ? '.primary' : ''}`, { onclick: () => setLegMode(i - 1, 'line') }, 'Luftlinie')) : null,
    legIn?.error ? h('div.warn.small', `Kein Weg gefunden: ${shortErr(legIn.error)}`) : null,
    h('div.row', h('button.btn.small.danger', { onclick: () => { map.closePopup(); deletePoint(i); } }, 'Punkt löschen')),
  );
  map.popup([p.lon, p.lat], content);
}

function setupUI() {
  $('tour-name').addEventListener('input', (e) => {
    S.tour.name = e.target.value;
    document.title = `${S.tour.name || 'Tour'} – Wanderplaner`;
    saveSoon();
  });
  $('btn-new').onclick = async () => { await saveNow(); openTour(newTour()); };
  $('btn-library').onclick = openLibrary;
  $('btn-import').onclick = importGpx;
  $('btn-undo').onclick = undo;
  $('btn-reverse').onclick = reverseRoute;
  $('btn-loop').onclick = closeLoop;
  $('btn-clear').onclick = clearAll;
  $('btn-fit').onclick = () => { if (S.track) map.fitBbox(S.track.bbox); };
  $('modal-close').onclick = closeModal;
  $('modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeModal(); map.closePopup(); }
    if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) { e.preventDefault(); undo(); }
  });

  document.querySelectorAll('.tabs button').forEach((b) => {
    b.onclick = () => {
      document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('active', x === b));
      document.querySelectorAll('.tab-body').forEach((x) => { x.hidden = x.id !== `tab-${b.dataset.tab}`; });
    };
  });

  const baseSel = $('base-select');
  for (const b of BASES) baseSel.append(h('option', { value: b.id, selected: b.id === S.settings.base }, b.name));
  baseSel.onchange = () => { S.settings.base = baseSel.value; map.setBase(baseSel.value); saveSettings(); };
  for (const [id, key, layer] of [['ov-hiking', 'hiking', 'hiking'], ['ov-hillshade', 'hillshade', 'hillshade'], ['ov-3d', 'terrain3d', 'terrain3d']]) {
    const el = $(id);
    el.checked = !!S.settings[key];
    el.onchange = () => { S.settings[key] = el.checked; map.setOverlay(layer, el.checked); saveSettings(); };
  }
  document.querySelectorAll('input[name=newmode]').forEach((r) => {
    r.checked = r.value === S.settings.newMode;
    r.onchange = () => { if (r.checked) { S.settings.newMode = r.value; saveSettings(); } };
  });

  // Ortssuche
  const search = $('search');
  const results = $('search-results');
  search.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter' || !search.value.trim()) return;
    results.hidden = false;
    results.replaceChildren(h('div.muted', 'Suche …'));
    try {
      const list = await call('geo:search', { q: search.value.trim() });
      results.replaceChildren(...(list.length ? list.map((r) => h('div', { onclick: () => { map.flyTo(r.lon, r.lat, 14); results.hidden = true; } }, r.name))
        : [h('div.muted', 'Nichts gefunden.')]));
    } catch (err) { results.replaceChildren(h('div.muted', `Suche fehlgeschlagen: ${shortErr(err.message)}`)); }
  });
  search.addEventListener('blur', () => setTimeout(() => { results.hidden = true; }, 200));

  // Legende
  $('legend').append(
    ...SAC_INFO.map((s) => h('span', h('i', { style: { background: s.color } }), s.short === '–' ? 'Weg/Straße' : s.short)),
    h('span', h('i', { style: { background: FERRATA_COLOR } }), 'Klettersteig'),
    h('span', h('i', { style: { background: '#9e9e9e' } }), 'Luftlinie'),
  );
}

async function init() {
  try { S.settings = { ...DEFAULT_SETTINGS, ...(await call('settings:load')) }; } catch { /* Standard */ }
  try {
    const g = await call('gear:load');
    if (Array.isArray(g) && g.length) S.gear = g;
    else { S.gear = clone(DEFAULT_GEAR); await call('gear:save', S.gear); }
  } catch { S.gear = clone(DEFAULT_GEAR); }

  try {
    map = createMap();
  } catch (e) {
    $('map').append(h('div.note', { style: { margin: '80px auto', maxWidth: '520px' } },
      'Die Karte konnte nicht gestartet werden (WebGL/Grafiktreiber). ',
      'Bitte prüfe, ob der Grafiktreiber installiert ist (Pop!_OS: System76-Treiber bzw. NVIDIA-Treiber im Pop!_Shop). ',
      `Technische Meldung: ${e.message?.slice(0, 200)}`));
    throw e;
  }
  profile = new Profile($('profile'), $('profile-tip'), { onHover: (ll) => map.setHover(ll) });
  setupUI();
  await afterMap();
}

function createMap() {
  return new MapView($('map'), {
    center: S.settings.center, zoom: S.settings.zoom,
    onMapClick: (ll) => {
      if (map._popup?.isOpen()) { map.closePopup(); return; }
      addPoint(ll);
    },
    onRouteClick: (ll) => {
      if (map._popup?.isOpen()) { map.closePopup(); return; }
      insertPoint(ll);
    },
    onRouteHover: (ll) => {
      if (!ll || !S.track) { profile.showIndex(null); map.setHover(null); return; }
      const n = nearestIndex(S.track, ll.lat, ll.lng);
      profile.showIndex(n.index);
      map.setHover([S.track.lon[n.index], S.track.lat[n.index]]);
    },
    onPointClick: (i) => pointPopup(i),
    onPointDrag: (i, ll) => movePoint(i, ll),
    onPoiClick: (p) => map.popup([p.lon, p.lat], poiPopup(p, S.track, startOf())),
    onMoveEnd: (c, z) => { S.settings.center = [c.lng, c.lat]; S.settings.zoom = z; saveSettings(); },
  });
}

async function afterMap() {
  await map.ready;
  map.setBase(S.settings.base);
  map.setOverlay('hiking', S.settings.hiking);
  map.setOverlay('hillshade', S.settings.hillshade);
  if (S.settings.terrain3d) map.setOverlay('terrain3d', true);

  let tour = null;
  if (S.settings.lastTourId) { try { tour = await call('tours:load', { id: S.settings.lastTourId }); } catch { /* neu */ } }
  openTour(tour || newTour());
  window.__wp = { S, map, profile, addPoint, recompute }; // für Tests
}

window.addEventListener('error', (e) => console.error('Fehler:', e.message));
init().catch((e) => { console.error(e); toast(`Start fehlgeschlagen: ${e.message}`, 'error', 10000); });
