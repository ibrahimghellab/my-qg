// Tâches : fiches des tâches, rappels, habitudes, routines et objectifs.
import { COLORS } from '../../domain/format.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { toast } from '../../ui/dom.js';
import { courseOpts, editItem, fromRule, kind, recurFields, rep, stripR, toRule } from '../../ui/kinds.js';
import { quick } from '../../ui/quick.js';
import { CATS, REPEAT } from './model.js';

const catList = () => [...new Set([...CATS, ...S.all('task').map(t => t.category).filter(Boolean)])];

kind('task', ['Nouvelle tâche', 'Modifier la tâche'], {
  label: 'tâche', fem: true,
  fields: () => [
    { k: 'title', label: 'Titre', required: true, full: true, placeholder: 'Ex. Renvoyer le formulaire de la CAF' },
    { k: 'due', label: 'Échéance', type: 'date', optional: true },
    { k: 'time', label: 'Heure', type: 'time', optional: true, hint: 'Une notification part à cette heure.' },
    { k: 'priority', label: 'Priorité', type: 'select', options: [['haute', 'Urgente'], ['normale', 'Normale'], ['basse', 'Basse']], default: 'normale' },
    { k: 'category', label: 'Catégorie', list: catList, optional: true, placeholder: 'Perso, Études…' },
    ...(S.all('course').length ? [{ k: 'courseId', label: 'Cours lié', type: 'select', options: courseOpts() }] : []),
    { k: 'est', label: 'Durée estimée', type: 'select', options: [['', 'Je ne sais pas'], ['15', '15 min'], ['30', '30 min'], ['45', '45 min'], ['60', '1 h'], ['90', '1 h 30'], ['120', '2 h'], ['180', '3 h']], default: '', optional: true, hint: 'Sert à planifier ta journée.' },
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
});

kind('goal', ['Nouvel objectif', "Modifier l'objectif"], {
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
});

kind('reminder', ['Nouveau rappel', 'Modifier le rappel'], {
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
});

kind('habit', ['Nouvelle habitude', "Modifier l'habitude"], {
  label: 'habitude', fem: true,
  fields: () => [
    { k: 'title', label: 'Habitude', required: true, full: true, placeholder: 'Ex. 20 minutes de lecture' },
    { k: 'days', label: 'Jours', type: 'days', hint: 'Aucun jour coché = tous les jours.' },
    { k: 'time', label: 'Me le rappeler à', type: 'time', optional: true },
    { k: 'color', label: 'Couleur', type: 'color', default: COLORS[(S.all('habit').length + 1) % COLORS.length] },
  ],
  defaults: { log: {} },
});

kind('routine', ['Nouvelle routine', 'Modifier la routine'], {
  label: 'routine', fem: true,
  fields: () => [
    { k: 'title', label: 'Nom', required: true, full: true, placeholder: 'Ex. Routine du matin' },
    { k: 'time', label: 'Me la rappeler à', type: 'time', optional: true },
    { k: 'steps', label: 'Étapes (une par ligne)', type: 'lines', required: true, full: true, placeholder: 'Boire un verre d’eau\nFaire le lit\n10 minutes d’étirements' },
  ],
  defaults: { log: {} },
});

quick({
  reminder: r => editItem('reminder', { title: r.title, time: r.time || '09:00', repeat: ['daily', 'weekdays', 'weekly', 'once'].includes(r.repeat) ? r.repeat : (r.date ? 'once' : 'daily'), days: r.days, date: r.date || today() }),
  task: async r => {
    if (!r.date && !r.time && !r.rule && r.priority !== 'haute') { await S.save({ kind: 'task', title: r.title, due: today(), priority: 'normale', done: false }); toast(`Tâche ajoutée pour aujourd'hui : ${r.title}`); return; }
    return editItem('task', { title: r.title, due: r.date || today(), time: r.time || undefined, priority: r.priority || 'normale', rule: r.rule });
  },
});
