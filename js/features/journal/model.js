// Journal d'alternance : semaines racontées et rapport en préparation.
import { filled, weekId, weeksOf } from '../../domain/journal.js';
import { mondayOf } from '../../domain/format.js';
import { addDays } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';

export const REPORT = 'journal-rapport', REMINDER = 'journal-rappel';
export const entries = () => S.all('journal').filter(filled).sort((a, b) => a.week.localeCompare(b.week));
export const entryOf = week => S.get(weekId(week));
export const thisWeek = () => mondayOf(today());
/** { n, total } : semaines racontées depuis la première. */
export const progress = () => { const w = weeksOf(S.all('journal'), today()); return { n: w.filter(x => x.entry).length, total: w.length }; };
export const report = () => S.get(REPORT);

/** Ce qui était dans l'appli cette semaine-là, pour aider à se souvenir. */
export function memory(week) {
  const to = addDays(week, 6), inWeek = d => d && d.slice(0, 10) >= week && d.slice(0, 10) <= to;
  const tasks = S.all('task').filter(t => t.done && inWeek(t.doneAt) && ['Travail', 'Études'].includes(t.category)).map(t => t.title);
  const events = S.all('event').filter(e => !e.sub && !e.allDay && inWeek(e.date) && e.type === 'travail').map(e => e.title);
  return [...new Set([...tasks, ...events])].slice(0, 5);
}
/** Titre du prochain rapport à rendre, trouvé dans tes tâches et évaluations. */
export function nextReport(td = today()) {
  const from = addDays(td, -30), re = /rapport|soutenance|mémoire/i;
  const l = [...S.all('task').filter(t => !t.done && t.due), ...S.all('exam').filter(e => !e.handedIn).map(e => ({ ...e, due: e.date }))].filter(x => x.due >= from && re.test(x.title || '')).sort((a, b) => a.due.localeCompare(b.due));
  return l.find(x => x.due >= td) || l.at(-1) || null;
}
