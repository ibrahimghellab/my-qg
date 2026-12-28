// Salle : programmes et choix des exercices.
import { lineId, n2 } from '../../domain/gym.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, haptic, icon, toast } from '../../ui/dom.js';
import { closeSheet, openForm, openSheet } from '../../ui/sheet.js';
import { historyOf } from './exercises.js';
import { GOAL_ID, defOf, doneLines, ensureDef, fmtD, lastRun, library, lineFor, lineOf, liveSession, load, newSession, programs, weekGoal } from './model.js';

/** Fiche d'exercice dans un programme : réglages communs (bibliothèque) + séries / répétitions propres au programme. */
/* ---------- réordonner un programme : appui long puis glisser ---------- */
(function sortable() {
  let timer = null, drag = null, sx = 0, sy = 0;
  const cancel = () => { clearTimeout(timer); timer = null; };
  const start = (li, y) => {
    const ul = li.parentElement, items = [...ul.children], r = li.getBoundingClientRect();
    drag = { li, ul, y0: y, h: r.height, from: items.indexOf(li), to: items.indexOf(li), items };
    li.classList.add('dragging'); ul.classList.add('sorting'); haptic && haptic();
  };
  const move = y => {
    const d = drag, dy = y - d.y0; d.li.style.transform = `translateY(${dy}px)`;
    const to = Math.max(0, Math.min(d.items.length - 1, d.from + Math.round(dy / d.h)));
    if (to !== d.to) { d.to = to; haptic && haptic(); }
    d.items.forEach((it, i) => { if (it === d.li) return; let off = 0; if (d.from < d.to && i > d.from && i <= d.to) off = -d.h; if (d.from > d.to && i >= d.to && i < d.from) off = d.h; it.style.transform = off ? `translateY(${off}px)` : ''; });
  };
  const end = async () => {
    const d = drag; drag = null; if (!d) return;
    d.items.forEach(it => { it.style.transform = ''; }); d.li.classList.remove('dragging'); d.ul.classList.remove('sorting');
    // Le relâcher ne doit pas ouvrir la fiche de l'exercice.
    const stop = e => { e.stopPropagation(); e.preventDefault(); }; document.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => document.removeEventListener('click', stop, { capture: true }), 400);
    if (d.from === d.to) return;
    const p = S.get(d.ul.dataset.sortP); if (!p) return;
    const ex = [...(p.exercises || [])], [m] = ex.splice(d.from, 1); ex.splice(d.to, 0, m);
    await S.save({ ...p, exercises: ex }); toast('Ordre enregistré');
  };
  const pt = e => e.touches ? e.touches[0] : e;
  const down = e => {
    const li = e.target.closest?.('.sortable > li'); if (!li || (e.button != null && e.button !== 0)) return;
    const t = pt(e); sx = t.clientX; sy = t.clientY; cancel();
    timer = setTimeout(() => { timer = null; start(li, sy); }, 380);
  };
  const mv = e => {
    const t = pt(e);
    if (timer && Math.hypot(t.clientX - sx, t.clientY - sy) > 8) cancel();
    if (drag) { e.preventDefault(); move(t.clientY); }
  };
  document.addEventListener('touchstart', down, { passive: true });
  document.addEventListener('touchmove', mv, { passive: false });
  document.addEventListener('touchend', () => { cancel(); end(); });
  document.addEventListener('touchcancel', () => { cancel(); end(); });
  document.addEventListener('mousedown', down);
  document.addEventListener('mousemove', e => drag && mv(e));
  document.addEventListener('mouseup', () => { cancel(); end(); });
  document.addEventListener('contextmenu', e => { if (e.target.closest?.('.sortable > li')) e.preventDefault(); });
})();

/** Bibliothèque d'exercices : on coche ceux à mettre dans la séance (ajout en fin de liste), recherche en haut. */
function libPicker(p) {
  const inProg = new Set((p.exercises || []).map(lineId));
  const rows = library().map(d => `<li><button class="lib-row${inProg.has(d.exId) ? ' on' : ''}" aria-pressed="${inProg.has(d.exId)}" data-action="gym-lib-add" data-p="${esc(p.id)}" data-ex="${esc(d.exId)}" data-q="${esc((d.name || '').toLowerCase())}">
    <span class="lib-ck" aria-hidden="true">${icon('check', 14)}</span><span class="lib-n">${esc(d.name)}</span><span class="muted">${esc(load(d))}</span></button></li>`).join('');
  const sh = openSheet(`<h2>Ajouter à ${esc(p.title)}</h2><p class="hint">Touche un exercice pour l’ajouter à la fin (touche encore pour le retirer). Tu changes l’ordre ensuite en restant appuyé dessus.</p>
    <input type="search" class="lib-q" placeholder="Rechercher un exercice" aria-label="Rechercher un exercice">
    <ul class="lib-list">${rows || '<li class="empty">Ta bibliothèque est vide.</li>'}</ul>
    <div class="acts"><button class="btn ghost" data-action="gym-lib-new" data-p="${esc(p.id)}">${icon('plus', 14)}Nouvel exercice</button><button class="btn" data-action="close-sheet">Terminé</button></div>`);
  sh.querySelector('.lib-q')?.addEventListener('input', e => { const q = e.target.value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); sh.querySelectorAll('.lib-row').forEach(b => { b.parentElement.hidden = !!q && !b.dataset.q.normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(q); }); });
}
function exForm(p, ex) {
  const inProg = new Set((p.exercises || []).map(lineId)), pickable = library().filter(d => !inProg.has(d.exId));
  openForm({
    title: ex ? ex.name : 'Ajouter un exercice', submitLabel: ex ? 'Enregistrer' : 'Ajouter',
    intro: ex ? historyOf(ex) : '<p class="hint">Choisis un exercice déjà enregistré (son historique et ses charges le suivent), ou crée-en un nouveau.</p>',
    values: ex ? { ...ex, rest: ex.rest ? String(ex.rest) : '', weight: ex.weight == null ? '' : String(Math.abs(ex.weight)).replace('.', ',') } : { sets: 3, reps: '10', pick: '' },
    fields: [
      ...(ex || !pickable.length ? [] : [{ k: 'pick', label: 'Exercice de ta bibliothèque', type: 'select', full: true, options: [['', 'Nouvel exercice…'], ...pickable.map(d => [d.exId, d.name])] }]),
      { k: 'name', label: ex ? 'Exercice' : 'Nom (nouvel exercice)', required: !!ex, full: true },
      { k: 'sets', label: 'Séries', type: 'number', min: 1, step: '1', default: 3 },
      { k: 'reps', label: 'Répétitions', placeholder: '10 ou 8-12' },
      { k: 'weight', label: 'Charge de départ (tant qu’il n’y a pas d’historique)', optional: true, placeholder: 'Ex. 50 ou 12,5' },
      { k: 'perSide', label: 'Charge par côté (barre, machine à disques)', type: 'checkbox' },
      { k: 'assist', label: 'Assistance (tractions, dips assistés)', type: 'checkbox' },
      { k: 'rest', label: 'Repos entre les séries', type: 'select', options: [['', 'Automatique selon l’exercice'], ['45', '45 s'], ['60', '1 min'], ['75', '1 min 15'], ['90', '1 min 30'], ['120', '2 min'], ['150', '2 min 30'], ['180', '3 min'], ['240', '4 min']], full: true },
      { k: 'note', label: 'Note / technique', type: 'textarea', optional: true, full: true },
    ],
    deleteLabel: 'Retirer du programme',
    onDelete: ex ? async () => { await S.save({ ...p, exercises: p.exercises.filter(x => lineId(x) !== ex.id) }); toast('Exercice retiré du programme (il reste dans ta bibliothèque)'); } : null,
    onSubmit: async v => {
      const line = { sets: Math.max(1, Math.round(+v.sets || 3)), reps: String(v.reps || '10').trim() };
      const fiche = { perSide: !!v.perSide, assist: !!v.assist, rest: +v.rest || null, note: (v.note || '').trim(), weight: n2(v.weight) == null ? null : (v.assist ? -Math.abs(n2(v.weight)) : n2(v.weight)) };
      let exId = ex?.id || v.pick;
      if (exId) {
        const d = defOf(exId) || { id: 'gx-' + exId, kind: 'gymex', exId, name: ex?.name };
        // Exercice choisi dans la bibliothèque : on garde sa fiche telle quelle.
        if (ex) await S.save({ ...d, ...fiche, name: v.name.trim() || d.name });
      } else {
        const name = (v.name || '').trim(); if (!name) return 'Choisis un exercice de ta bibliothèque ou donne un nom au nouvel exercice.';
        exId = await ensureDef(name, fiche);
      }
      await S.save({ ...p, exercises: ex ? p.exercises.map(x => lineId(x) === ex.id ? { exId, ...line } : x) : [...(p.exercises || []), { exId, ...line }] });
      toast(ex ? 'Exercice mis à jour' : 'Exercice ajouté');
    },
  });
}

/* ---------- composer une séance, ajouter un exercice, mettre à jour une séance habituelle ---------- */
export const pick = { ids: [], multi: true };
/** Liste des exercices de la bibliothèque, les plus récemment faits en premier, avec un champ de recherche. */
export function pickList(exclude = new Set()) {
  const rows = library().filter(d => !exclude.has(d.exId)).map(d => ({ d, r: lastRun(d.exId) }))
    .sort((a, b) => (b.r?.s.endedAt || 0) - (a.r?.s.endedAt || 0) || a.d.name.localeCompare(b.d.name, 'fr'));
  return `<div class="field full"><input type="search" id="gymPickQ" placeholder="Rechercher un exercice" autocomplete="off" aria-label="Rechercher un exercice"></div>
    <ul class="list pick-list">${rows.map(({ d, r }) => `<li class="row" data-name="${esc(d.name.toLowerCase())}"><button class="row-main pick-row" data-action="gym-pick" data-id="${esc(d.exId)}"><span class="pick-n" aria-hidden="true"></span><span class="pick-t"><span class="row-title">${esc(d.name)}</span><span class="row-meta">${r ? `${esc(fmtD(r.s.date))} · ${esc(load(r.e, r.w))}` : 'jamais fait'}</span></span></button></li>`).join('')}</ul>`;
}
export function wirePick(el) {
  const q = el.querySelector('#gymPickQ');
  q?.addEventListener('input', () => { const t = q.value.trim().toLowerCase(); el.querySelectorAll('.pick-list li').forEach(li => { li.hidden = !!t && !li.dataset.name.includes(t); }); });
  refreshPick();
}
export function refreshPick() {
  document.querySelectorAll('#modal .pick-row').forEach(b => { const i = pick.ids.indexOf(b.dataset.id); b.classList.toggle('on', i >= 0); b.querySelector('.pick-n').innerHTML = i >= 0 ? (pick.multi ? String(i + 1) : icon('check', 12)) : ''; });
  const go = document.getElementById('gymPickGo'); if (go) { go.disabled = !pick.ids.length; go.textContent = pick.multi ? `Commencer${pick.ids.length ? ` (${pick.ids.length})` : ''}` : 'Ajouter'; }
}
function composeSheet(ids = [], title = 'Séance libre') {
  Object.assign(pick, { ids: [...ids], multi: true });
  const el = openSheet(`<h2>Composer une séance</h2>
    <label class="field full"><span class="lab">Nom</span><input id="gymCmpT" value="${esc(title)}" autocomplete="off"></label>
    <p class="hint">Touche les exercices dans l'ordre où tu veux les faire. Les charges de départ suivent ton historique.</p>
    ${pickList()}
    <div class="sheet-foot"><span class="spacer"></span><button class="btn ghost" data-action="close-sheet">Annuler</button><button class="btn" id="gymPickGo" data-action="gym-compose-go">Commencer</button></div>`);
  wirePick(el);
}

register({
  'gym-compose': () => { if (!liveSession()) composeSheet(); },
  'gym-redo': el => { const s = S.get(el.dataset.id); if (!s || liveSession()) return; closeSheet(); composeSheet(doneLines(s).map(l => l.exId).filter(defOf), s.title); },
  'gym-pick': el => {
    const id = el.dataset.id, i = pick.ids.indexOf(id);
    if (pick.multi) { if (i >= 0) pick.ids.splice(i, 1); else pick.ids.push(id); }
    else { pick.ids = i >= 0 ? [] : [id]; const n = document.getElementById('gymNewEx'); if (n && pick.ids.length) n.value = ''; }
    haptic(); refreshPick();
  },
  'gym-compose-go': async () => {
    if (!pick.ids.length || liveSession()) return;
    const title = (document.getElementById('gymCmpT')?.value || '').trim() || 'Séance libre';
    await S.save(newSession({ id: null, title, lines: pick.ids.map(lineFor) })); closeSheet(); location.hash = 'salle/seance';
  },
  'gym-ex-edit': el => { const p = S.get(el.dataset.p); const l = p?.exercises.find(x => lineId(x) === el.dataset.id); if (l) exForm(p, lineOf(l)); },
  'gym-ex-add': el => { const p = S.get(el.dataset.p); if (p) libPicker(p); },
  'gym-lib-add': async el => {
    const p = S.get(el.dataset.p), exId = el.dataset.ex; if (!p || !exId) return;
    const has = (p.exercises || []).some(x => lineId(x) === exId);
    if (has) { await S.save({ ...p, exercises: p.exercises.filter(x => lineId(x) !== exId) }); el.classList.remove('on'); el.setAttribute('aria-pressed', 'false'); return; }
    // Séries et répétitions : celles d'un autre programme qui contient déjà cet exercice, sinon 3 × 10.
    const other = programs().flatMap(q => q.exercises || []).find(x => lineId(x) === exId);
    await S.save({ ...p, exercises: [...(p.exercises || []), { exId, sets: other?.sets || 3, reps: other?.reps || '10' }] });
    el.classList.add('on'); el.setAttribute('aria-pressed', 'true'); haptic && haptic();
  },
  'gym-lib-new': el => { const p = S.get(el.dataset.p); if (p) exForm(p, null); },
  'gym-prog-add': () => openForm({ title: 'Nouveau programme', fields: [{ k: 'title', label: 'Nom', required: true, full: true, placeholder: 'Ex. Épaules abdos' }], submitLabel: 'Créer',
    onSubmit: async v => { await S.save({ kind: 'gymprog', title: v.title.trim(), order: programs().length, exercises: [] }); toast('Programme créé : ajoute ses exercices'); } }),
  'gym-prog-edit': el => {
    const p = S.get(el.dataset.id); if (!p) return;
    openForm({ title: 'Programme', values: { title: p.title, goal: weekGoal() }, fields: [
      { k: 'title', label: 'Nom', required: true, full: true },
      { k: 'goal', label: 'Objectif de séances de salle par semaine (tous programmes)', type: 'number', min: 1, step: '1', full: true },
    ], onDelete: async () => { await S.remove(p.id); toast('Programme supprimé'); },
    onSubmit: async v => { await S.save({ ...p, title: v.title.trim() }); const g = S.get(GOAL_ID); if (g && +v.goal > 0) await S.save({ ...g, target: Math.round(+v.goal), title: `${Math.round(+v.goal)} séances de salle` }); toast('Enregistré'); } });
  },
});
