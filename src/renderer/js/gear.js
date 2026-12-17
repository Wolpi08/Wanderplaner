// Ausrüstung: Inventar (mit Gewicht), Vorschlagsregeln (mit Begründung), Packliste pro Tour.
import { h, put, fmtInt, fmt1, fmtDur, uid } from './util.js';
import { $t, tx } from './i18n.js';

// i18n-off – Kategorien und Standardteile sind gespeicherte Daten (deutsche Kennungen); angezeigt wird die Übersetzung
export const CATEGORIES = [
  'Am Körper', 'Bekleidung', 'Rucksack', 'Schutz', 'Sicherheit & Erste Hilfe', 'Essen & Trinken', 'Kochen',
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
  D('stoecke', 'Wanderstöcke', 'Rucksack', 500, ['stoecke', 'schneeschuh']),
  D('regenjacke', 'Regen-/Hardshelljacke', 'Bekleidung', 350, ['regen', 'wind'], true),
  D('fleece', 'Fleece / Midlayer', 'Bekleidung', 350, ['kuehl']),
  D('isojacke', 'Isolationsjacke (Daune/Kunstfaser)', 'Bekleidung', 400, ['kalt', 'uebernachtung']),
  D('regenhose', 'Regenhose', 'Bekleidung', 250, ['starkregen']),
  D('wechselshirt', 'Wechselshirt', 'Bekleidung', 150, ['lang']),
  D('muetze', 'Mütze', 'Bekleidung', 60, ['kalt']),
  D('handschuhe', 'Handschuhe', 'Bekleidung', 80, ['kalt']),
  D('buff', 'Schlauchtuch (Buff)', 'Bekleidung', 40, ['wind', 'kuehl']),
  D('kappe', 'Sonnenkappe / Hut', 'Schutz', 80, ['sonne']),
  D('sonnenbrille', 'Sonnenbrille', 'Schutz', 30, ['sonne']),
  D('gletscherbrille', 'Gletscherbrille (Kategorie 4)', 'Schutz', 40, ['schnee-sonne']),
  D('sonnencreme', 'Sonnencreme LSF 50 + Lippenschutz', 'Schutz', 100, ['sonne', 'schnee-sonne']),
  D('zecken', 'Zeckenschutz + Zeckenkarte', 'Schutz', 60, ['zecken']),
  D('insekten', 'Insektenschutz', 'Schutz', 60, ['insekten']),
  D('erstehilfe', 'Erste-Hilfe-Set (inkl. Blasenpflaster)', 'Sicherheit & Erste Hilfe', 300, [], true),
  D('rettungsdecke', 'Rettungsdecke', 'Sicherheit & Erste Hilfe', 60, [], true),
  D('biwaksack', 'Biwaksack', 'Sicherheit & Erste Hilfe', 300, ['abgelegen', 'biwak']),
  D('stirnlampe', 'Stirnlampe (+ Ersatzbatterie)', 'Sicherheit & Erste Hilfe', 90, ['dunkel']),
  D('trinkflasche', 'Trinkflasche', 'Essen & Trinken', 150, [], true),
  D('trinkbeutel', 'Trinkbeutel / Trinkblase (2–3 l)', 'Essen & Trinken', 180, ['viel-wasser']),
  D('thermos', 'Thermoskanne mit Tee', 'Essen & Trinken', 600, ['kalt']),
  D('proviant', 'Proviant / Brotzeit (Gewicht wird berechnet)', 'Essen & Trinken', 0, [], true),
  D('notriegel', 'Notfall-Riegel', 'Essen & Trinken', 100, [], true),
  D('kocher', 'Gaskocher + Topf + Feuerzeug', 'Kochen', 450, ['kocher']),
  D('gas', 'Gaskartusche (Sorte je nach Temperatur)', 'Kochen', 360, ['kocher']),
  D('handy', 'Handy (voll geladen)', 'Navigation & Elektronik', 200, [], true),
  D('uhr', 'Garmin-Uhr (geladen, Route drauf)', 'Am Körper', 0, [], true),
  D('powerbank', 'Powerbank + Kabel', 'Navigation & Elektronik', 200, ['lang']),
  D('karte', 'Papierkarte / Ausdruck', 'Navigation & Elektronik', 80, ['navigation']),
  D('ausweis', 'Ausweis, Krankenkassenkarte, etwas Bargeld', 'Sonstiges', 50, [], true),
  D('muellbeutel', 'Müllbeutel', 'Sonstiges', 10, [], true),
  D('taschenmesser', 'Taschenmesser', 'Sonstiges', 80, ['kocher', 'biwak']),
  D('feuchttuecher', 'Feuchttücher', 'Sonstiges', 80, ['hygiene']),
  D('toilettenschaufel', 'Kleine Schaufel + Toilettenpapier', 'Sonstiges', 120, ['toilette']),
  D('groedel', 'Grödel / Spikes', 'Alpin & Winter', 400, ['schnee']),
  D('gamaschen', 'Gamaschen', 'Alpin & Winter', 200, ['schnee', 'schneeschuh']),
  D('schneeschuhe', 'Schneeschuhe', 'Alpin & Winter', 1900, ['schneeschuh']),
  D('steigeisen', 'Steigeisen', 'Alpin & Winter', 900, ['eis']),
  D('pickel', 'Eispickel', 'Alpin & Winter', 450, ['eis']),
  D('lvs', 'LVS-Gerät (Lawinenverschüttetensuchgerät)', 'Alpin & Winter', 220, ['lawine-notfall']),
  D('sonde', 'Lawinensonde', 'Alpin & Winter', 280, ['lawine-notfall']),
  D('schaufel', 'Lawinenschaufel', 'Alpin & Winter', 600, ['lawine-notfall']),
  D('helm', 'Steinschlaghelm', 'Alpin & Winter', 350, ['helm']),
  D('ksset', 'Klettersteigset + Gurt', 'Alpin & Winter', 1000, ['klettersteig']),
  D('kshandschuhe', 'Klettersteig-Handschuhe', 'Alpin & Winter', 100, ['klettersteig']),
  D('huettenschlafsack', 'Hüttenschlafsack', 'Übernachtung', 250, ['huette']),
  D('schlafsack', 'Schlafsack', 'Übernachtung', 1100, ['schlafsack']),
  D('isomatte', 'Isomatte', 'Übernachtung', 500, ['biwak']),
  D('ohrstoepsel', 'Ohrstöpsel', 'Übernachtung', 5, ['huette', 'uebernachtung']),
  D('kulturbeutel', 'Kulturbeutel (klein) + Handtuch', 'Übernachtung', 250, ['huette', 'uebernachtung']),
  D('schlafshirt', 'Wechselwäsche / Schlafshirt', 'Übernachtung', 250, ['huette', 'uebernachtung']),
  D('avausweis', 'Alpenvereinsausweis + Bargeld für die Hütte', 'Übernachtung', 30, ['huette', 'winterraum-info']),
  // Aufgaben (kein Gewicht)
  D('a-wetter', 'Wetter am Vorabend nochmal prüfen', 'Aufgaben', 0, [], true),
  D('a-garmin', 'Route auf die Garmin übertragen', 'Aufgaben', 0, [], true),
  D('a-laden', 'Uhr, Handy, Stirnlampe laden', 'Aufgaben', 0, [], true),
  D('a-bescheid', 'Jemandem Bescheid geben: wohin, wann zurück (Tourenzettel)', 'Aufgaben', 0, [], true),
  D('a-anreise', 'Anreise klären (Parkplatz / Bus / Bahn)', 'Aufgaben', 0, [], true),
  D('a-huette', 'Hütte reservieren', 'Aufgaben', 0, ['huette']),
  D('a-winterraum', 'Winterraum: Schlüssel/AV-Schloss klären, Brennholz/Decken vorhanden?', 'Aufgaben', 0, ['winterraum-info']),
  D('a-huetteauf', 'Öffnungszeiten der Hütten prüfen', 'Aufgaben', 0, ['huetten-route']),
  D('a-lawine', 'Lawinenlagebericht lesen', 'Aufgaben', 0, ['lawine']),
  D('a-lvs', 'LVS-Check vor dem Start (Senden/Suchen, Batterie)', 'Aufgaben', 0, ['lawine-notfall']),
];

// Teile, die mit Version 0.2 dazugekommen sind (werden bei bestehendem Inventar einmalig ergänzt)
const NEW_IN_V2 = ['kocher', 'gas', 'steigeisen', 'pickel', 'gletscherbrille', 'schneeschuhe', 'lvs', 'sonde', 'schaufel',
  'isomatte', 'schlafsack', 'feuchttuecher', 'toilettenschaufel', 'trinkbeutel', 'a-winterraum', 'a-lvs'];
export const GEAR_VERSION = 2;

export function migrateGear(gear, version = 1) {
  if (version >= GEAR_VERSION) return { gear, added: [] };
  const out = gear.map((g) => ({ ...g, tags: [...(g.tags || [])] }));
  const added = [];
  const hi = out.findIndex((g) => g.id === 'hochtour' && /^Hochtourenausrüstung/.test(g.name));
  if (hi >= 0) out.splice(hi, 1); // ersetzt durch Steigeisen, Pickel, Gletscherbrille
  const tf = out.find((g) => g.id === 'trinkflasche' && g.name === 'Trinkflasche / Trinkblase');
  if (tf) tf.name = 'Trinkflasche';
  const pv = out.find((g) => g.id === 'proviant' && g.g === 400);
  if (pv) { pv.g = 0; pv.name = 'Proviant / Brotzeit (Gewicht wird berechnet)'; }
  for (const d of DEFAULT_GEAR) {
    const ex = out.find((g) => g.id === d.id);
    if (ex) { for (const t of d.tags) if (!ex.tags.includes(t)) ex.tags.push(t); continue; }
    if (NEW_IN_V2.includes(d.id)) { out.push({ ...d, tags: [...d.tags] }); added.push(d.name); }
  }
  return { gear: out, added };
}

// i18n-on
// Verständliche Namen für Stichwörter (wenn kein passendes Teil im Inventar ist)
export const TAG_NAMES = {
  regen: $t('Regenschutz'), starkregen: $t('Regenhose'), kuehl: $t('Wärmeschicht'), kalt: $t('warme Kleidung'), wind: $t('Windschutz'),
  sonne: $t('Sonnenschutz'), 'schnee-sonne': $t('Gletscherbrille'), dunkel: $t('Stirnlampe'), lang: $t('Powerbank'), stoecke: $t('Stöcke'),
  schnee: $t('Grödel/Spikes'), schneeschuh: $t('Schneeschuhe'), eis: $t('Steigeisen + Pickel'), seil: $t('Seil, Gurt und Spaltenbergungsmaterial'),
  'lawine-notfall': $t('LVS-Gerät, Sonde, Schaufel'), lawine: $t('Lawinenbericht'), zecken: $t('Zeckenschutz'), insekten: $t('Insektenschutz'),
  helm: $t('Helm'), klettersteig: $t('Klettersteigset'), navigation: $t('Papierkarte'), abgelegen: $t('Biwaksack'), huette: $t('Hüttenschlafsack'),
  schlafsack: $t('Schlafsack'), biwak: $t('Isomatte'), kocher: $t('Kocher + Gas'), hygiene: $t('Feuchttücher'),
  uebernachtung: $t('Übernachtungs-Kleinkram'), 'winterraum-info': $t('Winterraum-Infos'),
  toilette: $t('Toilettenschaufel'), 'viel-wasser': $t('Trinkbeutel'), 'huetten-route': $t('Hütten-Öffnungszeiten'),
};

// Wann ein Teil vorgeschlagen wird – verständlich formuliert (für den Bearbeiten-Dialog)
export const TAG_WHEN = [
  ['regen', $t('Regenrisiko')], ['starkregen', $t('viel Regen')], ['kuehl', $t('unter 12 °C')], ['kalt', $t('unter 5 °C')],
  ['wind', $t('starkem Wind')], ['sonne', $t('starker Sonne')], ['schnee-sonne', $t('Schnee in der Höhe / Gletscher (Blendung)')],
  ['dunkel', $t('Dunkelheit oder Übernachtung')], ['lang', $t('langen Touren (über 5 h) und mehreren Tagen')],
  ['stoecke', $t('viel Abstieg (über 700 Hm)')], ['schnee', $t('Schnee und Eis')], ['schneeschuh', $t('tiefem Schnee')],
  ['eis', $t('Gletscher oder Eis im Steilgelände')], ['seil', $t('Gletscher (Seilschaft)')],
  ['lawine-notfall', $t('Lawinengefahr oder Steilgelände bei Schnee')], ['lawine', $t('Winterhalbjahr (Lagebericht)')],
  ['zecken', $t('Zeckenzeit in tiefen Lagen')], ['insekten', $t('Sommer in tiefen Lagen')],
  ['helm', $t('Klettersteig, Steinschlag, Alpinwegen')], ['klettersteig', $t('Klettersteigen')],
  ['navigation', $t('anspruchsvollen oder langen Touren')], ['abgelegen', $t('abgelegenen oder alpinen Touren')],
  ['uebernachtung', $t('jeder Übernachtung')], ['huette', $t('Hüttenübernachtung')], ['winterraum-info', $t('Winterraum')],
  ['schlafsack', $t('Winterraum oder Biwak')], ['biwak', $t('Biwak / Zelt')], ['kocher', $t('Selbstversorgung')],
  ['hygiene', $t('langen und mehrtägigen Touren')], ['toilette', $t('Touren ohne Toilette unterwegs')],
  ['viel-wasser', $t('viel Wasser zu tragen')], ['huetten-route', $t('Hütten in der Nebensaison')],
];
export const LOCKED_CATS = ['Am Körper', 'Aufgaben']; // i18n-skip

// Kategorienliste: gespeicherte Reihenfolge plus alle, die im Inventar vorkommen
export function categoryList(saved, gear) {
  const list = Array.isArray(saved) && saved.length ? [...saved] : [...CATEGORIES];
  for (const c of LOCKED_CATS) if (!list.includes(c)) list.push(c);
  for (const it of gear) if (it.cat && !list.includes(it.cat)) list.push(it.cat);
  return list;
}

export function gasAdvice(t) {
  if (t == null || !Number.isFinite(t)) return $t('Schraubkartusche (Butan/Propan)');
  if (t >= 5) return $t('normale Schraubkartusche (Butan/Propan) reicht bei {0} °C', fmtInt(t));
  if (t >= -5) return $t('Winterkartusche (Isobutan/Propan) – bei {0} °C verliert normales Gas Druck; Kartusche nachts in den Schlafsack', fmtInt(t));
  if (t >= -15) return $t('Winterkartusche mit hohem Propananteil, vor dem Kochen körpernah wärmen ({0} °C)', fmtInt(t));
  return $t('bei {0} °C funktionieren Gaskartuschen kaum noch – besser Benzinkocher', fmtInt(t));
}

// Liegt Schnee/Eis? Gibt die Begründung zurück oder null.
function snowy(c) {
  if (c.wx?.mode === 'forecast' && c.wx.agg.maxSnow > 0.02) return $t('Schnee am Weg (bis {0} cm)', fmtInt(c.wx.agg.maxSnow * 100));
  if (c.wx?.mode === 'forecast' && c.wx.agg.minFreezing < c.track.maxEle) return $t('Nullgradgrenze ({0} m) unter dem höchsten Punkt', fmtInt(c.wx.agg.minFreezing));
  if (c.clim && c.clim.snowDays >= 0.15) return $t('in dieser Jahreszeit oft Neuschnee in dieser Höhe');
  if ((c.month >= 11 || c.month <= 4) && c.track.maxEle > 1300) return $t('Winter/Frühjahr: Schnee und Eis in dieser Höhe wahrscheinlich');
  if (c.month === 10 && c.track.maxEle > 1800) return $t('Herbst: vereiste Stellen auf Nordseiten möglich');
  if (c.month === 5 && c.track.maxEle > 1900) return $t('Frühsommer: Altschneefelder in der Höhe');
  return null;
}

// ----------------------------------------------------------------- Regeln
// Jede Regel prüft die Tour und gibt eine Begründung zurück (oder nichts).
export const RULES = [
  { tags: ['regen'], test: (c) => {
    if (c.wx?.mode === 'forecast' && c.wx.agg.maxPrecProb >= 30) return $t('Regenrisiko bis {0} %', fmtInt(c.wx.agg.maxPrecProb));
    if (c.clim && c.clim.rainDays >= 0.3) return $t('in dieser Jahreszeit regnet es an {0} % der Tage', fmtInt(c.clim.rainDays * 100));
    return null;
  } },
  { tags: ['starkregen'], test: (c) => {
    if (c.wx?.mode === 'forecast' && (c.wx.agg.maxPrecProb >= 60 || c.wx.agg.precSum >= 5)) return $t('viel Regen angesagt');
    if (c.clim && c.clim.heavyRainDays >= 0.2) return $t('häufig Starkregen in dieser Jahreszeit');
    return null;
  } },
  { tags: ['kuehl'], test: (c) => (c.coldest < 12 ? $t('bis {0} °C (gefühlt){1}', fmtInt(c.coldest), c.coldSrc) : null) },
  { tags: ['kalt'], test: (c) => (c.coldest < 5 ? $t('bis {0} °C (gefühlt){1}', fmtInt(c.coldest), c.coldSrc) : null) },
  { tags: ['wind'], test: (c) => (c.gust >= 45 ? $t('Böen bis {0} km/h', fmtInt(c.gust)) : null) },
  { tags: ['sonne'], test: (c) => {
    if (c.wx?.mode === 'forecast' && c.wx.agg.maxUv >= 4) return $t('UV-Index bis {0}', fmt1(c.wx.agg.maxUv));
    if (c.track.maxEle >= 1800) return $t('starke Sonne in der Höhe (auch bei Wolken)');
    if (c.month >= 4 && c.month <= 9) return $t('Sonnenschutz im Sommerhalbjahr');
    return null;
  } },
  { tags: ['schnee-sonne'], test: (c) => {
    if (c.glacier) return $t('Gletscher: extreme Blendung – Kategorie 4, seitlich geschlossen');
    const sn = snowy(c);
    if (sn && c.track.maxEle >= 1800) return $t('Schnee in der Höhe blendet stark (Schneeblindheit)');
    return null;
  } },
  { tags: ['dunkel'], test: (c) => {
    if (c.sun && c.sun.bufferMin < 60) return c.sun.bufferMin < 0 ? $t('Ankunft nach Sonnenuntergang!') : $t('nur {0} min Puffer bis Sonnenuntergang', fmtInt(c.sun.bufferMin));
    if (c.sun && c.sun.startBeforeSunrise) return $t('Start vor Sonnenaufgang');
    if (c.stays.length) return $t('Übernachtung: für Lager, Toilette und frühen Aufbruch');
    if (c.track.totalHours > 8) return $t('lange Tour – für den Notfall');
    return null;
  } },
  { tags: ['lang'], test: (c) => (c.days > 1 ? $t('{0} Tage unterwegs', c.days) : c.track.totalHours > 5 ? `${fmtDur(c.track.totalHours)} unterwegs` : null) },
  { tags: ['stoecke'], test: (c) => (c.track.down > 700 ? $t('{0} m Abstieg – schont die Knie', fmtInt(c.track.down)) : null) },
  { tags: ['schnee'], test: (c) => snowy(c) },
  { tags: ['schneeschuh'], test: (c) => {
    if (c.wx?.mode === 'forecast' && c.wx.agg.maxSnow >= 0.2) return $t('Schneehöhe bis {0} cm – sonst sinkst du tief ein', fmtInt(c.wx.agg.maxSnow * 100));
    if (c.clim && (c.month === 12 || c.month <= 3) && c.track.maxEle > 1200 && c.clim.snowDays >= 0.15) return $t('Winter: meist geschlossene Schneedecke');
    if (!c.wx && (c.month === 12 || c.month <= 3) && c.track.maxEle > 1400) return $t('Winter: je nach Schneelage');
    return null;
  } },
  { tags: ['eis'], test: (c) => {
    if (c.glacier) return $t('Gletscher: Steigeisen und Pickel sind Pflicht');
    if (snowy(c) && c.track.sacMax >= 3 && c.track.maxEle >= 2000) return $t('Schnee/Eis in steilem Gelände (T3+) – Grödel reichen hier oft nicht');
    return null;
  } },
  { tags: ['seil'], test: (c) => (c.glacier ? $t('Gletscher nur in Seilschaft mit Spaltenbergung') : null) },
  { tags: ['lawine-notfall'], test: (c) => {
    if (!snowy(c)) return null;
    const parts = [];
    if (c.avalanche?.level >= 2) parts.push($t('Lawinengefahr Stufe {0}', c.avalanche.level));
    if (c.track.slopeMax >= 30) parts.push($t('Gelände bis {0}° am Weg', fmtInt(c.track.slopeMax)));
    if (!parts.length) return null;
    return $t('{0} – LVS, Sonde und Schaufel gehören zusammen (nur mit Übung sinnvoll)', parts.join(', '));
  } },
  { tags: ['lawine'], test: (c) => {
    if (c.avalanche?.level) return $t('aktuell Stufe {0} – Details im Reiter „Wetter“', c.avalanche.level);
    return (c.month >= 11 || c.month <= 5) && c.track.maxEle > 1300 ? $t('Winterhalbjahr im Gebirge') : null;
  } },
  { tags: ['zecken'], test: (c) => (c.month >= 3 && c.month <= 11 && c.track.minEle < 1500 ? $t('Zeckenzeit, Weg unter 1.500 m (FSME-Gebiet)') : null) },
  { tags: ['insekten'], test: (c) => (c.month >= 6 && c.month <= 8 && c.track.minEle < 1200 ? $t('Sommer, tiefe Lagen') : null) },
  { tags: ['helm'], test: (c) => {
    if (c.track.ferrataDist > 0) return $t('Klettersteig auf der Route');
    if (c.glacier) return $t('Gletscher/Hochtour');
    if (c.track.sacMax >= 4) return $t('Abschnitte {0} – Steinschlag möglich', ['', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6'][c.track.sacMax]);
    return null;
  } },
  { tags: ['klettersteig'], test: (c) => (c.track.ferrataDist > 0 ? $t('{0} m Klettersteig', fmtInt(c.track.ferrataDist)) : null) },
  { tags: ['navigation'], test: (c) => (c.track.sacMax >= 3 || c.track.totalHours > 6 || c.days > 1 ? $t('anspruchsvoll/lang – falls der Akku leer ist') : null) },
  { tags: ['abgelegen'], test: (c) => {
    if (c.track.sacMax >= 4 || c.glacier) return $t('alpines Gelände');
    if (c.track.totalHours > 6 && !c.pois.some((p) => p.kind === 'hut')) return $t('lange Tour ohne Hütte unterwegs');
    if ((c.month >= 11 || c.month <= 4) && c.track.totalHours > 4) return $t('Winter: wer liegen bleibt, kühlt schnell aus');
    return null;
  } },
  { tags: ['huette'], test: (c) => (c.stays.includes('huette') ? $t('Übernachtung auf der Hütte') : null) },
  { tags: ['uebernachtung'], test: (c) => (c.stays.length ? $t('Übernachtung ({0})', [...new Set(c.stays)].map((s) => ({ huette: $t('Hütte'), winterraum: $t('Winterraum'), biwak: $t('Biwak') }[s])).join(', ')) : null) },
  { tags: ['winterraum-info'], test: (c) => (c.stays.includes('winterraum') ? $t('Winterraum: oft nur mit AV-Schlüssel zugänglich, Decken meist vorhanden, Holz knapp') : null) },
  { tags: ['schlafsack'], test: (c) => {
    if (!c.stays.includes('winterraum') && !c.stays.includes('biwak')) return null;
    return c.nightMin != null ? $t('Nacht bis {0} °C → Schlafsack mit Komfortbereich ≤ {1} °C', fmtInt(c.nightMin), fmtInt(c.nightMin))
      : $t('Übernachtung ohne Hüttenbetrieb (Decken oft klamm und kalt)');
  } },
  { tags: ['biwak'], test: (c) => (c.stays.includes('biwak') ? $t('Biwak/Zelt{0}', c.nightMin != null ? $t(' – Nacht bis {0} °C, Isomatte mit hohem R-Wert', fmtInt(c.nightMin)) : '') : null) },
  { tags: ['kocher'], test: (c) => {
    const self = c.stays.filter((s) => s === 'winterraum' || s === 'biwak').length;
    if (!self) return null;
    const winter = c.coldest < 0;
    const grams = self * (winter ? 180 : 100);
    return $t('Selbstversorgung ({0} {1}), ca. {2} g Gas{3} – {4}', self, self === 1 ? $t('Nacht') : $t('Nächte'), grams, winter ? $t(' inkl. Schnee schmelzen') : '', gasAdvice(c.nightMin ?? c.coldest));
  } },
  { tags: ['huetten-route'], test: (c) => {
    const huts = c.pois.filter((p) => p.kind === 'hut' || p.kind === 'food');
    return huts.length && (c.month <= 5 || c.month >= 10) ? $t('Nebensaison – viele Hütten haben zu') : null;
  } },
  { tags: ['hygiene'], test: (c) => (c.days > 1 ? $t('mehrere Tage unterwegs') : c.track.totalHours > 5 ? $t('lange unterwegs') : null) },
  { tags: ['toilette'], test: (c) => {
    if (c.stays.includes('biwak')) return $t('Biwak: Notdurft 15–20 cm tief vergraben, mind. 50 m von Wasser und Weg, Papier wieder mitnehmen');
    const hutOnRoute = c.pois.some((p) => p.kind === 'hut' || p.kind === 'food');
    if (c.track.totalHours > 5 && !hutOnRoute) return $t('keine Hütte/Toilette unterwegs – vergraben (15–20 cm), Papier mitnehmen');
    return null;
  } },
  { tags: ['viel-wasser'], test: (c) => (c.waterCarry >= 1.5
    ? $t('{0} l zu tragen', fmt1(c.waterCarry)) + `${c.coldest < 0 ? $t(' – im Frost friert der Schlauch: isolieren, oder lieber Thermoskanne') : ''}` : null) },
];

// Kontext für die Regeln aus Route, Wetter, Sonne, Punkten, Etappen und Lawinenlage
export function buildContext({ track, wx, sun, pois, glacier, stays = [], days = 1, date, avalanche, waterCarry = 0 }) {
  const month = Number(date.slice(5, 7));
  let clim = null;
  let coldest = Infinity;
  let coldSrc = '';
  let gust = 0;
  let nightMin = null;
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
    const top = pts[pts.length - 1];
    coldest = (top.tmaxMean + top.tminMean) / 2 - 3;
    coldSrc = $t(' – typisch für die Jahreszeit');
    gust = Math.max(...pts.map((p) => p.gustMean ?? 0));
  }
  if (wx?.nights?.length) nightMin = Math.min(...wx.nights.map((n) => n.minTemp).filter((v) => v != null));
  if (!Number.isFinite(nightMin)) nightMin = null;
  if (!Number.isFinite(coldest)) {
    // ohne Wetterdaten: grobe Schätzung über die Höhe (ca. 0,6 °C pro 100 m)
    const valley = [2, 3, 6, 10, 14, 17, 19, 19, 15, 11, 6, 3][month - 1];
    coldest = valley - (Math.max(0, track.maxEle - 500) / 100) * 0.6 - 3;
    coldSrc = $t(' – geschätzt aus Höhe und Monat');
  }
  return {
    track, wx, clim, sun, pois: pois || [], glacier: !!glacier || track.glacierDist > 0, stays, days, month,
    coldest, coldSrc, gust, nightMin, avalanche, waterCarry,
  };
}

export function evaluate(ctx, gear) {
  const reasons = new Map(); // Stichwort -> Begründung
  for (const r of RULES) {
    const why = r.test(ctx);
    if (why) for (const t of r.tags) if (!reasons.has(t)) reasons.set(t, why);
  }
  const suggested = new Map(); // Teil -> Begründung
  for (const it of gear) {
    for (const t of it.tags || []) if (reasons.has(t)) { suggested.set(it.id, reasons.get(t)); break; }
  }
  const missing = [...reasons.keys()].filter((t) => !gear.some((g) => (g.tags || []).includes(t)))
    .map((t) => ({ tag: t, name: TAG_NAMES[t] || t, why: reasons.get(t) }));
  return { reasons, suggested, missing };
}

// Wasserbedarf: Liter pro Stunde je nach Temperatur, getragen wird bis zur nächsten Wasserstelle
export function waterPlan(ctx, gap) {
  const hot = ctx.wx?.mode === 'forecast' ? ctx.wx.agg.maxTemp
    : ctx.wx?.mode === 'climate' ? ctx.wx.climate.points[0].tmaxMean : ctx.coldest + 8;
  let rate = hot >= 25 ? 0.75 : hot >= 18 ? 0.55 : hot >= 10 ? 0.45 : 0.35;
  if (ctx.track.up / Math.max(1, ctx.track.walkHours) > 350) rate += 0.1;
  const dayHours = ctx.maxStageHours || ctx.track.totalHours;
  const total = rate * dayHours;
  const carryH = gap ? Math.min(gap.hours, dayHours) : dayHours;
  const carry = Math.max(0.75, Math.ceil(Math.min(total, rate * carryH + 0.25) * 4) / 4);
  return { rate, total, carry, carryH, hot };
}

// ----------------------------------------------------------------- Packliste darstellen und bearbeiten
let openEd = null; // welcher Bearbeiten-Bereich offen ist: { type: 'item'|'extra'|'new'|'cat'|'newcat', id }

const qtyText = (q) => (q > 1 ? `${q}× ` : '');

function tagChecks(tags) {
  const box = h('div.tag-grid');
  for (const [tag, label] of TAG_WHEN) {
    box.append(h('label.check.small', h('input', { type: 'checkbox', checked: tags.includes(tag), value: tag }), label));
  }
  return box;
}
const readTags = (box, old) => {
  const known = new Set(TAG_WHEN.map(([t]) => t));
  const checked = [...box.querySelectorAll('input:checked')].map((i) => i.value);
  return [...(old || []).filter((t) => !known.has(t)), ...checked];
};

function itemEditor(it, sel, o) {
  const draft = { name: tx(it.name), cat: it.cat, g: it.g || 0, always: !!it.always };
  const tags = tagChecks(it.tags || []);
  const qty = sel?.qty ?? it.qty ?? 1;
  const nameIn = h('input', { value: draft.name, oninput: (e) => { draft.name = e.target.value; } });
  return h('div.gear-editor',
    h('div.ed-title', $t('Im Inventar – gilt für alle Touren')),
    h('div.row',
      h('label.field', h('span', $t('Name')), nameIn),
      h('label.field.narrow', h('span', $t('Gewicht (g)')), h('input', { type: 'number', min: 0, step: 10, value: draft.g, disabled: it.id === 'proviant', oninput: (e) => { draft.g = Number(e.target.value) || 0; } }))),
    h('div.row',
      h('label.field', h('span', $t('Kategorie')), h('select', { onchange: (e) => { draft.cat = e.target.value; } },
        o.categories.map((c) => h('option', { value: c, selected: c === draft.cat }, tx(c))))),
      h('label.check', h('input', { type: 'checkbox', checked: draft.always, onchange: (e) => { draft.always = e.target.checked; } }), $t('Immer dabei'))),
    it.cat === 'Aufgaben' ? null : h('details.ed-tags', { open: (it.tags || []).some((t) => TAG_WHEN.some(([k]) => k === t)) },
      h('summary.small', $t('Automatisch vorschlagen bei …')), tags),
    h('div.ed-title', $t('Nur für diese Tour')),
    h('div.row',
      h('label.field.narrow', h('span', $t('Anzahl')), h('input.ed-qty', { type: 'number', min: 1, step: 1, value: qty })),
      h('label.field', h('span', $t('Notiz')), h('input.ed-note', { value: sel?.note || '', placeholder: $t('z. B. Akku laden, frische Batterien') }))),
    h('div.row.ed-buttons',
      h('button.btn.small', { title: $t('Nach oben'), onclick: () => o.ops.moveItem(it.id, -1) }, '↑'),
      h('button.btn.small', { title: $t('Nach unten'), onclick: () => o.ops.moveItem(it.id, 1) }, '↓'),
      h('span.spacer'),
      h('button.btn.small.danger', { onclick: (e) => {
        if (e.target.dataset.sure) { openEd = null; o.ops.deleteItem(it.id); return; }
        e.target.dataset.sure = '1'; e.target.textContent = $t('Wirklich aus dem Inventar löschen?');
      } }, $t('🗑 Löschen')),
      h('button.btn.small', { onclick: () => { openEd = null; o.ops.rerender(); } }, $t('Abbrechen')),
      h('button.btn.small.primary', { onclick: (e) => {
        const ed = e.target.closest('.gear-editor');
        if (!draft.name.trim()) { nameIn.focus(); return; }
        openEd = null;
        o.ops.updateItem(it.id, { ...draft, name: draft.name.trim(), tags: readTags(tags, it.tags) },
          { qty: Math.max(1, Number(ed.querySelector('.ed-qty').value) || 1), note: ed.querySelector('.ed-note').value.trim() });
      } }, $t('Speichern'))));
}

function extraEditor(x, o) {
  const draft = { name: x.name, cat: x.cat, g: x.g || 0, qty: x.qty || 1, note: x.note || '' };
  return h('div.gear-editor',
    h('div.ed-title', $t('Nur für diese Tour')),
    h('div.row',
      h('label.field', h('span', $t('Name')), h('input', { value: draft.name, oninput: (e) => { draft.name = e.target.value; } })),
      h('label.field.narrow', h('span', $t('Gewicht (g)')), h('input', { type: 'number', min: 0, step: 10, value: draft.g, oninput: (e) => { draft.g = Number(e.target.value) || 0; } }))),
    h('div.row',
      h('label.field', h('span', $t('Kategorie')), h('select', { onchange: (e) => { draft.cat = e.target.value; } },
        o.categories.map((c) => h('option', { value: c, selected: c === draft.cat }, tx(c))))),
      h('label.field.narrow', h('span', $t('Anzahl')), h('input', { type: 'number', min: 1, value: draft.qty, oninput: (e) => { draft.qty = Math.max(1, Number(e.target.value) || 1); } }))),
    h('label.field', h('span', $t('Notiz')), h('input', { value: draft.note, oninput: (e) => { draft.note = e.target.value; } })),
    h('div.row.ed-buttons',
      h('button.btn.small', { title: $t('Dauerhaft ins Inventar übernehmen'), onclick: () => { openEd = null; o.ops.extraToInventory(x.id, draft); } }, $t('➜ Ins Inventar übernehmen')),
      h('span.spacer'),
      h('button.btn.small.danger', { onclick: () => { openEd = null; o.ops.deleteExtra(x.id); } }, $t('🗑 Entfernen')),
      h('button.btn.small', { onclick: () => { openEd = null; o.ops.rerender(); } }, $t('Abbrechen')),
      h('button.btn.small.primary', { onclick: () => { if (!draft.name.trim()) return; openEd = null; o.ops.updateExtra(x.id, { ...draft, name: draft.name.trim() }); } }, $t('Speichern'))));
}

function newItemEditor(cat, o) {
  const draft = { name: '', g: 0, qty: 1, note: '', scope: cat === 'Aufgaben' ? 'inv' : 'inv', always: false };
  const tags = tagChecks([]);
  const nameIn = h('input', { placeholder: cat === 'Aufgaben' ? $t('z. B. Hüttenschuhe einpacken') : $t('z. B. Sitzkissen'), oninput: (e) => { draft.name = e.target.value; } });
  setTimeout(() => nameIn.focus(), 0);
  return h('div.gear-editor',
    h('div.ed-title', $t('Neu in „{0}“', tx(cat))),
    h('div.row',
      h('label.field', h('span', $t('Name')), nameIn),
      cat === 'Aufgaben' ? null : h('label.field.narrow', h('span', $t('Gewicht (g)')), h('input', { type: 'number', min: 0, step: 10, value: 0, oninput: (e) => { draft.g = Number(e.target.value) || 0; } })),
      h('label.field.narrow', h('span', $t('Anzahl')), h('input', { type: 'number', min: 1, value: 1, oninput: (e) => { draft.qty = Math.max(1, Number(e.target.value) || 1); } }))),
    h('div.row.scope',
      h('label.check', h('input', { type: 'radio', name: 'scope', checked: true, onchange: () => { draft.scope = 'inv'; } }), $t('Ins Inventar (für alle Touren)')),
      h('label.check', h('input', { type: 'radio', name: 'scope', onchange: () => { draft.scope = 'tour'; } }), $t('Nur für diese Tour'))),
    h('label.check', h('input', { type: 'checkbox', onchange: (e) => { draft.always = e.target.checked; } }), $t('Immer dabei (nur bei Inventar)')),
    cat === 'Aufgaben' ? null : h('details.ed-tags', h('summary.small', $t('Automatisch vorschlagen bei … (nur bei Inventar)')), tags),
    h('div.row.ed-buttons', h('span.spacer'),
      h('button.btn.small', { onclick: () => { openEd = null; o.ops.rerender(); } }, $t('Abbrechen')),
      h('button.btn.small.primary', { onclick: () => {
        if (!draft.name.trim()) { nameIn.focus(); return; }
        openEd = null;
        const base = { name: draft.name.trim(), cat, g: draft.g, qty: draft.qty, note: draft.note };
        if (draft.scope === 'tour') o.ops.addExtra(base);
        else o.ops.addItem({ ...base, always: draft.always, tags: readTags(tags, []) });
      } }, $t('Hinzufügen'))));
}

function categoryEditor(cat, o, isNew = false) {
  let name = isNew ? '' : tx(cat);
  const input = h('input', { value: name, placeholder: $t('z. B. Fotoausrüstung'), oninput: (e) => { name = e.target.value; } });
  setTimeout(() => input.focus(), 0);
  return h('div.gear-editor',
    h('div.ed-title', isNew ? $t('Neue Kategorie') : $t('Kategorie „{0}“', tx(cat))),
    h('label.field', h('span', $t('Name')), input),
    h('div.row.ed-buttons',
      isNew ? null : h('button.btn.small', { title: $t('Nach oben'), onclick: () => o.ops.moveCategory(cat, -1) }, '↑'),
      isNew ? null : h('button.btn.small', { title: $t('Nach unten'), onclick: () => o.ops.moveCategory(cat, 1) }, '↓'),
      h('span.spacer'),
      isNew ? null : h('button.btn.small.danger', { onclick: (e) => {
        if (e.target.dataset.sure) { openEd = null; o.ops.deleteCategory(cat); return; }
        e.target.dataset.sure = '1'; e.target.textContent = $t('Löschen? Teile wandern nach „Sonstiges“');
      } }, $t('🗑 Löschen')),
      h('button.btn.small', { onclick: () => { openEd = null; o.ops.rerender(); } }, $t('Abbrechen')),
      h('button.btn.small.primary', { onclick: () => {
        const n = name.trim();
        if (!n) { input.focus(); return; }
        openEd = null;
        if (isNew) o.ops.addCategory(n); else o.ops.renameCategory(cat, n);
      } }, isNew ? $t('Anlegen') : $t('Speichern'))));
}

function templatesCard(o) {
  let name = '';
  const t = o.templates || [];
  return h(`details.card.templates${openEd?.type === 'tpl' ? '' : ''}`, { open: openEd?.type === 'tpl' },
    h('summary', { onclick: () => { openEd = openEd?.type === 'tpl' ? null : { type: 'tpl' }; } }, $t('📋 Packlisten-Vorlagen{0}', t.length ? ` (${t.length})` : '')),
    h('p.muted.small', $t('Speichere die aktuelle Packliste als Vorlage (z. B. „Skitour“, „Klettersteig“, „Hüttentour“) und wende sie später mit einem Klick an. ')
      + $t('„Hinzufügen“ hakt die Teile der Vorlage zusätzlich an, „Ersetzen“ macht die Liste genau wie die Vorlage.')),
    t.length ? h('div.tpl-list', t.map((x) => h('div.tpl-row',
      h('span', h('b', x.name), h('span.small.muted', $t(' {0} Teile', x.items.length + (x.extras?.length || 0)))),
      h('button.btn.small', { onclick: () => o.ops.applyTemplate(x.id, 'add') }, $t('Hinzufügen')),
      h('button.btn.small', { onclick: () => o.ops.applyTemplate(x.id, 'replace') }, $t('Ersetzen')),
      h('button.btn.small.danger', { title: $t('Vorlage löschen'), onclick: () => o.ops.deleteTemplate(x.id) }, '✕')))) : null,
    h('div.row',
      h('label.field', h('span', $t('Name der neuen Vorlage')), h('input', { placeholder: $t('z. B. Skitour'), oninput: (e) => { name = e.target.value; } })),
      h('button.btn.small.primary', { onclick: () => { if (name.trim()) o.ops.saveTemplate(name.trim()); } }, $t('Aktuelle Liste speichern'))));
}

export function renderGear(box, o) {
  const { gear, tourGear, evalRes, water, food, extraCards = [] } = o;
  box.replaceChildren();
  const sel = tourGear.selected || {};
  const extras = tourGear.extra || [];
  const isOn = (it) => (sel[it.id]?.on !== undefined ? sel[it.id].on : it.always || evalRes?.suggested.has(it.id));
  const isPacked = (it) => !!sel[it.id]?.packed;
  const qtyOf = (it) => sel[it.id]?.qty ?? it.qty ?? 1;

  if (evalRes) {
    const sugg = gear.filter((it) => evalRes.suggested.has(it.id));
    const off = sugg.filter((it) => !isOn(it));
    if (sugg.length || evalRes.missing.length) {
      const list = h('div.sugg-list');
      for (const it of sugg) put(list, h(`div.sugg${isOn(it) ? '' : '.off'}`, h('span.sugg-name', tx(it.name), isOn(it) ? '' : h('span.muted.small', $t(' (nicht angehakt)'))), h('span.sugg-why', evalRes.suggested.get(it.id))));
      put(box, h('details.card', { open: true },
        h('summary', $t('💡 Vorschläge für diese Tour ({0})', sugg.length)),
        h('p.muted.small', $t('Diese Teile sind automatisch in der Packliste angehakt – mit Begründung. Du kannst sie jederzeit abwählen.')),
        off.length ? h('button.btn.small', { onclick: () => o.ops.checkSuggested() }, $t('✓ Alle Vorschläge anhaken ({0})', off.length)) : null,
        list,
        evalRes.missing.length ? h('div.missing',
          h('b.small', $t('Nicht in deinem Inventar:')),
          evalRes.missing.map((m) => h('div.sugg', h('span.sugg-name', m.name), h('span.sugg-why', m.why)))) : null));
    }
  }
  if (water) {
    put(box, h('div.card.water',
      h('b', $t('💧 Wasser: {0} l mitnehmen', fmt1(water.carry))),
      h('div.small', $t('Bedarf ca. {0} l pro Stunde (bis {1} °C), pro Tag ca. {2} l. ', fmt1(water.rate), fmtInt(water.hot), fmt1(water.total))
        + (water.gapText || ''))));
  }
  put(box, extraCards, templatesCard(o));

  // Gewichte
  let total = 0; let worn = 0; let count = 0; let packed = 0;
  for (const it of gear) {
    if (!isOn(it)) continue;
    count++; if (isPacked(it)) packed++;
    if (it.cat === 'Aufgaben' || (food && it.id === 'proviant')) continue;
    if (it.cat === 'Am Körper') worn += (it.g || 0) * qtyOf(it); else total += (it.g || 0) * qtyOf(it);
  }
  for (const x of extras) {
    count++; if (x.packed) packed++;
    if (x.cat === 'Am Körper') worn += (x.g || 0) * (x.qty || 1); else if (x.cat !== 'Aufgaben') total += (x.g || 0) * (x.qty || 1);
  }
  const waterKg = water ? water.carry : 0;
  const foodKg = food ? food.weightKg : 0;
  put(box,
    h('div.card.totals',
      h('div', h('span.muted', $t('Ausrüstung im Rucksack')), h('b', `${fmt1(total / 1000)} kg`)),
      h('div', h('span.muted', $t('+ Wasser + Proviant')), h('b', $t('{0} + {1} kg', fmt1(waterKg), fmt1(foodKg)))),
      h('div', h('span.muted', $t('Gesamt auf dem Rücken')), h('b.big', `${fmt1(total / 1000 + waterKg + foodKg)} kg`)),
      h('div', h('span.muted', $t('Am Körper')), h('b', `${fmt1(worn / 1000)} kg`)),
      h('div', h('span.muted', $t('Abgehakt')), h('b', `${packed} / ${count}`))),
    h('p.muted.small', $t('Linkes Kästchen: kommt mit. Rechts: schon eingepackt bzw. erledigt. Auf einen Namen klicken zum Bearbeiten.')));

  // Liste nach Kategorien
  const listBox = h('div.gear-list');
  for (const cat of o.categories) {
    const items = gear.filter((it) => it.cat === cat);
    const ex = extras.filter((x) => x.cat === cat);
    const locked = LOCKED_CATS.includes(cat);
    const head = h('div.cat-head',
      h('h4', tx(cat)),
      h('span.cat-tools',
        h('button.btn.tiny', { title: $t('Neues Teil in dieser Kategorie'), onclick: () => { openEd = { type: 'new', id: cat }; o.ops.rerender(); } }, '＋'),
        locked ? null : h('button.btn.tiny', { title: $t('Kategorie umbenennen, verschieben oder löschen'), onclick: () => { openEd = { type: 'cat', id: cat }; o.ops.rerender(); } }, '✎')));
    const rows = [];
    if (openEd?.type === 'cat' && openEd.id === cat) rows.push(categoryEditor(cat, o));
    if (openEd?.type === 'new' && openEd.id === cat) rows.push(newItemEditor(cat, o));
    for (const it of items) {
      const on = isOn(it);
      const why = evalRes?.suggested.get(it.id);
      const q = qtyOf(it);
      const note = sel[it.id]?.note;
      const weight = it.id === 'proviant' && food ? food.weightKg * 1000 : (it.g || 0) * q;
      rows.push(h(`div.gear-row${on ? '.on' : ''}${isPacked(it) ? '.packed' : ''}`,
        h('label.g-on', { title: $t('Für diese Tour mitnehmen') },
          h('input', { type: 'checkbox', checked: on, onchange: (e) => o.onToggle(it.id, 'on', e.target.checked) })),
        h('span.g-name', { title: $t('Klicken zum Bearbeiten'), onclick: () => { openEd = { type: 'item', id: it.id }; o.ops.rerender(); } },
          qtyText(q), tx(it.name), why && on ? h('span.g-why', ` – ${why}`) : null, note ? h('span.g-note', ` · ${note}`) : null),
        h('span.g-w', weight ? `${fmtInt(weight)} g` : ''),
        on ? h('label.g-packed', { title: $t('Eingepackt / erledigt') },
          h('input', { type: 'checkbox', checked: isPacked(it), onchange: (e) => o.onToggle(it.id, 'packed', e.target.checked) }),
          h('span', it.cat === 'Aufgaben' ? $t('erledigt') : 'gepackt')) : h('span')));
      if (openEd?.type === 'item' && openEd.id === it.id) rows.push(itemEditor(it, sel[it.id], o));
    }
    for (const x of ex) {
      rows.push(h(`div.gear-row.on.extra${x.packed ? '.packed' : ''}`,
        h('span.g-on', h('span.badge', { title: $t('Nur für diese Tour') }, $t('Tour'))),
        h('span.g-name', { title: $t('Klicken zum Bearbeiten'), onclick: () => { openEd = { type: 'extra', id: x.id }; o.ops.rerender(); } },
          qtyText(x.qty || 1), x.name, x.note ? h('span.g-note', ` · ${x.note}`) : null),
        h('span.g-w', x.g ? `${fmtInt(x.g * (x.qty || 1))} g` : ''),
        h('label.g-packed', h('input', { type: 'checkbox', checked: !!x.packed, onchange: (e) => o.ops.updateExtra(x.id, { packed: e.target.checked }) }),
          h('span', cat === 'Aufgaben' ? $t('erledigt') : 'gepackt'))));
      if (openEd?.type === 'extra' && openEd.id === x.id) rows.push(extraEditor(x, o));
    }
    if (!items.length && !ex.length && !rows.length) rows.push(h('p.muted.small', $t('Noch leer – mit ＋ ein Teil hinzufügen.')));
    put(listBox, h('div.gear-cat', head, rows));
  }
  put(box, listBox,
    openEd?.type === 'newcat' ? categoryEditor('', o, true) : null,
    h('div.row',
      h('button.btn.small', { onclick: () => { openEd = { type: 'newcat' }; o.ops.rerender(); } }, $t('＋ Neue Kategorie')),
      h('button.btn.small', { onclick: o.onEditInventory }, $t('☰ Alle Teile als Tabelle bearbeiten'))));
}

export function resetGearEditor() { openEd = null; }

// Rucksackgewicht der angehakten Teile (für die Kalorienschätzung)
export function packWeightKg(gear, tourGear, evalRes) {
  const sel = tourGear.selected || {};
  let g = 0;
  for (const it of gear) {
    const on = sel[it.id]?.on !== undefined ? sel[it.id].on : it.always || evalRes?.suggested.has(it.id);
    if (on && it.cat !== 'Aufgaben' && it.cat !== 'Am Körper') g += (it.g || 0) * (sel[it.id]?.qty ?? it.qty ?? 1);
  }
  for (const x of tourGear.extra || []) if (x.cat !== 'Aufgaben' && x.cat !== 'Am Körper') g += (x.g || 0) * (x.qty || 1);
  return g / 1000;
}

// ----------------------------------------------------------------- Alle Teile als Tabelle (Dialog)
const NEW_PART = () => $t('Neues Teil');
const ADD_PART = () => $t('+ Teil hinzufügen');

export function inventoryEditor(gear, categories = CATEGORIES) {
  const items = gear.map((g) => ({ ...g, tags: [...(g.tags || [])] }));
  const body = h('div.inv');
  const render = () => {
    body.replaceChildren(
      h('p.muted.small', $t('Schnelles Bearbeiten vieler Teile auf einmal. Gewicht in Gramm. „Immer“ = kommt bei jeder Tour auf die Liste. ')
        + $t('Wann ein Teil vorgeschlagen wird, stellst du am einfachsten in der Packliste ein (auf den Namen klicken).')),
      h('table.inv-table',
        h('tr', h('th', $t('Name')), h('th', $t('Kategorie')), h('th', $t('Gramm')), h('th', $t('Immer')), h('th', '')),
        items.map((it, i) => h('tr',
          h('td', h('input', { value: tx(it.name), oninput: (e) => { it.name = e.target.value; } })),
          h('td', h('select', { onchange: (e) => { it.cat = e.target.value; } },
            categories.map((c) => h('option', { value: c, selected: c === it.cat }, tx(c))))),
          h('td', h('input.num', { type: 'number', min: 0, step: 10, value: it.g, oninput: (e) => { it.g = Number(e.target.value) || 0; } })),
          h('td.c', h('input', { type: 'checkbox', checked: it.always, onchange: (e) => { it.always = e.target.checked; } })),
          h('td', h('button.btn.small.danger', { title: $t('Entfernen'), onclick: () => { items.splice(i, 1); render(); } }, '✕'))))),
      h('div.row',
        h('button.btn', { onclick: () => { items.push({ id: uid(), name: NEW_PART(), cat: 'Sonstiges', g: 0, tags: [], always: false }); render(); body.querySelector('tr:last-child input')?.focus(); } }, ADD_PART()), // i18n-skip
        h('button.btn', { onclick: () => {
          for (const d of DEFAULT_GEAR) if (!items.some((x) => x.id === d.id)) items.push({ ...d, tags: [...d.tags] });
          render();
        } }, $t('Fehlende Standardteile ergänzen'))),
    );
  };
  render();
  return { body, getItems: () => items };
}
