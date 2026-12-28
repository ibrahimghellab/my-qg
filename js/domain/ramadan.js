// Ramadan : jour du mois, horaires recopiés du calendrier de la mosquée, lecture et jours à rattraper.
// Aucun horaire n'est calculé ici : sans calendrier, l'appli ne donne pas d'heure.
import { addDays, diffDays, fromMin, toMin } from './schedule.js';

export const KHATMA = 604;
export const DEFAULT = { id: 'ramadan', kind: 'ramadan', start: '2027-02-08', length: 30, goal: KHATMA, owed: 0, times: {}, log: {} };
export const TIMES = [['imsak', 'Imsak'], ['fajr', 'Fajr'], ['maghrib', 'Maghrib'], ['isha', 'Isha']];

/** Jour du mois : 1 à 30, 0 ou moins avant, plus de 30 après. */
export const dayNo = (r, td) => diffDays(r.start, td) + 1;
export const isOn = (r, td) => { const n = dayNo(r, td); return n >= 1 && n <= r.length; };
const endOfNight = t => t?.imsak || t?.fajr || null;

/** Où on en est maintenant : { phase, at, left }. phase : 'souhour' (avant l'aube), 'jeune', 'nuit' (après l'iftar). left en minutes. */
export function moment(r, td, nm) {
  const t = r.times[td], stop = endOfNight(t); if (!t?.maghrib) return null;
  if (stop && nm < toMin(stop)) return { phase: 'souhour', at: stop, left: toMin(stop) - nm };
  if (nm < toMin(t.maghrib)) return { phase: 'jeune', at: t.maghrib, left: toMin(t.maghrib) - nm };
  const next = endOfNight(r.times[addDays(td, 1)]);
  return { phase: 'nuit', at: next, left: next && isOn(r, addDays(td, 1)) ? 1440 - nm + toMin(next) : null };
}

/** Pages : lues en tout, aujourd'hui, et ce qu'il faut lire aujourd'hui pour finir à temps (au plus deux fois le rythme prévu ; late : ça ne suffira pas). */
export function reading(r, td) {
  const n = dayNo(r, td), log = r.log || {}, all = Object.values(log).reduce((a, x) => a + (x.pages || 0), 0), now = log[td]?.pages || 0;
  const days = Math.max(1, r.length - Math.max(1, Math.min(r.length, n)) + 1), before = all - now;
  const need = Math.max(0, Math.ceil((r.goal - before) / days)), max = 2 * Math.ceil(r.goal / r.length);
  return { all, now, goal: r.goal, today: Math.min(need, max), late: need > max, done: all >= r.goal };
}
/** Jours à rattraper : ceux d'avant, plus les jours manqués notés ce mois-ci. */
export const toMakeUp = r => Math.max(0, (+r.owed || 0) + Object.values(r.log || {}).filter(x => x.miss).length);

/** La soirée, heure par heure, à partir des horaires du jour. Vide sans horaires. */
export function evening(r, td, { gym = false, pages = 0 } = {}) {
  const t = r.times[td], tm = r.times[addDays(td, 1)]; if (!t?.maghrib) return [];
  const m = toMin(t.maghrib), last = dayNo(r, td) >= r.length, stop = last ? null : endOfNight(tm);
  return [gym && { k: 'salle', at: fromMin(m - 75) }, { k: 'iftar', at: t.maghrib }, pages > 0 && { k: 'lecture', at: fromMin(m + 45) }, t.isha && { k: 'isha', at: t.isha },
    stop && { k: 'souhour', at: fromMin(toMin(stop) - 45), next: true }, stop && { k: 'fin', at: stop, next: true }].filter(Boolean)
    .sort((a, b) => (a.next ? 1 : 0) - (b.next ? 1 : 0) || toMin(a.at) - toMin(b.at));
}

/** Lignes douteuses d'un calendrier lu en photo : heure manquante, mal placée, ou saut de plus de 5 minutes d'un jour à l'autre. */
export function doubtful(days) {
  const l = [...days].sort((a, b) => a.day - b.day), bad = new Set(), span = { imsak: [180, 480], fajr: [180, 480], maghrib: [900, 1320], isha: [960, 1439] };
  const jump = (x, y, k) => x?.[k] && y?.[k] ? Math.abs(toMin(x[k]) - toMin(y[k])) / Math.max(1, Math.abs(y.day - x.day)) > 5 : null;
  l.forEach((d, i) => {
    if (!d.maghrib || !endOfNight(d)) bad.add(d.day);
    for (const [k, [a, b]] of Object.entries(span)) {
      if (!d[k]) continue;
      if (toMin(d[k]) < a || toMin(d[k]) > b) bad.add(d.day);
      // Une seule heure fausse saute par rapport aux deux voisines ; au bord, une voisine suffit si elle est cohérente avec la suivante.
      const p = jump(l[i - 1], d, k), n = jump(d, l[i + 1], k);
      if (p && n || p === null && n && !jump(l[i + 1], l[i + 2], k) || n === null && p && !jump(l[i - 2], l[i - 1], k)) bad.add(d.day);
    }
    if (l[i + 1]?.day === d.day) bad.add(d.day);
  });
  return bad;
}
/** Horaires rangés par date, à partir des jours numérotés du calendrier. */
export const byDate = (days, start) => Object.fromEntries(days.map(({ day, ...t }) => [addDays(start, day - 1), Object.fromEntries(TIMES.map(([k]) => [k, t[k] || null]))]));

/* Pendant le mois : noms et parts des repas (souhour le matin, iftar au coucher du soleil, puis la soirée). */
export const MEAL_NAMES = { petitdej: 'Souhour', dejeuner: 'Déjeuner', diner: 'Iftar', collation: 'Soirée' };
export const MEAL_ORDER = ['petitdej', 'diner', 'collation'], MEAL_SHARE = { petitdej: .35, diner: .45, collation: .2 };
