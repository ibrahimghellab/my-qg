// Questions sur les études : notes et évaluations.
import { details, pick } from '../../domain/ask.js';
import { fmtShort, num, plural } from '../../domain/format.js';
import { diffDays } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import { topic } from '../../ui/ask.js';
import * as D from './model.js';

const courseIn = (what, text) => { const n = pick(`${what} ${text}`, D.courses().map(c => c.title)); return D.courses().find(c => c.title === n) || null; };
topic('evaluations', { d: 'examens, DE, rendus et devoirs à venir', re: /\b(exam|examens?|partiels?|rendus?|evaluations?|controles?|oral|deadline)\b/, period: 'soon', ex: 'C’est quand mon prochain rendu ?', answer({ text, what, range }) {
  const c = courseIn(what, text), td = today(), want = /rendu/i.test(text) ? ['rendu', 'quiz'] : /exam|partiel/i.test(text) ? ['examen', 'de', 'oral'] : null;
  const seen = new Set(), l = D.upcoming().filter(x => !seen.has(x.title + x.date) && seen.add(x.title + x.date)).filter(x => (!c || x.courseId === c.id) && (!want || want.includes(x.type)) && x.date <= range.to);
  if (!l.length) return { none: `Rien de noté${c ? ` en ${c.title}` : ''} pour l’instant.`, href: '#etudes/evaluations', go: 'Mes évaluations' };
  const n = diffDays(td, l[0].date);
  return { big: n ? `J-${n}` : 'Auj.', sub: `${l[0].title}, ${fmtShort(l[0].date)}`, rows: l.slice(1, 6).map(x => [x.title, fmtShort(x.date)]), href: '#etudes/evaluations', go: 'Mes évaluations' };
} });
topic('notes', { d: 'moyenne générale, moyenne ou notes d’un cours', re: /\b(moyenne (generale|en|de|du|a)|ma moyenne|mes notes|notes? (en|de|du))\b/, period: 'all', ex: 'Ma moyenne générale ?', answer({ text, what }) {
  const c = courseIn(what, text), td = today(), sem = D.semesterOf(td).key;
  if (c) { const g = D.grades().filter(x => x.courseId === c.id), a = D.courseAvg(c.id); return a == null ? { none: `Aucune note en ${c.title}.` } : { big: `${num(a, 2)}/20`, sub: `ta moyenne en ${c.title}`, rows: g.slice(-6).map(x => [x.title, `${num(x.value, 2)}/${x.outOf || 20}`]), href: `#cours/${c.id}`, go: 'Voir le cours' }; }
  if (details(what || text, /^(moyenne|generale?|notes?|semestre)$/)) return what ? { none: `Je ne trouve pas le cours « ${what} ».`, href: '#etudes/cours', go: 'Mes cours' } : null;
  const a = D.overallAvg(sem) ?? D.overallAvg(); if (a == null) return { none: 'Aucune note enregistrée.', href: '#etudes/notes', go: 'Mes notes' };
  return { big: `${num(a, 2)}/20`, sub: `ta moyenne générale, ${plural(D.grades(sem).length, 'note')} ce semestre`, rows: D.courses().map(x => [x.title, D.courseAvg(x.id, sem)]).filter(x => x[1] != null).sort((x, y) => x[1] - y[1]).slice(0, 5).map(([t, v]) => [t, num(v, 2)]), href: '#etudes/notes', go: 'Mes notes' };
} });
