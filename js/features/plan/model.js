// Ma journée : plan enregistré et créneaux libres.
import { toMin } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import * as D from '../study/model.js';

export const planId = d => `dayplan-${d}`;
export const dayPlan = (d = today()) => S.get(planId(d));
export const hm = D.hhmm;
export const dur = m => m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''}` : `${m} min`;

/** Créneaux libres du jour (au moins `min` minutes), entre 9 h (ou maintenant) et 21 h. */
export function freeSlots(d, min = 20) {
  const busy = D.busyOn(d);
  S.all('exam').filter(e => e.date === d && e.time).forEach(e => busy.push([toMin(e.time), toMin(e.time) + 120]));
  busy.sort((a, b) => a[0] - b[0]);
  let cur = 9 * 60; const out = [];
  if (d === today()) { const n = new Date(); cur = Math.max(cur, Math.ceil((n.getHours() * 60 + n.getMinutes()) / 15) * 15); }
  for (const [a, b] of [...busy, [21 * 60, 24 * 60]]) { const st = Math.ceil(cur / 15) * 15, end = Math.min(a, 21 * 60); if (end - st >= min) out.push([st, end]); cur = Math.max(cur, b); }
  return out;
}
