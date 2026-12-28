// Études : fiches des cours, notes, évaluations et cartes.
import { COURSE_COLOR } from '../../domain/format.js';
import { today } from '../../data/local.js';
import { courseOpts, kind } from '../../ui/kinds.js';

kind('course', ['Nouveau cours', 'Modifier le cours'], {
  label: 'cours',
  fields: () => [
    { k: 'title', label: 'Nom du cours', required: true, full: true, placeholder: 'Ex. Anglais B2' },
    { k: 'teacher', label: 'Enseignant ou plateforme', optional: true },
    { k: 'place', label: 'Lieu ou lien', optional: true },
    { k: 'color', label: 'Couleur', type: 'color', default: COURSE_COLOR },
    { k: 'coef', label: 'Coefficient', type: 'number', step: '0.5', min: 0, default: 1, hint: 'Pour la moyenne générale.' },
    { k: 'ue', label: 'UE', optional: true, placeholder: 'Ex. Informatique', hint: 'Pour regrouper les moyennes.' },
    { k: 'ects', label: 'Crédits ECTS', type: 'number', step: '0.5', min: 0, optional: true },
    { k: 'examWeight', label: 'Poids de l’examen final (%)', type: 'number', step: '5', min: 0, max: 100, optional: true, hint: 'Ex. 50 si l’examen compte pour moitié : l’appli calcule la note à viser.' },
    { k: 'slots', label: 'Créneaux chaque semaine', type: 'slots' },
    { k: 'notes', label: 'Infos utiles', type: 'textarea', full: true, optional: true },
  ],
  validate: v => (v.slots || []).some(s => s.end < s.start) ? "Un créneau finit avant d'avoir commencé." : null,
});

kind('grade', ['Nouvelle note', 'Modifier la note'], {
  label: 'note', fem: true,
  fields: () => [
    { k: 'courseId', label: 'Cours', type: 'select', options: courseOpts('Choisir…'), required: true, full: true },
    { k: 'title', label: 'Intitulé', required: true, full: true, placeholder: 'Ex. Partiel, Oral, Devoir maison' },
    { k: 'value', label: 'Note', type: 'number', step: '0.25', min: 0, required: true },
    { k: 'outOf', label: 'Sur', type: 'number', step: '1', min: 1, default: 20 },
    { k: 'coef', label: 'Coefficient', type: 'number', step: '0.5', min: 0, default: 1 },
    { k: 'date', label: 'Date', type: 'date', default: today() },
  ],
  validate: v => v.value > (v.outOf || 20) ? 'La note dépasse le barème.' : null,
});

kind('exam', ['Nouvelle évaluation', 'Modifier l’évaluation'], {
  label: 'DE',
  fields: () => [
    { k: 'title', label: 'Intitulé', required: true, full: true, placeholder: 'Ex. DE de rhétorique' },
    { k: 'type', label: 'Type', type: 'select', options: [['de', 'DE en classe'], ['examen', 'Examen'], ['oral', 'Oral'], ['rendu', 'Rendu'], ['quiz', 'Quiz']], default: 'de' },
    { k: 'courseId', label: 'Cours', type: 'select', options: courseOpts(), full: true },
    { k: 'date', label: 'Date', type: 'date', required: true },
    { k: 'time', label: 'Heure', type: 'time', optional: true },
    { k: 'place', label: 'Lieu', optional: true, full: true },
    { k: 'big', label: 'Gros examen (partiel, tout le semestre) : réviser dès 2 semaines avant', type: 'checkbox', full: true },
    { k: 'notes', label: 'Notes', type: 'textarea', full: true, optional: true },
  ],
  map: v => ({ ...v, big: v.type === 'examen' ? true : v.big }),
});

kind('card', ['Nouvelle fiche', 'Modifier la fiche'], {
  label: 'fiche', fem: true,
  fields: () => [
    { k: 'courseId', label: 'Cours', type: 'select', options: courseOpts('Sans cours'), full: true },
    { k: 'front', label: 'Question (recto)', type: 'textarea', required: true, full: true, rows: 2 },
    { k: 'back', label: 'Réponse (verso)', type: 'textarea', required: true, full: true, rows: 3 },
  ],
  defaults: { box: 1 },
});

kind('note', ['Nouvelle note de cours', 'Modifier la note de cours'], {
  label: 'note de cours', fem: true,
  fields: () => [
    { k: 'title', label: 'Titre', required: true, full: true },
    { k: 'courseId', label: 'Cours', type: 'select', options: courseOpts(), full: true },
    { k: 'body', label: 'Contenu', type: 'textarea', full: true, rows: 10 },
  ],
});
