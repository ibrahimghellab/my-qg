// Questions sur les tâches.
import { fmtShort } from '../../domain/format.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { topic } from '../../ui/ask.js';
import { sortTasks } from './model.js';

topic('taches', { d: 'tâches à faire, en retard ou faites', re: /\b(taches?|a faire|en retard|dois faire)\b/, period: 'today', ex: 'Il me reste quoi à faire ?', answer({ text, range }) {
  const td = today(), all = S.all('task').filter(t => !t.done), late = all.filter(t => t.due && t.due < td).sort(sortTasks), l = /retard/i.test(text) ? late : all.filter(t => t.due && t.due <= range.to && (t.due >= range.from || t.due < td)).sort(sortTasks);
  return { big: String(l.length), sub: /retard/i.test(text) ? 'en retard' : `à faire, ${range.label}${late.length ? ` (dont ${late.length} en retard)` : ''}`, rows: [...l.slice(0, 8).map(t => [t.title, t.due < td ? 'en retard' : `${range.day ? '' : fmtShort(t.due) + ' '}${t.time || ''}` || '']), ['Sans date', String(all.filter(t => !t.due).length)]], href: '#taches', go: 'Mes tâches' };
} });
