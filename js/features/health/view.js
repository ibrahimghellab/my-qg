// Santé : calories des repas (photo analysée par Gemini, description ou saisie), sport, poids et objectif.
import { num } from '../../domain/format.js';
import { today } from '../../data/local.js';
import { icon } from '../../ui/dom.js';
import { module, route } from '../../ui/router.js';
import { subnav } from '../../ui/sheet.js';
import { renderJournal } from './journal.js';
import { renderMeds } from './meds.js';
import { dayTotals, targets } from './model.js';
import { renderProfile } from './profile.js';
import { renderWeight } from './weight.js';

/* ---------- vues ---------- */
const TABS = [['sante', 'Journal'], ['sante/medicaments', 'Médicaments'], ['sante/poids', 'Poids'], ['sante/profil', 'Objectif']];

function renderHealth(arg) {
  const tab = arg ? `sante/${arg}` : 'sante';
  const head = `<a class="back" href="#plus">${icon('chev-l', 16)}Modules</a>${subnav(TABS, tab)}`;
  if (arg === 'poids') return head + renderWeight();
  if (arg === 'medicaments') return head + renderMeds();
  if (arg === 'profil') return head + renderProfile();
  return head + renderJournal();
}

route('sante', { title: 'Santé', render: renderHealth });
module('sante', { group: 'Corps', ic: 'flame', title: 'Santé', order: 20, value: () => { const t = targets(), d = dayTotals(today()); return t ? num(Math.abs(Math.round(t.target + d.sport - d.kcal)), 0) : d.meals.length ? num(d.kcal, 0) : ''; }, sub: () => { const t = targets(), d = dayTotals(today()); const left = t ? Math.round(t.target + d.sport - d.kcal) : 0; return t ? (left >= 0 ? 'kcal restantes, sport compris' : 'kcal de trop aujourd’hui') : d.meals.length ? `${Math.round(d.kcal)} kcal aujourd'hui` : 'Repas, médicaments, poids'; } });
