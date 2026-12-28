// Questions sur le Ramadan.
import { fmtLong } from '../../domain/format.js';
import { dayNo, isOn, reading, toMakeUp } from '../../domain/ramadan.js';
import { today } from '../../data/local.js';
import { topic } from '../../ui/ask.js';
import { ramadan } from './model.js';

topic('ramadan', { d: 'Ramadan : début, heure de l’iftar, pages lues, jeûnes à rattraper', re: /\b(ramadan|iftar|souhour|jeune|jeuner|rattraper)\b/, period: 'today', ex: 'C’est quand le Ramadan ?', answer({ text }) {
  const r = ramadan(), td = today(), n = dayNo(r, td), t = r.times[td], o = { href: '#ramadan', go: 'Ramadan' }, up = ['Jours à rattraper', String(toMakeUp(r))];
  if (/rattrap/i.test(text)) return { big: up[1], sub: 'jours à rattraper', rows: [], ...o };
  if (n < 1) return { big: `J-${1 - n}`, sub: `prévu le ${fmtLong(r.start)}, à confirmer la veille`, rows: [up], ...o };
  if (!isOn(r, td)) return { big: up[1], sub: 'jours à rattraper', rows: [], ...o };
  const rd = reading(r, td);
  return { big: t?.maghrib || `${n}/${r.length}`, sub: t?.maghrib ? 'iftar aujourd’hui' : 'jours de Ramadan', rows: [['Jour', `${n} sur ${r.length}`], ['Lecture', `${rd.now} sur ${rd.today} pages`], up], ...o };
} });
