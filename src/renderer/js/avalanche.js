// Lawinenlagebericht anzeigen (Daten: EAWS-Lawinenwarndienste, Format CAAML).
import { call } from './api.js';
import { h, put, fmtInt, fmtDate, esc } from './util.js';
import { simplifiedLine } from './analysis.js';
import { $t, LOCALE, LANG } from './i18n.js';

export const LEVELS = {
  1: { name: $t('gering'), color: '#ccff66', text: '#2b3a00' },
  2: { name: $t('mäßig'), color: '#ffff00', text: '#3a3a00' },
  3: { name: $t('erheblich'), color: '#ff9900', text: '#3a2200' },
  4: { name: $t('groß'), color: '#ff0000', text: '#ffffff' },
  5: { name: $t('sehr groß'), color: '#8b0000', text: '#ffffff' },
};
const PROBLEMS = {
  new_snow: [$t('Neuschnee'), '❄️'], wind_slab: [$t('Triebschnee'), '🌬️'], persistent_weak_layers: [$t('Altschnee'), '🧱'],
  wet_snow: [$t('Nassschnee'), '💧'], gliding_snow: [$t('Gleitschnee'), '🛝'], cornices: [$t('Wechten'), '🏔️'],
  no_distinct_avalanche_problem: [$t('kein ausgeprägtes Lawinenproblem'), '–'], favourable_situation: [$t('günstige Situation'), '✓'],
};
const PERIOD = { all_day: '', earlier: $t('vormittags'), later: $t('nachmittags') };
const ASPECTS = ['N', $t('NE'), 'E', $t('SE'), 'S', $t('SW'), 'W', $t('NW')];
const ASPECT_DE = { N: 'N', NE: $t('NO'), E: 'O', SE: $t('SO'), S: 'S', SW: $t('SW'), W: 'W', NW: $t('NW') };

const boundText = (b) => (b === 'treeline' ? $t('Waldgrenze') : `${fmtInt(b)} m`);
function elevText(lower, upper) {
  if (lower != null && upper != null) return `${boundText(lower)}–${boundText(upper)}`;
  if (lower != null) return `oberhalb ${boundText(lower)}`;
  if (upper != null) return `unterhalb ${boundText(upper)}`;
  return $t('alle Höhenlagen');
}
const TREELINE = 1800; // grobe Annahme für die Waldgrenze in den Nordalpen
const num = (b) => (b === 'treeline' ? TREELINE : b);

export async function loadAvalanche(track, date) {
  return call('avalanche:get', { line: simplifiedLine(track, 500), date });
}

// Höchste Gefahrenstufe, die für die Höhenlagen der Route gilt
export function relevantLevel(av, track) {
  if (!av || !['ok', 'current'].includes(av.status)) return null;
  let best = null;
  for (const b of av.bulletins) {
    for (const d of b.danger) {
      const lo = num(d.lower) ?? -Infinity;
      const hi = num(d.upper) ?? Infinity;
      if (track.maxEle < lo || track.minEle > hi) continue;
      if (!best || d.level > best.level) best = { level: d.level, lower: d.lower, upper: d.upper, period: d.period };
    }
  }
  return best;
}

function rose(aspects) {
  const set = new Set(aspects);
  const c = 22; const r = 20;
  const paths = ASPECTS.map((a, i) => {
    const a0 = ((i * 45 - 22.5 - 90) * Math.PI) / 180;
    const a1 = ((i * 45 + 22.5 - 90) * Math.PI) / 180;
    const d = `M${c},${c} L${c + r * Math.cos(a0)},${c + r * Math.sin(a0)} A${r},${r} 0 0,1 ${c + r * Math.cos(a1)},${c + r * Math.sin(a1)} Z`;
    return `<path d="${d}" fill="${set.has(a) ? '#1f2a44' : '#ffffff'}" stroke="#9aa3b5" stroke-width="1"/>`;
  }).join('');
  return h('span.rose', { title: $t('Hangrichtungen: {0}', aspects.map((a) => ASPECT_DE[a] || a).join(', ')),
    html: `<svg width="44" height="44" viewBox="0 0 44 44">${paths}<text x="22" y="9" font-size="7" text-anchor="middle" fill="#c00">N</text></svg>` });
}

export function levelBadge(level, small = false) {
  const L = LEVELS[level];
  if (!L) return h('span.av-badge', '–');
  return h(`span.av-badge${small ? '.small' : ''}`, { style: { background: L.color, color: L.text } }, `${level} – ${L.name}`);
}

export function renderAvalanche(box, av, track, { onRefresh } = {}) {
  box.replaceChildren();
  if (!av) return;
  if (av.loading) { put(box, h('p.muted', $t('Lawinenlagebericht wird geladen …'))); return; }
  if (av.error) { put(box, h('p.muted.small', $t('Lawinenbericht nicht verfügbar: {0}', av.error)), onRefresh ? h('button.btn.small', { onclick: onRefresh }, $t('↻ Nochmal versuchen')) : null); return; }
  if (av.status === 'outside') { put(box, h('p.muted.small', $t('Die Route liegt in keiner Region eines Lawinenwarndienstes.'))); return; }
  if (av.status === 'none') {
    put(box, h('p.muted.small', $t('Für diesen Tag gibt es keinen Lawinenlagebericht – entweder außerhalb der Wintersaison, oder er erscheint erst am Vorabend (ca. 17 Uhr).')));
    return;
  }
  put(box, h('div.warn.disclaimer', $t('⚠️ Der Lagebericht gilt für eine ganze Region und einen Zeitpunkt. Die Verhältnisse an deinem Hang können anders sein ')
    + $t('und sich schnell ändern – lies den aktuellen Bericht am Tourentag und beurteile die Lage vor Ort selbst.')));
  if (av.status === 'current') {
    put(box, h('div.note', $t('Für {0} ist noch kein Bericht erschienen (kommt am Vorabend gegen 17 Uhr). Hier der aktuelle Bericht von {1} zur Orientierung.', fmtDate(av.requested), fmtDate(av.date))));
  }
  const rel = relevantLevel(av, track);
  if (rel) {
    put(box, h('div.av-summary', levelBadge(rel.level),
      h('span', $t(' für deine Route ({0}–{1} m), {2}{3}', fmtInt(track.minEle), fmtInt(track.maxEle), elevText(rel.lower, rel.upper), PERIOD[rel.period] ? `, ${PERIOD[rel.period]}` : ''))));
  }
  for (const b of av.bulletins) {
    const card = h('div.card.av-card');
    put(card,
      h('div.av-head', h('b', b.regions.map((r) => r.name).join(', ') || $t('Region')), h('span.muted.small', b.provider || '')),
      h('div.av-danger', b.danger.map((d) => h('div.av-row', levelBadge(d.level, true),
        h('span', ` ${elevText(d.lower, d.upper)}${PERIOD[d.period] ? ` (${PERIOD[d.period]})` : ''}`)))));
    if (b.problems.length) {
      put(card, h('h4', $t('Lawinenprobleme')), b.problems.map((p) => {
        const [name, icon] = PROBLEMS[p.type] || [p.type, '•'];
        return h('div.av-problem', p.aspects.length ? rose(p.aspects) : h('span.rose'),
          h('div', h('b', `${icon} ${name}`), h('div.small.muted', `${elevText(p.lower, p.upper)}${PERIOD[p.period] ? `, ${PERIOD[p.period]}` : ''}`
            + `${p.aspects.length ? $t(' · Hangrichtungen {0}', p.aspects.map((a) => ASPECT_DE[a] || a).join(', ')) : ''}`)));
      }));
    }
    const texts = [[$t('Gefahrenbeurteilung'), b.activityTitle ? `${b.activityTitle}\n${b.activity || ''}` : b.activity], [$t('Schneedecke'), b.snowpack], [$t('Tipps'), b.travel], [$t('Tendenz'), b.tendency]];
    for (const [title, t] of texts) {
      if (!t) continue;
      put(card, h('details.av-text', title === 'Gefahrenbeurteilung' ? { open: true } : {}, h('summary', title), h('p.small', { html: esc(t).replace(/\n/g, '<br>') })));
    }
    put(card, h('div.small.muted', $t('Gültig {0} bis ', b.validFrom ? new Date(b.validFrom).toLocaleString(LOCALE, { dateStyle: 'short', timeStyle: 'short' }) : '?')
      + `${b.validTo ? new Date(b.validTo).toLocaleString(LOCALE, { dateStyle: 'short', timeStyle: 'short' }) : '?'}${b.lang && b.lang !== LANG ? $t(' · Text nur auf Englisch verfügbar') : ''}`),
    b.website ? h('a.small', { href: b.website, target: '_blank' }, $t('Vollständigen Bericht beim Warndienst öffnen ↗')) : null);
    put(box, card);
  }
  put(box, h('p.muted.small', $t('Quelle: Lawinenwarndienste der EAWS (u. a. LWD Bayern, Lawinenwarndienste Österreich, Euregio). ')
    + $t('Die Hangneigungs-Karte zeigt, wo die Route durch Gelände über 30° führt.')));
}
