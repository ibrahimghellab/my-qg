// Agenda : ce qui est prévu un jour donné, trous libres, couleurs.
import { EVAL_COLOR, fmtShort, isEvaluation } from '../../domain/format.js';
import { diffDays, eventOccursOn, slotsOn, toMin } from '../../domain/schedule.js';
import { courseOfEvent } from '../../data/courses-sync.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import * as D from '../study/model.js';

export const EV_TYPES = { rdv: ['Rendez-vous', '#3348D8'], cours: ['Cours', '#178A5A'], sante: ['Santé', '#C2373B'], travail: ['Travail', '#C27A12'], perso: ['Perso', '#8A3FC4'], sport: ['Sport', '#0E8A7E'], autre: ['Autre', '#5B6478'] };

const evColor = e => isEvaluation(e) ? EVAL_COLOR : courseOfEvent(e)?.color || e.color || (EV_TYPES[e.type] || EV_TYPES.rdv)[1];
export const evType = e => e.sub ? (S.get(e.sub)?.title || 'Abonnement') : e.importId ? (S.get(e.importId)?.title || 'Importé') : (EV_TYPES[e.type] || EV_TYPES.rdv)[0];

/** Tout ce qui tombe un jour donné, trié par heure. */
export function dayEntries(date, { tasks = true } = {}) {
  const out = [];
  S.all('event').filter(e => eventOccursOn(e, date)).forEach(e => out.push({ kind: 'event', t: e.allDay ? -1 : toMin(e.start) ?? -1, color: evColor(e), it: e }));
  slotsOn(S.all('course'), date).forEach(({ c, s }) => out.push({ kind: 'slot', t: toMin(s.start), color: c.color, it: c, s }));
  S.all('exam').filter(e => e.date === date).forEach(e => out.push({ kind: 'exam', t: toMin(e.time) ?? -1, color: EVAL_COLOR, it: e }));
  S.all('deadline').filter(d => !d.done && d.date === date).forEach(d => out.push({ kind: 'deadline', t: -1, color: 'var(--amber)', it: d }));
  if (tasks) S.all('task').filter(t => t.due === date).forEach(t => out.push({ kind: 'task', t: toMin(t.time) ?? 2000, color: 'var(--muted)', it: t }));
  return out.sort((a, b) => a.t - b.t);
}
/** Trous d'au moins 2 h entre 9 h et 21 h (à partir de maintenant pour aujourd'hui). */
export function gapsOn(d) {
  const busy = D.busyOn(d);
  S.all('exam').filter(e => e.date === d && e.time).forEach(e => busy.push([toMin(e.time), toMin(e.time) + 120]));
  busy.sort((a, b) => a[0] - b[0]);
  let cur = 9 * 60; const out = [];
  if (d === today()) { const n = new Date(); cur = Math.max(cur, Math.ceil((n.getHours() * 60 + n.getMinutes()) / 30) * 30); }
  for (const [a, b] of [...busy, [21 * 60, 24 * 60]]) { const st = Math.ceil(cur / 30) * 30, end = Math.min(a, 21 * 60); if (end - st >= 120) out.push([st, end]); cur = Math.max(cur, b); }
  return out;
}
/** Ce qu'on pourrait placer dans un trou : l'évaluation la plus proche après ce jour, pas encore prête. */
export function ideaFor(d) {
  const x = D.upcoming().find(x => x.date > d && diffDays(d, x.date) <= 14 && (D.prepOf(x) ?? 0) < 1);
  if (x) return { x, txt: `idéal pour : ${x.title} (${diffDays(d, x.date) === 1 ? 'le lendemain' : fmtShort(x.date)})` };
  const t = S.all('task').filter(t => !t.done && t.due && t.due > d && !t.time).sort((a, b) => a.due.localeCompare(b.due))[0];
  return t ? { t, txt: `idéal pour : ${t.title} (${fmtShort(t.due)})` } : { txt: 'rien de prévu' };
}
