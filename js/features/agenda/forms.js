// Agenda : fiche d'un rendez-vous, et ajout par une phrase.
import { INTENS, SPORTS } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import { editItem, fromRule, kind, recurFields, stripR, toRule } from '../../ui/kinds.js';
import { quick } from '../../ui/quick.js';
import { showSubEvent } from './calendars.js';
import { EV_TYPES } from './model.js';

kind('event', ['Nouveau rendez-vous', 'Modifier le rendez-vous'], {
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
  // Un rendez-vous venu d'un calendrier abonné se consulte, il ne se modifie pas.
  open: (it, date) => { if (!it.sub) return false; showSubEvent(it, date); return true; },
  validate: v => !v.allDay && v.start && v.end && v.end < v.start ? 'L’heure de fin est avant l’heure de début.' : null,
  unmap: it => ({ ...it, ...fromRule(it) }),
  map: v => ({ ...stripR(v), rule: toRule(v), start: v.allDay ? null : v.start, end: v.allDay ? null : v.end }),
});

quick({ event: r => editItem('event', { title: r.title, date: r.date || today(), start: r.time || undefined, end: r.endTime || undefined, allDay: !r.time, place: r.place || undefined, rule: r.rule }) });
