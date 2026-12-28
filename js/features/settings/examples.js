// Données d'exemple (marquées example: true, supprimables en un geste).
import { COLORS } from '../../domain/format.js';
import { addDays, dow } from '../../domain/schedule.js';
import { today, uid } from '../../data/local.js';
import * as S from '../../data/store.js';

export async function loadExamples() {
  const td = today(), d = dow(td);
  const c1 = uid(), c2 = uid(), c3 = uid();
  const log = (n, skip = []) => Object.fromEntries(Array.from({ length: n }, (_, i) => addDays(td, -i - 1)).filter((_, i) => !skip.includes(i)).map(x => [x, 1]));
  const E = { example: true };
  const items = [
    { ...E, id: c1, kind: 'course', title: 'Anglais B2', teacher: 'Mme Laurent', place: 'Salle 204', color: COLORS[0], coef: 2, slots: [{ day: d, start: '18:00', end: '19:30' }, { day: (d + 3) % 7, start: '18:00', end: '19:30' }], notes: 'Apporter le cahier de vocabulaire.' },
    { ...E, id: c2, kind: 'course', title: 'Python pour débutants', teacher: 'OpenClassrooms', place: 'En ligne', color: COLORS[1], coef: 1, slots: [{ day: (d + 1) % 7, start: '10:00', end: '12:00' }] },
    { ...E, id: c3, kind: 'course', title: 'Code de la route', teacher: 'Auto-école', place: 'En ligne', color: COLORS[2], coef: 1, slots: [{ day: (d + 2) % 7, start: '14:00', end: '15:00' }] },
    { ...E, kind: 'task', title: 'Renvoyer le dossier à la CAF', due: addDays(td, -1), priority: 'haute', category: 'Administratif', done: false },
    { ...E, kind: 'task', title: 'Faire les courses de la semaine', due: td, time: '17:30', priority: 'normale', category: 'Maison', done: false },
    { ...E, kind: 'task', title: 'Appeler le dentiste pour un rendez-vous', due: td, priority: 'normale', category: 'Santé', done: false },
    { ...E, kind: 'task', title: 'Exercices du chapitre 3', due: addDays(td, 2), priority: 'normale', category: 'Études', courseId: c1, done: false },
    { ...E, kind: 'task', title: 'Terminer le module « boucles »', due: addDays(td, 4), priority: 'basse', category: 'Études', courseId: c2, done: false },
    { ...E, kind: 'task', title: 'Payer le loyer', due: addDays(td, 5), anchor: addDays(td, 5), priority: 'haute', category: 'Finances', rule: { freq: 'monthly', interval: 1, by: 'date' }, done: false },
    { ...E, kind: 'task', title: 'Faire le ménage', due: addDays(td, (6 - d + 7) % 7), anchor: addDays(td, (6 - d + 7) % 7), priority: 'normale', category: 'Maison', rule: { freq: 'weekly', interval: 1, days: [6] }, done: false },
    { ...E, kind: 'task', title: 'Changer la brosse à dents', due: addDays(td, 20), anchor: addDays(td, 20), priority: 'basse', category: 'Santé', rule: { freq: 'monthly', interval: 3, by: 'date' }, done: false },
    { ...E, kind: 'event', type: 'sante', title: 'Dentiste', date: addDays(td, 2), start: '14:30', end: '15:00', place: 'Cabinet Dr Martin', remind: '60' },
    { ...E, kind: 'event', type: 'perso', title: 'Foot avec les potes', date: addDays(td, (6 - d + 7) % 7), start: '10:00', end: '12:00', place: 'City stade', remind: '1440', rule: { freq: 'weekly', interval: 1, days: [6] } },
    { ...E, kind: 'event', type: 'rdv', title: 'Coiffeur', date: addDays(td, 9), start: '17:00', remind: '120', rule: { freq: 'monthly', interval: 1, by: 'date' } },
    { ...E, kind: 'event', type: 'perso', title: 'Anniversaire de maman', date: addDays(td, 16), allDay: true, remind: '1440', rule: { freq: 'yearly', interval: 1 } },
    { ...E, kind: 'event', type: 'travail', title: 'Entretien stage', date: addDays(td, 6), start: '09:30', end: '10:30', place: 'En visio', remind: '30' },
    { ...E, kind: 'task', title: 'Trier les photos du téléphone', due: null, priority: 'basse', category: 'Perso', done: false },
    { ...E, kind: 'reminder', title: 'Boire un grand verre d’eau', time: '08:00', repeat: 'daily', days: [], active: true },
    { ...E, kind: 'reminder', title: 'Réviser 30 minutes', time: '20:30', repeat: 'weekdays', days: [], active: true },
    { ...E, kind: 'reminder', title: 'Sortir les poubelles', time: '19:00', repeat: 'weekly', days: [2, 5], active: true },
    { ...E, kind: 'grade', courseId: c1, title: 'Compréhension orale', value: 14.5, outOf: 20, coef: 1, date: addDays(td, -12) },
    { ...E, kind: 'grade', courseId: c1, title: 'Expression écrite', value: 12, outOf: 20, coef: 2, date: addDays(td, -5) },
    { ...E, kind: 'grade', courseId: c2, title: 'Quiz variables', value: 8, outOf: 10, coef: 1, date: addDays(td, -8) },
    { ...E, kind: 'grade', courseId: c3, title: 'Série blanche n°4', value: 33, outOf: 40, coef: 1, date: addDays(td, -2) },
    { ...E, kind: 'exam', courseId: c1, title: 'Partiel de grammaire', date: addDays(td, 9), time: '09:00', place: 'Amphi B', notes: 'Unités 4 à 7, verbes irréguliers' },
    { ...E, kind: 'exam', courseId: c3, title: 'Examen du code', date: addDays(td, 20), time: '10:30', place: 'Centre La Poste' },
    { ...E, kind: 'card', courseId: c1, front: 'Prétérit de « to bring »', back: 'brought', box: 1 },
    { ...E, kind: 'card', courseId: c1, front: '« Je n’ai pas l’habitude de… »', back: 'I’m not used to + V-ing', box: 2, due: td },
    { ...E, kind: 'card', courseId: c2, front: 'Que renvoie len([1, 2, 3]) ?', back: '3', box: 1 },
    { ...E, kind: 'card', courseId: c3, front: 'Distance de sécurité sur autoroute à 130 km/h ?', back: 'Au moins 2 secondes, soit environ 72 m (2 traits blancs).', box: 1 },
    { ...E, kind: 'note', courseId: c2, title: 'Boucles for et while', body: 'for i in range(5): répète 5 fois (i de 0 à 4).\nwhile condition: répète tant que la condition est vraie.\nbreak sort de la boucle, continue passe au tour suivant.' },
    { ...E, kind: 'focus', courseId: c1, minutes: 25, date: addDays(td, -1) },
    { ...E, kind: 'focus', courseId: c2, minutes: 45, date: td },
    { ...E, kind: 'habit', title: '20 minutes de lecture', days: [], time: '21:30', color: COLORS[4], log: log(6, [3]) },
    { ...E, kind: 'habit', title: 'Sport', days: [1, 3, 5], color: COLORS[1], log: Object.fromEntries(Array.from({ length: 21 }, (_, i) => addDays(td, -i - 1)).filter(x => [1, 3, 5].includes(dow(x))).filter((_, i) => i !== 4).map(x => [x, 1])) },
    { ...E, kind: 'habit', title: 'Pas d’écran après 23 h', days: [], color: COLORS[5], log: log(3) },
    { ...E, kind: 'routine', title: 'Routine du matin', time: '07:15', steps: ['Boire un verre d’eau', 'Faire le lit', '10 minutes d’étirements', 'Regarder mes tâches du jour'], log: { [td]: [0] } },
    { ...E, kind: 'routine', title: 'Routine du soir', time: '22:00', steps: ['Préparer mes affaires pour demain', 'Ranger le bureau', 'Lire 20 minutes'], log: {} },
    { ...E, kind: 'deadline', title: 'Déclaration de revenus', date: addDays(td, 25), org: 'impots.gouv.fr', remindDays: '14', recur: 'yearly', notes: 'Avis d’imposition N-1, attestations employeur', done: false },
    { ...E, kind: 'deadline', title: 'Déclaration trimestrielle CAF', date: addDays(td, 4), org: 'CAF', remindDays: '7', recur: '', done: false },
    { ...E, kind: 'deadline', title: 'Carte d’identité expire', date: addDays(td, 150), org: 'Mairie', remindDays: '60', notes: 'Prendre rendez-vous en ligne, délais longs', done: false },
    { ...E, kind: 'subscription', title: 'Forfait mobile', amount: 9.99, period: 'monthly', anchor: addDays(td, 1), category: 'Téléphone et internet', active: true },
    { ...E, kind: 'subscription', title: 'Spotify', amount: 11.12, period: 'monthly', anchor: addDays(td, 12), category: 'Streaming', active: true },
    { ...E, kind: 'subscription', title: 'Salle de sport', amount: 29.9, period: 'monthly', anchor: addDays(td, 18), category: 'Sport', active: true },
    { ...E, kind: 'subscription', title: 'Assurance habitation', amount: 96, period: 'yearly', anchor: addDays(td, 70), category: 'Assurance', active: true },
    { ...E, kind: 'expense', type: 'in', title: 'Salaire', amount: 1450, category: 'Salaire', date: addDays(td, -20) },
    { ...E, kind: 'expense', type: 'out', title: 'Courses', amount: 62.4, category: 'Courses', date: addDays(td, -3) },
    { ...E, kind: 'expense', type: 'out', title: 'Pass Navigo', amount: 88.8, category: 'Transport', date: addDays(td, -15) },
    { ...E, kind: 'expense', type: 'out', title: 'Cinéma', amount: 12.5, category: 'Loisirs', date: addDays(td, -6) },
    { ...E, kind: 'expense', type: 'out', title: 'Livres d’anglais', amount: 24, category: 'Études', date: addDays(td, -9) },
    { ...E, kind: 'list', title: 'Courses', entries: [{ t: 'Lait', d: false }, { t: 'Pâtes', d: false }, { t: 'Fruits', d: true }, { t: 'Lessive', d: false }] },
    { ...E, kind: 'list', title: 'Livres à lire', entries: [{ t: 'Atomic Habits', d: false }, { t: 'Le Petit Prince en anglais', d: false }] },
  ].filter(i => i.kind !== 'expense' || i.date.slice(0, 7) === td.slice(0, 7) || true);
  await S.saveMany(items);
}
