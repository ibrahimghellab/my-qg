// Vérifications rapides : `node scripts/check.mjs`
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import * as S from '../js/schedule.js';

const a = readFileSync(new URL('../js/schedule.js', import.meta.url), 'utf8');
const b = readFileSync(new URL('../supabase/functions/send-notifications/schedule.js', import.meta.url), 'utf8');
assert.equal(a, b, 'supabase/functions/send-notifications/schedule.js doit être une copie exacte de js/schedule.js');

// Dates
assert.equal(S.addDays('2026-02-28', 1), '2026-03-01');
assert.equal(S.addMonths('2026-01-31', 1), '2026-02-28');
assert.equal(S.addMonths('2026-01-31', 2), '2026-03-31');
assert.equal(S.nextOccurrence('2026-01-31', 'monthly', '2026-04-05'), '2026-04-30');
assert.equal(S.nextOccurrence('2026-12-10', 'monthly', '2026-11-30'), '2026-12-10');
assert.equal(S.nextOccurrence('2025-12-05', 'yearly', '2026-11-30'), '2026-12-05');
assert.equal(S.nextOccurrence('2026-11-02', 'weekly', '2026-11-30'), '2026-11-30');
assert.equal(S.dow('2026-11-30'), 1); // lundi
assert.equal(S.diffDays('2026-11-30', '2026-12-07'), 7);
const ln = S.localNow('Europe/Paris', new Date('2026-11-30T23:30:00Z'));
assert.deepEqual(ln, { date: '2026-12-01', min: 30 });
assert.deepEqual(S.localNow('Pas/Un_Fuseau', new Date('2026-06-01T10:00:00Z')).date, '2026-06-01');

// Notifications
const date = '2026-11-30'; // lundi
const items = [
  { id: 'r1', kind: 'reminder', title: 'Eau', time: '08:00', repeat: 'daily', active: true },
  { id: 'r2', kind: 'reminder', title: 'Poubelles', time: '08:00', repeat: 'weekly', days: [2], active: true },
  { id: 'r3', kind: 'reminder', title: 'Fait', time: '08:00', repeat: 'daily', active: true, lastDone: date },
  { id: 'r4', kind: 'reminder', title: 'Pause', time: '08:00', repeat: 'daily', active: false },
  { id: 't1', kind: 'task', title: 'Dentiste', due: date, time: '08:05', done: false },
  { id: 'c1', kind: 'course', title: 'Anglais', slots: [{ day: 1, start: '08:20', end: '10:00' }] },
  { id: 'e1', kind: 'exam', title: 'Partiel', date: '2026-12-01', time: '09:00' },
  { id: 'e7', kind: 'exam', title: 'Code', date: '2026-12-07' },
  { id: 'd1', kind: 'deadline', title: 'Impôts', date: '2026-12-07', remindDays: '7', done: false },
  { id: 's1', kind: 'subscription', title: 'Forfait', amount: 9.99, period: 'monthly', anchor: '2026-10-01', active: true },
  { id: 'h1', kind: 'habit', title: 'Lecture', time: '08:00', days: [], log: {} },
  { id: 'h2', kind: 'habit', title: 'Sport', time: '08:00', days: [1], log: { [date]: 1 } },
  { id: 'ro', kind: 'routine', title: 'Matin', time: '08:00', steps: ['a', 'b'], log: { [date]: [0] } },
];
const keys = at => S.computeDue(items, {}, { date, min: S.toMin(at) }).map(n => n.key).sort();
assert.deepEqual(keys('08:00'), ['hab:h1:' + date, 'rem:r1:' + date, 'rout:ro:' + date]);
assert.deepEqual(keys('08:09'), ['course:c1:' + date + ':08:20', 'hab:h1:' + date, 'rem:r1:' + date, 'rout:ro:' + date, 'task:t1:' + date]);
assert.deepEqual(keys('08:14'), ['course:c1:' + date + ':08:20', 'task:t1:' + date]);
assert.deepEqual(keys('07:30'), ['digest:' + date]);
assert.deepEqual(keys('09:00'), ['dl:d1:' + date, 'exam7:e7:' + date, 'sub:s1:' + date]);
assert.deepEqual(keys('18:00'), ['exam1:e1:' + date]);
assert.deepEqual(keys('12:00'), []);
const digest = S.computeDue(items, {}, { date, min: S.toMin('07:30') })[0];
assert.match(digest.body, /1 tâche · 1 cours · Partiel demain|1 tâche · 1 cours · Partiel dans 1 jour/);
// réglages : désactiver les rappels et changer l'heure du résumé
assert.deepEqual(S.computeDue(items, { notif: { reminders: false, habits: false, routines: false } }, { date, min: 480 }).map(n => n.key), []);
assert.deepEqual(S.computeDue(items, { digestTime: '06:45' }, { date, min: 405 }).map(n => n.key), ['digest:' + date]);
// prélèvement la veille
assert.deepEqual(S.computeDue(items, {}, { date: '2026-11-30', min: 540 }).map(n => n.key).filter(k => k.startsWith('sub')), ['sub:s1:2026-11-30']);
// dimanche soir : bilan
assert.deepEqual(S.computeDue([], {}, { date: '2026-12-06', min: 19 * 60 }).map(n => n.key), ['review:2026-12-06']);

// Règles de répétition
const occ = (rule, anchor, from, to) => { const out = []; for (let d = from; d <= to; d = S.addDays(d, 1)) if (S.occursOn(rule, anchor, d)) out.push(d); return out; };
assert.deepEqual(occ({ freq: 'monthly', interval: 1 }, '2026-01-31', '2026-01-01', '2026-04-30'), ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
assert.deepEqual(occ({ freq: 'monthly', interval: 2 }, '2026-01-15', '2026-01-01', '2026-06-30'), ['2026-01-15', '2026-03-15', '2026-05-15']);
// 2e mardi du mois (10 nov. 2026 est un mardi, le 2e du mois)
assert.deepEqual(occ({ freq: 'monthly', by: 'weekday' }, '2026-11-10', '2026-11-01', '2027-01-31'), ['2026-11-10', '2026-12-08', '2027-01-12']);
// 4e vendredi vs dernier vendredi (27 nov. 2026 est les deux)
assert.deepEqual(occ({ freq: 'monthly', by: 'weekday' }, '2026-11-27', '2026-11-01', '2027-02-28'), ['2026-11-27', '2026-12-25', '2027-01-22', '2027-02-26']);
assert.deepEqual(occ({ freq: 'monthly', by: 'last' }, '2026-11-27', '2026-11-01', '2027-02-28'), ['2026-11-27', '2026-12-25', '2027-01-29', '2027-02-26']);
// une semaine sur deux, lundi et jeudi
assert.deepEqual(occ({ freq: 'weekly', interval: 2, days: [1, 4] }, '2026-11-30', '2026-11-30', '2026-12-20'), ['2026-11-30', '2026-12-03', '2026-12-14', '2026-12-17']);
// annuel le 29 février -> 28 février les autres années
assert.deepEqual(occ({ freq: 'yearly' }, '2028-02-29', '2028-01-01', '2030-12-31'), ['2028-02-29', '2029-02-28', '2030-02-28']);
// date de fin et jours ignorés
assert.deepEqual(occ({ freq: 'daily', until: '2026-12-03' }, '2026-12-01', '2026-11-28', '2026-12-10'), ['2026-12-01', '2026-12-02', '2026-12-03']);
assert.equal(S.occursOn({ freq: 'daily' }, '2026-12-01', '2026-12-02', ['2026-12-02']), false);
assert.equal(S.nextRuleDate({ freq: 'weekly' }, '2026-11-30', '2026-12-01'), '2026-12-07');
assert.equal(S.nextRuleDate({ freq: 'daily', until: '2026-12-01' }, '2026-11-30', '2026-12-02'), null);
assert.deepEqual(S.normRule({ recur: 'monthly' }), { freq: 'monthly', interval: 1 });

// Notifications de rendez-vous
const evs = [
  { id: 'v1', kind: 'event', title: 'Dentiste', date: '2026-11-30', start: '14:30', remind: '60' },
  { id: 'v2', kind: 'event', title: 'Foot', date: '2026-11-07', start: '10:00', remind: '1440', rule: { freq: 'weekly' } },
  { id: 'v3', kind: 'event', title: 'Anniv maman', date: '2020-12-01', allDay: true, remind: '1440', rule: { freq: 'yearly' } },
  { id: 'v4', kind: 'event', title: 'Sans rappel', date: '2026-11-30', start: '14:30', remind: '-1' },
];
const ek = (d, at) => S.computeDue(evs, { notif: { digest: false, review: false } }, { date: d, min: S.toMin(at) }).map(n => n.key).sort();
assert.deepEqual(ek('2026-11-30', '13:30'), ['ev:v1:2026-11-30']);
assert.deepEqual(ek('2026-11-30', '18:00'), ['ev:v3:2026-12-01']);
assert.deepEqual(ek('2026-12-04', '10:00'), ['ev:v2:2026-12-05']);
assert.deepEqual(ek('2026-11-30', '14:30'), []);

// Objectifs de la semaine / du mois
const fifa = { id: 'g1', kind: 'goal', title: 'FIFA', period: 'week', steps: ['Adam', 'Rayan', 'Yanis'], log: { 'W2026-11-30': [0] } };
assert.equal(S.goalKey(fifa, '2026-12-03'), 'W2026-11-30');
assert.deepEqual(S.goalProgress(fifa, '2026-12-06'), { done: 1, total: 3, left: ['Rayan', 'Yanis'] });
assert.deepEqual(S.goalProgress(fifa, '2026-12-07'), { done: 0, total: 3, left: ['Adam', 'Rayan', 'Yanis'] }, 'nouvelle semaine = remise à zéro');
const sport = { id: 'g2', kind: 'goal', title: 'Sport', period: 'month', target: 8, log: { 'M2026-12': 8 } };
assert.deepEqual(S.goalProgress(sport, '2026-12-20'), { done: 8, total: 8, left: [] });
assert.equal(S.goalPeriodEnd(sport, '2026-02-10'), '2026-02-28');
const gk = (d, at) => S.computeDue([fifa, sport], { notif: { digest: false, review: false } }, { date: d, min: S.toMin(at) }).map(n => n.key + ' ' + n.body);
assert.deepEqual(gk('2026-12-06', '10:00'), ['goal:g1:2026-12-06 Il te reste : Rayan, Yanis (aujourd\'hui, dernier jour de la semaine)']);
assert.deepEqual(gk('2026-12-05', '10:00'), []);
assert.deepEqual(gk('2027-01-28', '10:00'), ["goal:g2:2027-01-28 Encore 8 fois (d'ici la fin du mois, dans 3 jours)"]);

// Médicaments : regroupés par heure, relance 30 min après, rien hors période ni une fois coché
{
  const meds = [
    { id: 'm1', kind: 'med', title: 'Symbicort', action: 'inhaler', dose: '2 bouffées', times: ['08:00'], start: '2026-12-01' },
    { id: 'm2', kind: 'med', title: 'Pyostacine', times: ['08:00', '13:00', '20:00'], start: '2026-12-01', until: '2026-12-07', log: { '2026-12-02': ['08:00'] } },
  ];
  const at = (date, hm) => S.computeDue(meds, {}, { date, min: S.toMin(hm) }).map(n => n.key + '|' + n.title);
  assert.deepEqual(at('2026-12-01', '08:00'), ['med:2026-12-01:08:00|Médicaments de 08:00']);
  assert.deepEqual(at('2026-12-02', '08:00'), ['med:2026-12-02:08:00|Inhaler : Symbicort']);
  assert.deepEqual(at('2026-12-02', '13:30'), []);
  assert.deepEqual(at('2026-12-08', '13:00'), []);
  assert.deepEqual(at('2026-11-30', '08:00'), []);
}
// Budget : alerte le soir où une catégorie franchit 80 % puis 100 %, virements internes ignorés
{
  const ex = [
    { kind: 'expense', type: 'out', category: 'Restaurants', amount: 70, date: '2026-12-02' },
    { kind: 'expense', type: 'out', category: 'Restaurants', amount: 30, date: '2026-12-03' },
    { kind: 'expense', type: 'out', category: 'Autre', amount: 500, date: '2026-12-03', internal: true },
  ];
  const st = { catBudgets: { Restaurants: 120 } };
  const at = date => S.computeDue(ex, st, { date, min: 19 * 60 }).map(n => n.key + '|' + n.title);
  assert.deepEqual(at('2026-12-02'), []);
  assert.deepEqual(at('2026-12-03'), ['budget:Restaurants:2026-12-03:80|Restaurants : 80 % du plafond']);
  assert.deepEqual(at('2026-12-04'), []);
  assert.deepEqual(S.computeDue(ex, st, { date: '2026-12-03', min: 18 * 60 }), []);
}
console.log('Toutes les vérifications passent.');

// Bilan calories du soir
{
  const prof = { kind: 'healthprofile', id: 'health-profile', sex: 'm', heightCm: 178, birthYear: 2004, activity: 1.2, rate: 0.5 };
  const w = { kind: 'weight', id: 'w1', date: '2026-12-01', kg: 80 };
  const meal = (date, kcal, protein) => ({ kind: 'meal', id: 'm' + date + kcal, date, kcal, protein });
  const t = S.calTargets(prof, 80, 2026);
  assert.equal(t.protein, 128);
  const none = S.calReview([prof, w], '2026-12-02');
  assert.equal(none.level, 'none');
  const over = S.calReview([prof, w, meal('2026-12-02', t.target + 400, 140)], '2026-12-02');
  assert.equal(over.level, 'over'); assert.match(over.verdict, /400 kcal au-dessus/); assert.match(over.tips[0], /400 kcal de moins demain/);
  const lowP = S.calReview([prof, w, meal('2026-12-02', t.target - 50, 60)], '2026-12-02');
  assert.equal(lowP.level, 'ok'); assert.ok(lowP.tips.some(x => /Protéines : 60 \/ 128/.test(x)));
  const keys = S.computeDue([prof, w, meal('2026-12-02', 1000, 50)], { notif: { digest: false, review: false } }, { date: '2026-12-02', min: 21 * 60 }).map(n => n.key);
  assert.deepEqual(keys, ['cal:2026-12-02']);
  assert.deepEqual(S.computeDue([prof, w], { notif: { digest: false, calories: false } }, { date: '2026-12-02', min: 21 * 60 }).map(n => n.key), []);
  console.log('calories ok');
}

// Séance de sport de l'agenda comptée dans les calories (sauf jour sauté ou séance notée à la main)
{
  const prof = { kind: 'healthprofile', sex: 'm', heightCm: 178, birthYear: 2004, activity: 1.2, rate: 0.5 };
  const ev = { kind: 'event', id: 'g', title: 'Grappling', type: 'sport', sport: 'grappling', date: '2026-12-03', start: '20:00', end: '21:30', rule: { freq: 'weekly', interval: 1, days: [1, 4], until: '2027-07-01' }, skip: ['2026-12-24'] };
  const t = S.calTargets(prof, 80, 2026);
  assert.equal(S.calDay([ev], '2026-12-03', t).workouts, 840); // (8 − 1) × 80 kg × 1,5 h
  assert.equal(S.calDay([ev], '2026-12-07', t).workouts, 840);
  assert.equal(S.calDay([ev], '2026-12-08', t).workouts, 0);
  assert.equal(S.calDay([ev], '2026-12-24', t).workouts, 0);
  assert.equal(S.calDay([ev], '2027-07-05', t).workouts, 0);
  assert.equal(S.calDay([ev, { kind: 'workout', date: '2026-12-03', sport: 'grappling', kcal: 500 }], '2026-12-03', t).workouts, 500);
  console.log('sport agenda ok');
}

