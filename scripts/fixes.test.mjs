// Erreurs trouvées à la revue : chacune a son test pour ne pas revenir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localParse } from '../js/domain/phrase.js';
import { merge3 } from '../js/domain/merge.js';
import { allRows, chunks } from '../js/domain/rows.js';
import { withIds } from '../supabase/functions/bank/ids.js';
import { listOf, studentData, studentEvent } from '../supabase/functions/completude-watch/account.js';
import { publicIp, publicUrl } from '../supabase/functions/ical-proxy/host.js';

import { otherGroup } from '../js/domain/groups.js';
import { budgetNow } from '../js/domain/finance.js';
import { isSubmitted } from '../js/domain/evals.js';
import { computeDue } from '../js/domain/schedule.js';

test('Moodle : seuls les devoirs de ton groupe sont gardés', () => {
  assert.equal(otherGroup('Dépôt N°1 Groupe 2 dimanche 17 janvier', 1), true);
  assert.equal(otherGroup('Dépôt N°1 Groupe 1 dimanche 17 janvier', 1), false);
  assert.equal(otherGroup('Rendu TP 5', 1), false);
  assert.equal(otherGroup('Groupe 2', undefined), false);
});

test('Moodle : « rendu » seulement si le devoir est vraiment déposé', () => {
  assert.equal(isSubmitted({ lastattempt: { submission: { status: 'submitted' } } }), true);
  assert.equal(isSubmitted({ lastattempt: { teamsubmission: { status: 'submitted' }, submission: { status: 'new' } } }), true);
  assert.equal(isSubmitted({ lastattempt: { submission: { status: 'draft' } } }), false);
  assert.equal(isSubmitted({}), false);
});
test('Un devoir rendu ne déclenche plus de rappel', () => {
  const item = { id: 'a', kind: 'exam', type: 'rendu', title: 'TP', date: '2026-12-29' }, at = { date: '2026-12-28', min: 18 * 60 };
  assert.equal(computeDue([item], {}, at).filter(n => n.key.startsWith('exam')).length, 1);
  assert.equal(computeDue([{ ...item, handedIn: true }], {}, at).filter(n => n.key.startsWith('exam')).length, 0);
});

test('Budget du quotidien : par mois civil, même avec une paie le 29', () => {
  const expenses = [{ type: 'out', amount: 623, date: '2026-12-29', category: 'Shopping' }, { type: 'out', amount: 20, date: '2027-01-02', category: 'Courses' }];
  const b = budgetNow({ expenses, subs: [], settings: { budgetPlan: { free: 500, payDay: 29 } }, td: '2027-01-02' });
  assert.deepEqual([b.spent, b.left, b.daysLeft, b.daysTotal, b.start], [20, 480, 30, 31, '2026-12-29']);
});

const D = '2026-12-28';

test('Phrases : une quantité, une version ou une fraction n’est pas une date', () => {
  for (const t of ['acheter 1.5 l de lait', 'courir 10.5 km', 'finir le TP 1/2', 'réviser chapitre 3/4', 'acheter 1/2 baguette', 'appeler Paul le 31/02']) assert.equal(localParse(t, D).date, null, t);
  assert.equal(localParse('acheter 1.5 l de lait', D).title, 'Acheter 1.5 l de lait');
});
test('Phrases : les vraies dates restent comprises', () => {
  for (const [t, d] of [['dentiste 12/01', '2027-01-12'], ['dentiste le 12.01', '2027-01-12'], ['rendu 31/12', '2026-12-31'], ['partiel 03.02.2027', '2027-02-03'], ['payer le 1/2', '2027-02-01'], ['TP 1/2 à rendre le 15/01', '2027-01-15'], ['dentiste 12/01.', '2027-01-12']]) assert.equal(localParse(t, D).date, d, t);
});

const tx = (over = {}) => ({ booking_date: D, transaction_amount: { amount: '1.50' }, remittance_information: ['CAFE'], ...over });
test('Banque : deux paiements identiques sans référence restent deux opérations', () => {
  const ids = withIds('acc', [tx(), tx()]).map(x => x.id);
  assert.equal(new Set(ids).size, 2);
  assert.equal(ids[0], withIds('acc', [tx()])[0].id);
  assert.deepEqual(withIds('acc', [tx(), tx()]).map(x => x.id), ids);
});
test('Banque : une référence répétée ne donne qu’une ligne, la définitive', () => {
  const out = withIds('acc', [tx({ entry_reference: 'r1', status: 'PDNG' }), tx({ entry_reference: 'r1', status: 'BOOK' })]);
  assert.equal(out.length, 1);
  assert.equal(out[0].t.status, 'BOOK');
});

const fake = (rows, fail) => () => ({ order: () => ({ range: async (a, b) => fail ? { data: null, error: { message: 'boum' } } : { data: rows.slice(a, b + 1), error: null } }) });
test('Lecture : toutes les lignes, au-delà de 1 000, et jamais une liste incomplète', async () => {
  const rows = Array.from({ length: 2501 }, (_, i) => i);
  assert.equal((await allRows(fake(rows))).length, 2501);
  await assert.rejects(allRows(fake(rows, true)), /boum/);
  assert.deepEqual(chunks([1, 2, 3], 2), [[1, 2], [3]]);
});

test('Complétude : une réponse en erreur ne remplace pas ce qu’on savait', () => {
  const bad = { status: 500, body: { Message: 'erreur' } }, aff = { IdAffectation: 7, Eleve: 'A.', Etat: 'En cours' };
  const prev = { eleve: 'A.', etat: 'En cours', heures: { valide: 4, reglees: 4, avance: 0, attente: 0 }, telephones: [{ numero: '1' }], historique: [{ libelle: 'x' }], taux: 20 };
  assert.equal(listOf(bad), null);
  const data = studentData(aff, { det: bad, syn: bad, dec: bad, hist: bad }, prev, 'now');
  assert.deepEqual([data.heures.reglees, data.taux, data.telephones.length, data.historique.length], [4, 20, 1, 1]);
  assert.equal(studentEvent('s', prev, data), null);
});
test('Complétude : pas de fausse alerte après un premier chargement raté', () => {
  const bad = { status: 500, body: {} }, aff = { IdAffectation: 7, Etat: 'En cours' };
  const first = studentData(aff, { det: bad, syn: bad, dec: bad, hist: bad }, undefined, 'a');
  const ok = { status: 200, body: { HeureReglees: 6 } };
  assert.equal(studentEvent('s', first, studentData(aff, { det: bad, syn: ok, dec: bad, hist: bad }, first, 'b')), null);
});

test('Relais de calendrier : les adresses internes sont refusées', () => {
  for (const u of ['http://127.0.0.1/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://[::ffff:169.254.169.254]/', 'http://[fd00::1]/', 'http://100.64.0.1/', 'http://localhost./', 'http://2130706433/', 'http://metadata.google.internal/', 'file:///etc/passwd']) assert.equal(publicUrl(new URL(u)), false, u);
  for (const u of ['https://calendar.google.com/a.ics', 'http://8.8.8.8/', 'http://[2a00:1450:4007::1]/']) assert.equal(publicUrl(new URL(u)), true, u);
  assert.equal(publicIp('10.0.0.1'), false);
});

test('Synchro : les changements des deux côtés sont gardés', () => {
  const base = { title: 'Courses', entries: [{ t: 'Lait', d: false }], deleted: false };
  const phone = { ...base, entries: [{ t: 'Lait', d: true }] };
  const siri = { ...base, entries: [{ t: 'Lait', d: false }, { t: 'Siwak', d: false }] };
  assert.deepEqual(merge3(base, phone, siri).entries, [{ t: 'Lait', d: true }, { t: 'Siwak', d: false }]);
});
test('Synchro : ajouts, retraits et vrais conflits', () => {
  assert.deepEqual(merge3({ log: { a: 1 } }, { log: {} }, { log: { a: 1, b: 1 } }), { log: { b: 1 } });
  assert.deepEqual(merge3({ h: ['x'] }, { h: ['x', 'y'] }, { h: ['z'] }), { h: ['z', 'y'] });
  assert.equal(merge3({ n: 1 }, { n: 2 }, { n: 3 }).n, 2);
  assert.equal(merge3({ deleted: false, t: 'a' }, { deleted: false, t: 'b' }, { deleted: true, t: 'a' }).deleted, true);
});
