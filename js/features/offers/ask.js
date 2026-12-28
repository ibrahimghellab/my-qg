// Questions sur Complétude : offres et élèves.
import { eur, plural } from '../../domain/format.js';
import { topic } from '../../ui/ask.js';
import { activeOffers, money, newOffers, passes, prefs, students } from './model.js';

topic('completude', { d: 'cours particuliers Complétude : offres, élèves, argent à recevoir', re: /\b(completude|offres?|eleves?|cours particuliers?)\b/, period: 'all', ex: 'J’attends combien de Complétude ?', answer({ text }) {
  const p = prefs(), ok = activeOffers().filter(o => passes(o, p)), st = students().filter(s => s.active !== false), sum = k => st.reduce((a, s) => a + (money(s)[k] || 0), 0);
  const o = { href: '#offres', go: 'Complétude' }, base = [['Offres qui te vont', String(ok.length)], ['Nouvelles', String(newOffers().length)], ['Élèves', String(st.length)]];
  if (/offre/i.test(text) || !st.length) return { big: String(ok.length), sub: ok.length > 1 ? 'offres qui te vont' : 'offre qui te va', rows: base.slice(1), ...o };
  return { big: eur(sum('toCome')), sub: `validés, pas encore payés, pour ${plural(st.length, 'élève')}`, rows: [['En attente de validation', eur(sum('pending'))], ...base.slice(0, 2)], ...o };
} });
