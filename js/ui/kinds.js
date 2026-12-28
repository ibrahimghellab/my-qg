// Définition de chaque type d'élément : champs du formulaire et libellés.
import { fmtShort } from '../domain/format.js';
import { normRule } from '../domain/schedule.js';
import * as S from '../data/store.js';
import { register } from './actions.js';
import { toast } from './dom.js';
import { openForm } from './sheet.js';

/* ---------- champs de répétition, communs aux tâches et aux rendez-vous ---------- */
const FREQ = [['none', 'Ne se répète pas'], ['daily', 'Chaque jour'], ['weekly', 'Chaque semaine'], ['monthly', 'Chaque mois'], ['yearly', 'Chaque année']];
export const rep = v => v.r_freq && v.r_freq !== 'none';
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
export const stripR = v => { const o = { ...v }; Object.keys(o).forEach(k => k.startsWith('r_') && delete o[k]); return o; };

export const courseOpts = (none = 'Aucun') => () => [['', none], ...S.all('course').sort((a, b) => a.title.localeCompare(b.title, 'fr')).map(c => [c.id, c.title])];

/** Formulaires connus : { type: { titles, label, fields, defaults, validate, map, unmap, afterSave, open } }. */
export const KINDS = {};
/** Un module déclare ici le formulaire d'un type d'élément (voir features/<module>/forms.js). */
export const kind = (id, titles, def) => { KINDS[id] = { titles, ...def }; };

/** Ouvre le formulaire de création / modification d'un élément. */
export function editItem(kind, item = {}, { after, occurrence } = {}) {
  const K = KINDS[kind];
  const isNew = !item.id;
  const values = K.unmap ? K.unmap(item) : item;
  openForm({
    title: isNew ? K.titles[0] : K.titles[1],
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

/* ---------- actions communes ---------- */
register({
  'new': el => {
    const preset = el.dataset.preset ? JSON.parse(el.dataset.preset) : {};
    editItem(el.dataset.kind, preset);
  },
  'edit': el => {
    const it = S.get(el.dataset.id); if (!it) return;
    const K = KINDS[it.kind];
    if (K && !K.open?.(it, el.dataset.date)) editItem(it.kind, it, { occurrence: el.dataset.date || null });
  },
});
