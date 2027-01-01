// Questions sur l'argent.
import { details, pick, plain } from '../../domain/ask.js';
import { activeSubs, merchant, perMonth, upcomingDebits } from '../../domain/finance.js';
import { cap, eur, fmtDM, plural } from '../../domain/format.js';
import { addDays, netAmount, refunds } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { topic } from '../../ui/ask.js';
import { EXP_OUT, budget, eurShort, hasFree } from './model.js';

const WORDS = [[/\b(restos?|restaurants?|(manger|bouffe) dehors|fast food|livraison)\b/, 'Restaurants'], [/\b(courses|supermarche)\b/, 'Courses'], [/\b(essence|train|metro|bus|uber|transports?)\b/, 'Transport'], [/\b(vetements?|habits|shopping)\b/, 'Shopping'], [/\b(voyages?|omra)\b/, 'Voyages']];
topic('depenses', { d: 'argent dépensé sur une période, en tout, par catégorie ou dans un magasin', re: /\b(depens|m a coute|paye|claque|debours)/, past: true, ex: 'Combien en restos ce mois-ci ?', answer({ text, what, range }) {
  const all = S.all('expense').filter(e => e.type !== 'in' && !e.internal && e.date >= range.from && e.date <= range.to), R = refunds(S.all('expense')), t = plain(`${what} ${text}`);
  if (!S.all('expense').length) return { none: 'Je n’ai aucune dépense enregistrée.' };
  const cat = WORDS.find(([re]) => re.test(t))?.[1] || pick(`${what} ${text}`, EXP_OUT.filter(c => c !== 'Autre')), shop = cat ? '' : details(what || text, /^(depens|coute|paye|claque|debours)/);
  const inShop = e => ` ${plain(e.title)}`.includes(` ${shop}`);
  if (shop && !S.all('expense').some(inShop)) return what ? { none: `Je ne trouve aucune dépense « ${what} ».`, href: '#budget/operations', go: 'Voir les opérations' } : null;
  const l = all.filter(e => cat ? e.category === cat : shop ? inShop(e) : true).map(e => ({ e, v: netAmount(e, R) })).filter(x => x.v > 0), sum = l.reduce((a, x) => a + x.v, 0);
  const by = {}; l.forEach(({ e, v }) => { const k = cat || shop ? cap(merchant(e.title)) || e.title : e.category || 'Autre'; by[k] = (by[k] || 0) + v; });
  return { big: eur(sum), sub: `${cat ? `en ${cat}, ` : shop ? `chez ${cap(shop)}, ` : ''}${range.label}`, rows: [['Nombre de dépenses', String(l.length)], ...Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => [k, eur(v)])], href: '#budget/operations', go: 'Voir les opérations' };
} });
topic('budget', { d: 'ce qu’il reste à dépenser aujourd’hui ou jusqu’à la fin du mois', re: /\b(budget|reste (a|jusqu|avant)|avant la paie|je peux depenser|(me )?reste combien)/, ex: 'Il me reste combien aujourd’hui ?', answer() {
  if (!hasFree()) return { none: 'Ton budget du quotidien n’est pas réglé.', href: '#budget', go: 'Régler mon budget' };
  const b = budget();
  return { big: eurShort(Math.max(0, b.today - b.spentToday)), sub: 'à dépenser aujourd’hui', rows: [['Jusqu’à la fin du mois', eurShort(b.left)], ['Jours restants', String(b.daysLeft)], ['Prélèvements à venir', eurShort(b.reserved)]], href: '#budget', go: 'Mon budget' };
} });
topic('abonnements', { d: 'abonnements et prélèvements : total par mois, prochains', re: /\b(abonnements?|prelevements?|preleve)\b/, ex: 'Mes abonnements coûtent combien ?', answer() {
  const l = activeSubs(S.all('subscription')); if (!l.length) return { none: 'Aucun abonnement enregistré.' };
  const td = today();
  return { big: eur(l.reduce((a, s) => a + perMonth(s), 0)), sub: `par mois, pour ${plural(l.length, 'abonnement')}`, rows: upcomingDebits(l, td, addDays(td, 31)).slice(0, 5).map(x => [`${x.sub.title}, le ${fmtDM(x.date)}`, eur(x.amount)]), href: '#abonnements', go: 'Mes prélèvements' };
} });
