// Ausrüstung: Inventar (mit Gewicht), Vorschlagsregeln (mit Begründung), Packliste pro Tour.
import { h, put, fmtInt, fmt1, fmtDur, uid } from './util.js';

export const CATEGORIES = [
  'Am Körper', 'Bekleidung', 'Rucksack', 'Schutz', 'Sicherheit & Erste Hilfe', 'Essen & Trinken',
  'Navigation & Elektronik', 'Übernachtung', 'Alpin & Winter', 'Sonstiges', 'Aufgaben',
];

// Startinventar – Gewichte sind Richtwerte und können angepasst werden.
const D = (id, name, cat, g, tags = [], always = false) => ({ id, name, cat, g, tags, always });
export const DEFAULT_GEAR = [
  D('schuhe', 'Bergschuhe (Kategorie B)', 'Am Körper', 1400, [], true),
  D('wandersocken', 'Wandersocken', 'Am Körper', 80, [], true),
  D('shirt', 'Funktionsshirt', 'Am Körper', 150, [], true),
  D('hose', 'Wanderhose', 'Am Körper', 350, [], true),
  D('rucksack', 'Tagesrucksack 25–30 l', 'Rucksack', 1100, [], true),
  D('regenhuelle', 'Regenhülle für den Rucksack', 'Rucksack', 80, ['regen']),
  D('stoecke', 'Wanderstöcke', 'Rucksack', 500, ['stoecke']),
  D('regenjacke', 'Regen-/Hardshelljacke', 'Bekleidung', 350, ['regen', 'wind'], true),
  D('fleece', 'Fleece / Midlayer', 'Bekleidung', 350, ['kuehl']),
  D('isojacke', 'Isolationsjacke (Daune/Kunstfaser)', 'Bekleidung', 400, ['kalt']),
  D('regenhose', 'Regenhose', 'Bekleidung', 250, ['starkregen']),
  D('wechselshirt', 'Wechselshirt', 'Bekleidung', 150, ['lang']),
  D('muetze', 'Mütze', 'Bekleidung', 60, ['kalt']),
  D('handschuhe', 'Handschuhe', 'Bekleidung', 80, ['kalt']),
  D('buff', 'Schlauchtuch (Buff)', 'Bekleidung', 40, ['wind', 'kuehl']),
  D('kappe', 'Sonnenkappe / Hut', 'Schutz', 80, ['sonne']),
  D('sonnenbrille', 'Sonnenbrille', 'Schutz', 30, ['sonne']),
  D('sonnencreme', 'Sonnencreme LSF 50 + Lippenschutz', 'Schutz', 100, ['sonne']),
  D('zecken', 'Zeckenschutz + Zeckenkarte', 'Schutz', 60, ['zecken']),
  D('insekten', 'Insektenschutz', 'Schutz', 60, ['insekten']),
  D('erstehilfe', 'Erste-Hilfe-Set (inkl. Blasenpflaster)', 'Sicherheit & Erste Hilfe', 300, [], true),
  D('rettungsdecke', 'Rettungsdecke', 'Sicherheit & Erste Hilfe', 60, [], true),
  D('biwaksack', 'Biwaksack', 'Sicherheit & Erste Hilfe', 300, ['abgelegen']),
  D('stirnlampe', 'Stirnlampe (+ Ersatzbatterie)', 'Sicherheit & Erste Hilfe', 90, ['dunkel']),
  D('trinkflasche', 'Trinkflasche / Trinkblase', 'Essen & Trinken', 150, [], true),
  D('proviant', 'Proviant / Brotzeit', 'Essen & Trinken', 400, [], true),
  D('notriegel', 'Notfall-Riegel', 'Essen & Trinken', 100, [], true),
  D('thermos', 'Thermoskanne mit Tee', 'Essen & Trinken', 600, ['kalt']),
  D('handy', 'Handy (voll geladen)', 'Navigation & Elektronik', 200, [], true),
  D('uhr', 'Garmin-Uhr (geladen, Route drauf)', 'Am Körper', 0, [], true),
  D('powerbank', 'Powerbank + Kabel', 'Navigation & Elektronik', 200, ['lang']),
  D('karte', 'Papierkarte / Ausdruck', 'Navigation & Elektronik', 80, ['navigation']),
  D('ausweis', 'Ausweis, Krankenkassenkarte, etwas Bargeld', 'Sonstiges', 50, [], true),
  D('muellbeutel', 'Müllbeutel', 'Sonstiges', 10, [], true),
  D('taschenmesser', 'Taschenmesser', 'Sonstiges', 80),
  D('groedel', 'Grödel / Spikes', 'Alpin & Winter', 400, ['schnee']),
  D('gamaschen', 'Gamaschen', 'Alpin & Winter', 200, ['schnee']),
  D('helm', 'Steinschlaghelm', 'Alpin & Winter', 350, ['helm']),
  D('ksset', 'Klettersteigset + Gurt', 'Alpin & Winter', 1000, ['klettersteig']),
  D('kshandschuhe', 'Klettersteig-Handschuhe', 'Alpin & Winter', 100, ['klettersteig']),
  D('hochtour', 'Hochtourenausrüstung (Gurt, Seil, Steigeisen, Pickel)', 'Alpin & Winter', 3500, ['gletscher']),
  D('huettenschlafsack', 'Hüttenschlafsack', 'Übernachtung', 250, ['huette']),
  D('ohrstoepsel', 'Ohrstöpsel', 'Übernachtung', 5, ['huette']),
  D('kulturbeutel', 'Kulturbeutel (klein) + Handtuch', 'Übernachtung', 250, ['huette']),
  D('schlafshirt', 'Wechselwäsche / Schlafshirt', 'Übernachtung', 250, ['huette']),
  D('avausweis', 'Alpenvereinsausweis + Bargeld für die Hütte', 'Übernachtung', 30, ['huette']),
  // Aufgaben (kein Gewicht)
  D('a-wetter', 'Wetter am Vorabend nochmal prüfen', 'Aufgaben', 0, [], true),
  D('a-garmin', 'Route auf die Garmin übertragen', 'Aufgaben', 0, [], true),
  D('a-laden', 'Uhr, Handy, Stirnlampe laden', 'Aufgaben', 0, [], true),
  D('a-bescheid', 'Jemandem Bescheid geben: wohin, wann zurück (Tourenzettel)', 'Aufgaben', 0, [], true),
  D('a-anreise', 'Anreise klären (Parkplatz / Bus / Bahn)', 'Aufgaben', 0, [], true),
  D('a-huette', 'Hütte reservieren', 'Aufgaben', 0, ['huette']),
  D('a-huetteauf', 'Öffnungszeiten der Hütten prüfen', 'Aufgaben', 0, ['huetten-route']),
  D('a-lawine', 'Lawinenlagebericht lesen', 'Aufgaben', 0, ['lawine']),
];

// ----------------------------------------------------------------- Regeln
// Jede Regel prüft die Tour und gibt eine Begründung zurück (oder nichts).
export const RULES = [
  { tags: ['regen'], test: (c) => {
    if (c.wx?.mode === 'forecast' && c.wx.agg.maxPrecProb >= 30) return `Regenrisiko bis ${fmtInt(c.wx.agg.maxPrecProb)} %`;
    if (c.clim && c.clim.rainDays >= 0.3) return `in dieser Jahreszeit regnet es an ${fmtInt(c.clim.rainDays * 100)} % der Tage`;
    return null;
  } },
  { tags: ['starkregen'], test: (c) => {
    if (c.wx?.mode === 'forecast' && (c.wx.agg.maxPrecProb >= 60 || c.wx.agg.precSum >= 5)) return 'viel Regen angesagt';
    if (c.clim && c.clim.heavyRainDays >= 0.2) return 'häufig Starkregen in dieser Jahreszeit';
    return null;
  } },
  { tags: ['kuehl'], test: (c) => (c.coldest < 12 ? `bis ${fmtInt(c.coldest)} °C (gefühlt)${c.coldSrc}` : null) },
  { tags: ['kalt'], test: (c) => (c.coldest < 5 ? `bis ${fmtInt(c.coldest)} °C (gefühlt)${c.coldSrc}` : null) },
  { tags: ['wind'], test: (c) => (c.gust >= 45 ? `Böen bis ${fmtInt(c.gust)} km/h` : null) },
  { tags: ['sonne'], test: (c) => {
    if (c.wx?.mode === 'forecast' && c.wx.agg.maxUv >= 4) return `UV-Index bis ${fmt1(c.wx.agg.maxUv)}`;
    if (c.track.maxEle >= 1800) return 'starke Sonne in der Höhe (auch bei Wolken)';
    if (c.month >= 4 && c.month <= 9) return 'Sonnenschutz im Sommerhalbjahr';
    return null;
  } },
  { tags: ['dunkel'], test: (c) => {
    if (c.sun && c.sun.bufferMin < 60) return c.sun.bufferMin < 0 ? 'Ankunft nach Sonnenuntergang!' : `nur ${fmtInt(c.sun.bufferMin)} min Puffer bis Sonnenuntergang`;
    if (c.sun && c.sun.startBeforeSunrise) return 'Start vor Sonnenaufgang';
    if (c.track.totalHours > 8) return 'lange Tour – für den Notfall';
    return null;
  } },
  { tags: ['lang'], test: (c) => (c.track.totalHours > 5 ? `${fmtDur(c.track.totalHours)} unterwegs` : null) },
  { tags: ['stoecke'], test: (c) => (c.track.down > 700 ? `${fmtInt(c.track.down)} m Abstieg – schont die Knie` : null) },
  { tags: ['schnee'], test: (c) => {
    if (c.wx?.mode === 'forecast' && c.wx.agg.maxSnow > 0.02) return `Schnee am Weg (bis ${fmtInt(c.wx.agg.maxSnow * 100)} cm)`;
    if (c.wx?.mode === 'forecast' && c.wx.agg.minFreezing < c.track.maxEle) return `Nullgradgrenze (${fmtInt(c.wx.agg.minFreezing)} m) unter dem höchsten Punkt`;
    if (c.clim && c.clim.snowDays >= 0.15) return 'in dieser Jahreszeit oft Neuschnee in dieser Höhe';
    if ((c.month >= 11 || c.month <= 4) && c.track.maxEle > 1300) return 'Winter/Frühjahr: Schnee und Eis in dieser Höhe wahrscheinlich';
    if (c.month === 10 && c.track.maxEle > 1800) return 'Herbst: vereiste Stellen auf Nordseiten möglich';
    return null;
  } },
  { tags: ['lawine'], test: (c) => ((c.month >= 11 || c.month <= 5) && c.track.maxEle > 1300 ? 'Winterhalbjahr im Gebirge' : null) },
  { tags: ['zecken'], test: (c) => (c.month >= 3 && c.month <= 11 && c.track.minEle < 1500 ? 'Zeckenzeit, Weg unter 1.500 m (FSME-Gebiet)' : null) },
  { tags: ['insekten'], test: (c) => (c.month >= 6 && c.month <= 8 && c.track.minEle < 1200 ? 'Sommer, tiefe Lagen' : null) },
  { tags: ['helm'], test: (c) => {
    if (c.track.ferrataDist > 0) return 'Klettersteig auf der Route';
    if (c.track.sacMax >= 4) return `Abschnitte ${['', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6'][c.track.sacMax]} – Steinschlag möglich`;
    return null;
  } },
  { tags: ['klettersteig'], test: (c) => (c.track.ferrataDist > 0 ? `${fmtInt(c.track.ferrataDist)} m Klettersteig` : null) },
  { tags: ['gletscher'], test: (c) => (c.glacier ? 'Route führt über/an einen Gletscher – Hochtour!' : null) },
  { tags: ['navigation'], test: (c) => (c.track.sacMax >= 3 || c.track.totalHours > 6 ? 'anspruchsvoll/lang – falls Akku leer' : null) },
  { tags: ['abgelegen'], test: (c) => {
    if (c.track.sacMax >= 4) return 'alpines Gelände';
    if (c.track.totalHours > 6 && !c.pois.some((p) => p.kind === 'hut')) return 'lange Tour ohne Hütte unterwegs';
    return null;
  } },
  { tags: ['huette'], test: (c) => (c.overnight ? 'Übernachtung auf der Hütte' : null) },
  { tags: ['huetten-route'], test: (c) => {
    const huts = c.pois.filter((p) => p.kind === 'hut' || p.kind === 'food');
    return huts.length && (c.month <= 5 || c.month >= 10) ? 'Nebensaison – viele Hütten haben zu' : null;
  } },
];

// Kontext für die Regeln aus Route, Wetter, Sonne und Punkten
export function buildContext({ track, wx, sun, pois, glacier, overnight, date }) {
  const month = Number(date.slice(5, 7));
  let clim = null;
  let coldest = Infinity;
  let coldSrc = '';
  let gust = 0;
  if (wx?.mode === 'forecast') {
    coldest = wx.agg.minFeels;
    gust = wx.agg.maxGust;
  } else if (wx?.mode === 'climate') {
    const pts = wx.climate.points;
    clim = {
      rainDays: Math.max(...pts.map((p) => p.rainDays ?? 0)),
      heavyRainDays: Math.max(...pts.map((p) => p.heavyRainDays ?? 0)),
      snowDays: pts[pts.length - 1].snowDays ?? 0,
    };
    // tagsüber am höchsten Punkt, mit etwas Windabkühlung
    const top = pts[pts.length - 1];
    coldest = (top.tmaxMean + top.tminMean) / 2 - 3;
    coldSrc = ' – typisch für die Jahreszeit';
    gust = Math.max(...pts.map((p) => p.gustMean ?? 0));
  }
  if (!Number.isFinite(coldest)) {
    // ohne Wetterdaten: grobe Schätzung über die Höhe (ca. 0,6 °C pro 100 m)
    const valley = [2, 3, 6, 10, 14, 17, 19, 19, 15, 11, 6, 3][month - 1];
    coldest = valley - (Math.max(0, track.maxEle - 500) / 100) * 0.6 - 3;
    coldSrc = ' – geschätzt aus Höhe und Monat';
  }
  return { track, wx, clim, sun, pois: pois || [], glacier, overnight, month, coldest, coldSrc, gust };
}

export function evaluate(ctx, gear) {
  const reasons = new Map(); // tag -> Begründung
  for (const r of RULES) {
    const why = r.test(ctx);
    if (why) for (const t of r.tags) if (!reasons.has(t)) reasons.set(t, why);
  }
  const suggested = new Map(); // itemId -> reason
  for (const it of gear) {
    for (const t of it.tags || []) if (reasons.has(t)) { suggested.set(it.id, reasons.get(t)); break; }
  }
  // Tags ohne passendes Inventarteil
  const missing = [...reasons.keys()].filter((t) => !gear.some((g) => (g.tags || []).includes(t)));
  return { reasons, suggested, missing };
}

// Wasserbedarf: Liter pro Stunde je nach Temperatur, getragen wird bis zur nächsten Wasserstelle
export function waterPlan(ctx, gap) {
  const hot = ctx.wx?.mode === 'forecast' ? ctx.wx.agg.maxTemp
    : ctx.wx?.mode === 'climate' ? ctx.wx.climate.points[0].tmaxMean : ctx.coldest + 8;
  let rate = hot >= 25 ? 0.75 : hot >= 18 ? 0.55 : hot >= 10 ? 0.45 : 0.35;
  if (ctx.track.up / Math.max(1, ctx.track.walkHours) > 350) rate += 0.1;
  const total = rate * ctx.track.totalHours;
  const carryH = gap ? gap.hours : ctx.track.totalHours;
  const carry = Math.max(0.75, Math.ceil(Math.min(total, rate * carryH + 0.25) * 4) / 4);
  return { rate, total, carry, carryH, hot };
}

// ----------------------------------------------------------------- Packliste darstellen
export function renderGear(box, { gear, tourGear, evalRes, water, onToggle, onEditInventory, onAddMissing }) {
  box.replaceChildren();
  const sel = tourGear.selected || {};
  const isOn = (it) => (sel[it.id] !== undefined ? sel[it.id].on : it.always || evalRes?.suggested.has(it.id));
  const isPacked = (it) => !!sel[it.id]?.packed;

  // Vorschläge
  if (evalRes) {
    const sugg = gear.filter((it) => evalRes.suggested.has(it.id));
    if (sugg.length || evalRes.missing.length) {
      const list = h('div.sugg-list');
      for (const it of sugg) {
        put(list, h('div.sugg', h('span.sugg-name', it.name), h('span.sugg-why', evalRes.suggested.get(it.id))));
      }
      put(box, h('details.card', { open: true },
        h('summary', `💡 Vorschläge für diese Tour (${sugg.length})`),
        h('p.muted.small', 'Diese Teile sind automatisch in der Packliste angehakt – mit Begründung. Du kannst sie jederzeit abwählen.'),
        list,
        evalRes.missing.length ? h('p.small', `Kein passendes Teil im Inventar für: ${evalRes.missing.join(', ')} `,
          h('button.btn.small', { onclick: onAddMissing }, 'Inventar ergänzen')) : null));
    }
  }

  if (water) {
    put(box, h('div.card.water',
      h('b', `💧 Wasser: ${fmt1(water.carry)} l mitnehmen`),
      h('div.small', `Bedarf ca. ${fmt1(water.rate)} l pro Stunde (bis ${fmtInt(water.hot)} °C), gesamt ca. ${fmt1(water.total)} l. `
        + (water.gapText || ''))));
  }

  // Liste nach Kategorien
  let total = 0; let worn = 0; let count = 0; let packed = 0;
  const groups = new Map();
  for (const it of gear) {
    if (!groups.has(it.cat)) groups.set(it.cat, []);
    groups.get(it.cat).push(it);
  }
  const listBox = h('div.gear-list');
  for (const cat of CATEGORIES.filter((c) => groups.has(c))) {
    const items = groups.get(cat);
    const rows = items.map((it) => {
      const on = isOn(it);
      if (on && it.cat !== 'Aufgaben') {
        if (it.cat === 'Am Körper') worn += it.g || 0; else total += it.g || 0;
      }
      if (on) { count++; if (isPacked(it)) packed++; }
      const why = evalRes?.suggested.get(it.id);
      return h(`div.gear-row${on ? '.on' : ''}${isPacked(it) ? '.packed' : ''}`,
        h('label.g-on', { title: 'Für diese Tour mitnehmen' },
          h('input', { type: 'checkbox', checked: on, onchange: (e) => onToggle(it.id, 'on', e.target.checked) })),
        h('span.g-name', it.name, why && on ? h('span.g-why', ` – ${why}`) : null),
        h('span.g-w', it.g ? `${fmtInt(it.g)} g` : ''),
        on ? h('label.g-packed', { title: 'Eingepackt / erledigt' },
          h('input', { type: 'checkbox', checked: isPacked(it), onchange: (e) => onToggle(it.id, 'packed', e.target.checked) }),
          h('span', it.cat === 'Aufgaben' ? 'erledigt' : 'gepackt')) : h('span'));
    });
    put(listBox, h('div.gear-cat', h('h4', cat), rows));
  }
  const waterKg = water ? water.carry : 0;
  put(box, 
    h('div.card.totals',
      h('div', h('span.muted', 'Rucksack (ohne Wasser)'), h('b', `${fmt1(total / 1000)} kg`)),
      h('div', h('span.muted', '+ Wasser'), h('b', `${fmt1(waterKg)} kg`)),
      h('div', h('span.muted', 'Gesamt auf dem Rücken'), h('b.big', `${fmt1(total / 1000 + waterKg)} kg`)),
      h('div', h('span.muted', 'Am Körper'), h('b', `${fmt1(worn / 1000)} kg`)),
      h('div', h('span.muted', 'Abgehakt'), h('b', `${packed} / ${count}`))),
    h('div.row', h('button.btn.small', { onclick: onEditInventory }, '✎ Inventar bearbeiten')),
    h('p.muted.small', 'Linkes Kästchen: kommt mit. Rechts: schon eingepackt bzw. erledigt.'),
    listBox,
  );
}

// ----------------------------------------------------------------- Inventar bearbeiten (Dialog)
export function inventoryEditor(gear, onSave) {
  const items = gear.map((g) => ({ ...g, tags: [...(g.tags || [])] }));
  const allTags = [...new Set(DEFAULT_GEAR.flatMap((g) => g.tags))].sort();
  const body = h('div.inv');
  const render = () => {
    body.replaceChildren(
      h('p.muted.small', 'Gewicht in Gramm. „Immer dabei“ = kommt bei jeder Tour auf die Liste. '
        + `Stichwörter verbinden ein Teil mit den Vorschlagsregeln (z. B. ${allTags.slice(0, 6).join(', ')} …).`),
      h('table.inv-table',
        h('tr', h('th', 'Name'), h('th', 'Kategorie'), h('th', 'Gramm'), h('th', 'Stichwörter'), h('th', 'Immer'), h('th', '')),
        items.map((it, i) => h('tr',
          h('td', h('input', { value: it.name, oninput: (e) => { it.name = e.target.value; } })),
          h('td', h('select', { onchange: (e) => { it.cat = e.target.value; } },
            CATEGORIES.map((c) => h('option', { value: c, selected: c === it.cat }, c)))),
          h('td', h('input.num', { type: 'number', min: 0, step: 10, value: it.g, oninput: (e) => { it.g = Number(e.target.value) || 0; } })),
          h('td', h('input', { value: it.tags.join(', '), list: 'gear-tags', oninput: (e) => { it.tags = e.target.value.split(',').map((s) => s.trim()).filter(Boolean); } })),
          h('td.c', h('input', { type: 'checkbox', checked: it.always, onchange: (e) => { it.always = e.target.checked; } })),
          h('td', h('button.btn.small.danger', { title: 'Entfernen', onclick: () => { items.splice(i, 1); render(); } }, '✕'))))),
      h('datalist', { id: 'gear-tags' }, allTags.map((t) => h('option', { value: t }))),
      h('div.row',
        h('button.btn', { onclick: () => { items.push({ id: uid(), name: 'Neues Teil', cat: 'Sonstiges', g: 0, tags: [], always: false }); render(); body.querySelector('tr:last-child input')?.focus(); } }, '+ Teil hinzufügen'),
        h('button.btn', { onclick: () => {
          for (const d of DEFAULT_GEAR) if (!items.some((x) => x.id === d.id)) items.push({ ...d, tags: [...d.tags] });
          render();
        } }, 'Fehlende Standardteile ergänzen')),
    );
  };
  render();
  return { body, getItems: () => items, onSave };
}
