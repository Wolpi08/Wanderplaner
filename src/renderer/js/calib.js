// Persönliches Tempo lernen: aufgezeichnete Touren (Garmin FIT oder GPX mit Zeitstempeln)
// mit der Gehzeit nach DIN 33466 vergleichen.
import { call } from './api.js';
import { h, put, fmtInt, fmt2, fmtDur, fmtKm, haversine, toast } from './util.js';
import { analyse, smooth } from './analysis.js';
import { parseGpx } from './export.js';

const HIKING = new Set(['hiking', 'walking', 'mountaineering', 'snowshoeing', 'generic', 'training', null, undefined]);
const SPORT_DE = { hiking: 'Wandern', walking: 'Gehen', mountaineering: 'Bergsteigen', snowshoeing: 'Schneeschuh', running: 'Laufen', cycling: 'Radfahren', crossCountrySkiing: 'Langlauf', alpineSkiing: 'Ski', generic: 'Sonstiges' };

// Bewegungszeit: Abschnitte, in denen man sich waagrecht oder senkrecht merklich bewegt
function movement(points) {
  let moving = 0; let upT = 0; let upM = 0; let downT = 0; let downM = 0;
  const ele = smooth(points.map((p) => p[2] ?? 0), 2);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]; const b = points[i];
    const dt = (b[3] - a[3]) / 1000;
    if (!(dt > 0) || dt > 300) continue; // Lücke = Pause
    const dist = haversine(a[1], a[0], b[1], b[0]);
    const dh = ele[i] - ele[i - 1];
    const isMoving = dist / dt >= 0.3 || Math.abs(dh) / dt >= 0.04;
    if (!isMoving) continue;
    moving += dt;
    const grade = dist > 0 ? dh / dist : 0;
    if (grade > 0.08) { upT += dt; upM += dh; } else if (grade < -0.08) { downT += dt; downM -= dh; }
  }
  return { movingH: moving / 3600, upRate: upT > 600 ? upM / (upT / 3600) : null, downRate: downT > 600 ? downM / (downT / 3600) : null };
}

export async function analyseRecording(rec) {
  const pts = (rec.points || []).filter((p) => p[3] != null);
  if (pts.length < 20) throw new Error('keine Zeitstempel in der Aufzeichnung');
  const elapsedH = (pts[pts.length - 1][3] - pts[0][3]) / 3600000;
  const mv = movement(pts);
  const legs = [{ mode: 'track', coords: pts.map((p) => [p[0], p[1], p[2]]), segs: [{ i0: 0, i1: pts.length - 1, sac: 0 }] }];
  const tr = await analyse(legs, { tempo: 1, pausePerHour: 0, slopes: false });
  const factor = mv.movingH > 0 ? tr.walkHours / mv.movingH : null;
  return {
    id: `${rec.file || rec.name}|${pts[0][3]}`,
    file: rec.file || null, name: rec.name, sport: rec.sport || null,
    date: new Date(pts[0][3]).toISOString().slice(0, 10),
    dist: tr.dist, up: tr.up, down: tr.down,
    movingH: mv.movingH, elapsedH, dinH: tr.walkHours,
    factor, pausePerHour: mv.movingH > 0 ? Math.max(0, ((elapsedH - mv.movingH) / mv.movingH) * 60) : null,
    upRate: mv.upRate, downRate: mv.downRate,
    use: HIKING.has(rec.sport) && mv.movingH >= 1 && tr.up >= 150,
  };
}

function weightedMedian(items, val, weight) {
  const xs = items.map((x) => ({ v: val(x), w: weight(x) })).filter((x) => Number.isFinite(x.v) && x.w > 0).sort((a, b) => a.v - b.v);
  const total = xs.reduce((a, x) => a + x.w, 0);
  let acc = 0;
  for (const x of xs) { acc += x.w; if (acc >= total / 2) return x.v; }
  return null;
}

export function personalTempo(acts) {
  const used = acts.filter((a) => a.use && a.factor);
  if (!used.length) return null;
  const factor = weightedMedian(used, (a) => a.factor, (a) => a.movingH);
  const pause = weightedMedian(used, (a) => a.pausePerHour, (a) => a.movingH);
  const up = weightedMedian(used.filter((a) => a.upRate), (a) => a.upRate, (a) => a.movingH);
  const down = weightedMedian(used.filter((a) => a.downRate), (a) => a.downRate, (a) => a.movingH);
  return {
    n: used.length, factor: Math.round(factor * 20) / 20, pause: Math.round((pause ?? 10) / 5) * 5,
    upRate: up, downRate: down,
  };
}

// ----------------------------------------------------------------- Dialog
export function tempoDialog({ openModal, closeModal, onApply, settings }) {
  let acts = [];
  const body = h('div.calib');
  const status = h('div.muted.small');

  const save = () => call('activities:save', acts).catch(() => {});
  const addRecordings = async (recs) => {
    let added = 0; let skipped = 0; const errs = [];
    for (const r of recs) {
      if (r.error) { errs.push(`${r.file}: ${r.error}`); continue; }
      try {
        let rec = r;
        if (r.kind === 'gpx') {
          const g = parseGpx(r.text);
          rec = { ...r, points: g.coords, name: g.name || r.name };
        }
        if (r.kind === 'course') { skipped++; continue; }
        status.textContent = `Werte „${rec.name}“ aus …`;
        const a = await analyseRecording(rec);
        if (acts.some((x) => x.id === a.id)) { skipped++; continue; }
        acts.push(a); added++;
      } catch (e) { errs.push(`${r.file || r.name}: ${e.message}`); }
    }
    acts.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    await save();
    status.textContent = `${added} neu eingelesen${skipped ? `, ${skipped} übersprungen (schon vorhanden oder Kurs ohne Zeiten)` : ''}.${errs.length ? ` Probleme: ${errs.slice(0, 3).join('; ')}` : ''}`;
    render();
  };

  const fromDevice = async () => {
    status.textContent = 'Suche die Uhr und lese die neuesten Aufzeichnungen …';
    try {
      const r = await call('activities:device', { known: acts.map((a) => a.file).filter(Boolean), limit: 25 });
      if (!r.devices) { status.textContent = 'Keine Garmin gefunden. Uhr per USB anschließen und im Dateimanager einmal öffnen.'; return; }
      if (!r.activities.length) { status.textContent = 'Keine neuen Aufzeichnungen auf der Uhr gefunden.'; return; }
      await addRecordings(r.activities);
    } catch (e) { status.textContent = `Fehler: ${e.message}`; }
  };
  const fromFiles = async () => {
    const r = await call('activities:files');
    if (r.canceled) return;
    status.textContent = 'Lese Dateien …';
    await addRecordings(r.files);
  };

  const render = () => {
    const pt = personalTempo(acts);
    body.replaceChildren();
    put(body,
      h('p.small', 'Lies deine aufgezeichneten Wanderungen ein. Die App vergleicht, wie lange du wirklich gegangen bist, mit der Gehzeit nach der '
        + 'Alpenvereins-Formel – daraus ergibt sich dein persönliches Tempo. Pausen werden herausgerechnet und separat ausgewertet.'),
      h('div.row',
        h('button.btn.primary', { onclick: fromDevice }, '⌚ Von der Uhr einlesen'),
        h('button.btn', { onclick: fromFiles }, '📂 Dateien wählen (.fit / .gpx)')),
      h('p.muted.small', 'Aus Garmin Connect: Aktivität öffnen → Zahnrad → „Original exportieren“ – das ergibt eine ZIP-Datei, darin liegt die .fit-Datei '
        + '(im Dateimanager per Rechtsklick → Entpacken).'),
      status,
    );
    if (pt) {
      const pct = Math.round((pt.factor - 1) * 100);
      put(body, h('div.card.calib-result',
        h('div', h('b', `Dein Tempo: × ${fmt2(pt.factor)} `), h('span.muted', pct === 0 ? '(genau Normtempo)' : pct > 0 ? `(${pct} % schneller als die Norm)` : `(${-pct} % langsamer als die Norm)`)),
        h('div.small', `Pausen: ca. ${fmtInt(pt.pause)} min pro Stunde · aus ${pt.n} ${pt.n === 1 ? 'Tour' : 'Touren'}`),
        pt.upRate ? h('div.small', `Bergauf ca. ${fmtInt(pt.upRate)} Hm/h${pt.downRate ? ` · bergab ca. ${fmtInt(pt.downRate)} Hm/h` : ''} (Norm: 300 / 500)`) : null,
        h('div.row', h('button.btn.primary', { onclick: () => { onApply(pt); closeModal(); } }, 'Als mein Tempo übernehmen'),
          settings.tempoLearned ? h('span.muted.small', `Aktuell eingestellt: × ${fmt2(settings.tempo)}`) : null)));
    } else if (acts.length) {
      put(body, h('div.note', 'Noch keine passende Wanderung dabei (mindestens 1 h Bewegung und 150 Hm Aufstieg).'));
    }
    if (acts.length) {
      put(body, h('table.sched.calib-table',
        h('tr', h('th', ''), h('th', 'Datum'), h('th', 'Tour'), h('th.r', 'km'), h('th.r', 'Hm'), h('th.r', 'Bewegt'), h('th.r', 'Norm'), h('th.r', 'Tempo'), h('th.r', 'Pause'), h('th', '')),
        acts.map((a, i) => h('tr',
          h('td', h('input', { type: 'checkbox', checked: a.use, title: 'Für das Tempo verwenden', onchange: (e) => { a.use = e.target.checked; save(); render(); } })),
          h('td', a.date), h('td', a.name, h('span.muted.small', ` ${SPORT_DE[a.sport] || a.sport || ''}`)),
          h('td.r', fmtKm(a.dist).replace(' km', '')), h('td.r', fmtInt(a.up)),
          h('td.r', fmtDur(a.movingH)), h('td.r', fmtDur(a.dinH)),
          h('td.r', a.factor ? `× ${fmt2(a.factor)}` : '–'), h('td.r', a.pausePerHour != null ? `${fmtInt(a.pausePerHour)}′/h` : '–'),
          h('td', h('button.btn.small.danger', { title: 'Entfernen', onclick: () => { acts.splice(i, 1); save(); render(); } }, '✕'))))));
      put(body, h('p.muted.small', '„Bewegt“ = reine Gehzeit ohne Pausen · „Norm“ = Gehzeit nach DIN 33466 für dieselbe Strecke · Tempo > 1 = schneller als die Norm.'));
    }
  };

  openModal('📈 Mein Tempo aus Garmin-Aufzeichnungen', body, [h('button.btn', { onclick: closeModal }, 'Schließen')]);
  call('activities:load').then((a) => { acts = Array.isArray(a) ? a : []; render(); }).catch(() => render());
  render();
}

export function toastApplied(pt) {
  toast(`Tempo × ${fmt2(pt.factor)} und ${fmtInt(pt.pause)} min Pause/h übernommen.`, 'ok', 6000);
}
