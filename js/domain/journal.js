// Carnet de bord d'alternance : semaines racontées, matière pour le rapport.
import { mondayOf } from './format.js';
import { addDays } from './schedule.js';

export const QUESTIONS = [['did', 'Ce que j’ai fait'], ['learned', 'Ce que j’ai appris'], ['stuck', 'Ce qui m’a bloqué']];
export const weekId = monday => `jr-${monday}`;
export const filled = e => !!e && (e.school || QUESTIONS.some(([k]) => (e[k] || '').trim()));

/** Semaines depuis `since` (ou les `min` dernières), la plus récente d'abord : [{ week, entry }]. */
export function weeksOf(entries, td, { since = null, min = 1 } = {}) {
  const by = new Map(entries.filter(filled).map(e => [e.week, e])), now = mondayOf(td);
  const first = [since && mondayOf(since), ...by.keys()].filter(Boolean).sort()[0] || now, out = [];
  for (let w = now, i = 0; i < 80 && (w >= first || i < min); w = addDays(w, -7), i++) out.push({ week: w, entry: by.get(w) || null });
  return out;
}
/** Texte envoyé pour le plan du rapport : les semaines en entreprise racontées, dans l'ordre. */
export const forReport = entries => entries.filter(e => filled(e) && !e.school).sort((a, b) => a.week.localeCompare(b.week))
  .map(e => ({ week: e.week, text: QUESTIONS.filter(([k]) => (e[k] || '').trim()).map(([k, l]) => `${l} : ${e[k].trim()}`).join('\n') }));
