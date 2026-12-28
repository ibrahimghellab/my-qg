// Répétition espacée des fiches (FSRS 4.5, paramètres par défaut). Rétention visée : 90 %.
// État d'une fiche : stab (jours pour retomber à 90 %), diff (1 à 10), reps, lapses, lastReview, due.
const W = [0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755];
const DECAY = -0.5, FACTOR = 19 / 81, MAX_IV = 365;
const clampD = d => Math.min(10, Math.max(1, d));
const d0 = g => clampD(W[4] - (g - 3) * W[5]);
const dayDiff = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
const addD = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const LEGACY = [0, 1, 2, 4, 8, 16, 30];

/** Probabilité de s'en souvenir aujourd'hui. */
export const recall = (stab, days) => Math.pow(1 + FACTOR * Math.max(0, days) / stab, DECAY);
/** État FSRS d'une fiche (les anciennes fiches à « boîtes » sont converties à la volée). */
export function stateOf(k) {
  if (k.stab) return { stab: +k.stab, diff: +k.diff || 5, reps: k.reps || 0, lapses: k.lapses || 0, last: k.lastReview || null };
  if (k.lastReview) return { stab: LEGACY[Math.min(6, k.box || 1)] || 1, diff: 5, reps: (k.box || 1) - 1, lapses: 0, last: k.lastReview };
  return null;
}
/** Nouvel état après une réponse (1 À revoir, 2 Difficile, 3 Compris, 4 Facile). */
export function next(k, g, td) {
  const s = stateOf(k);
  let stab, diff;
  if (!s) { stab = W[g - 1]; diff = d0(g); }
  else {
    const t = s.last ? Math.max(0, dayDiff(s.last, td)) : 0, r = recall(s.stab, t);
    diff = clampD(W[7] * d0(3) + (1 - W[7]) * (s.diff - W[6] * (g - 3)));
    stab = g === 1
      ? Math.min(s.stab, W[11] * Math.pow(s.diff, -W[12]) * (Math.pow(s.stab + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r)))
      : s.stab * (1 + Math.exp(W[8]) * (11 - s.diff) * Math.pow(s.stab, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1) * (g === 2 ? W[15] : 1) * (g === 4 ? W[16] : 1));
  }
  stab = Math.max(0.1, stab);
  const iv = g === 1 ? 0 : Math.min(MAX_IV, Math.max(1, Math.round(stab)));
  return { stab: Math.round(stab * 100) / 100, diff: Math.round(diff * 100) / 100, reps: (s?.reps || 0) + 1, lapses: (s?.lapses || 0) + (g === 1 && s ? 1 : 0), lastReview: td, due: addD(td, iv), iv };
}
/** Libellé de l'intervalle proposé pour chaque bouton. */
export const ivLabel = n => n === 0 ? '10 min' : n < 30 ? `${n} j` : n < 365 ? `${Math.round(n / 30)} mois` : '1 an';
