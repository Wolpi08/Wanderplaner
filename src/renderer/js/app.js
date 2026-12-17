// Wanderplaner – Hauptsteuerung der Oberfläche
import { call, onEvent } from './api.js';
import {
  h, put, toast, debounce, uid, fmtKm, fmtM, fmtInt, fmt1, fmt2, fmtDur, fmtTime, fmtDate, localIsoDate, addDays,
  SAC_INFO, FERRATA_COLOR, GLACIER_COLOR, asciiName, esc,
} from './util.js';
import { MapView, BASES } from './map.js';
import { Profile, SLOPE_PROFILE } from './profile.js';
import { analyse, nearestIndex, markGlaciers, specialSections, steepRuns } from './analysis.js';
import { applySchedule, stageSun, stays as stayList, STAYS } from './stages.js';
import { weatherPoints, loadWeather, renderWeather, loadBestDays, renderBestDays } from './weather.js';
import { loadPois, waterGap, poiPopup, bailouts } from './pois.js';
import { DEFAULT_GEAR, GEAR_VERSION, migrateGear, buildContext, evaluate, waterPlan, renderGear, inventoryEditor, packWeightKg, categoryList, LOCKED_CATS, resetGearEditor } from './gear.js';
import { foodPlan, renderFood } from './food.js';
import { coursePoints, buildGpx, buildFit, parseGpx, fullRange, stageRange } from './export.js';
import { loadAvalanche, renderAvalanche, relevantLevel, LEVELS } from './avalanche.js';
import { tempoDialog, toastApplied } from './calib.js';
import { SLOPE_CLASSES } from './dem.js';
import { $t, LOCALE, LANG, tx, translateDom } from './i18n.js';

const $ = (id) => document.getElementById(id);
const clone = (o) => JSON.parse(JSON.stringify(o));

const DEFAULT_SETTINGS = {
  base: 'otm', hiking: true, hillshade: false, terrain3d: false, slope: false, center: [11.05, 47.45], zoom: 10,
  tempo: 1, pausePerHour: 10, sacLimit: 3, ferrata: -1, startTime: '08:00', newMode: 'route',
  person: '', phone: '', contact: '', bodyKg: 75, gearVersion: 0, tempoLearned: false, precise: true, lang: 'auto', routingUrl: '',
  gearCategories: null, gearTemplates: [],
};

const S = {
  settings: { ...DEFAULT_SETTINGS },
  gear: [],
  tour: null,
  track: null,
  stages: [],
  pois: [],
  glaciers: [],
  sections: [],
  poisState: 'none', // none | loading | ok | error
  wx: null,
  best: null,
  avalanche: null,
  history: [],
  gen: 0,
  lastSaved: null,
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
const multi = () => S.stages.length > 1;
const month = () => Number(S.tour.date.slice(5, 7));

// Standardname einer neuen Tour (in beiden Sprachen erkennen)
const isDefaultName = (n) => !n || n === 'Neue Tour' || n === 'New tour'; // i18n-skip

function newTour() {
  return {
    id: uid(), name: $t('Neue Tour'), date: addDays(localIsoDate(), 1), startTime: S.settings.startTime, stageTimes: {},
    points: [], legs: [], tempo: S.settings.tempo, pausePerHour: S.settings.pausePerHour,
    sacLimit: S.settings.sacLimit, ferrata: S.settings.ferrata, overnight: false, notes: '',
    gear: { selected: {} }, created: Date.now(),
  };
}

function tourSummary() {
  const t = S.track;
  return t ? { dist: t.dist, up: t.up, down: t.down, hours: t.totalHours, maxEle: t.maxEle, days: S.stages.length } : null;
}

async function saveNow() {
  const T = S.tour;
  if (!T || (T.points.length === 0 && isDefaultName(T.name))) return;
  T.summary = tourSummary();
  try {
    await call('tours:save', T);
    if (S.settings.lastTourId !== T.id) { S.settings.lastTourId = T.id; saveSettings(); }
  } catch (e) { toast($t('Speichern fehlgeschlagen: {0}', e.message), 'error'); }
}
const saveSoon = debounce(saveNow, 700);

// ------------------------------------------------------------------ Punkte & Teilstrecken
function pushHistory() {
  S.history.push(JSON.stringify({ points: S.tour.points, legs: S.tour.legs }));
  if (S.history.length > 40) S.history.shift();
}
function newLeg(mode) { return { mode, coords: null, segs: null, dirty: true }; }

function addPoint(ll, props = {}) {
  pushHistory();
  const T = S.tour;
  T.points.push({ id: uid(), lat: ll.lat, lon: ll.lng, ...props });
  if (T.points.length > 1) T.legs.push(newLeg(S.settings.newMode));
  recompute();
}

// Alle Teilstrecken, die nahe an einer Stelle vorbeiführen (bei Hin- und Rückweg auf demselben Weg mehrere)
function legsNear(ll) {
  const tr = S.track;
  if (!tr) return [];
  const best = new Map();
  const cosLat = Math.cos((ll.lat * Math.PI) / 180);
  for (let i = 0; i < tr.n; i++) {
    const d = Math.hypot((tr.lat[i] - ll.lat) * 111320, (tr.lon[i] - ll.lng) * 111320 * cosLat);
    const l = tr.leg[i];
    if (!best.has(l) || d < best.get(l)) best.set(l, d);
  }
  const min = Math.min(...best.values());
  return [...best.entries()].filter(([, d]) => d <= min + 25).sort((a, b) => a[0] - b[0]).map(([l]) => l);
}

function legLabel(j) {
  const T = S.tour;
  const name = (k) => T.points[k]?.name || (k === 0 ? $t('Start') : k === T.points.length - 1 ? $t('Ziel') : $t('Punkt {0}', k));
  return $t('Abschnitt {0}: {1} → {2}', j + 1, name(j), name(j + 1));
}

function insertPoint(ll, props = {}, legIdxForced = null) {
  const T = S.tour;
  if (!S.track) return addPoint(ll, props);
  const legIdx = legIdxForced ?? S.track.leg[nearestIndex(S.track, ll.lat, ll.lng).index];
  const leg = T.legs[legIdx];
  if (!leg) return addPoint(ll, props);
  if (leg.mode === 'track') { toast($t('Ein importierter Track kann nicht geteilt werden. Neue Punkte bitte am Ende anhängen.')); return; }
  pushHistory();
  T.points.splice(legIdx + 1, 0, { id: uid(), lat: ll.lat, lon: ll.lng, ...props });
  T.legs.splice(legIdx, 1, newLeg(leg.mode), newLeg(leg.mode));
  recompute();
}

function movePoint(i, ll) {
  pushHistory();
  const T = S.tour;
  Object.assign(T.points[i], { lat: ll.lat, lon: ll.lng });
  for (const leg of [T.legs[i - 1], T.legs[i]]) if (leg) { leg.dirty = true; delete leg.alt; }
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

function setStay(i, stay) {
  pushHistory();
  const p = S.tour.points[i];
  if (stay) { p.overnight = true; p.stay = stay; } else { delete p.overnight; delete p.stay; }
  map.closePopup();
  recompute({ noRoute: true });
}

// Übernachtung an einer Hütte: Punkt dort einfügen (oder vorhandenen Punkt markieren)
function stayAtPoi(p) {
  map.closePopup();
  const T = S.tour;
  const stay = p.tags.tourism === 'alpine_hut' ? 'huette' : p.tags.tourism === 'wilderness_hut' ? 'winterraum' : 'biwak';
  const existing = T.points.findIndex((q, k) => k > 0 && k < T.points.length - 1
    && Math.hypot((q.lat - p.lat) * 111320, (q.lon - p.lon) * 75000) < 120);
  if (existing > 0) {
    T.points[existing].name ||= p.name;
    setStay(existing, stay);
    return;
  }
  insertPoint({ lat: p.lat, lng: p.lon }, { name: p.name, overnight: true, stay });
  toast($t('Übernachtung in „{0}“ eingeplant – die Tour ist jetzt in Etappen aufgeteilt.', p.name), 'ok', 6000);
}

function straight(a, b) {
  return { coords: [[a.lon, a.lat, null], [b.lon, b.lat, null]], segs: [{ i0: 0, i1: 1, sac: 0 }] };
}

function undo() {
  const snap = S.history.pop();
  if (!snap) { toast($t('Nichts mehr rückgängig zu machen.')); return; }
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
  if (T.points.length < 2) { toast($t('Erst Start und mindestens ein Ziel setzen.')); return; }
  const s = T.points[0];
  addPoint({ lat: s.lat, lng: s.lon });
}

function clearAll() {
  if (!S.tour.points.length) return;
  pushHistory();
  S.tour.points = [];
  S.tour.legs = [];
  recompute();
  toast($t('Route gelöscht – mit „↶ Zurück“ wiederherstellbar.'));
}

// ------------------------------------------------------------------ Berechnung
function applyStages() {
  if (!S.track) { S.stages = []; return; }
  S.stages = applySchedule(S.track, S.tour);
  if (S.glaciers.length) markGlaciers(S.track, S.glaciers);
  S.sections = specialSections(S.track);
}

async function recompute(opts = {}) {
  const gen = ++S.gen;
  const T = S.tour;
  map.setPoints(T.points, T.legs.map((l) => l.mode));
  $('map-hint').hidden = T.points.length > 0;
  map.closePopup();

  const dirty = T.legs.filter((l) => l.dirty).length;
  if (dirty) {
    const done = busy(dirty > 1 ? $t('Route wird berechnet ({0} Abschnitte) …', dirty) : $t('Route wird berechnet …'));
    try {
      for (let i = 0; i < T.legs.length; i++) {
        const leg = T.legs[i];
        if (!leg.dirty) continue;
        const a = T.points[i];
        const b = T.points[i + 1];
        if (leg.mode === 'route') {
          try {
            const r = await call('route:leg', { from: a, to: b, sacLimit: T.sacLimit, ferrata: T.ferrata, alt: leg.alt || 0, server: S.settings.routingUrl });
            if (gen !== S.gen) return;
            Object.assign(leg, { coords: r.coords, segs: r.segs, fallback: false, error: null });
          } catch (e) {
            if (gen !== S.gen) return;
            Object.assign(leg, straight(a, b), { fallback: true, error: e.message });
            toast($t('Abschnitt als Luftlinie eingezeichnet: {0}.', shortErr(e.message)), 'error', 9000);
          }
        } else if (leg.mode === 'line') {
          Object.assign(leg, straight(a, b), { fallback: false, error: null });
        }
        leg.dirty = false;
      }
    } finally { done(); }
  }
  if (gen !== S.gen) return;

  const done = busy($t('Höhenprofil wird berechnet …'));
  try {
    S.track = T.legs.length ? await analyse(T.legs, { tempo: T.tempo, pausePerHour: T.pausePerHour }) : null;
  } catch (e) {
    console.error(e);
    toast($t('Auswertung fehlgeschlagen: {0}', e.message), 'error');
    S.track = null;
  } finally { done(); }
  if (gen !== S.gen) return;

  applyStages();
  map.setTrack(S.track);
  reindexPois();
  renderAll();
  if (opts.fit && S.track) map.fitBbox(S.track.bbox);
  else if (opts.fit && T.points.length === 1) map.flyTo(T.points[0].lon, T.points[0].lat, 13);
  if (!opts.noSave) saveSoon();
  S.wx = S.track ? { loading: true } : null;
  scheduleExtras();
}

function shortErr(msg) {
  if (/not mapped|not found|no route|position/i.test(msg)) return $t('Punkt liegt zu weit weg von einem Weg');
  if (/watchdog|killed/i.test(msg)) return $t('kein passender Wanderweg gefunden – Ziel evtl. schwer erreichbar oder schwieriger als eingestellt. Tipp: Zwischenpunkt auf einen Weg setzen oder unter „Tempo, Pausen & Wegwahl“ schwierigere Wege erlauben');
  if (/minutely.*limit/i.test(msg)) return $t('zu viele Anfragen in kurzer Zeit – in einer Minute nochmal versuchen');
  if (/(daily|hourly).*limit/i.test(msg)) return $t('Tageslimit des Dienstes erreicht – morgen wieder verfügbar');
  if (/timeout|busy|aborted/i.test(msg)) return $t('Dienst antwortet nicht – später nochmal versuchen');
  if (/net::|fetch|ENOTFOUND|ECONN/i.test(msg)) return $t('keine Internetverbindung');
  return msg.slice(0, 80);
}

// Nur Zeiten neu berechnen (Tempo, Pausen, Startzeiten) – ohne neues Routing
async function retime() {
  const T = S.tour;
  if (!T.legs.length) { renderAll(); return; }
  S.track = await analyse(T.legs, { tempo: T.tempo, pausePerHour: T.pausePerHour });
  applyStages();
  map.setTrack(S.track);
  reindexPois();
  renderAll();
  saveSoon();
  S.wx = { loading: true };
  scheduleWeather();
}
function reschedule() {
  if (!S.track) { renderAll(); return; }
  applyStages();
  renderAll();
  saveSoon();
  S.wx = { loading: true };
  scheduleWeather();
}

function reindexPois() {
  if (!S.track) { S.pois = []; map.setPois([]); return; }
  S.pois = S.pois.map((p) => { const n = nearestIndex(S.track, p.lat, p.lon); return { ...p, index: n.index, off: n.dist }; })
    .filter((p) => p.off < 300);
}

// Zweiter Durchgang mit dem bayerischen 1-m-Geländemodell (lädt fehlende Kacheln im Hintergrund)
async function refinePrecise() {
  const gen = S.gen;
  const T = S.tour;
  if (!S.settings.precise || !S.track || !T.legs.length) return;
  const [s, w, n, e] = S.track.bbox;
  if (e < 8.9 || w > 13.95 || n < 47.2 || s > 50.6) return; // nicht in Bayern
  const done = busy($t('Lade genaue Höhendaten Bayern (1 m) …'));
  const off = onEvent('dgm1:progress', (p) => { if (gen === S.gen) $('status-text').textContent = $t('Lade genaue Höhendaten Bayern (1 m): {0}/{1} km² …', p.done, p.total); });
  try {
    const tr = await analyse(T.legs, { tempo: T.tempo, pausePerHour: T.pausePerHour, precise: true });
    if (gen !== S.gen || !tr?.precise) return;
    S.track = tr;
    applyStages();
    map.setTrack(S.track);
    reindexPois();
    renderAll();
    if (S.settings.slope) map.refreshSlope();
  } catch (err) {
    console.warn('DGM1', err);
  } finally { off(); done(); }
}

const scheduleExtras = debounce(async () => {
  await Promise.all([refinePrecise(), refreshPois()]);
  await refreshWeather();
  refreshAvalanche();
  refreshBest();
}, 500);
const scheduleWeather = debounce(() => { refreshWeather(); refreshBest(); refreshAvalanche(); }, 400);

async function refreshPois() {
  const gen = S.gen;
  if (!S.track) { S.pois = []; S.glaciers = []; S.poisState = 'none'; map.setPois([]); return; }
  S.poisState = 'loading';
  const done = busy($t('Hütten, Gipfel, Wasserstellen und Gletscher werden gesucht …'));
  try {
    const r = await loadPois(S.track);
    if (gen !== S.gen) return;
    S.pois = r.list;
    S.glaciers = r.glaciers || [];
    markGlaciers(S.track, S.glaciers);
    S.sections = specialSections(S.track);
    map.setTrack(S.track);
    S.poisState = 'ok';
    if (isDefaultName(S.tour.name)) {
      const peak = S.pois.filter((p) => p.kind === 'peak' && p.tags.name)
        .sort((a, b) => Math.abs(a.index - S.track.maxIdx) - Math.abs(b.index - S.track.maxIdx))[0];
      if (peak && Math.abs(S.track.d[peak.index] - S.track.d[S.track.maxIdx]) < 500) {
        S.tour.name = peak.name;
        $('tour-name').value = peak.name;
        document.title = $t('{0} – Wanderplaner', peak.name);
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
  const done = busy($t('Wetter wird geladen …'));
  try {
    const pts = weatherPoints(S.track, S.stages, S.pois);
    const wx = await loadWeather(S.stages, pts);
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
    const maxH = Math.max(...S.stages.map((s) => s.totalHours));
    const days = await loadBestDays(S.track, S.tour.startTime, maxH, S.stages.length);
    if (gen !== S.gen) return;
    S.best = days;
  } catch (e) {
    if (gen !== S.gen) return;
    S.best = { error: $t('Vergleich nicht möglich: {0}', shortErr(e.message)) };
  }
  renderWeatherTab();
}

async function refreshAvalanche() {
  const gen = S.gen;
  if (!S.track) { S.avalanche = null; return; }
  const m = month();
  if (m >= 7 && m <= 9) { S.avalanche = { status: 'none', summer: true }; return; }
  S.avalanche = { loading: true };
  try {
    const av = await loadAvalanche(S.track, S.tour.date);
    if (gen !== S.gen) return;
    S.avalanche = av;
  } catch (e) {
    if (gen !== S.gen) return;
    S.avalanche = { error: shortErr(e.message) };
  }
  renderAll();
}

// ------------------------------------------------------------------ Hinweise
function warnings() {
  const W = [];
  const tr = S.track;
  const add = (kind, text) => W.push({ kind, text });
  S.stages.forEach((st) => {
    const sun = stageSun(tr, st);
    if (!sun) return;
    const pre = multi() ? $t('Tag {0}: ', st.index + 1) : '';
    if (sun.bufferMin < 0) add('bad', $t('{0}Ankunft ({1}) erst nach Sonnenuntergang ({2})! Spätestens um {3} starten.', pre, fmtTime(sun.end), fmtTime(sun.sunset), fmtTime(sun.latestStart)));
    else if (sun.bufferMin < 45) add('warn', $t('{0}Knapp: nur {1} min bis Sonnenuntergang. Stirnlampe mitnehmen.', pre, fmtInt(sun.bufferMin)));
    if (sun.startBeforeSunrise) add('info', $t('{0}Start vor Sonnenaufgang ({1}) – Stirnlampe nötig.', pre, fmtTime(sun.sunrise)));
  });
  const wx = S.wx;
  if (wx?.mode === 'forecast') {
    const a = wx.agg;
    const from = a.thunderFrom ? $t(' ab ca. {0} Uhr{1}', Number(a.thunderFrom.slice(11, 13)), multi() ? ` (${fmtDate(a.thunderFrom.slice(0, 10))})` : '') : '';
    if (a.thunder === 2) add('bad', $t('⚡ Gewitterrisiko{0}. Früher starten, vorher wieder in sicherem Gelände sein – oder Tour verschieben.', from));
    else if (a.thunder === 1) add('warn', $t('⚡ Gewitter nicht ausgeschlossen{0}. Wetter beobachten.', from));
    if (a.maxGust >= 60) add('bad', $t('💨 Sturmböen bis {0} km/h – auf Graten gefährlich.', fmtInt(a.maxGust)));
    else if (a.maxGust >= 45) add('warn', $t('💨 Böen bis {0} km/h.', fmtInt(a.maxGust)));
    if (a.minFreezing < tr.maxEle) add('warn', $t('❄️ Nullgradgrenze bei {0} m – darüber Schnee/Eis möglich.', fmtInt(a.minFreezing)));
    if (a.maxSnow > 0.03) add('warn', $t('❄️ Schnee am Weg (bis {0} cm).', fmtInt(a.maxSnow * 100)));
    if (a.minFeels <= -10) add('warn', $t('🥶 Gefühlt bis {0} °C.', fmtInt(a.minFeels)));
    if (a.maxTemp >= 28) add('warn', $t('🥵 Hitze bis {0} °C – früh starten, viel trinken.', fmtInt(a.maxTemp)));
  }
  const rel = relevantLevel(S.avalanche, tr);
  if (rel) {
    const kind = rel.level >= 3 ? 'bad' : rel.level === 2 ? 'warn' : 'info';
    const steep = tr.steep30 > 0 ? $t(' Die Route führt über {0} m Gelände steiler als 30°.', fmtInt(tr.steep30)) : '';
    add(kind, $t('🏔️ Lawinengefahr Stufe {0} ({1}){2}.{3} Details im Reiter „Wetter“.', rel.level, LEVELS[rel.level].name, S.avalanche.status === 'current' ? $t(' laut aktuellem Bericht') : '', steep));
  }
  const g = S.sections.filter((s) => s.kind === 'glacier');
  if (g.length) add('bad', $t('🧊 {0} über Gletscher – Hochtour! Siehe „Besondere Abschnitte“.', fmtKm(g.reduce((a, s) => a + s.len, 0))));
  else if (S.glaciers.length) add('warn', $t('🧊 Die Route führt dicht an einem Gletscher vorbei.'));
  if (tr.ferrataDist > 0) add('warn', $t('🧗 {0} m Klettersteig – siehe „Besondere Abschnitte“.', fmtInt(tr.ferrataDist)));
  if (tr.sacMax >= 4) add('warn', $t('⚠️ Abschnitte {0} ({1}): weglos/ausgesetzt, Hände nötig.', SAC_INFO[tr.sacMax].short, fmtKm(tr.sacDist.slice(4).reduce((s, v) => s + v, 0))));
  else if (tr.sacMax === 3) add('info', $t('T3-Abschnitte ({0}): Trittsicherheit und Schwindelfreiheit nötig.', fmtKm(tr.sacDist[3])));
  if (tr.lineDist > 0) add('info', $t('{0} als Luftlinie ohne Weg – Strecke und Zeit sind dort nur grob.', fmtKm(tr.lineDist)));
  if (S.tour.legs.some((l) => l.fallback)) add('warn', $t('Für mindestens einen Abschnitt wurde kein Weg gefunden (gestrichelt). Punkt näher an einen Weg setzen.'));
  const longest = Math.max(...S.stages.map((s) => s.totalHours));
  if (longest > 10) add('warn', $t('Sehr lange {0} ({1}). Übernachtung einplanen? Auf eine Hütte klicken → „Hier übernachten“.', multi() ? $t('Etappe') : $t('Tour'), fmtDur(longest)));
  if (!tr.demOk) add('info', $t('Keine Geländedaten geladen – Höhen stammen nur aus dem Routing.'));
  return W;
}

// Anführungszeichen passend zur Sprache
const quote = (x) => (LANG === 'en' ? `“${x}”` : `„${x}“`);

// Erklärungen zu Gletschern, Klettersteigen, Alpinwegen und Steilgelände
function sectionInfo(s) {
  const m = month();
  const where = $t('km {0}–{1} · {2} m · {3}–{4} m', fmt1(S.track.d[s.i0] / 1000), fmt1(S.track.d[s.i1] / 1000), fmtInt(s.len), fmtInt(s.eleMin), fmtInt(s.eleMax));
  if (s.kind === 'glacier') {
    return {
      title: $t('🧊 Gletscher{0}', s.name ? ` ${quote(s.name)}` : ''), where,
      tips: [
        $t('Spaltengefahr: nur in Seilschaft (mind. 2–3 Personen) mit Kenntnis der Spaltenbergung – sonst mit Bergführer.'),
        m >= 8 && m <= 9 ? $t('Spätsommer: oft aper (Blankeis) – Steigeisen nötig, Spalten meist sichtbar, aber breiter.')
          : $t('Bei Schnee auf dem Gletscher (Frühsommer, nach Neuschnee) liegen Spalten verborgen – Schneebrücken tragen frühmorgens am besten.'),
        $t('Früh starten: Nachmittags weicht der Schnee auf und Gletscherbäche schwellen an.'),
        $t('Ausrüstung: Gurt, Seil, Steigeisen, Pickel, Helm, Gletscherbrille, Spaltenbergungsmaterial.'),
      ],
    };
  }
  if (s.kind === 'ferrata') {
    const hard = s.grade && 'CDEF'.includes(s.grade);
    return {
      title: $t('🧗 Klettersteig{0}{1}', s.name ? ` ${quote(s.name)}` : '', s.grade ? $t(' – Schwierigkeit {0}', s.grade) : ''), where: $t('{0} · ↗ {1} Hm', where, fmtInt(s.up)),
      tips: [
        $t('Klettersteigset mit Falldämpfer (EN 958), Gurt, Helm, Handschuhe.'),
        $t('Bei Gewittergefahr nicht einsteigen – die Stahlseile ziehen Blitze an.'),
        $t('Vorher prüfen: Sperrungen, Steinschlag, Gehrichtung, Notausstiege.'),
        hard ? $t('Ab Schwierigkeit C braucht es Armkraft und Klettersteig-Erfahrung.') : $t('Schwierigkeit laut OpenStreetMap – im Führer bzw. Topo gegenprüfen.'),
      ],
    };
  }
  if (s.kind === 'alpine') {
    return {
      title: $t('⚠️ Alpinweg {0}{1}', SAC_INFO[s.sac]?.short || '', s.name ? ` ${quote(s.name)}` : ''), where,
      tips: [$t('Weglos oder schwach markiert, ausgesetzte Stellen, Hände zum Gleichgewicht.'),
        $t('Trittsicherheit, Schwindelfreiheit und gute Orientierung nötig; Helm empfehlenswert.'),
        $t('Bei Nässe, Schnee oder Nebel deutlich schwieriger – Umkehrpunkt festlegen.')],
    };
  }
  return {
    title: $t('🏔️ Gelände über 30° (bis {0}°)', fmtInt(s.max)),
    where: $t('{0} {1}, zusammen {2} m: ', s.runs.length, s.runs.length === 1 ? $t('Stelle') : $t('Stellen'), fmtInt(s.len))
      + s.runs.map((r) => $t('km {0}–{1}', fmt1(S.track.d[r.i0] / 1000), fmt1(S.track.d[r.i1] / 1000))).join(', '),
    tips: [$t('Bei Schnee ist Gelände ab 30° lawinenrelevant – auch der Hang über und unter dir.'),
      $t('Einzeln und mit Abstand queren, Lagebericht beachten, Notfallausrüstung (LVS, Sonde, Schaufel).')],
  };
}

function snowSeason() {
  const m = month();
  return m >= 11 || m <= 5 || (S.wx?.mode === 'forecast' && S.wx.agg.maxSnow > 0.03);
}

// ------------------------------------------------------------------ Darstellung
function renderAll() {
  renderPlan();
  renderWeatherTab();
  renderGearTab();
  renderExport();
  profile.set(S.track, S.stages, S.pois);
}

function schedule() {
  const tr = S.track;
  const rows = [];
  const startIdx = new Set(S.stages.map((s) => s.i0));
  const nightD = S.stages.slice(0, -1).map((st) => tr.d[st.i1]);
  rows.push({ i: 0, icon: '🟢', name: S.tour.points[0]?.name || $t('Start') });
  for (const p of S.pois) {
    if (['bus', 'train', 'lift', 'spring'].includes(p.kind)) continue;
    // Die Hütte am Etappenende steht schon als Übernachtung im Plan
    if (['hut', 'shelter'].includes(p.kind) && nightD.some((d) => Math.abs(d - tr.d[p.index]) < 150)) continue;
    rows.push({ i: p.index, icon: { peak: '⛰️', saddle: '⛰', hut: '🏠', shelter: '🛖', water: '🚰', food: '🍽️' }[p.kind] || '•', name: p.name, ele: Number(p.tags.ele) || null });
  }
  let nightNo = 0;
  S.tour.points.forEach((p, k) => {
    if (k === 0 || k === S.tour.points.length - 1) return;
    if (p.overnight) {
      const st = S.stages[nightNo++];
      rows.push({ i: st ? st.i1 : nearestIndex(tr, p.lat, p.lon).index, icon: '🛏️', name: p.name || $t('Übernachtung'), night: true, stage: st?.index });
    } else if (p.name) {
      rows.push({ i: nearestIndex(tr, p.lat, p.lon).index, icon: '📍', name: p.name });
    }
  });
  for (const s of S.sections) rows.push({ i: s.i0, icon: s.kind === 'glacier' ? '🧊' : s.kind === 'ferrata' ? '🧗' : '⚠️', name: $t('Beginn {0}', sectionInfo(s).title.replace(/^\S+\s/, '')) });
  const topNearEnds = tr.d[tr.maxIdx] < 200 || tr.dist - tr.d[tr.maxIdx] < 200;
  if (!topNearEnds && !rows.some((r) => r.icon === '⛰️' && Math.abs(tr.d[r.i] - tr.d[tr.maxIdx]) < 300)) rows.push({ i: tr.maxIdx, icon: '▲', name: $t('Höchster Punkt') });
  rows.push({ i: tr.n - 1, icon: '🔴', name: S.tour.points[S.tour.points.length - 1]?.name || $t('Ziel') });
  // Übernachtung vor anderen Punkten an derselben Stelle (sie beendet den Tag)
  rows.sort((a, b) => a.i - b.i || (b.night ? 1 : 0) - (a.night ? 1 : 0));
  // Bei Mehrtagestouren: Tagesüberschriften und Start des neuen Tages
  const out = [];
  let lastStage = -1;
  for (const r of rows) {
    let s = r.stage ?? tr.stage[r.i];
    if (startIdx.has(r.i) && r.i !== 0 && !r.night) s = S.stages.find((x) => x.i0 === r.i)?.index ?? s;
    s = Math.max(s ?? 0, lastStage); // nie zurück zu einem früheren Tag
    if (multi() && s !== lastStage) {
      const st = S.stages[s];
      out.push({ header: $t('Tag {0} · {1} · Start {2} Uhr', s + 1, fmtDate(st.date), st.startTime) });
      if (s > 0) out.push({ i: st.i0, icon: '🌅', name: $t('Aufbruch {0}', st.startName), d: tr.d[st.i0], eleR: tr.ele[st.i0], time: st.start });
      lastStage = s;
    }
    out.push({ ...r, d: tr.d[r.i], eleR: r.ele ?? tr.ele[r.i], time: new Date(tr.time[r.i]) });
  }
  return out;
}

function renderPlan() {
  const box = $('tab-plan');
  const scroll = box.scrollTop;
  box.replaceChildren();
  const T = S.tour;
  const tr = S.track;
  put(box,
    h('div.row',
      field(multi() ? $t('Datum (Tag 1)') : $t('Datum'), h('input', { type: 'date', value: T.date, onchange: (e) => { if (e.target.value) { T.date = e.target.value; reschedule(); } } })),
      field(multi() ? $t('Start Tag 1') : $t('Start um'), h('input', { type: 'time', value: T.startTime, step: 300, onchange: (e) => { if (e.target.value) { T.startTime = e.target.value; S.settings.startTime = e.target.value; saveSettings(); reschedule(); } } }))),
    h('label.check', h('input', { type: 'checkbox', checked: T.overnight, onchange: (e) => { T.overnight = e.target.checked; reschedule(); } }),
      $t('Am Ziel übernachten (Hütte)')),
  );
  if (!tr) {
    put(box, h('div.note', $t('Noch keine Route. Klicke in die Karte, um den Startpunkt zu setzen, und dann auf dein Ziel. ')
      + $t('Oder öffne eine GPX-, FIT- oder ZIP-Datei („⤓ Track öffnen“).')), settingsCard());
    box.scrollTop = scroll;
    return;
  }
  const last = S.stages[S.stages.length - 1];
  const sacTotal = tr.sacDist.reduce((s, v) => s + v, 0) || 1;
  put(box, h('div.stats',
    stat($t('Strecke'), fmtKm(tr.dist)),
    stat($t('Aufstieg'), `↗ ${fmtM(tr.up)}`),
    stat($t('Abstieg'), `↘ ${fmtM(tr.down)}`),
    stat($t('Gehzeit'), fmtDur(tr.walkHours), $t('reine Gehzeit nach DIN 33466 (Alpenverein), mit deinem Tempo')),
    stat($t('mit Pausen'), fmtDur(tr.totalHours)),
    multi() ? stat($t('Ende'), `${fmtDate(last.date).slice(0, 2)} ${fmtTime(last.end)}`) : stat($t('Ankunft'), fmtTime(last.end)),
    stat($t('Höchster Punkt'), fmtM(tr.maxEle)),
    multi() ? stat($t('Etappen'), $t('{0} Tage', S.stages.length)) : stat($t('Tiefster Punkt'), fmtM(tr.minEle)),
    stat($t('Schwierigkeit'), tr.glacierDist > 0 ? $t('Gletscher') : tr.ferrataDist > 0 ? $t('Klettersteig') : tr.sacMax ? SAC_INFO[tr.sacMax].short : $t('Wege')),
    h('div.stat.wide',
      h('span', $t('Anteil nach Schwierigkeit')),
      h('div.sacbar',
        tr.sacDist.map((v, k) => (v > 0 ? h('i', { title: `${SAC_INFO[k].label}: ${fmtKm(v)}`, style: { width: `${(v / sacTotal) * 100}%`, background: SAC_INFO[k].color } }) : null)),
        tr.glacierDist > 0 ? h('i', { title: $t('Gletscher: {0}', fmtKm(tr.glacierDist)), style: { width: `${(tr.glacierDist / sacTotal) * 100}%`, background: GLACIER_COLOR } }) : null),
    ),
  ));

  // Etappen bzw. Sonnenzeiten
  if (multi()) {
    put(box, h('h4', $t('Etappen ({0} Tage)', S.stages.length)), S.stages.map((st) => {
      const sun = stageSun(tr, st);
      return h('div.card.stage-card',
        h('div.stage-head',
          h('b', $t('Tag {0} · {1}', st.index + 1, fmtDate(st.date))),
          st.index === 0 ? h('span.muted.small', $t('Start {0}', st.startTime))
            : h('label.small', $t('Start '), h('input', { type: 'time', value: st.startTime, step: 300, onchange: (e) => { if (e.target.value) { T.stageTimes ||= {}; T.stageTimes[st.index] = e.target.value; reschedule(); } } }))),
        h('div.stage-line', `${st.startName} → ${st.endName}${st.stay ? ` ${STAYS[st.stay].icon}` : ''}`),
        h('div.stage-line.muted', $t('{0} · ↗ {1} ↘ {2} Hm · {3} · Ankunft {4}{5}', fmtKm(st.dist), fmtInt(st.up), fmtInt(st.down), fmtDur(st.totalHours), fmtTime(st.end), sun ? $t(' · Untergang {0}', fmtTime(sun.sunset)) : '')),
        sun && sun.bufferMin < 30 ? h('div.stage-warn', sun.bufferMin < 0 ? $t('Ankunft nach Sonnenuntergang – spätestens {0} starten!', fmtTime(sun.latestStart)) : $t('Nur {0} min Puffer bis Sonnenuntergang.', fmtInt(sun.bufferMin))) : null,
        h('button.btn.small', { onclick: () => { map.fitBbox(bboxOf(st.i0, st.i1)); } }, $t('Auf Karte zeigen')));
    }));
  } else {
    const sun = stageSun(tr, S.stages[0]);
    if (sun) {
      put(box, h('div.card',
        h('div.sun',
          h('div', h('span.muted', $t('🌅 Aufgang')), h('b', fmtTime(sun.sunrise))),
          h('div', h('span.muted', $t('🌇 Untergang')), h('b', fmtTime(sun.sunset))),
          h('div', h('span.muted', $t('Puffer')), h('b', sun.bufferMin >= 0 ? fmtDur(sun.bufferMin / 60) : 'keiner!')),
          h('div', h('span.muted', $t('Spätester Start')), h('b', fmtTime(sun.latestStart))),
          h('div', h('span.muted', $t('Oben um')), h('b', fmtTime(sun.topTime))),
          h('div', h('span.muted', $t('Umkehrzeit')), h('b', fmtTime(sun.turnaround)))),
        h('div.muted.small', { style: { marginTop: '6px' } }, $t('Umkehrzeit: Wer bis dahin nicht am höchsten Punkt ist, sollte umdrehen, um vor Sonnenuntergang (minus 30 min) zurück zu sein.'))));
    }
    if (tr.totalHours > 8) put(box, h('p.muted.small', $t('💡 Mehrtägig? Klicke auf eine Hütte in der Karte → „Hier übernachten“, oder auf einen Zwischenpunkt → Übernachtung wählen.')));
  }

  const W = warnings();
  if (W.length) put(box, h('h4', $t('Hinweise')), W.map((w) => h(`div.warn.${w.kind === 'warn' ? '' : w.kind}`, w.text)));
  else put(box, h('div.warn.ok', $t('Keine besonderen Hinweise für diese Tour.')));
  put(box, h('p.muted.small', $t('⚠️ Alle Angaben sind Planungshilfen ohne Gewähr. Wetter und Lawinenlage kurz vorher und unterwegs selbst prüfen.')));
  if (T.legs.some((l) => l.fallback)) {
    put(box, h('button.btn.small', { onclick: () => { for (const l of T.legs) if (l.fallback) l.dirty = true; recompute(); } }, $t('↻ Gestrichelte Abschnitte nochmal als Wanderweg berechnen')));
  }

  // Besondere Abschnitte
  const secs = [...S.sections];
  if (snowSeason()) {
    const runs = steepRuns(tr, 30, 60);
    if (runs.length) {
      secs.push({ kind: 'steep', i0: runs[0].i0, i1: runs[runs.length - 1].i1, runs,
        len: runs.reduce((a, r) => a + r.len, 0), max: Math.max(...runs.map((r) => r.max)) });
    }
  }
  secs.sort((a, b) => a.i0 - b.i0);
  if (secs.length) {
    put(box, h('h4', $t('Besondere Abschnitte')), secs.map((s) => {
      const info = sectionInfo(s);
      return h(`div.card.section-card.${s.kind}`,
        h('div.sec-head', h('b', info.title), h('button.btn.small', { onclick: () => { map.fitBbox(bboxOf(s.i0, s.i1)); profile.showIndex(Math.round((s.i0 + s.i1) / 2)); } }, $t('Zeigen'))),
        h('div.muted.small', info.where),
        h('ul', info.tips.map((t) => h('li', t))));
    }));
  }

  // Zeitplan
  const sched = schedule();
  put(box, h('h4', $t('Zeitplan')),
    h('table.sched',
      h('tr', h('th', ''), h('th', $t('Ort')), h('th.r', 'km'), h('th.r', $t('Höhe')), h('th.r', $t('Uhrzeit'))),
      sched.map((r) => (r.header ? h('tr.day-head', h('td', { colSpan: 5 }, r.header)) : h('tr.clickable', {
        onclick: () => { map.flyTo(S.track.lon[r.i], S.track.lat[r.i], 14); profile.showIndex(r.i); map.setHover([S.track.lon[r.i], S.track.lat[r.i]]); },
      }, h('td', r.icon), h('td', r.name), h('td.r', fmtKm(r.d).replace(' km', '')), h('td.r', fmtInt(r.eleR)), h('td.r', fmtTime(r.time)))))),
    S.poisState === 'loading' ? h('p.muted.small', $t('Suche Hütten, Gipfel, Wasserstellen und Gletscher …')) : null,
    S.poisState === 'error' ? h('p.muted.small', $t('Hütten/Gipfel konnten nicht geladen werden ({0}).', shortErr(S.poisError || ''))) : null,
  );
  // Notausstiege
  if (S.poisState === 'ok' || tr.hw?.some(Boolean)) {
    const bo = bailouts(tr, S.pois);
    put(box, h('h4', $t('Notausstiege & Abbruchpunkte')),
      bo.list.length ? h('table.sched',
        bo.list.map((b) => h('tr.clickable', { onclick: () => { map.flyTo(tr.lon[b.i], tr.lat[b.i], 15); profile.showIndex(b.i); map.setHover([tr.lon[b.i], tr.lat[b.i]]); } },
          h('td', b.icon), h('td', h('div', b.name), h('div.small.muted', `${b.what}${b.off > 60 ? $t(' · {0} m abseits', fmtInt(b.off)) : ''}`)),
          h('td.r', fmtKm(tr.d[b.i]).replace(' km', '')), h('td.r', fmtTime(new Date(tr.time[b.i])))))) : h('p.muted.small', $t('Keine Haltestellen, Bergbahnen, Hütten oder Straßen in der Nähe der Route gefunden.')),
      bo.gap.hours > 0.5 ? h('div.bail-gap', $t('⏱️ Längstes Stück ohne Ausstieg: {0} (km {1}–{2}). ', fmtDur(bo.gap.hours), fmt1(tr.d[bo.gap.from] / 1000), fmt1(tr.d[bo.gap.to] / 1000))
        + $t('Plane hier eine Umkehrzeit ein und denk bei Wetterumschwung früh ans Umkehren.')) : null);
  }
  if (tr.precise) put(box, h('p.muted.small', $t('📏 Höhen und Hangneigung in Bayern aus dem 1-m-Geländemodell ({0} % der Route).', fmtInt((tr.precise.covered / tr.precise.n) * 100))));

  put(box, offlineCard());
  put(box, settingsCard());
  put(box, h('h4', $t('Notizen')),
    h('textarea.notes', { rows: 4, style: { width: '100%' }, placeholder: $t('z. B. Parkplatz, Hüttennummer, Abkürzungen …'), value: T.notes || '', oninput: (e) => { T.notes = e.target.value; saveSoon(); } }));
  box.scrollTop = scroll;
}

function offlineCard() {
  const card = h('details.card.offline-card',
    h('summary', $t('📦 Tourgebiet offline speichern')),
    h('p.small', $t('Lädt Karte, Geländedaten und Wanderwege in einem Streifen von ca. 1 km um die Route (bis Zoomstufe 16) ')
      + $t('und in Bayern das genaue Höhenmodell. Danach funktioniert die Karte dort auch ohne Internet. ')
      + $t('Routing, Wetter und Lawinenbericht brauchen weiterhin eine Verbindung.')),
    h('div.progress', h('i')),
    h('div.small.muted.offline-status', ''),
    h('button.btn.small', { onclick: (e) => saveOffline(e.target, card) }, $t('Jetzt offline speichern')));
  return card;
}

async function saveOffline(btn, card) {
  if (!S.track) return;
  btn.disabled = true;
  const bar = card.querySelector('.progress i');
  const status = card.querySelector('.offline-status');
  const offs = [
    onEvent('offline:progress', (p) => { bar.style.width = `${Math.round((p.done / p.total) * 100)}%`; status.textContent = $t('Kartenkacheln: {0} von {1}{2}', p.done, p.total, p.failed ? $t(' ({0} nicht erreichbar)', p.failed) : ''); }),
    onEvent('dgm1:progress', (p) => { status.textContent = $t('Höhenmodell Bayern: {0} von {1} km²', p.done, p.total); }),
  ];
  const layers = [S.settings.base, 'terrain', ...(S.settings.hiking ? ['hiking'] : [])];
  try {
    const line = [];
    for (let i = 0; i < S.track.n; i += 5) line.push([S.track.lat[i], S.track.lon[i]]);
    const pts = [];
    for (let i = 0; i < S.track.n; i += 3) pts.push([S.track.lon[i], S.track.lat[i]]);
    const r = await call('offline:prefetch', { line, layers, zmin: 10, zmax: 16, marginM: 1000, dgm1: S.settings.precise, points: pts });
    bar.style.width = '100%';
    status.textContent = $t('Fertig: {0} Kartenkacheln{1}', r.tiles.done, r.tiles.failed ? $t(' ({0} nicht erreichbar)', r.tiles.failed) : '')
      + `${r.dgm?.available ? $t(', {0} km² Höhenmodell Bayern', r.dgm.tiles) : ''}.`;
    toast($t('Tourgebiet offline gespeichert.'), 'ok');
  } catch (e) {
    status.textContent = $t('Fehler: {0}', shortErr(e.message));
  } finally { offs.forEach((f) => f()); btn.disabled = false; }
}

function bboxOf(i0, i1) {
  const lat = S.track.lat.slice(i0, i1 + 1);
  const lon = S.track.lon.slice(i0, i1 + 1);
  const pad = 0.002;
  return [Math.min(...lat) - pad, Math.min(...lon) - pad, Math.max(...lat) + pad, Math.max(...lon) + pad];
}

function stat(label, value, title) { return h('div.stat', { title }, h('span', label), h('b', value)); }

function settingsCard() {
  const T = S.tour;
  const sel = (value, options, onchange) => {
    const opts = [...options];
    if (!opts.some(([v]) => Number(v) === Number(value))) opts.push([value, $t('persönlich (× {0})', fmt2(value))]);
    return h('select', { onchange: (e) => onchange(Number(e.target.value)) },
      opts.sort((a, b) => a[0] - b[0]).map(([v, label]) => h('option', { value: v, selected: Number(v) === Number(value) }, label)));
  };
  return h('details.card',
    h('summary', $t('⚙️ Tempo, Pausen & Wegwahl')),
    h('div.row',
      field($t('Mein Tempo'), sel(T.tempo, [[0.7, $t('gemütlich (−30 %)')], [0.85, $t('etwas langsamer (−15 %)')], [1, $t('Normtempo (Alpenverein)')], [1.15, $t('zügig (+15 %)')], [1.3, $t('sportlich (+30 %)')]],
        (v) => { T.tempo = v; S.settings.tempo = v; saveSettings(); retime(); })),
      field($t('Pausen'), sel(T.pausePerHour, [[0, $t('keine')], [5, $t('5 min pro Stunde')], [10, $t('10 min pro Stunde')], [15, $t('15 min pro Stunde')], [20, $t('20 min pro Stunde')]],
        (v) => { T.pausePerHour = v; S.settings.pausePerHour = v; saveSettings(); retime(); }))),
    h('div.row', h('button.btn.small', { onclick: openTempo }, $t('📈 Tempo aus meinen Garmin-Aufzeichnungen lernen')),
      S.settings.tempoLearned ? h('span.muted.small', $t('(gelernt)')) : null),
    h('div.row',
      field($t('Schwierigste Wege für die Route'), sel(T.sacLimit, [[1, $t('T1 – Wanderweg')], [2, $t('T2 – Bergweg')], [3, $t('T3 – anspruchsvoller Bergweg')], [4, $t('T4 – Alpinweg')], [5, 'T5'], [6, 'T6']],
        (v) => { T.sacLimit = v; S.settings.sacLimit = v; saveSettings(); rerouteAll(); })),
      field($t('Klettersteige'), sel(T.ferrata, [[-1, $t('vermeiden')], [1, $t('bis A')], [2, $t('bis B')], [3, $t('bis C')], [4, $t('bis D')], [6, $t('alle')]],
        (v) => { T.ferrata = v; S.settings.ferrata = v; saveSettings(); rerouteAll(); }))),
    h('label.check', h('input', { type: 'checkbox', checked: S.settings.precise, onchange: (e) => { S.settings.precise = e.target.checked; saveSettings(); if (e.target.checked) refinePrecise(); else retime(); } }),
      $t('Genaue Höhendaten Bayern (1 m) verwenden – lädt ca. 3 MB pro km² entlang der Route, danach gespeichert')),
    h('div.row', field('Sprache / Language', h('select', { onchange: async (e) => {
      S.settings.lang = e.target.value;
      await call('settings:save', S.settings);
      toast($t('Sprache wird gewechselt – die App startet neu …'));
      setTimeout(() => call('app:relaunch'), 700);
    } },
    [['auto', $t('Automatisch (wie das System)')], ['de', 'Deutsch'], ['en', 'English']].map(([v, l]) => h('option', { value: v, selected: (S.settings.lang || 'auto') === v }, l))))),
    h('div.row', field($t('Körpergewicht (für Proviant)'), h('input', { type: 'number', min: 30, max: 200, step: 1, value: S.settings.bodyKg,
      onchange: (e) => { S.settings.bodyKg = Number(e.target.value) || 75; saveSettings(); renderGearTab(); } }))),
    h('details.small',
      h('summary', $t('Erweitert: eigener Routing-Server')),
      h('p.muted.small', $t('Standard ist der öffentliche Server brouter.de. Wer viel plant oder ihn entlasten möchte, kann BRouter selbst betreiben und hier die Adresse eintragen (z. B. http://localhost:17777/brouter).')),
      h('input', { value: S.settings.routingUrl || '', placeholder: 'https://brouter.de/brouter', style: { width: '100%' },
        onchange: (e) => { S.settings.routingUrl = e.target.value.trim(); saveSettings(); toast($t('Routing-Server gespeichert.')); } })),
    h('details.small', { ontoggle: (e) => { if (e.currentTarget.open) showCacheInfo(e.currentTarget.querySelector('.cache-info')); } },
      h('summary', $t('💾 Zwischenspeicher (Karten und Höhendaten)')),
      h('p.muted.small', $t('Bereits angesehene Karten und Höhendaten bleiben gespeichert, damit sie nicht jedes Mal neu geladen werden und auch ohne Internet funktionieren. Leeren ist jederzeit möglich: Was gebraucht wird, lädt die App neu. Touren, Ausrüstung und Einstellungen bleiben erhalten.')),
      h('div.cache-info.small')),
    h('p.muted.small', $t('Gehzeit nach DIN 33466 (Alpenverein): 4 km/h waagrecht, 300 Höhenmeter/h bergauf, 500 Hm/h bergab – ')
      + $t('der größere Wert plus die Hälfte des kleineren. Das Tempo passt das an dich an.')),
  );
}

const fmtBytes = (b) => (b >= 1e9 ? `${fmt1(b / 1e9)} GB` : b >= 1e7 ? `${fmtInt(b / 1e6)} MB` : `${fmt1(b / 1e6)} MB`);

// Größe des Zwischenspeichers anzeigen, mit Knopf zum Leeren (zweiter Klick bestätigt)
async function showCacheInfo(el) {
  if (!el) return;
  el.replaceChildren(h('span.muted', $t('Wird berechnet …')));
  let c;
  try { c = await call('cache:info'); } catch (e) {
    el.replaceChildren(h('span.muted', $t('Größe nicht ermittelbar: {0}', e.message)));
    return;
  }
  let sure = false;
  const btn = h('button.btn.small', { onclick: async () => {
    if (!sure) { sure = true; btn.textContent = $t('Wirklich leeren? Offline gespeicherte Gebiete sind danach weg.'); return; }
    btn.disabled = true;
    try {
      const r = await call('cache:clear');
      toast($t('Zwischenspeicher geleert – {0} frei geworden.', fmtBytes(Math.max(0, r.freed - r.total))), 'ok');
    } catch (e) {
      toast($t('Leeren fehlgeschlagen: {0}', e.message), 'error');
    }
    showCacheInfo(el);
  } }, $t('🗑 Zwischenspeicher leeren'));
  el.replaceChildren();
  put(el,
    h('div', h('b', $t('Belegt: {0}', fmtBytes(c.total)))),
    h('div.muted', $t('Karten {0} · Höhendaten Bayern {1} · Sonstiges {2}', fmtBytes(c.maps), fmtBytes(c.dem), fmtBytes(c.other))),
    c.total > 0 ? h('div.row', btn, h('button.btn.small', { onclick: () => call('shell:showItem', { path: c.dir }) }, $t('📂 Ordner zeigen'))) : null);
}

function openTempo() {
  tempoDialog({
    openModal, closeModal, settings: S.settings,
    onApply: (pt) => {
      S.settings.tempo = pt.factor; S.settings.pausePerHour = pt.pause; S.settings.tempoLearned = true;
      S.tour.tempo = pt.factor; S.tour.pausePerHour = pt.pause;
      saveSettings();
      toastApplied(pt);
      retime();
    },
  });
}

function rerouteAll() {
  pushHistory();
  for (const l of S.tour.legs) if (l.mode === 'route') l.dirty = true;
  recompute();
}

function renderWeatherTab() {
  const box = $('tab-weather');
  const scroll = box.scrollTop;
  box.replaceChildren();
  put(box, disclaimerShort());
  if (!S.track) { put(box, h('p.muted', $t('Plane zuerst eine Route – dann zeige ich das Wetter am Start, am Gipfel und am Ziel, jeweils zur geplanten Uhrzeit.'))); return; }
  put(box, h('div.note', multi()
    ? $t('{0} Tage ab {1} – das Wetter wird für jeden Ort zur geplanten Uhrzeit und für seine Höhe berechnet.', S.stages.length, fmtDate(S.tour.date))
    : $t('{0}, Start {1} Uhr – das Wetter wird für jeden Ort zur geplanten Ankunftszeit und für seine Höhe berechnet.', fmtDate(S.tour.date), S.tour.startTime)));
  const wxBox = h('div');
  renderWeather(wxBox, S.wx, { onRefresh: () => refreshWeather() });
  const avBox = h('div');
  if (S.avalanche && !S.avalanche.summer) renderAvalanche(avBox, S.avalanche, S.track, { onRefresh: refreshAvalanche });
  const bestBox = h('div');
  renderBestDays(bestBox, S.best, S.tour.date, (date) => { S.tour.date = date; reschedule(); });
  put(box, wxBox,
    S.avalanche && !S.avalanche.summer ? [h('h4', $t('🏔️ Lawinenlage')), avBox] : null,
    h('h4', multi() ? $t('Bester Starttag für {0} Tage', S.stages.length) : $t('Bester Tag in den nächsten 16 Tagen')), bestBox);
  box.scrollTop = scroll;
}

function renderGearTab() {
  const box = $('tab-gear');
  const scroll = box.scrollTop;
  const T = S.tour;
  let evalRes = null;
  let water = null;
  let food = null;
  const extra = [];
  if (S.track) {
    const wx = S.wx && !S.wx.loading && !S.wx.error && S.wx.mode !== 'none' ? S.wx : null;
    const sts = stayList(S.stages);
    const sun = stageSun(S.track, S.stages[0]);
    const lastSun = stageSun(S.track, S.stages[S.stages.length - 1]);
    const worstSun = [sun, lastSun].filter(Boolean).sort((a, b) => a.bufferMin - b.bufferMin)[0] || null;
    const base = { track: S.track, wx, sun: worstSun, pois: S.pois, glacier: S.track.glacierDist > 0, stays: sts, days: S.stages.length, date: T.date, avalanche: relevantLevel(S.avalanche, S.track) };
    let ctx = buildContext(base);
    ctx.maxStageHours = Math.max(...S.stages.map((s) => s.totalHours));
    const gap = S.poisState === 'ok' ? waterGap(S.track, S.pois, S.stages.map((s) => s.i0)) : null;
    water = waterPlan(ctx, gap);
    ctx = { ...buildContext({ ...base, waterCarry: water.carry }), maxStageHours: ctx.maxStageHours };
    evalRes = evaluate(ctx, S.gear);
    if (gap) {
      const nameAt = (i) => (i === 0 ? $t('Start') : i === S.track.n - 1 ? $t('Ziel') : (S.pois.find((p) => p.index === i)?.name || S.stages.find((s) => s.i0 === i)?.startName || $t('Wasserstelle')));
      water.gapText = gap.from === 0 && gap.to === S.track.n - 1
        ? $t('Unterwegs keine sichere Wasserstelle gefunden – alles ab Start mitnehmen.')
        : $t('Längster Abschnitt ohne Wasserstelle: {0} ({1} → {2}). Hütten/Brunnen zum Auffüllen eingerechnet.', fmtDur(gap.hours), nameAt(gap.from), nameAt(gap.to));
    } else {
      water.gapText = $t('Wasserstellen unterwegs sind noch nicht bekannt – gerechnet für die ganze Etappe.');
    }
    food = foodPlan({ track: S.track, stages: S.stages, pois: S.pois, bodyKg: S.settings.bodyKg, packKg: packWeightKg(S.gear, T.gear, evalRes) + water.carry, coldest: ctx.coldest, hot: water.hot });
    extra.push(renderFood(food, S.track));
  }
  renderGear(box, {
    gear: S.gear, tourGear: T.gear, evalRes, water, food, extraCards: extra,
    categories: categoryList(S.settings.gearCategories, S.gear), templates: S.settings.gearTemplates || [],
    onToggle: (id, key, value) => {
      const sel = T.gear.selected;
      const it = S.gear.find((g) => g.id === id);
      const currentOn = sel[id]?.on ?? (it.always || evalRes?.suggested.has(id));
      sel[id] = { ...sel[id], on: currentOn, packed: !!sel[id]?.packed, [key]: value };
      if (key === 'on' && !value) sel[id].packed = false;
      saveSoon();
      renderGearTab();
    },
    onEditInventory: openInventory,
    onAddMissing: openInventory,
    ops: gearOps(evalRes),
  });
  if (!S.track) box.prepend(h('div.note', $t('Plane eine Route, dann schlage ich passende Ausrüstung und Proviant vor – je nach Wetter, Jahreszeit, Höhe, Gelände und Übernachtung.')));
  box.scrollTop = scroll;
}

// Änderungen an Inventar, Kategorien, Tour-Extras und Vorlagen
function gearOps(evalRes) {
  const T = S.tour;
  const sel = () => T.gear.selected;
  const cats = () => categoryList(S.settings.gearCategories, S.gear);
  const saveGear = () => call('gear:save', S.gear).catch((e) => toast($t('Speichern fehlgeschlagen: {0}', e.message), 'error'));
  const done = (what) => { if (what?.gear) saveGear(); if (what?.settings) saveSettings(); if (what?.tour) saveSoon(); renderGearTab(); };
  const isOn = (it) => (sel()[it.id]?.on !== undefined ? sel()[it.id].on : it.always || evalRes?.suggested.has(it.id));
  return {
    rerender: () => renderGearTab(),
    updateItem(id, patch, tourPatch) {
      const it = S.gear.find((g) => g.id === id);
      if (!it) return;
      Object.assign(it, patch);
      if (tourPatch) sel()[id] = { ...sel()[id], on: isOn(it), ...tourPatch };
      done({ gear: true, tour: !!tourPatch });
    },
    deleteItem(id) {
      S.gear = S.gear.filter((g) => g.id !== id);
      delete sel()[id];
      done({ gear: true, tour: true });
      toast($t('Teil aus dem Inventar gelöscht.'));
    },
    addItem(item) {
      const id = uid();
      S.gear.push({ id, name: item.name, cat: item.cat, g: item.g || 0, tags: item.tags || [], always: !!item.always });
      sel()[id] = { on: true, packed: false, qty: item.qty || 1, note: item.note || '' };
      done({ gear: true, tour: true });
    },
    moveItem(id, dir) {
      const i = S.gear.findIndex((g) => g.id === id);
      if (i < 0) return;
      const cat = S.gear[i].cat;
      let j = i + dir;
      while (j >= 0 && j < S.gear.length && S.gear[j].cat !== cat) j += dir;
      if (j < 0 || j >= S.gear.length) return;
      [S.gear[i], S.gear[j]] = [S.gear[j], S.gear[i]];
      done({ gear: true });
    },
    addExtra(x) {
      T.gear.extra ||= [];
      T.gear.extra.push({ id: uid(), name: x.name, cat: x.cat, g: x.g || 0, qty: x.qty || 1, note: x.note || '', packed: false });
      done({ tour: true });
    },
    updateExtra(id, patch) {
      const x = (T.gear.extra || []).find((e) => e.id === id);
      if (x) Object.assign(x, patch);
      done({ tour: true });
    },
    deleteExtra(id) {
      T.gear.extra = (T.gear.extra || []).filter((e) => e.id !== id);
      done({ tour: true });
    },
    extraToInventory(id, draft) {
      const x = (T.gear.extra || []).find((e) => e.id === id);
      if (!x) return;
      const nid = uid();
      S.gear.push({ id: nid, name: draft.name || x.name, cat: draft.cat || x.cat, g: draft.g ?? x.g, tags: [], always: false });
      sel()[nid] = { on: true, packed: !!x.packed, qty: draft.qty || x.qty || 1, note: draft.note ?? x.note };
      T.gear.extra = T.gear.extra.filter((e) => e.id !== id);
      done({ gear: true, tour: true });
      toast($t('„{0}“ ist jetzt im Inventar.', draft.name || x.name), 'ok');
    },
    addCategory(name) {
      const list = cats();
      if (list.includes(name)) { toast($t('Diese Kategorie gibt es schon.')); return; }
      const before = list.indexOf('Aufgaben'); // i18n-skip
      list.splice(before >= 0 ? before : list.length, 0, name);
      S.settings.gearCategories = list;
      done({ settings: true });
    },
    renameCategory(oldName, name) {
      if (oldName === name) { renderGearTab(); return; }
      const list = cats();
      if (list.includes(name)) { toast($t('Diese Kategorie gibt es schon.')); return; }
      S.settings.gearCategories = list.map((c) => (c === oldName ? name : c));
      for (const g of S.gear) if (g.cat === oldName) g.cat = name;
      for (const x of T.gear.extra || []) if (x.cat === oldName) x.cat = name;
      done({ gear: true, settings: true, tour: true });
    },
    deleteCategory(name) {
      if (LOCKED_CATS.includes(name)) return;
      const list = cats().filter((c) => c !== name);
      const target = list.includes('Sonstiges') ? 'Sonstiges' : list.find((c) => !LOCKED_CATS.includes(c)) || 'Sonstiges'; // i18n-skip
      if (!list.includes(target)) list.splice(Math.max(0, list.indexOf('Aufgaben')), 0, target); // i18n-skip
      for (const g of S.gear) if (g.cat === name) g.cat = target;
      for (const x of T.gear.extra || []) if (x.cat === name) x.cat = target;
      S.settings.gearCategories = list;
      done({ gear: true, settings: true, tour: true });
    },
    moveCategory(name, dir) {
      const list = cats();
      const i = list.indexOf(name);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]];
      S.settings.gearCategories = list;
      done({ settings: true });
    },
    checkSuggested() {
      for (const it of S.gear) if (evalRes?.suggested.has(it.id)) sel()[it.id] = { ...sel()[it.id], on: true };
      done({ tour: true });
    },
    saveTemplate(name) {
      const items = S.gear.filter((it) => isOn(it)).map((it) => ({ id: it.id, qty: sel()[it.id]?.qty }));
      const extras = (T.gear.extra || []).map(({ name: n, cat, g, qty, note }) => ({ name: n, cat, g, qty, note }));
      const list = (S.settings.gearTemplates || []).filter((t) => t.name !== name);
      list.push({ id: uid(), name, items, extras, created: Date.now() });
      S.settings.gearTemplates = list;
      done({ settings: true });
      toast($t('Vorlage „{0}“ gespeichert ({1} Teile).', name, items.length + extras.length), 'ok');
    },
    applyTemplate(id, mode) {
      const t = (S.settings.gearTemplates || []).find((x) => x.id === id);
      if (!t) return;
      const ids = new Map(t.items.map((x) => [x.id, x]));
      for (const it of S.gear) {
        const inT = ids.get(it.id);
        if (inT) sel()[it.id] = { ...sel()[it.id], on: true, ...(inT.qty ? { qty: inT.qty } : {}) };
        else if (mode === 'replace') sel()[it.id] = { ...sel()[it.id], on: false, packed: false };
      }
      if (mode === 'replace') T.gear.extra = [];
      T.gear.extra ||= [];
      for (const x of t.extras || []) {
        if (!T.gear.extra.some((e) => e.name === x.name)) T.gear.extra.push({ ...x, id: uid(), packed: false });
      }
      done({ tour: true });
      toast($t('Vorlage „{0}“ {1}.', t.name, mode === 'replace' ? $t('angewendet') : $t('hinzugefügt')), 'ok');
    },
    deleteTemplate(id) {
      S.settings.gearTemplates = (S.settings.gearTemplates || []).filter((t) => t.id !== id);
      done({ settings: true });
    },
  };
}

function openInventory() {
  const ed = inventoryEditor(S.gear, categoryList(S.settings.gearCategories, S.gear));
  openModal($t('Mein Ausrüstungsinventar'), ed.body, [
    h('button.btn', { onclick: closeModal }, $t('Abbrechen')),
    h('button.btn.primary', { onclick: async () => {
      S.gear = ed.getItems().filter((g) => g.name.trim());
      await call('gear:save', S.gear);
      closeModal();
      renderGearTab();
      toast($t('Inventar gespeichert.'), 'ok');
    } }, $t('Speichern')),
  ]);
}

// ------------------------------------------------------------------ Garmin & Export
function exportName(st) {
  const base = S.tour.name || $t('Tour');
  return st && multi() ? `${base} T${st.index + 1}` : base;
}
function cpsFor(r, st) {
  const sun = st ? stageSun(S.track, st) : stageSun(S.track, S.stages[0]);
  return coursePoints(S.track, S.pois, S.tour.points, sun && !multi() ? fmtTime(sun.turnaround) : null, r, S.sections);
}
async function fitFor(st) {
  const r = st ? stageRange(st) : fullRange(S.track);
  return buildFit(exportName(st), S.track, cpsFor(r, st), r, st ? st.up : S.track.up, st ? st.down : S.track.down);
}

const GARMIN_CONNECT = 'https://connect.garmin.com/modern/courses';

// Warnhinweis: Wetter, Lawinenlage und Wege ändern sich im Gebirge schnell
function disclaimerShort() {
  return h('div.warn.disclaimer', $t('⚠️ Wetter und Lawinenlage ändern sich in den Bergen schnell. Diese Angaben sind nur eine Planungshilfe – ')
    + $t('verlass dich nicht darauf. Prüf kurz vor und während der Tour die aktuellen offiziellen Berichte, beobachte das Wetter selbst und kehr im Zweifel um.'));
}

function showDisclaimer() {
  openModal($t('⚠️ Wichtiger Hinweis'), h('div.disclaimer-body',
    h('p', $t('Der Wanderplaner ist eine Planungshilfe. Er ersetzt weder Erfahrung noch die eigene Beurteilung vor Ort.')),
    h('ul',
      h('li', $t('Wetter und Lawinenlage ändern sich in den Bergen oft schneller, als jede Vorhersage es abbilden kann. Verlass dich nicht auf die angezeigten Berichte.')),
      h('li', $t('Lies kurz vor der Tour den aktuellen offiziellen Lawinenlagebericht und die Wettervorhersage und beobachte unterwegs selbst, wie sich das Wetter entwickelt.')),
      h('li', $t('Wege, Hütten, Öffnungszeiten, Schwierigkeitsgrade, Höhen und Gehzeiten stammen aus offenen Datenquellen und können fehlen, falsch oder veraltet sein.')),
      h('li', $t('Plane Reserven ein, leg Umkehrzeiten fest und kehr im Zweifel um.'))),
    h('p', h('b', $t('Die Nutzung erfolgt auf eigene Verantwortung.')), $t(' Im Notfall: 112 (Europa) bzw. 140 (Alpinnotruf Österreich).'))), [
    h('button.btn.primary', { onclick: () => { S.settings.disclaimer = 1; saveSettings(); closeModal(); } }, $t('Verstanden')),
  ]);
}

async function saveFile(kind, st) {
  try {
    const r = st ? stageRange(st) : fullRange(S.track);
    let res;
    if (kind === 'fit') {
      const data = await fitFor(st);
      res = await call('file:save', { defaultName: `${asciiName(exportName(st))}.fit`, data, filters: [{ name: 'Garmin FIT', extensions: ['fit'] }] });
    } else {
      const gpx = buildGpx(exportName(st), S.track, cpsFor(r, st), $t('Wanderplaner: {0}', fmtKm(S.track.d[r.i1] - S.track.d[r.i0])), r);
      res = await call('file:save', { defaultName: `${asciiName(exportName(st))}.gpx`, data: gpx, filters: [{ name: 'GPX', extensions: ['gpx'] }] });
    }
    if (res.path) { S.lastSaved = res.path; renderExport(); toast($t('Gespeichert: {0}', res.path), 'ok', 6000); }
  } catch (e) { toast($t('Speichern fehlgeschlagen: {0}', e.message), 'error'); }
}

async function saveAllStages() {
  const done = busy($t('Erstelle die Kursdateien …'));
  try {
    const files = [];
    for (const st of S.stages) files.push({ name: `${asciiName(exportName(st))}.fit`, data: await fitFor(st) });
    const res = await call('file:saveMany', { files });
    if (res.paths) { S.lastSaved = res.paths[0]; renderExport(); toast($t('{0} Kursdateien gespeichert in {1}', res.paths.length, res.dir), 'ok', 7000); }
  } catch (e) { toast($t('Speichern fehlgeschlagen: {0}', e.message), 'error'); } finally { done(); }
}

function renderExport() {
  const box = $('tab-export');
  const scroll = box.scrollTop;
  box.replaceChildren();
  if (!S.track) { put(box, h('p.muted', $t('Plane zuerst eine Route – dann kannst du sie hier für deine Garmin speichern.'))); return; }

  put(box, h('h4', $t('Auf die Uhr – über Garmin Connect')),
    h('p.small', $t('So kommt die Tour auf jede Garmin-Uhr – egal ob unter Windows, Mac oder Linux:')),
    h('ol.howto',
      h('li', $t('Kursdatei hier speichern (FIT wird empfohlen).')),
      h('li', $t('Garmin Connect im Browser öffnen: Training & Planung → Kurse → „Importieren“ und die Datei auswählen.')),
      h('li', $t('Kurs speichern und „An Gerät senden“ wählen.')),
      h('li', $t('Uhr synchronisieren (Garmin-Connect-App am Handy oder Garmin Express am PC). Die Tour liegt dann auf der Uhr unter Navigation → Kurse.'))));

  if (multi()) {
    put(box,
      h('div.row', h('button.btn.primary', { onclick: saveAllStages }, $t('⌚ Alle {0} Etappen als FIT speichern', S.stages.length))),
      h('p.muted.small', $t('Jede Etappe wird ein eigener Kurs („Name T1“, „Name T2“ …) – so stimmen Zeiten, Entfernungen und ClimbPro für jeden Tag.')),
      S.stages.map((st) => h('div.stage-exp',
        h('span', h('b', $t('Tag {0}', st.index + 1)), ` ${st.startName} → ${st.endName} · ${fmtKm(st.dist)}`),
        h('span.btns',
          h('button.btn.small', { onclick: () => saveFile('fit', st) }, '.fit'),
          h('button.btn.small', { onclick: () => saveFile('gpx', st) }, '.gpx')))),
      h('h4', $t('Ganze Tour als eine Datei')));
  }
  put(box,
    h('div.row',
      h(`button.btn${multi() ? '' : '.primary'}`, { onclick: () => saveFile('fit') }, $t('⌚ Garmin-Kurs speichern (.fit)')),
      h('button.btn', { onclick: () => saveFile('gpx') }, $t('GPX-Datei speichern (.gpx)'))),
    h('div.row',
      h('button.btn', { onclick: () => call('shell:open', { url: GARMIN_CONNECT }) }, $t('🌐 Garmin Connect öffnen')),
      S.lastSaved ? h('button.btn', { onclick: () => call('shell:showItem', { path: S.lastSaved }) }, $t('📂 Gespeicherte Datei im Ordner zeigen')) : null),
    h('p.muted.small', $t('Die FIT-Datei ist für Garmin am besten: Gipfel, Hütten, Wasserstellen sowie Beginn von Gletscher- und Klettersteigabschnitten erscheinen ')
      + $t('als Wegpunkte mit Entfernungsangabe, und ClimbPro zeigt die Anstiege. Falls Garmin Connect eine Datei nicht annimmt, nimm die GPX-Datei – sie funktioniert auch mit anderen Apps.')));

  const cps = cpsFor(fullRange(S.track));
  put(box, h('h4', $t('Wegpunkte auf der Uhr ({0})', cps.length)),
    cps.length ? h('table.sched', cps.map((c) => h('tr', h('td', c.name), h('td.r', fmtKm(c.d)), h('td.r', fmtTime(new Date(S.track.time[0] + c.t * 1000)))))) : h('p.muted.small', $t('Keine.')));

  put(box, h('h4', $t('Tourenzettel für Angehörige')),
    h('p.small', $t('Ein Blatt mit Karte, Höhenprofil, Zeitplan, Etappen, Notausstiegen, geplanter Rückkehr und Notrufnummern – zum Ausdrucken oder Verschicken.')),
    h('div.row',
      field($t('Dein Name'), h('input', { value: S.settings.person, oninput: (e) => { S.settings.person = e.target.value; saveSettings(); } })),
      field($t('Deine Handynummer'), h('input', { value: S.settings.phone, oninput: (e) => { S.settings.phone = e.target.value; saveSettings(); } }))),
    field($t('Mit dabei / Notfallkontakt'), h('input', { value: S.settings.contact, oninput: (e) => { S.settings.contact = e.target.value; saveSettings(); } })),
    h('div.row', h('button.btn', { onclick: makeSheet }, $t('🖨️ Tourenzettel als PDF'))));
  box.scrollTop = scroll;
}

async function makeSheet() {
  const tr = S.track;
  const done = busy($t('Tourenzettel wird erstellt …'));
  try {
    map.fitBbox(tr.bbox, { duration: 0 });
    await new Promise((r) => map.map.once('idle', r));
    const mapImg = await new Promise((resolve) => {
      map.map.once('render', () => resolve(map.map.getCanvas().toDataURL('image/jpeg', 0.85)));
      map.map.triggerRepaint();
    });
    const profImg = $('profile').toDataURL('image/png');
    const sched = schedule();
    const T = S.tour;
    const last = S.stages[S.stages.length - 1];
    const back = new Date(last.end.getTime() + 2 * 3600000);
    const huts = S.pois.filter((p) => p.kind === 'hut');
    const stagesHtml = multi() ? $t('<h2>Etappen</h2><table><tr><th>Tag</th><th>Datum</th><th>Strecke</th><th class="r">km</th><th class="r">Hm ↗</th><th class="r">Start</th><th class="r">Ankunft</th></tr>\n{0}</table>', S.stages.map((st) => $t('<tr><td>{0}</td><td>{1}</td><td>{2} → {3}</td><td class="r">{4}</td><td class="r">{5}</td><td class="r">{6}</td><td class="r">{7}</td></tr>', st.index + 1, esc(fmtDate(st.date)), esc(st.startName), esc(st.endName), esc(fmtKm(st.dist)), esc(fmtInt(st.up)), esc(st.startTime), esc(fmtTime(st.end)))).join('')) : '';
    const lastDay = multi() ? `${esc(fmtDate(last.date))}, ` : '';
    const html = `<!DOCTYPE html><html lang="${LANG}"><head><meta charset="utf-8"><title>${esc(T.name)}</title>
<style>body{font-family:system-ui,sans-serif;font-size:11pt;color:#222;margin:0}h1{font-size:18pt;margin:0 0 2mm}
.meta{color:#555;margin-bottom:4mm}img{width:100%;border:1px solid #ccc;border-radius:2mm}
table{border-collapse:collapse;width:100%;margin:2mm 0}td,th{border-bottom:1px solid #ddd;padding:1.2mm 2mm;text-align:left}
.r{text-align:right}.box{border:2px solid #b3261e;border-radius:2mm;padding:3mm;margin:4mm 0}.day td{background:#efeaf8;font-weight:bold}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:2mm;margin:3mm 0}.grid div{background:#f3f1ec;padding:2mm;border-radius:1.5mm}
.grid b{display:block;font-size:13pt}h2{font-size:12pt;margin:5mm 0 1mm}</style></head><body>
<h1>${esc(T.name)}</h1>
<div class="meta">${esc(fmtDate(T.date))}${multi() ? $t(' bis {0} ({1} Tage)', esc(fmtDate(last.date)), S.stages.length) : ''} · ${$t('Start {0} Uhr', esc(T.startTime))} · ${$t('geplante Rückkehr <b>{0}ca. {1} Uhr</b>', lastDay, esc(fmtTime(last.end)))}</div>
<div class="grid"><div>${$t('Strecke')}<b>${esc(fmtKm(tr.dist))}</b></div><div>${$t('Aufstieg')}<b>${esc(fmtM(tr.up))}</b></div>
<div>${$t('Gehzeit inkl. Pausen')}<b>${esc(fmtDur(tr.totalHours))}</b></div><div>${$t('Höchster Punkt')}<b>${esc(fmtM(tr.maxEle))}</b></div></div>
<div class="box"><b>${$t('Wer ist unterwegs:')}</b> ${esc(S.settings.person || '_______________')} · ${$t('Handy:')} ${esc(S.settings.phone || '_______________')}<br>
<b>${$t('Mit dabei / Kontakt:')}</b> ${esc(S.settings.contact || '_______________')}<br>
${$t('<b>Wenn bis {0}ca. {1} Uhr keine Nachricht kam:</b> anrufen, dann Notruf.', lastDay, esc(fmtTime(back)))}<br>
${$t('<b>Notruf:</b> 112 (Europa, Bayern: Bergwacht) · <b>Österreich Alpinnotruf: 140</b> · Schweiz Rega: 1414')}</div>
<img src="${mapImg}" style="height:88mm;object-fit:cover">
<img src="${profImg}" style="margin-top:2mm;height:34mm;object-fit:fill">
${stagesHtml}
<h2>${$t('Zeitplan')}</h2><table><tr><th>${$t('Ort')}</th><th class="r">km</th><th class="r">${$t('Höhe')}</th><th class="r">${$t('Uhrzeit')}</th></tr>
${sched.map((r) => (r.header ? $t('<tr class="day"><td colspan="4">{0}</td></tr>', esc(r.header)) : $t('<tr><td>{0}</td><td class="r">{1}</td><td class="r">{2} m</td><td class="r">{3}</td></tr>', esc(r.name), esc(fmtKm(r.d)), esc(fmtInt(r.eleR)), esc(fmtTime(r.time))))).join('')}</table>
${(() => { const bo = bailouts(tr, S.pois); return bo.list.length ? `<h2>${$t('Notausstiege')}</h2><table>${bo.list.map((b) => $t('<tr><td>{0}</td><td>{1}</td><td class="r">{2}</td></tr>', esc(b.name), esc(b.what), esc(fmtKm(tr.d[b.i])))).join('')}</table>` : ''; })()}
${huts.length ? $t('<h2>Hütten unterwegs</h2><p>{0}</p>', huts.map((p) => `${esc(p.name)}${p.tags.phone ? $t(' (Tel. {0})', esc(p.tags.phone)) : ''}`).join(' · ')) : ''}
${T.notes ? `<h2>${$t('Notizen')}</h2><p>${esc(T.notes).replace(/\n/g, '<br>')}</p>` : ''}
<p style="color:#888;font-size:8pt">${esc($t('Erstellt mit Wanderplaner. Kartendaten © OpenStreetMap-Mitwirkende u. a. Zeiten sind Schätzungen. Wetter und Lawinenlage ändern sich in den Bergen schnell – Angaben ohne Gewähr.'))}</p>
</body></html>`;
    const r = await call('print:pdf', { html, defaultName: $t('Tourenzettel_{0}.pdf', asciiName(T.name)) });
    if (r.path) toast($t('PDF gespeichert: {0}', r.path), 'ok', 6000);
  } catch (e) {
    toast($t('Tourenzettel fehlgeschlagen: {0}', e.message), 'error');
  } finally { done(); }
}

// ------------------------------------------------------------------ Touren öffnen / Bibliothek / GPX
function openTour(t, opts = {}) {
  S.tour = t;
  t.gear ||= { selected: {} };
  t.legs ||= [];
  t.points ||= [];
  t.stageTimes ||= {};
  t.gear.extra ||= [];
  // Tempo und Pausen sind persönlich: immer die aktuelle Einstellung verwenden, auch bei älteren Touren
  const tempoChanged = t.tempo !== S.settings.tempo || t.pausePerHour !== S.settings.pausePerHour;
  t.tempo = S.settings.tempo;
  t.pausePerHour = S.settings.pausePerHour;
  resetGearEditor();
  S.track = null; S.stages = []; S.pois = []; S.glaciers = []; S.sections = []; S.poisState = 'none';
  S.wx = null; S.best = null; S.avalanche = null; S.history = [];
  $('tour-name').value = t.name;
  document.title = $t('{0} – Wanderplaner', t.name);
  map.setPois([]);
  // Wenn sich das Tempo geändert hat, die Tour mit den neuen Zeiten speichern (Übersicht in „Meine Touren“)
  recompute({ fit: true, noSave: !opts.save && !(tempoChanged && t.points.length) });
}

async function openLibrary() {
  const body = h('div', h('p.muted', $t('Lade …')));
  openModal($t('Meine Touren'), body, [
    h('button.btn', { onclick: backupExport }, $t('💾 Datensicherung erstellen')),
    h('button.btn', { onclick: backupImport }, $t('📥 Sicherung einspielen')),
    h('button.btn.primary', { onclick: closeModal }, $t('Schließen')),
  ]);
  let tours = [];
  try { tours = await call('tours:list'); } catch (e) { body.replaceChildren(h('div.warn.bad', e.message)); return; }
  const render = () => {
    body.replaceChildren();
    if (!tours.length) { put(body, h('p.muted', $t('Noch keine gespeicherten Touren.'))); return; }
    for (const t of tours) {
      const s = t.summary;
      let confirmDel = false;
      const delBtn = h('button.btn.small.danger', { onclick: async () => {
        if (!confirmDel) { confirmDel = true; delBtn.textContent = $t('Wirklich löschen?'); return; }
        await call('tours:delete', { id: t.id });
        tours = tours.filter((x) => x.id !== t.id);
        if (S.tour.id === t.id) openTour(newTour());
        render();
      } }, $t('Löschen'));
      put(body, h('div.lib-row',
        h('div', h('div.lib-name', { onclick: async () => { closeModal(); const full = await call('tours:load', { id: t.id }); if (full) openTour(full); } }, t.name || $t('Ohne Namen')),
          h('div.muted.small', `${fmtDate(t.date)}${s ? $t(' · {0} · ↗ {1} · {2} · max. {3}{4}', fmtKm(s.dist), fmtM(s.up), fmtDur(s.hours), fmtM(s.maxEle), s.days > 1 ? $t(' · {0} Tage', s.days) : '') : ''}`)),
        h('button.btn.small', { onclick: async () => {
          const full = await call('tours:load', { id: t.id });
          if (!full) return;
          full.id = uid(); full.name = `${full.name} (Kopie)`; full.created = Date.now();
          await call('tours:save', full);
          tours = await call('tours:list');
          render();
        } }, $t('Kopieren')),
        delBtn));
    }
  };
  render();
}

async function backupExport() {
  try {
    const r = await call('backup:export');
    if (r.path) toast($t('Sicherung mit {0} Touren gespeichert: {1}', r.tours, r.path), 'ok', 8000);
  } catch (e) { toast($t('Sicherung fehlgeschlagen: {0}', e.message), 'error'); }
}

async function backupImport() {
  let r;
  try { r = await call('backup:read'); } catch (e) { toast($t('Datei konnte nicht gelesen werden: {0}', e.message), 'error'); return; }
  if (r.canceled) return;
  const s = r.summary;
  openModal($t('Sicherung einspielen?'), h('div',
    h('p', $t('Sicherung vom {0}: {1} Touren, {2} Ausrüstungsteile, {3} Aufzeichnungen.', s.created ? new Date(s.created).toLocaleString(LOCALE) : '?', s.tours, s.gear, s.activities)),
    h('p.small', $t('Touren mit gleicher Kennung werden überschrieben, alle anderen bleiben erhalten. Inventar und Einstellungen werden durch die Sicherung ersetzt.'))), [
    h('button.btn', { onclick: closeModal }, $t('Abbrechen')),
    h('button.btn.primary', { onclick: async () => {
      try {
        const res = await call('backup:apply', { data: r.data });
        toast($t('{0} Touren eingespielt – lade neu …', res.tours), 'ok');
        setTimeout(() => location.reload(), 1200);
      } catch (e) { toast($t('Einspielen fehlgeschlagen: {0}', e.message), 'error'); }
    } }, $t('Einspielen')),
  ]);
}

async function importTrack() {
  try {
    const r = await call('file:openGpx');
    if (r.canceled) return;
    let coords;
    let name = r.name;
    if (r.kind === 'gpx') {
      const g = parseGpx(r.text);
      coords = g.coords.map((c) => [c[0], c[1], c[2]]);
      name = g.name || r.name;
    } else {
      coords = (r.points || []).map((p) => [p[0], p[1], p[2]]);
    }
    if (!coords || coords.length < 2) throw new Error($t('kein Track in der Datei'));
    const t = newTour();
    t.name = name;
    const a = coords[0];
    const b = coords[coords.length - 1];
    t.points = [{ id: uid(), lat: a[1], lon: a[0] }, { id: uid(), lat: b[1], lon: b[0] }];
    t.legs = [{ mode: 'track', coords, segs: [{ i0: 0, i1: coords.length - 1, sac: 0 }], dirty: false }];
    openTour(t, { save: true });
    toast($t('„{0}“ geöffnet ({1} Punkte). Schwierigkeitsgrade sind bei importierten Tracks nicht bekannt.', t.name, coords.length), 'ok', 7000);
  } catch (e) { toast($t('Datei konnte nicht gelesen werden: {0}', e.message), 'error'); }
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
  const middle = i > 0 && i < last;
  const content = h('div.pt-pop',
    h('b', i === 0 ? $t('Start') : i === last ? $t('Ziel') : p.overnight ? $t('Übernachtung') : $t('Zwischenpunkt {0}', i)),
    field($t('Name (erscheint auf der Garmin)'), h('input', { type: 'text', value: p.name || '', placeholder: middle ? $t('z. B. Name der Hütte') : $t('z. B. Parkplatz'),
      onchange: (e) => { p.name = e.target.value.trim(); saveSoon(); applyStages(); renderAll(); } })),
    middle ? field($t('Übernachtung hier?'), h('select', { onchange: (e) => setStay(i, e.target.value || null) },
      h('option', { value: '', selected: !p.overnight }, $t('Nein – weitergehen')),
      Object.entries(STAYS).map(([k, v]) => h('option', { value: k, selected: p.overnight && p.stay === k }, `${v.icon} ${v.label}`)))) : null,
    legIn && legIn.mode !== 'track' ? h('div.row',
      h('span.muted.small', $t('Weg hierher:')),
      h(`button.btn.small${legIn.mode === 'route' ? '.primary' : ''}`, { onclick: () => setLegMode(i - 1, 'route') }, $t('Wanderweg')),
      h(`button.btn.small${legIn.mode === 'line' ? '.primary' : ''}`, { onclick: () => setLegMode(i - 1, 'line') }, $t('Luftlinie'))) : null,
    legIn?.error ? h('div.warn.small', $t('Kein Weg gefunden: {0}', shortErr(legIn.error))) : null,
    h('div.row', h('button.btn.small.danger', { onclick: () => { map.closePopup(); deletePoint(i); } }, $t('Punkt löschen'))),
  );
  map.popup([p.lon, p.lat], content);
}

function chooseLeg(ll, legs, onPick) {
  const box = h('div.pt-pop',
    h('b', $t('Hier verlaufen mehrere Abschnitte übereinander.')),
    h('span.small.muted', $t('Welchen möchtest du ändern?')),
    legs.map((j) => h('button.btn.small', { onclick: () => { map.closePopup(); onPick(j); } }, legLabel(j))));
  map.popup([ll.lng, ll.lat], box);
}

function routeMenu(ll) {
  const legs = legsNear(ll);
  if (!legs.length) return;
  const T = S.tour;
  const block = (j) => {
    const leg = T.legs[j];
    return h('div.route-menu-block',
      legs.length > 1 ? h('b.small', legLabel(j)) : null,
      h('button.btn.small', { onclick: () => { map.closePopup(); insertPoint(ll, {}, j); } }, $t('📍 Zwischenpunkt hier einfügen')),
      leg?.mode === 'route' ? h('button.btn.small', { onclick: () => { map.closePopup(); showAlternatives(j); } }, $t('🔀 Andere Wege für diesen Abschnitt')) : null);
  };
  map.popup([ll.lng, ll.lat], h('div.pt-pop',
    h('b', legs.length > 1 ? $t('Mehrere Abschnitte an dieser Stelle') : legLabel(legs[0])),
    legs.map(block),
    h('span.muted.small', $t('Tipp: Die Linie lässt sich auch direkt mit der Maus auf einen anderen Weg ziehen.'))));
}

const ALT_COLORS = ['#1f2a44', '#e91e63', '#8e24aa', '#00897b'];
async function showAlternatives(j) {
  const T = S.tour;
  const leg = T.legs[j];
  const a = T.points[j];
  const b = T.points[j + 1];
  const panel = $('alt-panel');
  panel.hidden = false;
  panel.replaceChildren(h('b', $t('Wege für {0}', legLabel(j))), h('p.muted.small', $t('Suche Varianten …')));
  const done = busy($t('Suche andere Wege …'));
  const variants = [];
  try {
    for (let k = 0; k <= 3; k++) {
      let r;
      if (k === (leg.alt || 0) && leg.coords) r = { coords: leg.coords, segs: leg.segs };
      else {
        try { r = await call('route:leg', { from: a, to: b, sacLimit: T.sacLimit, ferrata: T.ferrata, alt: k, server: S.settings.routingUrl }); } catch { continue; }
      }
      const tr = await analyse([{ mode: 'route', coords: r.coords, segs: r.segs }], { tempo: T.tempo, pausePerHour: T.pausePerHour, slopes: false });
      if (!tr) continue;
      if (variants.some((v) => Math.abs(v.tr.dist - tr.dist) < 30 && Math.abs(v.tr.up - tr.up) < 15)) continue; // gleicher Weg
      variants.push({ k, r, tr, current: k === (leg.alt || 0) });
    }
  } finally { done(); }
  const letters = [];
  let nextLetter = 0;
  for (const v of variants) letters.push(v.current ? '✓' : 'ABC'[nextLetter++]);
  const draw = (hi) => map.setAlternatives(variants.map((v, n) => ({
    coords: v.r.coords.map((c) => [c[0], c[1]]), color: ALT_COLORS[n], hi: hi === n, label: v.current ? null : letters[n], onClick: () => pick(v),
  })));
  const close = () => { map.setAlternatives([]); panel.hidden = true; };
  const pick = (v) => {
    close();
    if (v.current) return;
    pushHistory();
    Object.assign(leg, { coords: v.r.coords, segs: v.r.segs, alt: v.k, fallback: false, error: null, dirty: false });
    recompute();
    toast($t('Variante {0} übernommen – mit „↶ Zurück“ rückgängig.', letters[variants.indexOf(v)]), 'ok');
  };
  panel.replaceChildren();
  put(panel,
    h('div.alt-head', h('b', $t('Wege für Abschnitt {0}', j + 1)), h('button.btn.small', { onclick: close }, '✕')),
    variants.length <= 1 ? h('p.small.muted', $t('Der Routing-Dienst kennt hier keine sinnvolle andere Variante. Tipp: Linie direkt auf den gewünschten Weg ziehen.')) : null,
    variants.map((v, n) => h(`div.alt-row${v.current ? '.current' : ''}`, {
      onmouseenter: () => draw(n), onmouseleave: () => draw(null),
    },
    h('i.alt-chip', { style: { background: ALT_COLORS[n] } }, letters[n]),
    h('span', h('b', v.current ? $t('Aktuell') : $t('Variante {0}', letters[n])),
      h('span.small.muted', $t(' {0} · ↗ {1} ↘ {2} Hm · {3} · bis {4}', fmtKm(v.tr.dist), fmtInt(v.tr.up), fmtInt(v.tr.down), fmtDur(v.tr.totalHours), SAC_INFO[v.tr.sacMax].short))),
    v.current ? null : h('button.btn.small.primary', { onclick: () => pick(v) }, $t('Nehmen')))));
  draw(null);
  map.fitBbox([Math.min(a.lat, b.lat), Math.min(a.lon, b.lon), Math.max(a.lat, b.lat), Math.max(a.lon, b.lon)].map((v, i) => v + (i < 2 ? -0.01 : 0.01)));
}

function renderLegend() {
  const leg = $('legend');
  const mode = $('profile-mode');
  mode.replaceChildren(
    h(`button${profile.mode === 'sac' ? '.on' : ''}`, { onclick: () => { profile.setMode('sac'); renderLegend(); } }, $t('Schwierigkeit')),
    h(`button${profile.mode === 'slope' ? '.on' : ''}`, { onclick: () => { profile.setMode('slope'); renderLegend(); } }, $t('Hangneigung')));
  if (profile.mode === 'slope') {
    leg.replaceChildren(...SLOPE_PROFILE.map((s) => h('span', h('i', { style: { background: s.color } }), s.label)));
  } else {
    leg.replaceChildren(
      ...SAC_INFO.map((s) => h('span', h('i', { style: { background: s.color } }), s.short === '–' ? $t('Weg/Straße') : s.short)),
      h('span', h('i', { style: { background: FERRATA_COLOR } }), $t('Klettersteig')),
      h('span', h('i', { style: { background: GLACIER_COLOR } }), $t('Gletscher')),
      h('span', h('i', { style: { background: '#9e9e9e' } }), $t('Luftlinie')));
  }
}

function setupUI() {
  $('tour-name').addEventListener('input', (e) => {
    S.tour.name = e.target.value;
    document.title = $t('{0} – Wanderplaner', S.tour.name || $t('Tour'));
    saveSoon();
  });
  $('btn-new').onclick = async () => { await saveNow(); openTour(newTour()); };
  $('btn-library').onclick = openLibrary;
  $('btn-import').onclick = importTrack;
  $('btn-undo').onclick = undo;
  $('btn-reverse').onclick = reverseRoute;
  $('btn-loop').onclick = closeLoop;
  $('btn-clear').onclick = clearAll;
  $('btn-fit').onclick = () => { if (S.track) map.fitBbox(S.track.bbox); };
  $('modal-close').onclick = closeModal;
  $('modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeModal(); map.closePopup(); map.setAlternatives([]); $('alt-panel').hidden = true; }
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
  const slopeLegend = $('slope-legend');
  slopeLegend.replaceChildren(...SLOPE_CLASSES.map((c) => h('span', h('i', { style: { background: `rgba(${c.color.slice(0, 3).join(',')},0.8)` } }), c.label)));
  for (const [id, key, layer] of [['ov-hiking', 'hiking', 'hiking'], ['ov-hillshade', 'hillshade', 'hillshade'], ['ov-3d', 'terrain3d', 'terrain3d'], ['ov-slope', 'slope', 'slope']]) {
    const el = $(id);
    el.checked = !!S.settings[key];
    el.onchange = () => {
      S.settings[key] = el.checked;
      map.setOverlay(layer, el.checked);
      if (key === 'slope') {
        slopeLegend.hidden = !el.checked;
        if (el.checked && map.map.getZoom() < 11) toast($t('Hangneigung wird ab Zoomstufe 11 angezeigt – bitte etwas hineinzoomen.'));
      }
      saveSettings();
    };
  }
  slopeLegend.hidden = !S.settings.slope;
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
    results.replaceChildren(h('div.muted', $t('Suche …')));
    try {
      const list = await call('geo:search', { q: search.value.trim() });
      results.replaceChildren(...(list.length ? list.map((r) => h('div', { onclick: () => { map.flyTo(r.lon, r.lat, 14); results.hidden = true; } }, r.name))
        : [h('div.muted', $t('Nichts gefunden.'))]));
    } catch (err) { results.replaceChildren(h('div.muted', $t('Suche fehlgeschlagen: {0}', shortErr(err.message)))); }
  });
  search.addEventListener('blur', () => setTimeout(() => { results.hidden = true; }, 200));
  renderLegend();
}

async function init() {
  translateDom();
  $('map-hint').innerHTML = $t('<b>So geht\'s:</b> Klicke in die Karte, um den <b>Start</b> zu setzen. Jeder weitere Klick setzt das nächste Ziel – die Route folgt automatisch den Wanderwegen. Punkte lassen sich verschieben; die Linie kannst du mit der Maus auf einen anderen Weg ziehen.');
  try { S.settings = { ...DEFAULT_SETTINGS, ...(await call('settings:load')) }; } catch { /* Standard */ }
  try {
    const g = await call('gear:load');
    if (Array.isArray(g) && g.length) {
      const m = migrateGear(g, S.settings.gearVersion || 1);
      S.gear = m.gear;
      if (S.settings.gearVersion !== GEAR_VERSION) {
        await call('gear:save', S.gear);
        S.settings.gearVersion = GEAR_VERSION;
        saveSettings();
        if (m.added.length) setTimeout(() => toast($t('Neu im Inventar: {0}.', m.added.map(tx).join(', ')), 'ok', 10000), 1500);
      }
    } else {
      S.gear = clone(DEFAULT_GEAR);
      await call('gear:save', S.gear);
      S.settings.gearVersion = GEAR_VERSION;
      saveSettings();
    }
  } catch { S.gear = clone(DEFAULT_GEAR); }

  try {
    map = createMap();
  } catch (e) {
    $('map').append(h('div.note', { style: { margin: '80px auto', maxWidth: '520px' } },
      $t('Die Karte konnte nicht gestartet werden (WebGL/Grafiktreiber). '),
      $t('Bitte prüfe, ob der Grafiktreiber installiert ist (Pop!_OS: System76-Treiber bzw. NVIDIA-Treiber im Pop!_Shop). '),
      $t('Technische Meldung: {0}', e.message?.slice(0, 200))));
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
      routeMenu(ll);
    },
    onRouteDragStart: (ll) => {
      map.closePopup();
      const legs = legsNear(ll);
      S.drag = { legs, leg: legs[legs.length - 1] };
    },
    onRouteDrag: (ll) => {
      if (!S.drag) return;
      const a = S.tour.points[S.drag.leg];
      const b = S.tour.points[S.drag.leg + 1];
      if (a && b) map.setDragPreview([[a.lon, a.lat], [ll.lng, ll.lat], [b.lon, b.lat]]);
    },
    onRouteDrop: (start, ll) => {
      const d = S.drag;
      S.drag = null;
      map.setDragPreview(null);
      if (!d) return;
      if (d.legs.length > 1) { chooseLeg(ll, d.legs, (j) => insertPoint(ll, {}, j)); return; }
      insertPoint(ll, {}, d.leg);
    },
    onRouteHover: (ll) => {
      if (!ll || !S.track) { profile.showIndex(null); map.setHover(null); return; }
      const n = nearestIndex(S.track, ll.lat, ll.lng);
      profile.showIndex(n.index);
      map.setHover([S.track.lon[n.index], S.track.lat[n.index]]);
    },
    onPointClick: (i) => pointPopup(i),
    onPointDrag: (i, ll) => movePoint(i, ll),
    onPoiClick: (p) => map.popup([p.lon, p.lat], poiPopup(p, S.track, stayAtPoi)),
    onMoveEnd: (c, z) => { S.settings.center = [c.lng, c.lat]; S.settings.zoom = z; saveSettings(); },
  });
}

async function afterMap() {
  await map.ready;
  map.setBase(S.settings.base);
  map.setOverlay('hiking', S.settings.hiking);
  map.setOverlay('hillshade', S.settings.hillshade);
  map.setOverlay('slope', S.settings.slope);
  if (S.settings.terrain3d) map.setOverlay('terrain3d', true);

  let tour = null;
  if (S.settings.lastTourId) { try { tour = await call('tours:load', { id: S.settings.lastTourId }); } catch { /* neu */ } }
  openTour(tour || newTour());
  if (!S.settings.disclaimer) setTimeout(showDisclaimer, 600);
  window.__wp = { S, map, profile, addPoint, insertPoint, setStay, stayAtPoi, recompute, showAlternatives, legsNear }; // für Tests
}

window.addEventListener('error', (e) => console.error($t('Fehler:'), e.message));
init().catch((e) => { console.error(e); toast($t('Start fehlgeschlagen: {0}', e.message), 'error', 10000); });
