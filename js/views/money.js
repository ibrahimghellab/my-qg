// Partagé par les écrans d'argent (budget, prélèvements) : accès aux données, onglets, catégories.
import * as S from '../store.js';
import { today, icon, esc } from '../util.js';
import { addDays, addMonths, diffDays } from '../schedule.js';
import { budgetNow, lastDebit, merchant, toSort } from '../finance.js';
import { bankBalance } from './bank.js';
import { tabs } from './kit.js';

/** Les entrées des calculs de finance.js, lues dans le store. */
export const money = () => ({ expenses: S.all('expense'), subs: S.all('subscription'), settings: S.settings(), td: today() });
export const budget = () => budgetNow({ ...money(), balance: bankBalance() });
export const hasFree = () => +(S.settings().budgetPlan || {}).free > 0;

/** Onglets du budget (un seul endroit pour les changer). */
export const budgetTabs = active => {
  const n = toSort(S.all('expense'), today()).length;
  return tabs([['budget', 'Aperçu'], ['budget/operations', 'Opérations', n], ['abonnements', 'Prélèvements'], ['budget/envies', 'Envies'], ['budget/bilan', 'Bilan']], active);
};

/* ---------- catégories : icône + couleur ---------- */
const CAT = {
  Courses: ['cart', '#2f9e8f'], Restaurants: ['fork', '#c8553d'], Transport: ['bus', '#3a5bd9'], Loisirs: ['gamepad', '#d9822b'], Shopping: ['bag', '#8e44ad'],
  Santé: ['heart', '#d94f70'], Études: ['cap', '#6b8e23'], Proches: ['users', '#b0577d'], Logement: ['home', '#9a7b2f'], Abonnements: ['repeat', '#5c7cfa'],
  Voyages: ['plane', '#0e8aa8'], Autre: ['dots', '#8a8f98'], Salaire: ['wallet', '#3f9a5a'], Aides: ['piggy', '#3f9a5a'], Bourse: ['cap', '#3f9a5a'], Remboursement: ['swap', '#3f9a5a'],
};
export const catIcon = c => (CAT[c] || CAT.Autre)[0];
export const catCol = c => (CAT[c] || CAT.Autre)[1];
export const catBadge = (c, size = 18) => `<span class="k-ic cat" style="--c:${catCol(c)}">${icon(catIcon(c), size)}</span>`;

/* ---------- abonnements ---------- */
const SUB_GUESS = [[/netflix|spotify|deezer|disney|canal|prime|youtube|crunchyroll|apple ?tv/, 'Streaming'], [/free|sfr|orange|bouygues|sosh|red|b ?and ?you/, 'Téléphone et internet'], [/basic|fitness|neoness|on air|keepcool/, 'Sport'], [/icloud|apple|google|microsoft|adobe|chatgpt|openai|notion|claude|anthropic/, 'Logiciels'], [/assur|maif|macif|axa|alan|mutuelle/, 'Assurance']];
/** Prélèvements qui reviennent chaque mois avec le même montant et qui ne sont pas encore des abonnements. */
export function detectSubs() {
  const td = today(), since = addMonths(td.slice(0, 7) + '-01', -5);
  const ign = new Set(S.settings().subIgnore || []);
  const have = S.all('subscription').flatMap(s => [s.match, s.title]).map(merchant).filter(Boolean);
  const groups = {};
  S.all('expense').filter(e => e.source === 'bank' && e.type !== 'in' && !e.internal && e.date >= since && +e.amount > 0 && !/^\s*VIR\b/i.test(e.title || '')).forEach(e => {
    const k = merchant(e.party || e.title); if (k) (groups[k] ||= []).push(e);
  });
  const out = [];
  Object.entries(groups).forEach(([k, es]) => {
    if (ign.has(k) || have.some(h => h.includes(k) || k.includes(h))) return;
    const months = [...new Set(es.map(e => e.date.slice(0, 7)))].sort();
    if (months.length < 2 || es.length > months.length * 1.5) return;
    const amts = es.map(e => +e.amount).sort((a, b) => a - b), med = amts[Math.floor(amts.length / 2)];
    if (amts.filter(a => Math.abs(a - med) <= Math.max(1, med * 0.15)).length < Math.max(2, es.length * 0.7)) return;
    const last = es.sort((a, b) => b.date.localeCompare(a.date))[0];
    if (diffDays(last.date, td) > 45) return;
    if (months.filter(m => m >= addMonths(td.slice(0, 7) + '-01', -3).slice(0, 7)).length < 2) return;
    if (months.length < 3 && !/PRLV|PRELEVEMENT/i.test(last.title || '')) return;
    out.push({ key: k, title: last.title, amount: Math.round(med * 100) / 100, day: +last.date.slice(8), anchor: last.date, months: months.length, cat: (SUB_GUESS.find(([r]) => r.test(k)) || [0, 'Autre'])[1] });
  });
  return out.sort((a, b) => b.amount - a.amount);
}
/** Une fois par jour : recale chaque abonnement sur son dernier vrai prélèvement. */
let subSyncDay = '';
export async function syncSubsFromBank() {
  const td = today(); if (subSyncDay === td) return; subSyncDay = td;
  const ex = S.all('expense');
  for (const s of S.all('subscription')) {
    if (s.active === false || !s.anchor) continue;
    const d = lastDebit(s, ex, addDays(td, s.period === 'yearly' ? -400 : -75)); if (!d) continue;
    if (d.date !== s.anchor || s.lastPaid !== d.date) await S.save({ ...s, anchor: d.date, lastPaid: d.date });
  }
}

export const eurShort = n => `${Math.round(+n || 0).toLocaleString('fr-FR')} €`;
export const signed = (e, v) => `${e.type === 'in' ? '+' : '−'}${esc(String(v))}`;
