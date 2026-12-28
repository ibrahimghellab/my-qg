// Wird : données enregistrées et série en cours.
import { DEFAULT, streakOf } from '../../domain/wird.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';

export const wird = () => ({ ...DEFAULT, ...(S.get('wird') || {}) });
export const saveWird = w => S.save({ ...w, id: 'wird', kind: 'wird' });
export const wirdStarted = () => !!S.get('wird');

/** Habitude « … wird … » existante : elle est suivie ici, plus affichée à part. */
export const wirdHabit = () => S.all('habit').find(x => /wird/i.test(x.title || ''));
export const wirdStreak = (w = wird()) => streakOf(w, wirdHabit()?.log, today());
export const streakTxt = s => s.n ? `${s.n} jour${s.n > 1 ? 's' : ''} d'affilée` : 'Commence ta série aujourd’hui';

/* ---------- actions ---------- */
export const markHabit = async () => {
  const h = S.all('habit').find(x => /wird/i.test(x.title || ''));
  if (h && !(h.log || {})[today()]) await S.save({ ...h, log: { ...(h.log || {}), [today()]: 1 } });
};
