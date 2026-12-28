// Wird : données enregistrées et série en cours.
import { addDays } from '../../domain/schedule.js';
import { DEFAULT, streakFrom } from '../../domain/wird.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';

export const wird = () => ({ ...DEFAULT, ...(S.get('wird') || {}) });
export const saveWird = w => S.save({ ...w, id: 'wird', kind: 'wird' });
export const wirdStarted = () => !!S.get('wird');

/** Habitude « … wird … » existante : elle est suivie ici, plus affichée à part. */
export const wirdHabit = () => S.all('habit').find(x => /wird/i.test(x.title || ''));
export function wirdStreak(w = wird()) {
  const count = new Map(Object.entries(w.log || {}).filter(([, l]) => l && (l.rev || l.part)).map(([d, l]) => [d, 1 + (+l.revExtra || 0)]));
  Object.keys((wirdHabit() || {}).log || {}).forEach(d => { if (!count.has(d)) count.set(d, 1); });
  const td = today(), done = count.has(td);
  const n = streakFrom(count, done ? td : addDays(td, -1));
  // Jours manqués juste avant aujourd'hui (3 max) : parties à faire aujourd'hui pour les rattraper.
  let gap = 0, e = addDays(td, -1);
  while (!count.has(e) && gap < 4) { gap++; e = addDays(e, -1); }
  const cur = count.get(td) || 0;
  let catchUp = gap >= 1 && gap <= 3 && count.has(e) ? gap + 1 : 0;
  if (catchUp && cur >= catchUp) catchUp = 0;
  const best = catchUp ? streakFrom(new Map(count).set(td, catchUp), td) : 0;
  return { n, today: done, catchUp, catchStreak: catchUp ? best : 0 };
}
export const streakTxt = s => s.n ? `${s.n} jour${s.n > 1 ? 's' : ''} d'affilée` : 'Commence ta série aujourd’hui';

/* ---------- actions ---------- */
export const markHabit = async () => {
  const h = S.all('habit').find(x => /wird/i.test(x.title || ''));
  if (h && !(h.log || {})[today()]) await S.save({ ...h, log: { ...(h.log || {}), [today()]: 1 } });
};
