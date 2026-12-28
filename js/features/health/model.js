// Santé : poids, objectifs, total du jour, médicaments.
import { MEAL_NAMES, MEAL_ORDER } from '../../domain/ramadan.js';
import { addDays, calDay, calTargets, diffDays, sportKcal, weightTrend } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { ramadanOn } from '../ramadan/model.js';

/* ---------- constantes ---------- */
export const MEALS = [['petitdej', 'Petit-déjeuner'], ['dejeuner', 'Déjeuner'], ['collation', 'Collation'], ['diner', 'Dîner']];
/** Repas d'un jour : pendant le Ramadan, souhour, iftar et soirée. */
export const mealsOf = d => ramadanOn(d) ? [...MEAL_ORDER, 'dejeuner'].map(k => [k, MEAL_NAMES[k]]) : MEALS;
export const mealLabel = (k, d = today()) => Object.fromEntries(mealsOf(d))[k];
export const mealNow = () => { const h = new Date().getHours() + new Date().getMinutes() / 60; if (ramadanOn()) return h < 10.5 ? 'petitdej' : h < 21.5 ? 'diner' : 'collation'; return h < 10.5 ? 'petitdej' : h < 15 ? 'dejeuner' : h < 18 ? 'collation' : 'diner'; };

/* ---------- calculs ---------- */
export const profile = () => S.get('health-profile');
export const weights = () => S.all('weight').filter(w => w.date && +w.kg > 0).sort((a, b) => a.date.localeCompare(b.date));
export const trend = (ws = weights()) => weightTrend(ws);
export const trendAt = d => { const tr = trend().filter(x => x.date <= d); return tr.length ? tr[tr.length - 1].t : null; };
export const currentKg = () => { const tr = trend(); return tr.length ? tr[tr.length - 1].t : +(profile()?.startKg) || 0; };
export const age = p => p?.birthYear ? new Date().getFullYear() - +p.birthYear : 25;
export const targets = (p = profile()) => calTargets(p, currentKg(), new Date().getFullYear());
/** Calories du sport en plus de la dépense de repos (déjà comptée) : (MET − 1) × kg × heures. */
export const workoutKcal = (w, kg = currentKg() || 70) => sportKcal(w, kg);
export const sum = (arr, k) => arr.reduce((a, x) => a + (+x[k] || 0), 0);
export const calItems = () => ['healthprofile', 'weight', 'meal', 'workout', 'healthday', 'event'].flatMap(k => S.all(k).map(x => ({ ...x, kind: k })));
export const dayTotals = d => calDay(calItems(), d, targets());

/* ---------- objectif adaptatif ---------- */
/** Dépense réelle estimée sur 3 semaines : ce que tu as mangé + ce que tu as perdu (1 kg ≈ 7 700 kcal). */
export function adaptive(td = today()) {
  const p = profile(), t = targets(); if (!p || !t) return null;
  const from = addDays(td, -21), to = addDays(td, -1);
  const ws = weights().filter(w => w.date >= from && w.date <= to);
  if (ws.length < 3) return { need: 'weights' };
  const a = ws[0].date, b = trendAt(to) != null ? to : ws[ws.length - 1].date, span = diffDays(a, b);
  if (span < 10) return { need: 'weights' };
  const days = []; for (let d = a; d <= to; d = addDays(d, 1)) days.push(dayTotals(d));
  const logged = days.filter(x => x.kcal >= 800);
  if (logged.length < 10) return { need: 'meals', n: logged.length };
  const eat = logged.reduce((s, x) => s + x.kcal, 0) / logged.length;
  const sport = days.reduce((s, x) => s + x.sport, 0) / days.length;
  const k0 = trendAt(a), k1 = trendAt(b), perDay = (k0 - k1) / span;
  const spend = eat + perDay * 7700, base = spend - sport;
  const floor = p.sex === 'f' ? 1200 : 1500, goal = Math.round((base - (+p.rate || 0) * 7700 / 7) / 10) * 10;
  const cur = t.target, prop = Math.max(floor, Math.min(cur + 300, Math.max(cur - 300, goal)));
  return { eat: Math.round(eat), sport: Math.round(sport), spend: Math.round(spend), perWeek: Math.round(perDay * 7 * 100) / 100, logged: logged.length, days: days.length, prop, cur, diff: prop - cur };
}
export const wk = () => { const d = new Date(); return `${d.getFullYear()}-${Math.ceil((((d - new Date(d.getFullYear(), 0, 1)) / 864e5) + 1) / 7)}`; };

/* ---------- eau et fibres ---------- */
export const waterId = d => `water-${d}`;
export const FIBER_GOAL = 30;
export const waterGoal = d => (dayTotals(d).sport > 150 ? 2500 : 2000);

/* ---------- médicaments ---------- */
export const ACTIONS = [['prendre', 'À avaler (comprimé, gélule…)'], ['inhaler', 'À inhaler'], ['appliquer', 'À appliquer sur la peau'], ['autre', 'Autre']];
export const medsSorted = () => S.all('med').sort((a, b) => (a.active === false) - (b.active === false) || (a.title || '').localeCompare(b.title || '', 'fr'));
export const medEnded = (m, td) => m.until && m.until < td;
export const medLeft = (m, td) => m.until ? diffDays(td, m.until) : null;

/* Stock : doses restantes = stock saisi − prises cochées depuis (× doses par prise). */
export const takes = m => Object.values(m.log || {}).reduce((a, x) => a + (x || []).length, 0);
export const perTakeOf = m => +m.perTake || parseInt(m.dose, 10) || 1;
export function medStock(m, td = today()) {
  if (m.stock == null || m.stock === '') return null;
  const left = Math.max(0, +m.stock - perTakeOf(m) * (takes(m) - (+m.stockBase || 0)));
  const perDay = perTakeOf(m) * (m.times || []).length || 1, days = Math.floor(left / perDay);
  const rxLeft = m.rxUntil ? diffDays(td, m.rxUntil) : null;
  return { left, days, emptyOn: addDays(td, days), remind: addDays(td, Math.max(0, days - 5)), rxLeft, rxBoxes: m.rxBoxes != null && m.rxBoxes !== '' ? +m.rxBoxes : null };
}
/** Médicaments à racheter bientôt (7 jours ou moins). */
export const medsLow = (td = today()) => S.all('med').filter(m => m.active !== false && !medEnded(m, td)).map(m => ({ m, s: medStock(m, td) })).filter(x => x.s && x.s.days <= 7);

/* ---------- mes plats ---------- */
export const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
export const dishesSorted = () => S.all('dish').sort((a, b) => (b.uses || 0) - (a.uses || 0) || (b.lastUsed || 0) - (a.lastUsed || 0));
