// Vérifications rapides : `node scripts/check.mjs`
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import * as S from '../js/domain/schedule.js';

const a = readFileSync(new URL('../js/domain/schedule.js', import.meta.url), 'utf8');
const b = readFileSync(new URL('../supabase/functions/send-notifications/schedule.js', import.meta.url), 'utf8');
assert.equal(a, b, 'supabase/functions/send-notifications/schedule.js doit être une copie exacte de js/domain/schedule.js');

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


// Mise en ligne : dist/app.js à jour, fichiers gardés hors connexion présents, même version partout.
{
  const { existsSync } = await import('node:fs'), { print, root } = await import('./sources.mjs');
  const sw = readFileSync(root + 'sw.js', 'utf8'), html = readFileSync(root + 'index.html', 'utf8');
  assert.ok(readFileSync(root + 'dist/app.js', 'utf8').slice(0, 200).includes(print()), 'dist/app.js ne correspond plus à js/ : npm run release');
  const shell = [...sw.slice(0, sw.indexOf('];')).matchAll(/'\.\/([^']+)'/g)].map(m => m[1]);
  shell.forEach(f => assert.ok(existsSync(root + f), `sw.js : ${f} n'existe pas`));
  [...html.matchAll(/(?:src|href)="((?:css|dist|vendor)\/[^"]+)"/g)].forEach(([, f]) => assert.ok(shell.includes(f), `sw.js : ${f} manque, l'appli ne s'ouvrirait plus hors connexion`));
  assert.equal(sw.match(/'qg-v([\d.]+)'/)[1], html.match(/QG_VERSION = '([\d.]+)'/)[1], 'même numéro de version dans sw.js et index.html');
  console.log('mise en ligne ok');
}

// Budget (finance.js)
{
  const F = await import('../js/domain/finance.js');
  const sal = (d, a = 1480) => ({ id: 's' + d, type: 'in', amount: a, title: 'EMPLOYEUR SA', date: d, source: 'bank', category: 'Salaire' });
  const out = (id, d, a, category = 'Restaurants', x = {}) => ({ id, type: 'out', amount: a, title: 'SHOP ' + id, date: d, category, source: 'bank', ...x });
  const expenses = [sal('2026-09-28'), sal('2026-10-28'), sal('2026-11-26', 1500),
    out('a', '2026-11-27', 40), out('b', '2026-12-10', 60), out('c', '2026-12-16', 12), out('v', '2026-12-01', 899, 'Voyages'),
    out('ab', '2026-12-13', 2.99, 'Abonnements'), out('i', '2026-12-02', 100, 'Autre', { internal: true }), out('p', '2026-12-05', 430, 'Transport', { apart: true })];
  const subs = [{ id: 'gym', title: 'Salle', amount: 17.45, period: 'monthly', anchor: '2026-11-27', active: true, lastPaid: '2026-11-27' },
    { id: 'dis', title: 'Disney', amount: 5.99, period: 'monthly', anchor: '2026-11-23', active: true },
    { id: 'old', title: 'Pause', amount: 9, period: 'monthly', anchor: '2026-11-20', active: false }];
  const settings = { budgetPlan: { free: 450 } }, td = '2026-12-16';

  const s = F.detectSalary(expenses, td);
  assert.equal(s.amount, 1480); assert.equal(s.day, 28); assert.equal(s.last, '2026-11-26');
  const c = F.payCycle(expenses, settings, td);
  assert.equal(c.start, '2026-11-26'); assert.equal(c.next, '2026-12-28');
  assert.equal(F.payCycle(expenses, { budgetPlan: { payDay: 27 } }, td).next, '2026-12-27');

  const b = F.budgetNow({ expenses, subs, settings, td, balance: 500 });
  assert.equal(b.spent, 72);             // 60 + 12, depuis le 1er du mois : ni voyage, ni abonnement, ni virement interne, ni dépense « à part »
  assert.equal(b.spentToday, 12);
  assert.equal(b.daysLeft, 16);          // du 16 au 31 inclus
  assert.equal(b.left, 378);
  assert.equal(Math.round(b.today * 100), Math.round((450 - 60) / 16 * 100));
  assert.deepEqual(b.upcoming.map(x => [x.sub.id, x.date]), [['dis', '2026-12-23'], ['gym', '2026-12-27']]);
  assert.equal(Math.round(b.reserved * 100), 2344);
  assert.equal(Math.round(b.afterDebits * 100), 47656);
  assert.equal(b.week.length, 7); assert.equal(b.week[6].v, 12);
  assert.equal(F.noSpendStreak(expenses, td).cur, 5); // du 11 au 15

  // abonnement déjà prélevé : pas compté deux fois
  assert.equal(F.upcomingDebits([{ ...subs[0], lastPaid: '2026-12-27' }], td, '2026-12-28').length, 0);
  // hausse de prix
  const pc = F.priceChanges([{ id: 'ap', title: 'Apple', match: 'apple', amount: 2.99, active: true, anchor: '2026-11-13' }], [out('x', '2026-12-13', 8.99, 'Abonnements', { title: 'APPLE.COM/BILL' })], td);
  assert.equal(pc.length, 0); // 8,99 est trop loin de 2,99 pour être le même prélèvement
  const pc2 = F.priceChanges([{ id: 'nf', title: 'Netflix', amount: 13.49, active: true, anchor: '2026-11-13' }], [out('x', '2026-12-13', 14.99, 'Abonnements', { title: 'NETFLIX.COM' })], td);
  assert.equal(pc2[0].now, 14.99);

  const f = F.purchaseFacts(56, b, { hourly: 10, goalMonthly: 300 });
  assert.equal(Math.round(f.days * 10), Math.round(56 / b.today * 10)); assert.equal(f.hours, 5.6); assert.equal(f.goalDays, 6); assert.equal(f.overBudget, false);
  assert.equal(F.purchaseFacts(400, b).overBudget, true);

  assert.deepEqual(F.toSort([...expenses, out('z', '2026-12-14', 9, 'Autre'), out('y', '2026-12-14', 9, 'Autre', { catOk: true })], td).map(e => e.id), ['z']);
  const rv = F.monthReview(expenses, '2026-12');
  assert.equal(Math.round(rv.out * 100), Math.round((60 + 12 + 899 + 2.99 + 430) * 100));
  assert.equal(rv.top[0].e.id, 'v');
  assert.equal(F.wishState({ status: 'wait', until: 10 }, 5), 'wait'); assert.equal(F.wishState({ status: 'wait', until: 10 }, 11), 'ready');
  assert.equal(F.savedByDropping([{ status: 'dropped', amount: 56, decidedOn: '2026-12-01' }, { status: 'bought', amount: 70 }]), 56);
  assert.equal(F.suggestFree([out('m1', '2026-11-05', 120), out('m2', '2026-10-05', 180), out('m3', '2026-09-05', 150), out('big', '2026-10-06', 900), out('au', '2026-10-07', 200, 'Autre')], td), 200);
  assert.equal(Math.round(F.unsortedMonthly([out('au', '2026-10-07', 210, 'Autre')], td)), 70);

  // Phrases dictées (bouton + et Siri)
  const read = f => readFileSync(new URL(f, import.meta.url), 'utf8');
  for (const fn of ['send-notifications', 'siri', 'bank', 'completude-watch']) assert.equal(read('../js/domain/rows.js'), read(`../supabase/functions/${fn}/rows.js`), `supabase/functions/${fn}/rows.js doit être une copie exacte de js/domain/rows.js`);
  for (const f of ['phrase.js', 'schedule.js']) assert.equal(read('../js/domain/' + f), read('../supabase/functions/siri/' + f), `supabase/functions/siri/${f} doit être une copie exacte de js/domain/${f}`);
  for (const f of ['summary.js', 'evals.js', 'finance.js', 'schedule.js', 'wird.js', 'coran.js', 'format.js', 'ramadan.js']) assert.equal(read('../js/domain/' + f), read('../supabase/functions/widget/' + f), `supabase/functions/widget/${f} doit être une copie exacte de js/domain/${f}`);
  assert.equal(read('../supabase/functions/assistant/gemini.ts'), read('../supabase/functions/food/gemini.ts'), 'supabase/functions/food/gemini.ts doit être une copie exacte de assistant/gemini.ts');
  const P = await import('../js/domain/phrase.js'), B = await import('../supabase/functions/siri/build.js'), sat = '2026-12-26';
  for (const [t, amount, title, day, more] of [['Kebab 8,50 €', 8.5, 'Kebab', '12-26'], ['kebab 8 € 50', 8.5, 'Kebab', '12-26'], ['un kebab à huit euros', 8, 'Kebab', '12-26'], ['2 kebabs 15 euros', 15, '2 kebabs', '12-26'],
    ["J'ai payé 40 riyals un taxi en espèces", 10, 'Taxi', '12-26', { sar: 40, cash: true }], ['taxi 25 rials hier soir', 6.25, 'Taxi', '12-25'], ['Zara 35 € avant-hier', 35, 'Zara', '12-24'], ['restaurant jeudi 20 €', 20, 'Restaurant', '12-24'], ['restaurant samedi dernier 20 €', 20, 'Restaurant', '12-19'], ['dentiste le 12/11 50 €', 50, 'Dentiste', '11-12'], ["20 € d'essence", 20, 'Essence', '12-26'], ['Courses Lidl 1 250,30 €', 1250.3, 'Courses Lidl', '12-26'], ['10 €', 10, 'Dépense', '12-26']]) {
    const r = P.readExpense(t, sat);
    assert.deepEqual([r.amount, r.title, r.date], [amount, title, '2026-' + day], t);
    Object.entries(more || {}).forEach(([k, v]) => assert.equal(r[k], v, t));
  }
  assert.equal(P.readExpense('kebab', sat), null); assert.equal(P.readExpense('0 €', sat), null);
  const low = x => x.toLowerCase();
  assert.equal(P.expenseCategory('Robuste', [], low), 'Autre'); assert.equal(P.expenseCategory('Momo', [{ title: 'chez momo', category: 'Loisirs', date: '2026-12-01' }], low), 'Loisirs');
  const LL = [{ id: 'mec', title: 'Omra – La Mecque' }, { id: 'med', title: 'Omra – Médine' }, { id: 'ach', title: 'À acheter', inTasks: true }];
  for (const [t, want] of [['ajoute du lait à ma liste', { id: 'ach', t: 'Lait' }], ['mets siwak dans la liste Omra La Mecque', { id: 'mec', t: 'Siwak' }], ['ajoute miel dans Médine', { id: 'med', t: 'Miel' }], ['ajoute lait dans la liste Lidl', { missing: 'Lidl' }], ['rajoute dentiste à midi', null], ['ajoute un rendez-vous dentiste demain à 14h', null], ['acheter du lait', null]]) assert.deepEqual(P.readList(t, LL), want, t);

  // Siri : élément créé et phrase lue
  const ctx = { td: sat, min: 23 * 60, kg: 73 }, bd = (r, t, c) => B.build(r, t, { ...ctx, ...c });
  let o = bd({ type: 'event', title: 'Dentiste', date: '2027-01-07' }, 'dentiste jeudi à 14h');
  assert.deepEqual([o.row.data.date, o.row.data.start, o.row.data.end, o.say], ['2026-12-31', '14:00', '15:00', 'Rendez-vous noté : Dentiste, jeudi 31 décembre à 14 h.']);
  o = bd({ type: 'task', title: 'Acheter du pain', priority: 'normale' }, 'acheter du pain demain'); assert.equal(o.say, 'Tâche notée : Acheter du pain, demain.'); assert.equal(o.row.data.due, '2026-12-27');
  o = bd({ type: 'reminder', title: 'Boire', repeat: 'daily', time: '10:00' }, 'rappelle-moi de boire tous les jours à 10 heures'); assert.equal(o.say, 'Rappel noté : Boire, tous les jours à 10 h.'); assert.equal(o.row.data.active, true);
  o = bd({ type: 'meal', title: '2 œufs', items: [{ name: 'Œufs', kcal: 150, protein: 12, carbs: 1, fat: 11, fiber: 0, grams: 110 }] }, 'hier soir j’ai mangé 2 œufs'); assert.deepEqual([o.row.data.date, o.row.data.mealType, o.row.data.kcal], ['2026-12-25', 'diner', 150]);
  assert.equal(bd({ type: 'meal', items: [] }, 'j’ai mangé').row, undefined); assert.equal(bd({ type: 'expense' }, 'kebab 8 €').row, undefined);
  o = bd({ type: 'workout', sport: 'foot', minutes: 90 }, 'foot 1h30'); assert.deepEqual([o.row.data.kcal, o.row.data.date], [S.sportKcal({ sport: 'foot', minutes: 90 }, 73), sat]); assert.match(o.say, /Foot, 1 h 30, environ/);
  o = bd({ type: 'weight', kg: 72.5 }, '72,5 kg', { weight: { id: 'w1', data: { kg: 74, date: sat, source: 'apple' } } }); assert.deepEqual([o.row.id, o.row.data.kg, o.say], ['w1', 72.5, 'Pesée notée : 72,5 kilos.']);
  assert.deepEqual(B.localGuess('72,5 kilos', sat, '10:00').kg, 72.5); assert.equal(B.localGuess('dentiste jeudi 14h', sat, '10:00').type, 'event'); for (const h of ['14h', '14 h', '14 heures', '14:00']) assert.equal(P.localParse('dentiste jeudi à ' + h, sat, '10:00').time, '14:00', h);
  assert.equal(P.localParse('dentiste à 9 heures 30', sat, '08:00').time, '09:30');
  assert.equal(B.localGuess('acheter du lait', sat, '10:00').type, 'task'); assert.equal(B.localGuess('j’ai mangé un kebab', sat, '10:00').type, 'meal');

  // Dictée puis reçue de la banque : une seule des deux compte
  const said = (id, date, amount, x) => ({ id, type: 'out', date, amount, said: true, title: id, ...x }), bk = (id, date, amount, x) => ({ id, type: 'out', date, amount, source: 'bank', ...x });
  const tw = xs => F.saidTwins(xs).map(p => p.map(e => e.id).join('>'));
  assert.deepEqual(tw([said('s', '2026-12-20', 8.5), bk('b', '2026-12-22', 8.5)]), ['s>b']);
  assert.deepEqual(tw([said('s', '2026-12-20', 8.5, { cash: true }), bk('b', '2026-12-22', 8.5)]), []);
  assert.deepEqual(tw([said('s', '2026-12-20', 8.5), bk('b', '2026-12-22', 8.6), bk('c', '2026-12-28', 8.5), bk('i', '2026-12-20', 8.5, { internal: true })]), []);
  assert.deepEqual(tw([said('s', '2026-12-20', 10, { sar: true }), bk('b', '2026-12-21', 9.2)]), ['s>b']);
  assert.deepEqual(tw([said('s', '2026-12-20', 8.5), said('t', '2026-12-20', 8.5), bk('b', '2026-12-20', 8.5)]), ['s>b']);
  assert.deepEqual(tw([said('s', '2026-12-20', 8.5), bk('b', '2026-12-20', 8.5, { said: 'Kebab' })]), []);
  console.log('budget ok');
}
