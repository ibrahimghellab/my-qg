// Découper un rendu : ranger des étapes dans les trous libres, avant la date.
import { addDays } from './schedule.js';

const BREAK = 15, DAY_MAX = 120;
const round15 = m => Math.ceil(m / 15) * 15;
/** Temps à prévoir par jour : un peu plus que la moyenne, pour garder de la marge avant la date. */
const pace = (total, days) => Math.max(60, Math.min(DAY_MAX, round15(total / Math.max(1, days) * 1.5)));

/** Dernier jour pour travailler : la veille. En retard ou pour aujourd'hui, on prend les jours qui viennent. */
export const lastDay = (due, td) => !due ? addDays(td, 14) : due < td ? addDays(td, 10) : due === td ? td : addDays(due, -1);

/** Range les étapes dans l'ordre : steps = [{ title, minutes }], slots(jour) = [[début, fin]] en minutes.
 *  Renvoie les mêmes étapes avec { due, at } (minutes depuis minuit), ou due = null quand ça ne rentre pas. */
export function placeSteps(steps, { from, until, slots }) {
  const days = []; for (let d = from; d <= until && days.length < 60; d = addDays(d, 1)) days.push(d);
  const total = steps.reduce((a, s) => a + s.minutes, 0);
  let out = [];
  for (const cap of new Set([pace(total, days.length), DAY_MAX, DAY_MAX * 2])) {
    let k = 0; out = steps.map(s => ({ ...s, due: null, at: null }));
    for (const d of days) {
      let used = 0;
      for (const [a, b] of slots(d)) {
        let cur = a;
        while (k < out.length && cur + out[k].minutes <= b && (!used || used + out[k].minutes <= cap)) {
          out[k].due = d; out[k].at = cur; used += out[k].minutes; cur = round15(cur + out[k].minutes + BREAK); k++;
        }
      }
      if (k >= out.length) return out;
    }
  }
  return out;
}
