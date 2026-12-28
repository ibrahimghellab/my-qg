// Tâches : catégories, tri, objectifs en cours, séries d'habitudes.
import { addDays, habitDueOn } from '../../domain/schedule.js';
import { ls, today } from '../../data/local.js';
import * as S from '../../data/store.js';

export const CATS = ['Perso', 'Administratif', 'Études', 'Santé', 'Maison', 'Finances', 'Travail'];
export const REPEAT = { daily: 'Tous les jours', weekdays: 'En semaine', weekly: 'Certains jours', once: 'Une seule fois' };

export const PR = { haute: 0, normale: 1, basse: 2 };
export function sortTasks(a, b) {
  return (a.due || '9999').localeCompare(b.due || '9999') || (PR[a.priority] ?? 1) - (PR[b.priority] ?? 1)
    || (a.time || '99').localeCompare(b.time || '99') || (a.createdAt || 0) - (b.createdAt || 0);
}
export const activeGoals = () => S.all('goal').filter(g => !g.archived).sort((a, b) => (a.period === b.period ? 0 : a.period === 'week' ? -1 : 1) || (a.createdAt || 0) - (b.createdAt || 0));

/* ---------- habitudes ---------- */
export function streak(h, from = today()) {
  const log = h.log || {};
  let d = from, n = 0, guard = 0;
  if (!log[d]) d = addDays(d, -1); // la journée en cours ne casse pas la série
  while (guard++ < 1000) {
    if (habitDueOn(h, d)) { if (log[d]) n++; else break; }
    d = addDays(d, -1);
    if (h.createdAt && d < new Date(h.createdAt - 864e5).toISOString().slice(0, 10)) break;
  }
  return n;
}
export function rate(h, days = 30) {
  const log = h.log || {}; let due = 0, ok = 0, d = today();
  for (let i = 0; i < days; i++) { if (habitDueOn(h, d)) { due++; if (log[d]) ok++; } d = addDays(d, -1); }
  return due ? Math.round(ok / due * 100) : 0;
}

export const TODO_TABS = [['taches', 'À faire'], ['taches/fait', 'Terminé'], ['wird', 'Wird'], ['quotidien/objectifs', 'Objectifs'], ['quotidien', 'Habitudes'], ['quotidien/routines', 'Routines'], ['quotidien/rappels', 'Rappels'], ['quotidien/bilan', 'Bilan']];

export const ui = Object.assign({ cat: 'all' }, ls.get('qg-tasks-ui', {}));
export const saveUi = () => ls.set('qg-tasks-ui', { cat: ui.cat });

/* ---------- ce qu'il y a à faire aujourd'hui ---------- */
export const catOk = t => ui.cat === 'all' || t.category === ui.cat;
export const taskCat = () => ui.cat;
