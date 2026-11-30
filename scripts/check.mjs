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

console.log('Toutes les vérifications passent.');
