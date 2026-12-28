// Budget : fiches des dépenses, abonnements et objectifs.
import { refunds } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { toast } from '../../ui/dom.js';
import { editItem, kind } from '../../ui/kinds.js';
import { quick } from '../../ui/quick.js';
import { EXP_IN, EXP_OUT, shopKey } from './model.js';

const SUB_CATS = ['Streaming', 'Téléphone et internet', 'Logiciels', 'Sport', 'Assurance', 'Presse', 'Autre'];

kind('savegoal', ['Nouvel objectif d’épargne', 'Modifier l’objectif'], {
  label: 'objectif', 
  fields: () => [
    { k: 'title', label: 'Objectif', required: true, full: true, placeholder: 'Ex. Voyage, permis, ordinateur' },
    { k: 'target', label: 'Montant à atteindre (€)', type: 'number', step: '10', min: 1, required: true },
    { k: 'deadline', label: 'Pour quand ?', type: 'date', optional: true },
    { k: 'start', label: 'Déjà de côté au départ (€)', type: 'number', step: '1', min: 0, optional: true },
  ],
  map: v => ({ ...v, target: +v.target || 0, start: +v.start || 0 }),
});

kind('subscription', ['Nouvel abonnement', "Modifier l'abonnement"], {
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
});

kind('expense', ['Nouvelle opération', "Modifier l'opération"], {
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
});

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

quick({ expense: r => editItem('expense', { type: r.expenseType, amount: r.amount, title: r.title, date: r.date || today() }) });
