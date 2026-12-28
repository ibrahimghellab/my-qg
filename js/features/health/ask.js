// Questions sur la santé : calories, protéines, poids, pas.
import { fmtDM, fmtShort, num, plural } from '../../domain/format.js';
import { addDays } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { topic } from '../../ui/ask.js';
import { dayTotals, profile, targets, trendAt, weights } from './model.js';

const upTo = r => { const td = today(), to = r.to > td ? td : r.to, out = []; for (let d = r.from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d); return out; };
const mean = (l, k) => l.length ? l.reduce((a, x) => a + x[k], 0) / l.length : 0;
const food = (k, unit, goal, label) => ({ range }) => {
  if (!S.all('meal').length) return { none: 'Aucun repas noté.' };
  const days = upTo(range).map(d => ({ d, ...dayTotals(d) })).filter(x => x.meals.length), t = targets();
  if (!days.length) return { none: `Aucun repas noté ${range.label}.` };
  if (range.day) { const x = days[0]; return { big: `${num(x[k], 0)} ${unit}`, sub: `${label}, ${range.label}`, rows: [t && ['Objectif', `${num(t[goal], 0)} ${unit}`], ...x.meals.map(m => [m.title, `${num(m[k], 0)} ${unit}`])], href: '#sante', go: 'Ma journée' }; }
  const other = k === 'kcal' ? ['Protéines', `${num(mean(days, 'protein'), 0)} g par jour`] : ['Calories', `${num(mean(days, 'kcal'), 0)} kcal par jour`];
  return { big: `${num(mean(days, k), 0)} ${unit}`, sub: `${label} par jour en moyenne, ${range.label}`, rows: [t && ['Objectif', `${num(t[goal], 0)} ${unit}`], other, ['Calculé sur', plural(days.length, 'jour noté', 'jours notés')]], href: '#sante', go: 'Ma santé' };
};
topic('proteines', { d: 'protéines mangées', re: /\bproteines?\b/, past: true, period: 'days', ex: 'Combien de protéines hier ?', answer: food('protein', 'g', 'protein', 'de protéines') });
topic('calories', { d: 'calories mangées, repas', re: /\b(calories?|kcal|j ai mange|je mange combien|mange combien)\b/, past: true, period: 'days', ex: 'Je mange combien par jour ?', answer: food('kcal', 'kcal', 'target', 'mangées') });
topic('poids', { d: 'poids du corps et son évolution', re: /\b(je pese|poids|maigri|grossi|kilos? (perdu|pris)|perdu combien)\b/, past: true, period: 'month', ex: 'J’ai perdu combien ce mois-ci ?', answer({ range }) {
  const td = today(), all = weights(); if (!all.length) return { none: 'Aucune pesée enregistrée.' };
  const now = trendAt(td), first = all.find(w => w.date >= range.from), a = trendAt(range.from) ?? (first ? trendAt(first.date) : null), b = trendAt(range.to > td ? td : range.to), p = profile(), last = all.at(-1), diff = a != null && b != null ? b - a : null;
  return { big: `${num(now)} kg`, sub: 'ton poids, lissé sur les dernières pesées', rows: [diff != null && [`Changement ${range.label}`, `${diff > 0 ? '+' : ''}${num(diff)} kg`], ['Dernière pesée', `${num(last.kg)} kg, ${fmtShort(last.date)}`], p?.goalKg && ['Objectif', `${num(p.goalKg)} kg`]], href: '#sante/poids', go: 'Ma courbe' };
} });
topic('pas', { d: 'nombre de pas, marche', re: /\b(pas (par jour|hier|aujourd|cette|ce|en moyenne)|combien de pas|nombre de pas|marche)\b/, past: true, period: 'days', ex: 'Combien de pas hier ?', answer({ range }) {
  const l = S.all('healthday').filter(x => x.date >= range.from && x.date <= range.to && +x.steps > 0).sort((a, b) => b.steps - a.steps);
  if (!l.length) return { none: `Pas de pas enregistrés ${range.label}. Ils arrivent avec le raccourci Santé.` };
  return range.day ? { big: num(l[0].steps, 0), sub: `pas, ${range.label}`, rows: [], href: '#sante', go: 'Ma santé' }
    : { big: num(mean(l, 'steps'), 0), sub: `pas par jour en moyenne, ${range.label}`, rows: [['Le plus', `${num(l[0].steps, 0)}, le ${fmtDM(l[0].date)}`], ['Calculé sur', plural(l.length, 'jour')]], href: '#sante', go: 'Ma santé' };
} });
