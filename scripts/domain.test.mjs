// Tests des calculs de js/domain (Wird, salle, répétitions, formats). Dates et finances : check.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../js/domain/wird.js';
import * as G from '../js/domain/gym.js';
import * as F from '../js/domain/format.js';
import { ruleLabel } from '../js/domain/recurrence.js';
import { addDays } from '../js/domain/schedule.js';
import { mealIdeas, mealShare } from '../js/domain/meals.js';
import { lastDay, placeSteps } from '../js/domain/split.js';
import { forReport, weeksOf } from '../js/domain/journal.js';

const D = '2026-12-28', base = { ...W.DEFAULT, unit: 3, log: {} };

test('Wird : la rotation avance d’une partie par jour et revient au début', () => {
  const n = W.groups(base).length;
  assert.ok(n >= 2);
  const first = W.plan(D, base).rev.key;
  assert.equal(W.plan(D, { ...base, nextGroup: n }).rev.key, first);
  assert.notEqual(W.plan(D, { ...base, nextGroup: 1 }).rev.key, first);
});
test('Wird : une fois la révision cochée, la partie du jour reste affichée', () => {
  const w = W.setLog({ ...base, nextGroup: 1 }, { rev: true }, D);
  assert.equal(W.plan(D, w).revDone, true);
  assert.equal(W.plan(D, w).rev.key, W.plan(D, base).rev.key);
});
test('Wird : aucune partie ne dépasse 20 pages après la première', () => {
  for (let unit = 0; unit <= W.UNITS.length; unit += 5) W.groups({ ...base, unit }).slice(1).forEach(g => assert.ok(g.pages <= W.MAX_PAGES));
});
test('Wird : une portion acquise revient 7 jours, un jour manqué ne remet pas à zéro', () => {
  let w = W.setLog({ ...base, unit: 4 }, { unit: 'ok', from: 3 }, D);
  const seen = day => { const p = W.fragileToday(w, day); return [...p.due, ...p.inRev].some(x => x.i === 3); };
  assert.equal(seen(D), false, 'pas le jour même');
  let day = D, read = 0;
  for (let k = 1; read < 7; k++) { day = addDays(D, k); assert.equal(seen(day), true, day); if (k === 3) continue; w = W.fragStep(w, 3, true, day); read++; }
  assert.equal(day, addDays(D, 8), '7 lectures en 8 jours');
  assert.equal(seen(addDays(day, 1)), false, 'terminé');
  w = W.fragStep(w, 3, false, addDays(day, 1));
  assert.equal(seen(addDays(day, 2)), true, '« ça accroche » la fait revenir');
});
test('Wird : une partie en plus rattrape un jour manqué', () => {
  assert.equal(W.streakFrom(new Map([[D, 1], [addDays(D, -1), 1]]), D), 2);
  assert.equal(W.streakFrom(new Map([[D, 1], [addDays(D, -2), 1]]), D), 1);
  assert.equal(W.streakFrom(new Map([[D, 2], [addDays(D, -2), 1]]), D), 3);
});
test('Salle : muscle deviné, fourchettes et temps par exercice', () => {
  assert.equal(G.guessMuscle('Développé couché'), 'pecs'); assert.equal(G.guessMuscle('Leg press'), 'jambes'); assert.equal(G.guessMuscle('Truc inconnu'), null);
  assert.deepEqual(G.repRange('8-12'), [8, 12]); assert.deepEqual(G.repRange('10'), [10, 10]);
  assert.deepEqual(G.targetOf('3 × 8-10'), { n: 3, range: [8, 10] });
  assert.equal(G.restOf({ name: 'Squat' }), 150); assert.equal(G.restOf({ name: 'Squat', rest: '90' }), 90);
  const s = { startedAt: 0, ex: [{ name: 'A', sets: [{ ok: true, at: 60000 }, { ok: true, at: 120000 }] }, { name: 'B', sets: [{ ok: true, at: 300000 }, { ok: false }] }] };
  assert.deepEqual(G.exTimes(s).map(x => x.sec), [120, 180]); assert.equal(G.doneSets(s), 3); assert.deepEqual(G.lastDone(s), { ei: 1, si: 0, at: 300000 });
});
test('Formats et répétitions', () => {
  assert.equal(F.plural(1, 'jour'), '1 jour'); assert.equal(F.plural(3, 'jour'), '3 jours');
  assert.equal(F.mondayOf('2027-01-03'), D);
  assert.match(ruleLabel({ freq: 'weekly', interval: 1, days: [1] }, D), /lun/i);
});

test('Repas : les idées tiennent dans les calories restantes et apportent des protéines', () => {
  const meals = [{ title: 'Bol de chorba', kcal: 300, protein: 11, date: '2026-12-20', mealType: 'diner', items: [{ name: 'Chorba', grams: 300, kcal: 300, protein: 11 }] },
    { title: 'Selecto', kcal: 168, protein: 0, date: '2026-12-20', mealType: 'diner' }, { title: 'Pizza', kcal: 1480, protein: 66, date: '2026-12-20', mealType: 'diner' }, { title: 'Riz au poulet', kcal: 480, protein: 40, date: D, mealType: 'dejeuner' }];
  const l = mealIdeas({ meals, td: D, type: 'diner', left: { kcal: 600, protein: 50 } }), t = l.map(x => x.title);
  assert.ok(l.length >= 3 && l.every(x => x.kcal <= 660));
  assert.ok(t.some(x => x.startsWith('Bol de chorba + ')) && !t.some(x => /Selecto|Pizza|Riz au poulet/.test(x)), t.join(', '));
  assert.ok(l.find(x => x.plus).items.length === 2 && l.slice(0, 3).some(x => !x.mine));
  assert.deepEqual(mealIdeas({ meals, td: D, type: 'diner', left: { kcal: -50, protein: 10 } }), []);
  assert.equal(mealShare('diner'), 1); assert.ok(mealShare('dejeuner') < .5);
});

test('Journal : semaines depuis la première racontée, l’école ne compte pas dans le rapport', () => {
  const e = [{ week: '2026-12-07', did: 'A' }, { week: '2026-12-21', school: true }, { week: '2026-12-14', did: '  ' }];
  assert.deepEqual(weeksOf(e, D).map(w => [w.week, !!w.entry]), [['2026-12-28', false], ['2026-12-21', true], ['2026-12-14', false], ['2026-12-07', true]]);
  assert.equal(weeksOf([], D, { min: 3 }).length, 3);
  assert.deepEqual(forReport(e), [{ week: '2026-12-07', text: 'Ce que j’ai fait : A' }]);
});

test('Rendu : les étapes sont rangées dans l’ordre, dans les trous, avant la date', () => {
  const steps = [30, 60, 120, 90, 30].map((minutes, i) => ({ title: `E${i}`, minutes })), evening = () => [[18 * 60, 21 * 60]];
  const l = placeSteps(steps, { from: D, until: addDays(D, 9), slots: evening });
  assert.ok(l.every(s => s.due && s.at >= 18 * 60 && s.at + s.minutes <= 21 * 60));
  for (let i = 1; i < l.length; i++) assert.ok(l[i].due > l[i - 1].due || (l[i].due === l[i - 1].due && l[i].at >= l[i - 1].at + l[i - 1].minutes + 15));
  assert.ok(new Set(l.map(s => s.due)).size >= 3, 'réparti sur plusieurs jours');
  assert.deepEqual(placeSteps(steps, { from: D, until: D, slots: evening }).map(s => !!s.due), [true, true, false, false, false], 'ce qui ne rentre pas est dit');
  assert.equal(placeSteps(steps, { from: D, until: addDays(D, 3), slots: () => [] }).filter(s => s.due).length, 0);
  assert.deepEqual([lastDay('2026-12-31', D), lastDay(D, D), lastDay('2026-12-20', D)], ['2026-12-30', D, addDays(D, 10)]);
});
