// Santé : médicaments, prises et stock.
import { fmtShort, plural } from '../../domain/format.js';
import { diffDays, medDueOn, medTaken } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, haptic, icon, toast } from '../../ui/dom.js';
import { openForm } from '../../ui/sheet.js';
import { medRows } from './blocks.js';
import { ACTIONS, medEnded, medLeft, medStock, medsSorted, perTakeOf, takes } from './model.js';

const PER_DAY = [['1', '1 fois par jour'], ['2', '2 fois par jour'], ['3', '3 fois par jour'], ['4', '4 fois par jour']];
const DEF_TIMES = { 1: ['08:00'], 2: ['08:00', '20:00'], 3: ['08:00', '13:00', '20:00'], 4: ['08:00', '12:00', '16:00', '20:00'] };

export function renderMeds() {
  const td = today(), ms = medsSorted();
  const cur = ms.filter(m => !medEnded(m, td)), old = ms.filter(m => medEnded(m, td));
  let html = `<div class="toolbar"><button class="btn" data-action="med-edit">${icon('plus', 16)}Ajouter un médicament</button></div>`;
  if (!ms.length) return html + `<section class="panel"><p class="empty">Ajoute tes traitements avec leurs heures de prise : tu reçois une notification à l'heure de chaque prise, et la prise apparaît dans « Aujourd'hui ».</p></section>`;
  const card = m => {
    const due = medDueOn(m, td), taken = due ? m.times.filter(t => medTaken(m, td, t)).length : 0;
    const days = m.start ? Object.keys(m.log || {}).filter(d => d >= m.start && d < td) : [];
    const span = m.start ? Math.max(0, diffDays(m.start, td)) : 0;
    const full = days.filter(d => (m.log[d] || []).length >= m.times.length).length;
    const left = medLeft(m, td), sk = medStock(m, td);
    const stock = sk ? `<span class="${sk.days <= 7 ? 'late' : ''}">${plural(sk.left, 'dose')} · ${sk.days <= 0 ? 'vide' : `vide vers le ${esc(fmtShort(sk.emptyOn))}`}</span>${sk.rxLeft != null ? `<span${sk.rxLeft < 30 ? ' class="late"' : ''}>ordonnance ${sk.rxLeft < 0 ? 'expirée' : `jusqu'au ${esc(fmtShort(m.rxUntil))}`}${sk.rxBoxes != null ? ` · ${plural(sk.rxBoxes, 'boîte')}` : ''}</span>` : ''}` : '';
    return `<li class="row${m.active === false || medEnded(m, td) ? ' off' : ''}"><button class="row-main" data-action="med-edit" data-id="${esc(m.id)}"><span class="row-title">${esc(m.title)}${m.dose ? ` <span class="muted">· ${esc(m.dose)}</span>` : ''}</span>
      <span class="row-meta"><span>${esc(m.times.join(' · '))}</span>${m.until ? `<span${left != null && left <= 1 && left >= 0 ? ' class="late"' : ''}>${medEnded(m, td) ? `terminé le ${esc(fmtShort(m.until))}` : left === 0 ? "dernier jour aujourd'hui" : `jusqu'au ${esc(fmtShort(m.until))} (encore ${plural(left + 1, 'jour')})`}</span>` : '<span>traitement de fond</span>'}${span ? `<span>${full}/${span} jour${span > 1 ? 's' : ''} complet${full > 1 ? 's' : ''}</span>` : ''}${stock}${m.note ? `<span>${esc(m.note)}</span>` : ''}</span></button>
      ${sk && +m.boxSize ? `<button class="btn sm ghost" data-action="med-box" data-id="${esc(m.id)}">${icon('plus', 14)}Boîte</button>` : ''}
      ${due ? `<span class="pill${taken === m.times.length ? ' ok' : ''}">${taken}/${m.times.length}</span>` : ''}</li>`;
  };
  const today_ = medRows(td).sort((a, b) => a.t - b.t);
  if (today_.length) html += `<section class="panel"><div class="panel-h"><h3>Aujourd'hui</h3><span class="n">${today_.filter(x => x.done).length}/${today_.length}</span></div><ul class="list">${today_.map(x => x.html).join('')}</ul></section>`;
  if (cur.length) html += `<section class="panel"><div class="panel-h"><h3>Mes traitements</h3></div><ul class="list">${cur.map(card).join('')}</ul></section>`;
  if (old.length) html += `<section class="panel"><details><summary>Terminés (${old.length})</summary><ul class="list">${old.map(card).join('')}</ul></details></section>`;
  return html + `<p class="hint">Mon QG te rappelle les prises : il ne remplace pas l'ordonnance ni l'avis de ton médecin ou pharmacien.</p>`;
}

function editMed(m = null) {
  const n = m ? String(Math.min(4, m.times.length)) : '1';
  const tf = [1, 2, 3, 4].map(i => ({ k: `t${i}`, label: `${i === 1 ? '1re' : i + 'e'} prise`, type: 'time', default: DEF_TIMES[+n][i - 1] || '', showIf: v => +v.perDay >= i }));
  const vals = m ? { ...m, perDay: n, ...Object.fromEntries(m.times.map((t, i) => [`t${i + 1}`, t])) } : { start: today() };
  openForm({ title: m ? 'Modifier le médicament' : 'Nouveau médicament', submitLabel: m ? 'Enregistrer' : 'Ajouter',
    fields: [
      { k: 'title', label: 'Nom', required: true, full: true, placeholder: 'Ex. Symbicort' },
      { k: 'action', label: 'Comment', type: 'select', options: ACTIONS, default: 'prendre' },
      { k: 'dose', label: 'Dose', optional: true, placeholder: 'Ex. 2 bouffées, 1 comprimé' },
      { k: 'perDay', label: 'Combien de fois', type: 'select', options: PER_DAY, default: n },
      ...tf,
      { k: 'start', label: 'À partir du', type: 'date', default: today() },
      { k: 'until', label: "Jusqu'au (inclus)", type: 'date', optional: true, hint: 'Laisse vide pour un traitement de fond.' },
      { k: 'note', label: 'Note', optional: true, full: true, placeholder: 'Ex. pendant le repas' },
      { k: 'perTake', label: 'Doses par prise', type: 'number', step: '1', min: 1, optional: true, hint: 'Ex. 2 pour 2 bouffées. Sert à compter le stock.' },
      { k: 'stockNow', label: 'Doses restantes maintenant', type: 'number', step: '1', min: 0, optional: true, hint: 'Le compteur de l’inhalateur ou les comprimés restants. Chaque prise cochée en retire.' },
      { k: 'boxSize', label: 'Doses par boîte', type: 'number', step: '1', min: 1, optional: true, placeholder: 'Ex. 120' },
      { k: 'rxUntil', label: 'Ordonnance valable jusqu’au', type: 'date', optional: true },
      { k: 'rxBoxes', label: 'Boîtes restantes sur l’ordonnance', type: 'number', step: '1', min: 0, optional: true },
    ],
    values: { ...vals, stockNow: m && medStock(m) ? medStock(m).left : '', perTake: m?.perTake || (m ? perTakeOf(m) : '') },
    onDelete: m ? async () => { await S.remove(m.id); toast('Médicament supprimé'); } : null,
    onSubmit: async v => {
      const times = [...new Set([1, 2, 3, 4].slice(0, +v.perDay).map(i => v[`t${i}`]).filter(Boolean))].sort();
      if (!times.length) return 'Indique au moins une heure de prise.';
      if (v.until && v.start && v.until < v.start) return 'La date de fin est avant la date de début.';
      const it = { ...(m || {}), kind: 'med', title: v.title, action: v.action, dose: v.dose, times, start: v.start || today(), until: v.until, note: v.note, log: m?.log || {},
        perTake: v.perTake ? +v.perTake : null, boxSize: v.boxSize ? +v.boxSize : null, rxUntil: v.rxUntil || null, rxBoxes: v.rxBoxes !== '' && v.rxBoxes != null ? +v.rxBoxes : null };
      const cur = m ? medStock(m) : null;
      if (v.stockNow === '' || v.stockNow == null) { it.stock = null; it.stockBase = null; }
      else if (!cur || +v.stockNow !== cur.left || it.perTake !== m.perTake) { it.stock = +v.stockNow; it.stockBase = takes(it); }
      await S.save(it);
    } });
  // Quand on change le nombre de prises, propose des heures par défaut pour les nouvelles cases vides.
  const form = document.querySelector('#modal form');
  const sel = form?.querySelector('[data-k=perDay] select');
  sel?.addEventListener('change', () => { const d = DEF_TIMES[+sel.value]; [1, 2, 3, 4].forEach(i => { const inp = form.querySelector(`[data-k=t${i}] input`); if (inp && d[i - 1] && (!m || !inp.value || i > m.times.length)) inp.value = d[i - 1]; }); });
}

register({
  'med-edit': el => editMed(el.dataset.id ? S.get(el.dataset.id) : null),
  'med-take-all': async el => {
    const td = today(), t = el.dataset.t;
    const ms = el.dataset.ids.split(',').map(id => S.get(id)).filter(Boolean);
    await S.saveMany(ms.map(m => ({ ...m, log: { ...(m.log || {}), [td]: [...new Set([...((m.log || {})[td] || []), t])].sort() } })));
    haptic(); toast(`Prise de ${t} notée`);
  },
  'med-take': async el => {
    const m = S.get(el.dataset.id); if (!m) return;
    const td = today(), t = el.dataset.t, log = { ...(m.log || {}) }, cur = new Set(log[td] || []);
    if (cur.has(t)) cur.delete(t); else { cur.add(t); haptic(); }
    log[td] = [...cur].sort();
    await S.save({ ...m, log });
  },
  'med-box': async el => {
    const m = S.get(el.dataset.id); if (!m) return; const sk = medStock(m);
    await S.save({ ...m, stock: (sk ? sk.left : 0) + +m.boxSize, stockBase: takes(m), rxBoxes: m.rxBoxes != null && m.rxBoxes !== '' ? Math.max(0, +m.rxBoxes - 1) : m.rxBoxes });
    haptic(); toast(`Nouvelle boîte : ${plural((sk ? sk.left : 0) + +m.boxSize, 'dose')}`);
  },
});
