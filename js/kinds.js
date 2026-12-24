// Définition de chaque type d'élément : champs du formulaire et libellés.
import * as S from './store.js';
import { openForm } from './ui.js';
import { today, toast, COLORS, fmtShort, COURSE_COLOR } from './util.js';
import { normRule, SPORTS, INTENS, refunds } from './schedule.js';
import { qaThemes } from './views/questions.js';

export const CATS = ['Perso', 'Administratif', 'Études', 'Santé', 'Maison', 'Finances', 'Travail'];
export const EV_TYPES = { rdv: ['Rendez-vous', '#3348D8'], cours: ['Cours', '#178A5A'], sante: ['Santé', '#C2373B'], travail: ['Travail', '#C27A12'], perso: ['Perso', '#8A3FC4'], sport: ['Sport', '#0E8A7E'], autre: ['Autre', '#5B6478'] };

/* ---------- champs de répétition, communs aux tâches et aux rendez-vous ---------- */
const FREQ = [['none', 'Ne se répète pas'], ['daily', 'Chaque jour'], ['weekly', 'Chaque semaine'], ['monthly', 'Chaque mois'], ['yearly', 'Chaque année']];
const rep = v => v.r_freq && v.r_freq !== 'none';
export const recurFields = () => [
  { k: 'r_freq', label: 'Répétition', type: 'select', options: FREQ, default: 'none' },
  { k: 'r_interval', label: 'Tous les combien', type: 'number', step: '1', min: 1, default: 1, showIf: rep, hint: '1 = à chaque fois, 2 = une fois sur deux…' },
  { k: 'r_days', label: 'Les jours', type: 'days', showIf: v => v.r_freq === 'weekly', hint: 'Aucun jour coché = le même jour que la date.' },
  { k: 'r_by', label: 'Chaque mois', type: 'select', options: [['date', 'À la même date (ex. le 15)'], ['weekday', 'Au même jour de semaine (ex. le 2e mardi)'], ['last', 'Le dernier jour de semaine (ex. le dernier vendredi)']], default: 'date', showIf: v => v.r_freq === 'monthly', full: true },
  { k: 'r_until', label: "Jusqu'au", type: 'date', optional: true, showIf: rep },
];
export const toRule = v => !rep(v) ? null : {
  freq: v.r_freq, interval: Math.max(1, Math.round(+v.r_interval || 1)),
  days: v.r_freq === 'weekly' ? (v.r_days || []) : [], by: v.r_freq === 'monthly' ? (v.r_by || 'date') : null, until: v.r_until || null,
};
export const fromRule = it => { const r = normRule(it) || { freq: 'none' }; return { r_freq: r.freq, r_interval: r.interval || 1, r_days: r.days || [], r_by: r.by || 'date', r_until: r.until || null }; };
const stripR = v => { const o = { ...v }; Object.keys(o).forEach(k => k.startsWith('r_') && delete o[k]); return o; };
export const REPEAT = { daily: 'Tous les jours', weekdays: 'En semaine', weekly: 'Certains jours', once: 'Une seule fois' };
export const EXP_OUT = ['Courses', 'Restaurants', 'Transport', 'Loisirs', 'Shopping', 'Santé', 'Études', 'Proches', 'Logement', 'Abonnements', 'Voyages', 'Autre'];
export const EXP_IN = ['Salaire', 'Aides', 'Bourse', 'Remboursement', 'Proches', 'Autre'];
export const SUB_CATS = ['Streaming', 'Téléphone et internet', 'Logiciels', 'Sport', 'Assurance', 'Presse', 'Autre'];

const courseOpts = (none = 'Aucun') => () => [['', none], ...S.all('course').sort((a, b) => a.title.localeCompare(b.title, 'fr')).map(c => [c.id, c.title])];
const catList = () => [...new Set([...CATS, ...S.all('task').map(t => t.category).filter(Boolean)])];

/** Nom de commerçant simplifié (même règle que la fonction bancaire) : « KAPTAIN FRY FACT 110926 … » → « kaptain fry ». */
export const shopKey = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\bfact\b.*$/, '').replace(/\b(prlv|sepa|vir|inst|cb|carte|paiement|achat)\b/g, ' ').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();

export const KINDS = {
  task: {
    label: 'tâche', fem: true,
    fields: () => [
      { k: 'title', label: 'Titre', required: true, full: true, placeholder: 'Ex. Renvoyer le formulaire de la CAF' },
      { k: 'due', label: 'Échéance', type: 'date', optional: true },
      { k: 'time', label: 'Heure', type: 'time', optional: true, hint: 'Une notification part à cette heure.' },
      { k: 'priority', label: 'Priorité', type: 'select', options: [['haute', 'Urgente'], ['normale', 'Normale'], ['basse', 'Basse']], default: 'normale' },
      { k: 'category', label: 'Catégorie', list: catList, optional: true, placeholder: 'Perso, Études…' },
      ...(S.all('course').length ? [{ k: 'courseId', label: 'Cours lié', type: 'select', options: courseOpts() }] : []),
      { k: 'est', label: 'Durée estimée', type: 'select', options: [['', 'Je ne sais pas'], ['15', '15 min'], ['30', '30 min'], ['60', '1 h'], ['90', '1 h 30'], ['120', '2 h'], ['180', '3 h']], default: '', optional: true, hint: 'Sert à planifier ta journée.' },
      { k: 'steps_txt', label: 'Étapes (une par ligne)', type: 'lines', full: true, optional: true, placeholder: 'Lire le sujet\nFaire le modèle\nDéposer sur Moodle', hint: 'La tâche se coche toute seule quand la dernière étape est faite.' },
      ...recurFields(),
      { k: 'notes', label: 'Notes', type: 'textarea', full: true, optional: true },
    ],
    defaults: { priority: 'normale', done: false },
    validate: v => rep(v) && !v.due ? 'Choisis une échéance : ce sera la première date de la répétition.' : null,
    unmap: it => ({ ...it, ...fromRule(it), steps_txt: (it.steps || []).map(x => x.t) }),
    map: (v, item) => {
      const rule = toRule(v);
      const anchor = rule ? (item.anchor && item.due === v.due ? item.anchor : v.due) : null;
      const old = (item && item.steps) || [];
      const steps = (v.steps_txt || []).map(t => ({ t, done: !!old.find(o => o.t === t && o.done) }));
      const o = { ...stripR(v), rule, recur: null, anchor, steps, est: v.est ? +v.est : null };
      delete o.steps_txt; return o;
    },
  },
  goal: {
    label: 'objectif',
    fields: () => [
      { k: 'title', label: 'Objectif', required: true, full: true, placeholder: 'Ex. Une partie de FIFA contre chacun' },
      { k: 'period', label: 'Chaque', type: 'select', options: [['week', 'Semaine (lundi → dimanche)'], ['month', 'Mois']], default: 'week' },
      { k: 'mode', label: 'Comment le suivre', type: 'select', options: [['list', 'Une liste à cocher'], ['count', 'Un nombre de fois']], default: 'list' },
      { k: 'steps', label: 'À cocher (une ligne par élément)', type: 'lines', full: true, placeholder: 'Adam\nRayan\nYanis', showIf: v => v.mode !== 'count', hint: 'Par exemple une ligne par personne.' },
      { k: 'target', label: 'Combien de fois', type: 'number', step: '1', min: 1, default: 3, showIf: v => v.mode === 'count' },
      { k: 'notes', label: 'Notes', type: 'textarea', full: true, optional: true },
    ],
    defaults: { period: 'week', mode: 'list', log: {} },
    validate: v => v.mode !== 'count' && !(v.steps || []).length ? 'Ajoute au moins un élément à cocher (une ligne par élément).' : null,
    unmap: it => ({ ...it, mode: !it.id || (it.steps && it.steps.length) ? 'list' : 'count' }),
    map: v => ({ ...v, steps: v.mode === 'count' ? [] : v.steps, target: v.mode === 'count' ? Math.max(1, Math.round(+v.target || 1)) : null }),
  },
  event: {
    label: 'rendez-vous',
    fields: () => [
      { k: 'title', label: 'Quoi', required: true, full: true, placeholder: 'Ex. Dentiste, Cours de piano, Dîner chez Sarah' },
      { k: 'type', label: 'Type', type: 'select', options: Object.entries(EV_TYPES).map(([k, [l]]) => [k, l]), default: 'rdv' },
      { k: 'sport', label: 'Sport (compté dans tes calories)', type: 'select', options: [['', 'Ne pas compter'], ...Object.entries(SPORTS).map(([k, [l]]) => [k, l])], default: '', showIf: v => v.type === 'sport', optional: true },
      { k: 'intensity', label: 'Intensité', type: 'select', options: Object.entries(INTENS).map(([k, [l]]) => [k, l]), default: 'normal', showIf: v => v.type === 'sport' && v.sport },
      { k: 'date', label: 'Date', type: 'date', required: true, default: today() },
      { k: 'allDay', label: 'Toute la journée', type: 'checkbox' },
      { k: 'start', label: 'Début', type: 'time', default: '10:00', showIf: v => !v.allDay },
      { k: 'end', label: 'Fin', type: 'time', optional: true, showIf: v => !v.allDay },
      { k: 'place', label: 'Lieu ou lien', optional: true, full: true },
      { k: 'remind', label: 'Me prévenir', type: 'select', full: true, default: '30', options: [['-1', 'Pas de notification'], ['0', "À l'heure du rendez-vous"], ['10', '10 minutes avant'], ['30', '30 minutes avant'], ['60', '1 heure avant'], ['120', '2 heures avant'], ['1440', 'La veille']] },
      ...recurFields(),
      { k: 'notes', label: 'Notes', type: 'textarea', full: true, optional: true },
    ],
    defaults: { type: 'rdv', remind: '30' },
    validate: v => !v.allDay && v.start && v.end && v.end < v.start ? 'L’heure de fin est avant l’heure de début.' : null,
    unmap: it => ({ ...it, ...fromRule(it) }),
    map: v => ({ ...stripR(v), rule: toRule(v), start: v.allDay ? null : v.start, end: v.allDay ? null : v.end }),
  },
  reminder: {
    label: 'rappel',
    fields: () => [
      { k: 'title', label: 'Rappel', required: true, full: true, placeholder: 'Ex. Prendre mes vitamines' },
      { k: 'time', label: 'Heure', type: 'time', required: true, default: '08:00' },
      { k: 'repeat', label: 'Répétition', type: 'select', options: Object.entries(REPEAT), default: 'daily' },
      { k: 'days', label: 'Jours', type: 'days', showIf: v => v.repeat === 'weekly' },
      { k: 'date', label: 'Date', type: 'date', showIf: v => v.repeat === 'once', default: today() },
      { k: 'note', label: 'Précision', optional: true, full: true },
    ],
    defaults: { active: true, repeat: 'daily' },
    validate: v => v.repeat === 'weekly' && !v.days.length ? 'Choisis au moins un jour.' : null,
  },
  course: {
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
  },
  grade: {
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
  },
  exam: {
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
  },
  card: {
    label: 'fiche', fem: true,
    fields: () => [
      { k: 'courseId', label: 'Cours', type: 'select', options: courseOpts('Sans cours'), full: true },
      { k: 'front', label: 'Question (recto)', type: 'textarea', required: true, full: true, rows: 2 },
      { k: 'back', label: 'Réponse (verso)', type: 'textarea', required: true, full: true, rows: 3 },
    ],
    defaults: { box: 1 },
  },
  note: {
    label: 'note de cours', fem: true,
    fields: () => [
      { k: 'title', label: 'Titre', required: true, full: true },
      { k: 'courseId', label: 'Cours', type: 'select', options: courseOpts(), full: true },
      { k: 'body', label: 'Contenu', type: 'textarea', full: true, rows: 10 },
    ],
  },
  habit: {
    label: 'habitude', fem: true,
    fields: () => [
      { k: 'title', label: 'Habitude', required: true, full: true, placeholder: 'Ex. 20 minutes de lecture' },
      { k: 'days', label: 'Jours', type: 'days', hint: 'Aucun jour coché = tous les jours.' },
      { k: 'time', label: 'Me le rappeler à', type: 'time', optional: true },
      { k: 'color', label: 'Couleur', type: 'color', default: COLORS[(S.all('habit').length + 1) % COLORS.length] },
    ],
    defaults: { log: {} },
  },
  routine: {
    label: 'routine', fem: true,
    fields: () => [
      { k: 'title', label: 'Nom', required: true, full: true, placeholder: 'Ex. Routine du matin' },
      { k: 'time', label: 'Me la rappeler à', type: 'time', optional: true },
      { k: 'steps', label: 'Étapes (une par ligne)', type: 'lines', required: true, full: true, placeholder: 'Boire un verre d’eau\nFaire le lit\n10 minutes d’étirements' },
    ],
    defaults: { log: {} },
  },
  deadline: {
    label: 'échéance', fem: true,
    fields: () => [
      { k: 'title', label: 'Quoi', required: true, full: true, placeholder: 'Ex. Déclaration d’impôts, Passeport expire' },
      { k: 'date', label: 'Date limite', type: 'date', required: true },
      { k: 'org', label: 'Organisme', optional: true, placeholder: 'CAF, impots.gouv…' },
      { k: 'remindDays', label: 'Me prévenir', type: 'select', options: [['1', '1 jour avant'], ['3', '3 jours avant'], ['7', '1 semaine avant'], ['14', '2 semaines avant'], ['30', '1 mois avant'], ['60', '2 mois avant']], default: '7' },
      { k: 'recur', label: 'Répétition', type: 'select', options: [['', 'Une seule fois'], ['monthly', 'Tous les mois'], ['yearly', 'Tous les ans']] },
      { k: 'notes', label: 'Notes, documents à prévoir', type: 'textarea', full: true, optional: true },
    ],
    defaults: { done: false },
  },
  savegoal: {
    label: 'objectif', 
    fields: () => [
      { k: 'title', label: 'Objectif', required: true, full: true, placeholder: 'Ex. Voyage, permis, ordinateur' },
      { k: 'target', label: 'Montant à atteindre (€)', type: 'number', step: '10', min: 1, required: true },
      { k: 'deadline', label: 'Pour quand ?', type: 'date', optional: true },
      { k: 'start', label: 'Déjà de côté au départ (€)', type: 'number', step: '1', min: 0, optional: true },
    ],
    map: v => ({ ...v, target: +v.target || 0, start: +v.start || 0 }),
  },
  subscription: {
    label: 'abonnement',
    fields: () => [
      { k: 'title', label: 'Abonnement', required: true, full: true, placeholder: 'Ex. Forfait mobile' },
      { k: 'amount', label: 'Montant (€)', type: 'number', step: '0.01', min: 0, required: true },
      { k: 'period', label: 'Fréquence', type: 'select', options: [['monthly', 'Mensuel'], ['yearly', 'Annuel'], ['weekly', 'Hebdomadaire']], default: 'monthly' },
      { k: 'anchor', label: 'Date d’un prélèvement', type: 'date', required: true, default: today(), hint: 'N’importe quel prélèvement passé ou à venir.' },
      { k: 'match', label: 'Nom sur le relevé bancaire', optional: true, full: true, placeholder: 'Ex. BASIC FIT, ou le nom de la personne à qui tu fais le virement', hint: 'Sert à retrouver le vrai prélèvement : la date se recale toute seule dessus.' },
      { k: 'category', label: 'Catégorie', list: SUB_CATS, optional: true },
      { k: 'active', label: 'Abonnement actif', type: 'checkbox', default: true },
    ],
    defaults: { active: true },
  },
  expense: {
    label: 'opération', fem: true,
    fields: (item = {}) => [
      { k: 'type', label: 'Type', type: 'select', options: [['out', 'Dépense'], ['in', 'Rentrée d’argent']], default: 'out' },
      { k: 'amount', label: 'Montant (€)', type: 'number', step: '0.01', min: 0, required: true },
      { k: 'title', label: 'Libellé', required: true, full: true, placeholder: 'Ex. Courses Lidl' },
      { k: 'category', label: 'Catégorie', type: 'select', options: EXP_OUT.map(c => [c, c]), showIf: v => v.type !== 'in' },
      { k: 'categoryIn', label: 'Catégorie', type: 'select', options: EXP_IN.map(c => [c, c]), showIf: v => v.type === 'in' },
      { k: 'date', label: 'Date', type: 'date', default: today() },
      { k: 'internal', label: 'Virement entre mes comptes (ni dépense ni rentrée)', type: 'checkbox' },
      { k: 'apart', label: 'Dépense à part (payée avec l’épargne, hors budget du quotidien)', type: 'checkbox', showIf: v => v.type !== 'in' && !v.internal, hint: 'Pour un voyage, le permis, un gros achat prévu.' },
      ...(item.source === 'bank' && shopKey(item.party || item.title) ? [{ k: 'catAll', label: `Toujours ranger « ${shopKey(item.party || item.title)} » dans cette catégorie`, type: 'checkbox', default: true, hint: 'Les opérations passées et futures de ce commerçant suivent.' }] : []),
      ...refundFields(item),
    ],
    map: (v, item) => ({ ...v, category: v.type === 'in' ? v.categoryIn : v.category, categoryIn: undefined, catAll: v.catAll ? true : undefined, apart: v.apart ? true : undefined, catOk: v.category && v.category !== 'Autre' ? undefined : item.catOk, internalManual: item.internalManual || (!!v.internal !== !!item.internal), refundOf: v.refundOf === undefined ? undefined : v.refundOf || null, noRefund: v.noRefund === undefined ? undefined : !!v.noRefund }),
    unmap: it => ({ ...it, categoryIn: it.type === 'in' ? it.category : null, refundOf: it.refundOf || '' }),
    // « Toujours ranger » : retient la catégorie pour ce commerçant et reclasse ses autres opérations.
    afterSave: async (saved, before) => {
      const key = shopKey(saved.party || saved.title), cat = saved.category;
      if (!saved.catAll || saved.source !== 'bank' || !key || !cat) return;
      const dir = saved.type === 'in' ? 'in' : 'out';
      await S.updateSettings({ catRules: { ...(S.settings().catRules || {}), [`${dir}:${key}`]: cat } });
      const same = S.all('expense').filter(e => e.id !== saved.id && e.source === 'bank' && (e.type === 'in' ? 'in' : 'out') === dir && shopKey(e.party || e.title) === key && e.category !== cat);
      if (same.length) { await S.saveMany(same.map(e => ({ ...e, category: cat }))); toast(`${same.length} autre${same.length > 1 ? 's' : ''} opération${same.length > 1 ? 's' : ''} « ${key} » reclassée${same.length > 1 ? 's' : ''}`); }
    },
  },
  qa: {
    label: 'question', fem: true,
    fields: () => [
      { k: 'question', label: 'Question', type: 'textarea', rows: 2, required: true, full: true, placeholder: 'Ex. Peut-on rattraper la prière du witr le matin ?' },
      { k: 'answer', label: 'Réponse', type: 'textarea', rows: 8, full: true, optional: true, hint: 'Laisse vide pour la garder « à chercher ».' },
      { k: 'theme', label: 'Thème', list: () => qaThemes(), optional: true },
      { k: 'source', label: 'Source', optional: true, placeholder: 'Savant, livre, site…' },
      { k: 'url', label: 'Lien', optional: true, full: true, placeholder: 'https://…' },
    ],
    map: (v, item) => ({ ...v, updatedAt: Date.now(), date: item.date || new Date().toISOString().slice(0, 10) }),
  },
  list: {
    label: 'liste', fem: true,
    fields: () => [{ k: 'title', label: 'Nom de la liste', required: true, full: true, placeholder: 'Ex. Courses, Idées de cadeaux, À lire' }, { k: 'noCheck', label: 'Liste à relire : ni cases à cocher, ni suppression', type: 'checkbox', full: true }],
    defaults: { entries: [] },
  },
};

const TITLES = {
  task: ['Nouvelle tâche', 'Modifier la tâche'], reminder: ['Nouveau rappel', 'Modifier le rappel'], course: ['Nouveau cours', 'Modifier le cours'],
  grade: ['Nouvelle note', 'Modifier la note'], exam: ['Nouvelle évaluation', 'Modifier l’évaluation'], card: ['Nouvelle fiche', 'Modifier la fiche'],
  note: ['Nouvelle note de cours', 'Modifier la note de cours'], habit: ['Nouvelle habitude', "Modifier l'habitude"], routine: ['Nouvelle routine', 'Modifier la routine'],
  deadline: ['Nouvelle échéance', "Modifier l'échéance"], subscription: ['Nouvel abonnement', "Modifier l'abonnement"], expense: ['Nouvelle opération', "Modifier l'opération"],
  savegoal: ['Nouvel objectif d’épargne', 'Modifier l’objectif'], qa: ['Nouvelle question', 'Modifier la question'], goal: ['Nouvel objectif', "Modifier l'objectif"], list: ['Nouvelle liste', 'Renommer la liste'], event: ['Nouveau rendez-vous', 'Modifier le rendez-vous'],
};

/** Remboursement : pour une rentrée, choisir la dépense remboursée ; pour une dépense rapprochée, pouvoir refuser. */
function refundFields(item = {}) {
  if (!item.id) return [];
  const all = S.all('expense'), R = refunds(all), r = R.get(item.id);
  if (item.type !== 'in') return (r && !r.of) || item.noRefund ? [{ k: 'noRefund', label: r ? `Pas remboursée (annuler le rapprochement de ${r.refunded.toFixed(2).replace('.', ',')} €)` : 'Pas remboursée (ne pas rapprocher automatiquement)', type: 'checkbox', showIf: v => v.type !== 'in' }] : [];
  const d = item.date || today(), lim = new Date(Date.parse(d + 'T12:00Z') - 60 * 864e5).toISOString().slice(0, 10), amt = +item.amount || 0;
  const cands = all.filter(e => e.type !== 'in' && !e.internal && e.date && e.date <= d && e.date >= lim)
    .sort((a, b) => Math.abs(+a.amount - amt) - Math.abs(+b.amount - amt) || b.date.localeCompare(a.date)).slice(0, 25);
  if (item.refundOf && item.refundOf !== 'none' && !cands.some(c => c.id === item.refundOf)) { const o = S.get(item.refundOf); if (o) cands.unshift(o); }
  const auto = r?.of && !item.refundOf ? S.get(r.of) : null;
  return [{ k: 'refundOf', label: 'Remboursement d’une dépense ?', type: 'select', full: true, showIf: v => v.type === 'in',
    options: [['', auto ? `Automatique (rembourse « ${auto.title} »)` : 'Automatique'], ['none', 'Pas un remboursement'],
      ...cands.map(c => [c.id, `${c.date.slice(8)}/${c.date.slice(5, 7)} · ${c.title} · ${(+c.amount).toFixed(2).replace('.', ',')} €`])] }];
}

/** Ouvre le formulaire de création / modification d'un élément. */
export function editItem(kind, item = {}, { after, occurrence } = {}) {
  const K = KINDS[kind];
  const isNew = !item.id;
  const values = K.unmap ? K.unmap(item) : item;
  openForm({
    title: isNew ? TITLES[kind][0] : TITLES[kind][1],
    fields: K.fields(item),
    values: { ...(K.defaults || {}), ...values },
    submitLabel: isNew ? 'Ajouter' : 'Enregistrer',
    onSubmit: async v => {
      const err = K.validate && K.validate(v);
      if (err) return err;
      let data = K.map ? K.map(v, item) : v;
      Object.keys(data).forEach(k => data[k] === undefined && delete data[k]);
      const saved = await S.save({ ...(K.defaults || {}), ...item, ...data, kind });
      if (K.afterSave) await K.afterSave(saved, item);
      toast(isNew ? `${K.label[0].toUpperCase() + K.label.slice(1)} ajouté${K.fem ? 'e' : ''}` : 'Modifications enregistrées');
      after && after(saved);
    },
    onDelete: isNew ? null : async () => {
      await S.remove(item.id);
      if (item.autoKey) await S.updateSettings({ courseIgnore: [...new Set([...(S.settings().courseIgnore || []), item.autoKey])] });
      toast('Supprimé'); after && after(null);
    },
    deleteLabel: !isNew && normRule(item) ? 'Supprimer toute la série' : 'Supprimer',
    onDeleteOne: !isNew && occurrence && normRule(item) ? async () => {
      await S.save({ ...item, skip: [...(item.skip || []), occurrence] });
      toast(`Supprimé pour le ${fmtShort(occurrence)} uniquement`);
    } : null,
  });
}
