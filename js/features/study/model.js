// Données des études, sans rendu : cours, moyennes, évaluations (DE, examens, rendus), chapitres,
// créneaux de révision et préparation. Utilisé par les écrans Études, Aujourd'hui et les notifications.
import { COURSE_COLOR, EVAL_COLOR, isEvaluation } from '../../domain/format.js';
import { addDays, diffDays, dow, eventOccursOn, slotsOn } from '../../domain/schedule.js';
import { courseOfEvent, sessionsByKey } from '../../data/courses-sync.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';

export const courses = () => S.all('course').sort((a, b) => a.title.localeCompare(b.title, 'fr'));

/* ---------- semestres et moyennes ---------- */
/** Semestre universitaire d'une date : S1 = septembre → janvier, S2 = février → août. Ex. « S1 2026-2027 ». */
export function semesterOf(d) {
  if (!d) return null;
  const y = +d.slice(0, 4), m = +d.slice(5, 7);
  const start = m >= 9 ? y : y - 1;
  return { key: `${start}-${m >= 9 || m === 1 ? 1 : 2}`, label: `S${m >= 9 || m === 1 ? 1 : 2} ${start}-${start + 1}` };
}
export const grades = (sem = null, until = null) => S.all('grade').filter(g => g.value != null
  && (!sem || sem === 'all' || semesterOf(g.date)?.key === sem) && (!until || !g.date || g.date <= until));
export function courseAvg(cid, sem = null, until = null) {
  let w = 0, s = 0;
  grades(sem, until).filter(x => x.courseId === cid).forEach(x => { const c = x.coef ?? 1; s += (x.value / (x.outOf || 20)) * 20 * c; w += c; });
  return w ? s / w : null;
}
export function overallAvg(sem = null, until = null) {
  let w = 0, s = 0;
  courses().forEach(c => { const a = courseAvg(c.id, sem, until); if (a != null) { const k = c.coef ?? 1; s += a * k; w += k; } });
  return w ? s / w : null;
}
/** Moyenne d'un groupe de cours (une UE), pondérée par les coefficients. */
export function groupAvg(list, sem = null) {
  let w = 0, s = 0;
  list.forEach(c => { const a = courseAvg(c.id, sem); if (a != null) { const k = c.coef ?? 1; s += a * k; w += k; } });
  return w ? s / w : null;
}
/** Évolution de la moyenne générale : un point par date de note. */
export function avgHistory(sem) {
  const dates = [...new Set(grades(sem).map(g => g.date).filter(Boolean))].sort();
  return dates.map(d => ({ d, v: overallAvg(sem, d) })).filter(p => p.v != null);
}
export const avgClass = a => a == null ? '' : a >= 14 ? 'good' : a >= 10 ? 'mid' : 'low';
/** Note à viser à l'examen pour avoir 10 dans le cours, si l'examen compte pour `examWeight` % de la note. */
export function neededGrade(c, sem = null) {
  const w = (+c.examWeight || 0) / 100;
  if (!w) return null;
  const a = courseAvg(c.id, sem);
  if (w >= 1) return 10;
  return a == null ? 10 : (10 - a * (1 - w)) / w;
}

/* ---------- évaluations ---------- */
export const TYPE_LABEL = { examen: 'Examen', de: 'DE', rendu: 'Rendu', oral: 'Oral', quiz: 'Quiz' };
export const SRC_LABEL = { myefrei: 'MyEfrei', moodle: 'Moodle', ecole: 'Calendrier école', manuel: 'Ajout manuel' };
export const typeOf = e => e.type || (e.big ? 'examen' : 'de');
/** Clés sous lesquelles les créneaux d'une évaluation sont rangés (id, et ancienne clé « événement@date »). */
export const keysOf = x => [x.key, x.id, x.ev ? `${x.ev}@${x.date}` : null].filter(Boolean);
const fromExam = e => ({ ...e, key: e.id, src: e.source || 'manuel', type: typeOf(e) });

/** Toutes les évaluations : DE et examens enregistrés, rendus Moodle, et examens repérés dans le calendrier
 *  de l'école (60 jours). Ces derniers deviennent des évaluations enregistrées dès qu'on les ouvre. */
export function evaluations({ from = null, to = null } = {}) {
  const td = today(), out = S.all('exam').map(fromExam);
  const taken = new Set(S.all('exam').filter(e => e.ev).map(e => `${e.ev}@${e.date}`));
  for (let i = 0; i <= 60; i++) {
    const d = addDays(td, i);
    S.all('event').filter(e => isEvaluation(e) && eventOccursOn(e, d)).forEach(e => {
      const k = `${e.id}@${d}`;
      if (taken.has(k) || out.some(x => x.date === d && x.title === e.title)) return;
      const c = courseOfEvent(e);
      out.push({ key: k, id: null, ev: e.id, title: e.title, date: d, time: e.allDay ? null : e.start || null, place: e.place || null, courseId: c?.id || null, big: true, type: 'examen', src: 'ecole' });
    });
  }
  return out.filter(x => x.date && (!from || x.date >= from) && (!to || x.date <= to)).sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99')));
}
export const upcoming = () => evaluations({ from: today() });
export const findEval = key => evaluations().find(x => x.key === key || x.id === key) || null;

/** Chapitres d'une évaluation : sections Moodle du cours + chapitres ajoutés à la main, moins ceux exclus. */
export function chaptersOf(x) {
  const c = x.courseId ? S.get(x.courseId) : null;
  const all = [...(c?.mdlSections || []), ...(x.chapList || [])];
  const hide = new Set(x.hide || []);
  return all.filter(s => !hide.has(s.id)).map(s => ({ ...s, st: (x.chap || {})[s.id] || 'no' }));
}
/** Créneaux de révision (tâches) d'une évaluation, dans l'ordre. */
export function slotsFor(x) {
  const keys = new Set(keysOf(x));
  return S.all('task').filter(t => t.examKey && keys.has(t.examKey)).sort((a, b) => ((a.due || '') + (a.time || '')).localeCompare((b.due || '') + (b.time || '')));
}
export const plannedFor = x => slotsFor(x).length > 0;
/** Préparation (0 à 1) : moyenne entre créneaux faits et chapitres compris, quand on en a. */
export function prepOf(x) {
  const sl = slotsFor(x), ch = chaptersOf(x), parts = [];
  if (sl.length) parts.push(sl.filter(t => t.done).length / sl.length);
  if (ch.length) parts.push(ch.filter(c => c.st === 'ok').length / ch.length);
  return parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null;
}

/* ---------- créneaux libres ---------- */
export const toM = t => t ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : null;
export const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
/** Créneaux occupés d'une journée (cours, rendez-vous, tâches avec heure), en minutes. */
export function busyOn(d, extra = []) {
  const b = [];
  slotsOn(S.all('course'), d).forEach(({ s }) => b.push([toM(s.start), toM(s.end) || toM(s.start) + 60]));
  S.all('event').filter(e => !e.allDay && e.start && eventOccursOn(e, d)).forEach(e => b.push([toM(e.start), toM(e.end) || toM(e.start) + 60]));
  [...S.all('task'), ...extra].filter(t => t.due === d && t.time && !t.done).forEach(t => b.push([toM(t.time), toM(t.time) + (+t.est || (t.long ? 150 : 60))]));
  return b;
}
const free = (busy, st, len = 60) => busy.every(([a, b]) => st + len + 15 <= a || st >= b + 15);
/** Une heure libre ce jour-là : le soir après les cours, le matin les jours sans cours. */
export function freeSlot(d, extra) {
  const busy = busyOn(d, extra), hasClass = slotsOn(S.all('course'), d).length || S.all('event').some(e => e.sub && eventOccursOn(e, d));
  const order = (hasClass ? [18, 19, 20, 17, 21, 13, 12] : [10, 11, 14, 15, 16, 17, 18, 9, 19, 20]).map(h => h * 60);
  const nowM = d === today() ? new Date().getHours() * 60 + new Date().getMinutes() + 30 : 0;
  const m = order.find(x => x >= nowM && free(busy, x));
  return m == null ? null : hhmm(m);
}

/** Séances (tâches) à créer : départ une semaine avant (2 semaines pour un gros examen), J-7, J-4, J-2, J-1 ;
 *  une séance longue le week-end avant l'examen ; dès aujourd'hui si l'examen est proche. Au plus 2 révisions
 *  par jour, dans une heure libre. Les chapitres pas encore compris sont répartis sur les séances normales. */
export function planRevisions(x, already = []) {
  const td = today(), n = diffDays(td, x.date);
  let offs = (x.big ? [14, 10, 7, 4, 2, 1] : [7, 4, 2, 1]).filter(o => o <= n && o >= 1);
  const start = x.big ? 14 : 7;
  if (n >= 2 && n < start && !offs.includes(n)) offs.unshift(n);
  let wOff = null;
  for (let o = 2; o <= Math.min(7, n); o++) { const w = dow(addDays(x.date, -o)); if (w === 0 || w === 6) { wOff = o; break; } }
  if (wOff) offs = [...offs.filter(o => Math.abs(o - wOff) > 1 || o === 1 && wOff !== 1), wOff].filter((o, k, a) => a.indexOf(o) === k);
  offs.sort((a, b) => b - a);
  const out = [];
  offs.forEach((o, i) => {
    let d = addDays(x.date, -o);
    const pending = [...already, ...out];
    const load = dd => [...S.all('task'), ...pending].filter(t => t.due === dd && t.examKey && !t.done).length;
    while (d >= td && (load(d) >= 2 || !freeSlot(d, pending))) d = addDays(d, -1);
    if (d < td || out.some(p => p.due === d)) return;
    const last = i === offs.length - 1, long = o === wOff;
    out.push({ kind: 'task', title: `Réviser : ${x.title}${long ? ' (séance longue : tout le cours + annales)' : last ? ' (dernière relecture)' : ''}`, due: d, time: freeSlot(d, pending), priority: last || long ? 'haute' : 'normale', category: 'Études', courseId: x.courseId || null, examKey: x.key, long, last, done: false });
  });
  // Chapitres à travailler, répartis dans l'ordre sur les séances normales.
  const todo = chaptersOf(x).filter(c => c.st !== 'ok'), normal = out.filter(t => !t.long && !t.last);
  if (todo.length && normal.length) {
    const per = Math.ceil(todo.length / normal.length);
    normal.forEach((t, k) => { const part = todo.slice(k * per, (k + 1) * per); if (part.length) { t.chapters = part.map(c => c.id); t.title = `Réviser : ${x.title} · ${part.map(c => c.name).join(', ')}`; } });
  }
  return out;
}

/* ---------- emploi du temps ---------- */
/** Cours d'un jour : séances des calendriers d'emploi du temps, créneaux manuels et examens. */
export function ttEntries(date) {
  const out = [];
  [...sessionsByKey().values()].flat().filter(e => eventOccursOn(e, date)).forEach(e => {
    const c = courseOfEvent(e), ev = isEvaluation(e);
    out.push({ start: e.start, end: e.end, title: e.title, place: e.place, teacher: c?.teacher, ev, color: ev ? EVAL_COLOR : c?.color || e.color || COURSE_COLOR, href: c ? '#cours/' + c.id : '#calendrier' });
  });
  slotsOn(courses(), date).forEach(({ c, s }) => out.push({ start: s.start, end: s.end, title: c.title, place: s.place || c.place, teacher: c.teacher, ev: false, color: c.color || COURSE_COLOR, href: '#cours/' + c.id }));
  S.all('exam').filter(e => e.date === date).forEach(e => { const c = e.courseId ? S.get(e.courseId) : null; out.push({ start: e.time, end: null, title: e.title, place: e.place, teacher: c?.title, ev: true, de: !e.big, color: EVAL_COLOR, href: '#eval/' + e.id }); });
  return out.sort((a, b) => (a.start || '99').localeCompare(b.start || '99'));
}

export const STUDY_TABS = [['etudes', 'Aperçu'], ['etudes/evaluations', 'Évaluations'], ['etudes/notes', 'Notes'], ['etudes/cours', 'Cours'], ['etudes/fiches', 'Fiches']];

/* ---------- actions ---------- */
/** Évaluation enregistrée pour une clé (crée l'évaluation si elle vient du calendrier de l'école). */
export async function ensureEval(key) {
  const x = findEval(key);
  if (!x) return null;
  if (x.id) return S.get(x.id);
  return S.save({ kind: 'exam', title: x.title, date: x.date, time: x.time || null, place: x.place || null, courseId: x.courseId || null, big: true, type: 'examen', source: 'ecole', ev: x.ev });
}
