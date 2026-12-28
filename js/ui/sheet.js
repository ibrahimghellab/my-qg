// Feuilles (modales), formulaires génériques et confirmations.
import { COLORS, DAYS, DAYS_S, WEEK_ORDER, cap } from '../domain/format.js';
import { register } from './actions.js';
import { $, $$, esc, icon } from './dom.js';
import { withUndo } from './undo.js';

let current = null; // { onSubmit, onDelete, fields, root }
let seq = 0;

export function openSheet(html, { onClose, wide } = {}) {
  const m = $('#modal');
  m.innerHTML = `<div class="sheet${wide ? ' wide' : ''}" role="dialog" aria-modal="true"><div class="grabber" aria-hidden="true"></div>${html}</div>`;
  m.hidden = false;
  m.style.background = '';
  document.documentElement.classList.add('locked');
  current = { onClose };
  setTimeout(() => { const f = m.querySelector('[autofocus], input:not([type=hidden]), textarea'); if (f && !matchMedia('(hover:none)').matches) f.focus(); }, 40);
  enableSwipeDown(m.firstElementChild, m);
  return m.firstElementChild;
}

/** Glisser la feuille vers le bas pour la fermer (comme sur iPhone). Ne s'active que si le contenu
 *  est tout en haut ; sinon le geste fait défiler normalement le formulaire. */
function enableSwipeDown(sheet, backdrop) {
  let y0 = 0, t0 = 0, dy = 0, active = false, decided = false, x0 = 0;
  const scrollableAt = el => { for (let n = el; n && n !== sheet; n = n.parentElement) if (n.scrollTop > 0) return true; return sheet.scrollTop > 0; };
  sheet.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    y0 = t.clientY; x0 = t.clientX; t0 = Date.now(); dy = 0; active = false; decided = false;
    if (scrollableAt(e.target)) decided = true; // on laisse défiler
  }, { passive: true });
  sheet.addEventListener('touchmove', e => {
    if (decided && !active) return;
    const t = e.touches[0], d = t.clientY - y0, dx = Math.abs(t.clientX - x0);
    if (!decided) {
      if (Math.abs(d) < 6 && dx < 6) return;
      decided = true;
      active = d > 0 && d > dx && !scrollableAt(e.target);
      if (active) { sheet.style.transition = 'none'; document.activeElement?.blur?.(); }
    }
    if (!active) return;
    e.preventDefault();
    dy = Math.max(0, d);
    sheet.style.transform = `translateY(${dy}px)`;
    backdrop.style.background = `rgba(10, 12, 25, ${Math.max(0, .5 - dy / 800)})`;
  }, { passive: false });
  const end = () => {
    if (!active) return;
    active = false;
    const v = dy / Math.max(1, Date.now() - t0);
    if (dy > 120 || (dy > 50 && v > 0.6)) {
      sheet.style.transition = 'transform .18s ease-in';
      sheet.style.transform = 'translateY(110%)';
      setTimeout(closeSheet, 170);
    } else {
      sheet.style.transition = 'transform .2s ease-out';
      sheet.style.transform = '';
      backdrop.style.background = '';
    }
  };
  sheet.addEventListener('touchend', end);
  sheet.addEventListener('touchcancel', end);
}
export function closeSheet() {
  const m = $('#modal');
  if (m.hidden) return;
  m.hidden = true; m.innerHTML = '';
  document.documentElement.classList.remove('locked');
  const c = current; current = null;
  c?.onClose?.();
}
export const sheetOpen = () => !$('#modal').hidden;

/** Confirmation intégrée (pas de confirm() natif). */
export function confirmSheet(title, message, label = 'Confirmer', danger = true) {
  return new Promise(resolve => {
    let done = false;
    const el = openSheet(`<h2>${esc(title)}</h2>${message ? `<p class="muted">${esc(message)}</p>` : ''}
      <div class="sheet-foot"><span class="spacer"></span><button class="btn ghost" data-c="no">Annuler</button><button class="btn ${danger ? 'danger armed' : ''}" data-c="yes">${esc(label)}</button></div>`,
      { onClose: () => { if (!done) resolve(false); } });
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-c]'); if (!b) return;
      done = true; resolve(b.dataset.c === 'yes'); closeSheet();
    });
  });
}

/* ---------- champs ---------- */
function fieldHTML(f, v) {
  const id = `f-${f.k}-${++seq}`;
  f._id = id;
  const lab = `<label for="${id}">${esc(f.label)}${f.required ? '' : f.optional ? ' <span class="opt">(optionnel)</span>' : ''}</label>`;
  const ph = f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : '';
  let input = '';
  switch (f.type) {
    case 'textarea':
      input = `<textarea id="${id}"${ph} rows="${f.rows || 3}">${esc(v ?? '')}</textarea>`; break;
    case 'select':
      input = `<select id="${id}">${(typeof f.options === 'function' ? f.options() : f.options).map(([val, l]) => `<option value="${esc(val)}"${String(v ?? f.default ?? '') === String(val) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`; break;
    case 'days': {
      const set = new Set(v || []);
      return `<div class="field full" data-k="${f.k}"><span class="lab">${esc(f.label)}</span><div class="days">${WEEK_ORDER.map(d => `<label><input type="checkbox" value="${d}"${set.has(d) ? ' checked' : ''}><span>${DAYS_S[d]}</span></label>`).join('')}</div>${f.hint ? `<p class="hint">${esc(f.hint)}</p>` : ''}</div>`;
    }
    case 'color': {
      const cur = v || f.default || COLORS[0];
      return `<div class="field full" data-k="${f.k}"><span class="lab">${esc(f.label)}</span><div class="swatches">${COLORS.map((c, i) => `<label><input type="radio" name="${id}" value="${c}"${c === cur ? ' checked' : ''} aria-label="Couleur ${i + 1}"><span style="background:${c}"></span></label>`).join('')}</div></div>`;
    }
    case 'checkbox':
      return `<div class="field full" data-k="${f.k}"><label class="checkline"><input type="checkbox" id="${id}"${(v ?? f.default) ? ' checked' : ''}><span>${esc(f.label)}</span></label></div>`;
    case 'lines':
      input = `<textarea id="${id}" rows="${f.rows || 5}"${ph}>${esc((v || []).join('\n'))}</textarea>`; break;
    case 'slots': {
      const slots = Array.isArray(v) ? v : [{ day: 1, start: '09:00', end: '11:00' }];
      return `<div class="field full" data-k="${f.k}"><span class="lab">${esc(f.label)}</span><div class="slots">${slots.map(slotRow).join('')}</div><div><button type="button" class="btn sm ghost" data-ui="add-slot">${icon('plus', 14)}Ajouter un créneau</button></div></div>`;
    }
    default: {
      const t = f.type || 'text';
      const extra = (f.step ? ` step="${f.step}"` : '') + (f.min != null ? ` min="${f.min}"` : '') + (t === 'number' ? ' inputmode="decimal"' : '') + (f.list ? ` list="${id}-l"` : '');
      input = `<input id="${id}" type="${t}" value="${esc(v ?? f.default ?? '')}"${ph}${extra} autocomplete="${t === 'password' ? 'new-password' : 'off'}">` +
        (f.list ? `<datalist id="${id}-l">${(typeof f.list === 'function' ? f.list() : f.list).map(o => `<option value="${esc(o)}">`).join('')}</datalist>` : '');
    }
  }
  return `<div class="field${f.full ? ' full' : ''}" data-k="${f.k}">${lab}${input}${f.hint ? `<p class="hint">${esc(f.hint)}</p>` : ''}</div>`;
}
function slotRow(s) {
  return `<div class="slotrow" data-slot>
    <select aria-label="Jour">${WEEK_ORDER.map(d => `<option value="${d}"${+s.day === d ? ' selected' : ''}>${cap(DAYS[d])}</option>`).join('')}</select>
    <input type="time" value="${esc(s.start)}" aria-label="Début">
    <input type="time" value="${esc(s.end)}" aria-label="Fin">
    <button type="button" class="iconbtn sm" data-ui="rm-slot" aria-label="Retirer ce créneau">${icon('x', 16)}</button></div>`;
}
function readField(f, root) {
  const w = root.querySelector(`[data-k="${f.k}"]`);
  if (!w) return undefined;
  switch (f.type) {
    case 'days': return $$('input:checked', w).map(i => +i.value);
    case 'color': return (w.querySelector('input:checked') || {}).value || COLORS[0];
    case 'checkbox': return w.querySelector('input').checked;
    case 'lines': return w.querySelector('textarea').value.split('\n').map(s => s.trim()).filter(Boolean);
    case 'slots': return $$('[data-slot]', w).map(r => { const i = $$('input', r); return { day: +r.querySelector('select').value, start: i[0].value, end: i[1].value || i[0].value }; }).filter(s => s.start);
    case 'number': { const v = w.querySelector('input').value.replace(',', '.'); return v === '' ? null : Number(v); }
    default: { const el = w.querySelector('input,select,textarea'); const v = f.type === 'password' ? el.value : el.value.trim(); return v === '' ? null : v; }
  }
}
function applyVisibility(fields, root) {
  const vals = {};
  fields.forEach(f => { vals[f.k] = readField(f, root); });
  fields.forEach(f => { if (f.showIf) { const w = root.querySelector(`[data-k="${f.k}"]`); if (w) w.hidden = !f.showIf(vals); } });
}

/**
 * Formulaire générique. fields : [{k, label, type, required, full, options, showIf(vals), ...}]
 * onSubmit(values) peut renvoyer une chaîne = message d'erreur.
 */
export function openForm({ title, fields, values = {}, submitLabel = 'Enregistrer', onSubmit, onDelete, deleteLabel = 'Supprimer', onDeleteOne, intro = '' }) {
  const html = `<form class="form" novalidate><h2>${esc(title)}</h2>${intro}<div class="fields">${fields.map(f => fieldHTML(f, values[f.k])).join('')}</div>
    <p class="err" hidden></p>
    ${onDeleteOne ? `<div><button type="button" class="btn ghost sm" data-ui="delete-one">Supprimer ce jour uniquement</button></div>` : ''}
    <div class="sheet-foot">${onDelete ? `<button type="button" class="btn danger" data-ui="delete">${esc(deleteLabel)}</button>` : ''}<span class="spacer"></span><button type="button" class="btn ghost" data-ui="cancel">Annuler</button><button class="btn" type="submit">${esc(submitLabel)}</button></div></form>`;
  const sheet = openSheet(html);
  const form = sheet.querySelector('form');
  applyVisibility(fields, form);
  form.addEventListener('change', () => applyVisibility(fields, form));
  form.addEventListener('click', e => {
    const b = e.target.closest('[data-ui]'); if (!b) return;
    const a = b.dataset.ui;
    if (a === 'cancel') closeSheet();
    if (a === 'add-slot') b.closest('.field').querySelector('.slots').insertAdjacentHTML('beforeend', slotRow({ day: 1, start: '09:00', end: '10:00' }));
    if (a === 'rm-slot') b.closest('[data-slot]').remove();
    if (a === 'delete-one') { closeSheet(); withUndo(onDeleteOne); }
    if (a === 'delete') {
      if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = 'Confirmer'; return; }
      closeSheet(); withUndo(onDelete);
    }
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const vals = {};
    for (const f of fields) {
      const w = form.querySelector(`[data-k="${f.k}"]`);
      if (w && w.hidden) { vals[f.k] = null; continue; }
      vals[f.k] = readField(f, form);
      if (f.required && (vals[f.k] == null || vals[f.k] === '' || (Array.isArray(vals[f.k]) && !vals[f.k].length))) return showErr(form, `Le champ « ${f.label} » est obligatoire.`);
    }
    const btn = form.querySelector('button[type=submit]'), label = btn.textContent;
    btn.disabled = true; btn.textContent = 'Un instant…';
    let r;
    try { r = await withUndo(() => onSubmit(vals)); } catch (err) { r = err.message || String(err); }
    btn.disabled = false; btn.textContent = label;
    if (typeof r === 'string') return showErr(form, r);
    closeSheet();
  });
}
function showErr(form, msg) { const e = form.querySelector('.err'); e.textContent = msg; e.hidden = false; }

/** Barre d'onglets secondaire (Études, Quotidien…). */
export const subnav = (tabs, active) => `<nav class="subnav" aria-label="Sections">${tabs.map(([href, label]) => `<a href="#${href}"${href === active ? ' aria-current="page"' : ''}>${esc(label)}</a>`).join('')}</nav>`;

register({
  'close-sheet': () => closeSheet(),
});
