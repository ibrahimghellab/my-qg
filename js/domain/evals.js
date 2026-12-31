// Évaluations : celles enregistrées, plus les examens repérés dans le calendrier de l'école (60 jours).
import { isEvaluation } from './format.js';
import { addDays, eventOccursOn } from './schedule.js';

export const typeOf = e => e.type || (e.big ? 'examen' : 'de');
/** Ce qui se dépose (rendu, quiz) peut être marqué fait : handedIn, par Moodle ou à la main. */
export const canHandIn = e => ['rendu', 'quiz'].includes(typeOf(e));
/** Réponse de mod_assign_get_submission_status : déposé (seul ou en groupe) ? Un brouillon ne compte pas. */
export const isSubmitted = r => [r?.lastattempt?.submission, r?.lastattempt?.teamsubmission].some(s => s?.status === 'submitted');
/** exams, events : éléments enregistrés ; courseId(ev) : le cours d'un événement (facultatif). Triées par date et heure. */
export function evaluationsOf({ exams, events, td, courseId = () => null }) {
  const out = exams.map(e => ({ ...e, key: e.id, src: e.source || 'manuel', type: typeOf(e) }));
  const taken = new Set(exams.filter(e => e.ev).map(e => `${e.ev}@${e.date}`)), marked = events.filter(isEvaluation);
  for (let i = 0; i <= 60; i++) {
    const d = addDays(td, i);
    marked.filter(e => eventOccursOn(e, d)).forEach(e => {
      const k = `${e.id}@${d}`;
      if (taken.has(k) || out.some(x => x.date === d && x.title === e.title)) return;
      out.push({ key: k, id: null, ev: e.id, title: e.title, date: d, time: e.allDay ? null : e.start || null, place: e.place || null, courseId: courseId(e), big: true, type: 'examen', src: 'ecole' });
    });
  }
  return out.filter(x => x.date).sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99')));
}
