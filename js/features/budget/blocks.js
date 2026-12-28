// Budget : onglets, pastilles de catégorie, ligne de budget.
import { toSort } from '../../domain/finance.js';
import { fmtShort } from '../../domain/format.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { esc, icon } from '../../ui/dom.js';
import { tabs } from '../../ui/kit.js';
import { budget, hasFree } from './model.js';

export const dateChip = d => `<span class="k-date"><small>${esc(fmtShort(d).split(' ')[0].replace('.', ''))}</small><b>${+d.slice(8)}</b></span>`;
export const pct = x => `${Math.round(x * 100)} %`;

/** Résumé pour Aujourd'hui (null si le budget n'est pas réglé). */
export function budgetLine() {
  if (!hasFree()) return null;
  const b = budget();
  return { left: b.left, today: b.today, spentToday: b.spentToday, next: b.next, streak: b.streak.cur, over: b.left < 0 };
}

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
const catIcon = c => (CAT[c] || CAT.Autre)[0];
export const catCol = c => (CAT[c] || CAT.Autre)[1];
export const catBadge = (c, size = 18) => `<span class="k-ic cat" style="--c:${catCol(c)}">${icon(catIcon(c), size)}</span>`;
const signed = (e, v) => `${e.type === 'in' ? '+' : '−'}${esc(String(v))}`;
