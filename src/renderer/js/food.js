// Proviant: Energiebedarf, wann was essen, Gipfel-Brotzeit, Verpflegung bei Mehrtagestouren.
import { h, put, fmtInt, fmt1, fmtTime } from './util.js';

// Energieverbrauch fürs Gehen (zusätzlich zum Grundumsatz), grobe Näherung:
// ~0,55 kcal je kg und km, ~1 kcal je kg und 100 Hm bergauf, ~0,3 kcal je kg und 100 Hm bergab
export function walkKcal(massKg, distM, up, down) {
  return massKg * (0.55 * (distM / 1000) + (1.0 * up) / 100 + (0.3 * down) / 100);
}

function timeAtOffset(track, st, ms) {
  const target = st.start.getTime() + ms;
  for (let i = st.i0; i <= st.i1; i++) if (track.time[i] >= target) return i;
  return st.i1;
}

export function foodPlan({ track, stages, pois, bodyKg = 75, packKg = 8, coldest, hot }) {
  const mass = bodyKg + packKg;
  const days = stages.map((st, k) => {
    const kcal = walkKcal(mass, st.dist, st.up, st.down);
    const durMs = st.end - st.start;
    // Gipfel-/Mittagsrast: am höchsten Punkt, sonst zur Tagesmitte
    let mealIdx = null;
    let einkehr = null;
    const hourOf = (t) => new Date(t).getHours() + new Date(t).getMinutes() / 60;
    const endH = hourOf(st.end);
    const atGoal = st.stay && endH >= 11 && endH <= 14.5; // mittags am Etappenziel (Hütte)
    if (st.totalHours >= 3 && !atGoal) {
      const topT = track.time[st.maxIdx];
      const h0 = hourOf(topT);
      mealIdx = h0 >= 10.5 && h0 <= 15 && st.maxIdx > st.i0 && st.maxIdx < st.i1 ? st.maxIdx : timeAtOffset(track, st, durMs / 2);
      const mealT = track.time[mealIdx];
      einkehr = (pois || []).filter((p) => ['hut', 'food'].includes(p.kind) && p.index >= st.i0 && p.index <= st.i1)
        .map((p) => ({ p, dt: Math.abs(track.time[p.index] - mealT) }))
        .filter((x) => x.dt < 75 * 60000).sort((a, b) => a.dt - b.dt)[0]?.p || null;
    }
    // Snacks: nach der ersten Stunde etwa alle 70 Minuten, nicht direkt um die Rast herum
    const snacks = [];
    for (let t = 60 * 60000; t < durMs - 30 * 60000; t += 70 * 60000) {
      const i = timeAtOffset(track, st, t);
      if (mealIdx != null && Math.abs(track.time[i] - track.time[mealIdx]) < 40 * 60000) continue;
      snacks.push(i);
    }
    const self = st.stay === 'winterraum' || st.stay === 'biwak';
    // Gewicht: Snacks ~50 g, Brotzeit ~250 g (bei Einkehr 120 g Reserve), Selbstversorgung Abend+Frühstück ~350 g
    let grams = snacks.length * 50 + (mealIdx != null ? (einkehr ? 120 : 250) : 80);
    if (self) grams += 350;
    if (atGoal && !self) grams -= 80; // Mittagessen auf der Hütte
    return { k, st, kcal, mealIdx, einkehr, snacks, self, grams, atGoal };
  });
  const weightKg = days.reduce((a, d) => a + d.grams, 0) / 1000;
  const totalKcal = days.reduce((a, d) => a + d.kcal, 0);

  const tips = [];
  if (hot != null && hot >= 25) tips.push('🥵 Hitze: salzige Snacks (Brezeln, Cracker, Nüsse) und Elektrolyt-Tabletten – Schokolade schmilzt.');
  if (coldest != null && coldest < 0) tips.push('🥶 Kälte: fettreicher essen (Nüsse, Käse, Salami), Riegel körpernah tragen (sonst steinhart), heißen Tee in der Thermoskanne.');
  if (days.some((d) => d.st.totalHours > 7)) tips.push('⏱️ Lange Etappe: früh und regelmäßig essen – nicht erst bei Hunger, sonst droht der „Hungerast“.');
  if (track.up > 1200) tips.push('⛰️ Vor dem steilsten Anstieg: schnelle Kohlenhydrate (Traubenzucker, Gel, Banane).');
  return { mass, days, weightKg, totalKcal, tips };
}

export function renderFood(plan, track) {
  if (!plan) return null;
  const multi = plan.days.length > 1;
  const box = h('details.card.food', { open: true },
    h('summary', `🍫 Proviant – ca. ${fmtInt(plan.totalKcal)} kcal Verbrauch beim Gehen`),
    h('p.muted.small', `Geschätzt für ${fmtInt(plan.mass)} kg (Körper + Rucksack), zusätzlich zum normalen Tagesbedarf. `
      + 'Körpergewicht unter „Tempo, Pausen & Wegwahl“ einstellbar. Ziel unterwegs: ca. 200–300 kcal pro Stunde, in kleinen Portionen.'));
  for (const d of plan.days) {
    const pre = multi ? `Tag ${d.k + 1}: ` : '';
    const lines = [];
    if (d.snacks.length) lines.push(h('div', h('b', '🍌 Snacks: '), d.snacks.map((i) => fmtTime(new Date(track.time[i]))).join(' · '), ' Uhr – jeweils eine Handvoll (ca. 200 kcal)'));
    if (d.mealIdx != null) {
      const t = fmtTime(new Date(track.time[d.mealIdx]));
      lines.push(h('div', h('b', '🥪 Brotzeit: '), d.einkehr
        ? `Einkehr möglich in „${d.einkehr.name}“ (ca. ${t} Uhr) – Öffnungszeiten prüfen, kleine Reserve trotzdem mitnehmen.`
        : `ca. ${t} Uhr ${d.mealIdx === d.st.maxIdx ? 'am höchsten Punkt' : 'zur Tagesmitte'} – größere Mahlzeit (ca. 500–700 kcal).`));
    }
    if (d.atGoal) lines.push(h('div', h('b', '🥪 Mittag: '), `bei Ankunft am Etappenziel (ca. ${fmtTime(d.st.end)} Uhr)${d.self ? ' – selbst mitbringen' : ' – auf der Hütte'}.`));
    if (d.st.stay === 'huette') lines.push(h('div', h('b', '🏠 Hütte: '), 'Halbpension (Abendessen + Frühstück) gibt es dort – nur Tagesproviant tragen.'));
    if (d.self) lines.push(h('div', h('b', '🍲 Selbstversorgung: '), 'Abendessen + Frühstück selbst mitbringen (Kocher, Gas, Wasser bzw. Schnee zum Schmelzen).'));
    put(box, h('div.food-day', h('div.food-title', `${pre}ca. ${fmtInt(d.kcal)} kcal · Proviant ca. ${fmtInt(d.grams)} g`), lines));
  }
  put(box,
    h('div.food-ideas',
      h('div', h('b', 'Unterwegs – schnelle Energie: '), 'Trockenobst (Datteln, Feigen, Aprikosen), Müsli-/Energieriegel, Studentenfutter, Banane, Fruchtgummi; '
        + 'für den Endspurt Traubenzucker oder ein Gel.'),
      h('div', h('b', 'Gipfel-Brotzeit: '), 'Vollkornbrot oder Wraps mit Hartkäse, Salami/Kaminwurz (hält ohne Kühlung), hartgekochtes Ei, Gemüsesticks, '
        + 'Nussmus; im Winter Suppe oder Tee aus der Thermoskanne.'),
      plan.days.some((d) => d.self) ? h('div', h('b', 'Selbstversorgung (pro Tag ca. 700–800 g, 3.000–4.000 kcal): '),
        'Frühstück: Porridge/Haferflocken mit Milchpulver und Trockenobst · Abends: Instantsuppe (Salz!), dann gefriergetrocknete Mahlzeit, '
        + 'Couscous, Kartoffelpüree-Pulver oder Nudeln mit Pesto · Kaffee/Tee, Kakao für die Nacht.') : null,
      plan.days.length > 1 && !plan.days.some((d) => d.self) ? h('div', h('b', 'Mehrtagestour mit Hütten: '),
        'Pro Tag Snacks + eine Brotzeit; Hüttentee oder Lunchpaket kann man oft auf der Hütte bestellen (am Vorabend fragen).') : null),
    plan.tips.length ? h('div.food-tips', plan.tips.map((t) => h('div.small', t))) : null,
    h('p.muted.small', `Proviant-Gewicht gesamt ca. ${fmt1(plan.weightKg)} kg (in der Rucksack-Summe enthalten).`));
  return box;
}
