// Santé : repas par photo, par phrase ou à la main, et plats enregistrés.
import { num } from '../../domain/format.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, haptic, icon, toast } from '../../ui/dom.js';
import { closeSheet, openForm, openSheet } from '../../ui/sheet.js';
import { dishRow } from './blocks.js';
import { day } from './journal.js';
import { MEALS, dishesSorted, mealNow, norm, sum } from './model.js';

/* ---------- photo -> JPEG réduit ---------- */
function shrink(file, max = 1024) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve({ data: c.toDataURL('image/jpeg', 0.8), url });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Image illisible')); };
    img.src = url;
  });
}
async function analyze(body) {
  if (!S.supa || !S.session) throw new Error('Connecte-toi (Plus > Réglages) pour analyser les photos.');
  const { data, error } = await S.supa.functions.invoke('food', { body });
  if (error) { let m = 'L’analyse ne répond pas, réessaie.'; try { const j = await error.context?.json(); if (j?.error) m = j.error; } catch {} throw new Error(m); }
  return data;
}

/* ---------- éditeur de repas (après analyse, saisie, modification) ---------- */
const CONF = { haute: 'Estimation fiable', moyenne: 'Estimation moyenne', basse: 'Estimation incertaine' };
export function mealEditor({ meal = null, result = null, photo = null, text = '', source = null, dish = null, dishId = null } = {}) {
  const m = dish ? { title: dish.title, items: dish.items, source: 'plat' } : meal || { date: day || today(), mealType: mealNow(), title: result?.title || '', items: result?.items?.length ? result.items : [{ name: '', grams: 0, kcal: 0, protein: 0, carbs: 0, fat: 0 }], source: source || (photo ? 'photo' : result ? 'texte' : 'manuel') };
  let items = m.items.map(i => ({ ...i, base: { ...i } }));
  const row = (i, k) => `<div class="mi-row" data-i="${k}"><input class="mi-name" value="${esc(i.name)}" placeholder="Aliment" aria-label="Aliment"><label class="mi-num"><input class="mi-g" inputmode="decimal" value="${i.grams || ''}" aria-label="Grammes"><span>g</span></label><label class="mi-num"><input class="mi-k" inputmode="decimal" value="${i.kcal || ''}" aria-label="Calories"><span>kcal</span></label><button type="button" class="iconbtn sm" data-m="rm" aria-label="Retirer">${icon('x', 14)}</button></div>`;
  const sheet = openSheet(`<form class="form meal-form" novalidate><h2>${dish ? 'Modifier le plat' : meal ? 'Modifier le repas' : 'Ajouter le repas'}</h2>
    ${photo ? `<img class="meal-photo" src="${photo}" alt="">` : ''}
    ${result && (CONF[result.confidence] || result.note) ? `<p class="muted">${[CONF[result.confidence], result.note].filter(Boolean).map(esc).join(' · ')}</p>` : ''}
    <div class="fields">
      <div class="field full"><label for="mTitle">Nom</label><input id="mTitle" value="${esc(m.title)}" placeholder="Ex. Poulet curry et riz"></div>
      ${dish ? '' : `<div class="field"><label for="mType">Repas</label><select id="mType">${MEALS.map(([k, l]) => `<option value="${k}"${k === m.mealType ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field"><label for="mDate">Date</label><input id="mDate" type="date" value="${esc(m.date)}"></div>`}
    </div>
    <div class="mi-list"></div>
    <div class="mi-foot"><button type="button" class="btn sm ghost" data-m="add">${icon('plus', 14)}Ajouter un aliment</button><span class="spacer"></span><b class="mono" id="mTotal"></b></div>
    ${(photo || result) && source !== 'code-barres' && source !== 'plat' ? `<div class="field full"><label for="mHint">Corriger l'estimation <span class="opt">(optionnel)</span></label><div class="quick-in"><input id="mHint" value="${esc(text)}" placeholder="Ex. 300 g de riz, sans sauce"><button type="button" class="btn sm" data-m="redo">Recalculer</button></div></div>` : ''}
    <p class="hint">Changer les grammes recalcule les calories de l'aliment.</p>
    ${dish || meal?.dishId || dishId ? '' : `<label class="checkline"><input type="checkbox" id="mSave"><span>Enregistrer dans « Mes plats » pour le rajouter en un geste la prochaine fois</span></label>`}
    <p class="err" hidden></p>
    <div class="sheet-foot">${meal || dish ? '<button type="button" class="btn danger" data-m="del">Supprimer</button>' : ''}<span class="spacer"></span><button type="button" class="btn ghost" data-m="cancel">Annuler</button><button class="btn" type="submit">Enregistrer</button></div></form>`, { onClose: () => { if (photo) URL.revokeObjectURL(photo); } });
  const form = sheet.querySelector('form'), list = form.querySelector('.mi-list');
  const draw = () => { list.innerHTML = items.map(row).join(''); total(); };
  const total = () => { form.querySelector('#mTotal').textContent = `${num(items.reduce((a, i) => a + (+i.kcal || 0), 0), 0)} kcal`; };
  draw();
  list.addEventListener('input', e => {
    const r = e.target.closest('[data-i]'); if (!r) return;
    const it = items[+r.dataset.i], v = +String(e.target.value).replace(',', '.') || 0;
    if (e.target.classList.contains('mi-name')) it.name = e.target.value;
    if (e.target.classList.contains('mi-k')) { it.kcal = v; it.base = { ...it }; }
    if (e.target.classList.contains('mi-g')) {
      const b = it.base; it.grams = v;
      if (b && b.grams > 0) { const k = v / b.grams; ['kcal', 'protein', 'carbs', 'fat', 'fiber'].forEach(x => { it[x] = Math.round((+b[x] || 0) * k); }); r.querySelector('.mi-k').value = it.kcal || ''; }
    }
    total();
  });
  form.addEventListener('click', async e => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    const a = b.dataset.m;
    if (a === 'cancel') closeSheet();
    if (a === 'add') { items.push({ name: '', grams: 0, kcal: 0, protein: 0, carbs: 0, fat: 0, base: null }); draw(); list.querySelector('.mi-row:last-child .mi-name').focus(); }
    if (a === 'rm') { items.splice(+b.closest('[data-i]').dataset.i, 1); draw(); }
    if (a === 'del') { if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = 'Confirmer'; return; } await S.remove((dish || meal).id); closeSheet(); toast(dish ? 'Plat retiré de « Mes plats »' : 'Repas supprimé'); }
    if (a === 'redo') {
      const hint = form.querySelector('#mHint').value.trim();
      b.disabled = true; b.textContent = 'Analyse…';
      try {
        const r = await analyze({ image: sheet._img || undefined, text: hint || (!sheet._img ? form.querySelector('#mTitle').value : '') });
        items = r.items.map(i => ({ ...i, base: { ...i } }));
        if (!form.querySelector('#mTitle').value || result) form.querySelector('#mTitle').value = r.title;
        draw();
      } catch (err) { toast(err.message); }
      b.disabled = false; b.textContent = 'Recalculer';
    }
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const clean = items.filter(i => i.name.trim() || +i.kcal).map(({ base, ...i }) => ({ ...i, name: i.name.trim() || 'Aliment' }));
    if (!clean.length) { const er = form.querySelector('.err'); er.textContent = 'Ajoute au moins un aliment.'; er.hidden = false; return; }
    const title = form.querySelector('#mTitle').value.trim() || clean.map(i => i.name).slice(0, 2).join(', ');
    const tot = { items: clean, kcal: sum(clean, 'kcal'), protein: sum(clean, 'protein'), carbs: sum(clean, 'carbs'), fat: sum(clean, 'fat'), ...(clean.some(i => i.fiber != null) ? { fiber: sum(clean, 'fiber') } : {}) };
    if (dish) { await S.save({ ...dish, title, ...tot }); haptic(); closeSheet(); toast('Plat mis à jour'); return; }
    let link = meal?.dishId || dishId || null;
    if (form.querySelector('#mSave')?.checked) {
      const same = S.all('dish').find(d => norm(d.title) === norm(title));
      const d = await S.save({ ...(same || { kind: 'dish', uses: 0 }), title, ...tot, uses: (same?.uses || 0) + 1, lastUsed: Date.now() });
      link = d.id;
    } else if (dishId && !meal) { const d = S.get(dishId); if (d) await S.save({ ...d, uses: (d.uses || 0) + 1, lastUsed: Date.now() }); }
    await S.save({ ...(meal || {}), kind: 'meal', source: m.source, dishId: link, title, mealType: form.querySelector('#mType').value, date: form.querySelector('#mDate').value || today(), ...tot });
    haptic(); closeSheet(); toast(form.querySelector('#mSave')?.checked ? 'Repas enregistré et ajouté à « Mes plats »' : 'Repas enregistré');
  });
  return sheet;
}
async function addDish(d) {
  await S.save({ kind: 'meal', source: 'plat', dishId: d.id, title: d.title, mealType: mealNow(), date: day || today(), items: d.items, kcal: d.kcal, protein: d.protein, carbs: d.carbs, fat: d.fat, ...(d.fiber != null ? { fiber: d.fiber } : {}) });
  await S.save({ ...d, uses: (d.uses || 0) + 1, lastUsed: Date.now() });
  haptic(); toast(`${d.title} ajouté (${num(d.kcal, 0)} kcal)`);
}

function loadingSheet(msg, photo) {
  return openSheet(`<h2>${esc(msg)}</h2>${photo ? `<img class="meal-photo" src="${photo}" alt="">` : ''}<p class="muted">Quelques secondes…</p><span class="meter"><i class="loading-bar"></i></span>`);
}
/** Estime un repas décrit en texte puis ouvre la fiche à valider. */
export async function describeMeal(text) {
  loadingSheet('Estimation du repas');
  try { const r = await analyze({ text }); mealEditor({ result: r }); } catch (e) { closeSheet(); toast(e.message); }
}

register({
  'h-photo': async input => {
    const f = input.files && input.files[0]; input.value = '';
    if (!f) return;
    let img;
    try { img = await shrink(f); } catch (e) { toast(e.message); return; }
    loadingSheet('Analyse du plat', img.url);
    try {
      const r = await analyze({ image: img.data });
      const s = mealEditor({ result: r, photo: img.url });
      s._img = img.data;
    } catch (e) { closeSheet(); URL.revokeObjectURL(img.url); toast(e.message); }
  },
  'h-describe': () => {
    openForm({ title: 'Décrire un repas', fields: [{ k: 'text', label: 'Ce que tu as mangé', type: 'textarea', required: true, full: true, placeholder: 'Ex. Un grec frites avec un coca, ou 2 œufs, 2 tartines de beurre et un café au lait' }],
      submitLabel: 'Estimer', onSubmit: async v => {
        const r = await analyze({ text: v.text });
        setTimeout(() => mealEditor({ result: r, text: '' }), 0);
      } });
  },
  'h-manual': () => mealEditor(),
  'dish-add': async el => { const d = S.get(el.dataset.id); if (!d) return; if (el.closest('#modal')) closeSheet(); await addDish(d); },
  'dish-open': el => {
    const d = S.get(el.dataset.id); if (!d) return;
    // Ouvre le plat pour ajuster la portion avant de l'ajouter ; « Modifier le plat » change la fiche enregistrée.
    const s = mealEditor({ result: { title: d.title, items: d.items }, source: 'plat', dishId: d.id });
    s.querySelector('.sheet-foot').insertAdjacentHTML('afterbegin', `<button type="button" class="btn ghost sm" data-action="dish-edit" data-id="${esc(d.id)}">Modifier le plat</button>`);
  },
  'dish-edit': el => { const d = S.get(el.dataset.id); if (d) mealEditor({ dish: d }); },
  'dish-all': () => {
    const sheet = openSheet(`<h2>Mes plats</h2><div class="field"><label for="dishQ">Rechercher</label><input id="dishQ" autocomplete="off" placeholder="Riz, poulet…"></div><ul class="list" id="dishL"></ul>
      <div class="sheet-foot"><span class="spacer"></span><button class="btn ghost" data-c="close">Fermer</button></div>`);
    const draw = q => { sheet.querySelector('#dishL').innerHTML = dishesSorted().filter(d => !q || norm(d.title).includes(norm(q))).map(dishRow).join('') || '<p class="empty">Aucun plat.</p>'; };
    draw('');
    sheet.querySelector('#dishQ').addEventListener('input', e => draw(e.target.value));
    sheet.querySelector('[data-c=close]').addEventListener('click', closeSheet);
  },
  'h-meal': el => { const m = S.get(el.dataset.id); if (m) mealEditor({ meal: m }); },
}, { noUndo: ['h-photo'] });
