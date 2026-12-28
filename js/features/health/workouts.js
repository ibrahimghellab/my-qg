// Santé : fiche d'une activité sportive.
import { INTENS, SPORTS } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { toast } from '../../ui/dom.js';
import { openForm } from '../../ui/sheet.js';
import { day } from './journal.js';
import { workoutKcal } from './model.js';

/** Formulaire de séance (existante, ou nouvelle avec des valeurs proposées). */
export function openWorkout(w = null, preset = {}) {
  openForm({ title: w ? 'Modifier la séance' : 'Séance de sport',
    fields: [
      { k: 'sport', label: 'Sport', type: 'select', options: Object.entries(SPORTS).map(([k, [l]]) => [k, l]), default: 'foot' },
      { k: 'minutes', label: 'Durée (minutes)', type: 'number', min: 1, step: '1', required: true, default: 60 },
      { k: 'intensity', label: 'Intensité', type: 'select', options: Object.entries(INTENS).map(([k, [l]]) => [k, l]), default: 'normal' },
      { k: 'date', label: 'Date', type: 'date', default: day || today() },
      { k: 'note', label: 'Note', optional: true, full: true, placeholder: 'Ex. Five avec les potes' },
    ],
    values: w || preset, submitLabel: w ? 'Enregistrer' : 'Ajouter',
    onDelete: w ? async () => { await S.remove(w.id); toast('Séance supprimée'); } : null,
    onSubmit: async v => {
      const it = { ...(w || {}), kind: 'workout', ...v, date: v.date || today() };
      it.kcal = workoutKcal(it);
      await S.save(it); toast(`≈ ${it.kcal} kcal brûlées`);
    } });
}

register({
  'h-sport': el => openWorkout(el.dataset.id ? S.get(el.dataset.id) : null),
});
