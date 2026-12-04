// « Salle » : programmes de musculation, séance en direct (séries, charges, repos), historique et progression.
// Une séance terminée crée une activité « Musculation » (calories) et compte pour l'objectif « 3 séances par semaine ».
import * as S from '../store.js';
import { esc, icon, today, num, toast, haptic, plural } from '../util.js';
import { addDays, diffDays, goalKey, sportKcal } from '../schedule.js';
import { register } from '../actions.js';
import { openForm, openSheet, closeSheet, confirmSheet, subnav } from '../ui.js';
import { currentKg } from './health.js';

const TABS = [['salle', 'Séances'], ['salle/historique', 'Historique']];
const GOAL_ID = 'goal-salle';
const REST = 90; // secondes de repos par défaut
/** Repos conseillé selon l'exercice : polyarticulaire lourd 2 min 30, intermédiaire 2 min, isolation 1 min 15, mollets/abdos 1 min. */
export function restFor(name = '') {
  const t = name.toLowerCase();
  if (/(développé|developpe|couché|squat|soulevé|leg press|traction|tirage|rowing|hip thrust|dips)/.test(t)) return 150;
  if (/(shoulder|militaire|presse|press|fente|ischio|hamstring|leg curl)/.test(t)) return 120;
  if (/(mollet|crunch|abdo|gainage|planche)/.test(t)) return 60;
  return 75;
}
const restOf = ex => +ex.rest || restFor(ex.name);
const fmtRest = sec => `${Math.floor(sec / 60)} min${sec % 60 ? ' ' + String(sec % 60).padStart(2, '0') : ''}`;
const n2 = v => { const x = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(x) ? x : null; };
const fmtKg = v => v == null || v === '' ? '' : `${num(v, 2)}`;

export const programs = () => S.all('gymprog').sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || (a.title || '').localeCompare(b.title || '', 'fr'));
const sessions = () => S.all('gymsession').filter(s => s.status === 'done').sort((a, b) => (b.endedAt || 0) - (a.endedAt || 0));
export const liveSession = () => S.all('gymsession').find(s => s.status === 'live') || null;
const mondayOf = d => addDays(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7));
export function weekCount(d = today()) { const m = mondayOf(d); return sessions().filter(s => s.date >= m && s.date <= addDays(m, 6)).length; }
const weekGoal = () => +(S.get(GOAL_ID)?.target) || 3;

/** Charge affichée : « 50 kg », « 10 kg / côté », « assistance 11,3 kg ». */
function load(ex, w = ex.weight) {
  if (w == null || w === '') return ex.assist ? 'assistance ?' : 'charge libre';
  if (ex.assist) return `assistance ${fmtKg(Math.abs(w))} kg`;
  return `${fmtKg(w)} kg${ex.perSide ? ' / côté' : ''}`;
}
const repRange = r => { const m = String(r || '').match(/(\d+)\s*[-–à]\s*(\d+)/); const one = parseInt(r, 10); return m ? [+m[1], +m[2]] : Number.isFinite(one) ? [one, one] : [8, 12]; };

/** Dernière exécution d'un exercice (séance terminée). */
function lastOf(exId, before = Infinity) {
  for (const s of sessions()) { if ((s.endedAt || 0) >= before) continue; const e = (s.ex || []).find(x => x.exId === exId && (x.sets || []).some(t => t.ok)); if (e) return { s, e }; }
  return null;
}
/** Conseil de progression : toutes les séries validées au haut de la fourchette → on monte la charge. */
function advice(ex) {
  const l = lastOf(ex.id); if (!l) return null;
  const done = l.e.sets.filter(t => t.ok), [, hi] = repRange(ex.reps);
  if (done.length < (+ex.sets || 3)) return null;
  if (done.every(t => (+t.r || 0) >= hi)) {
    const step = ex.perSide ? 1.25 : 2.5, w = n2(done[done.length - 1].w);
    if (w == null) return 'Toutes les séries réussies : augmente un peu la difficulté.';
    return ex.assist ? `Toutes les séries à ${hi} : réduis l'assistance à ${fmtKg(Math.max(0, Math.abs(w) - 2.5))} kg.` : `Toutes les séries à ${hi} : passe à ${fmtKg(w + step)} kg${ex.perSide ? ' / côté' : ''}.`;
  }
  return null;
}
const lastLine = ex => { const l = lastOf(ex.id); if (!l) return ''; const d = l.e.sets.filter(t => t.ok); return `Dernière fois (${new Date(l.s.date + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}) : ${d.map(t => t.r).join(' · ')} × ${load(l.e, d[d.length - 1]?.w)}`; };

/* ---------- vues ---------- */
export function renderGym(arg) {
  const head = `<a class="back" href="#plus">${icon('chev-l', 16)}Plus</a>${arg === 'seance' ? '' : subnav(TABS, arg ? 'salle/' + arg : 'salle')}`;
  if (arg === 'seance') return head + renderLive();
  if (arg === 'historique') return head + renderHistory();
  return head + renderHome();
}

function renderHome() {
  const live = liveSession(), wk = weekCount(), goal = weekGoal();
  let h = live ? `<a class="banner offer-banner" href="#salle/seance">${icon('flame', 20)}<div><b>Séance en cours : ${esc(live.title)}</b><span>Reprendre</span></div>${icon('chev-r', 18)}</a>` : '';
  h += `<section class="panel"><div class="panel-h"><h3>Cette semaine</h3><span class="n">${wk} / ${goal}</span></div>
    <span class="meter"><i class="${wk >= goal ? 'good' : 'mid'}" style="width:${Math.min(100, wk / goal * 100)}%"></i></span>
    <p class="muted">${wk >= goal ? 'Objectif atteint, bravo.' : `Encore ${plural(goal - wk, 'séance')} pour tenir ton objectif (le grappling est compté à part).`}</p></section>`;
  const progs = programs();
  h += progs.map(p => {
    const last = sessions().find(s => s.progId === p.id);
    return `<section class="panel gym-prog"><div class="panel-h"><h3>${esc(p.title)}</h3><button class="link" data-action="gym-prog-edit" data-id="${esc(p.id)}">Modifier</button></div>
      <p class="row-meta"><span>${plural((p.exercises || []).length, 'exercice')}</span><span>${last ? `dernière fois ${esc(ago(last.date))}` : 'jamais faite'}</span></p>
      <ul class="list">${(p.exercises || []).map(ex => { const a = advice(ex); return `<li class="row"><button class="row-main" data-action="gym-ex-edit" data-p="${esc(p.id)}" data-id="${esc(ex.id)}"><span class="row-title">${esc(ex.name)}</span><span class="row-meta"><span class="mono">${esc(String(ex.sets || 3))} × ${esc(String(ex.reps || '10'))}</span><span>${esc(load(ex))}</span><span>repos ${fmtRest(restOf(ex))}</span>${a ? `<span class="tag ok">${esc('à monter')}</span>` : ''}${ex.note ? `<span>${esc(ex.note)}</span>` : ''}</span></button></li>`; }).join('')}</ul>
      <div class="acts"><button class="btn" data-action="gym-start" data-id="${esc(p.id)}"${live ? ' disabled' : ''}>${icon('flame', 16)}Commencer</button><button class="btn ghost sm" data-action="gym-ex-add" data-p="${esc(p.id)}">Ajouter un exercice</button></div></section>`;
  }).join('');
  h += `<div class="acts"><button class="btn ghost" data-action="gym-prog-add">Nouveau programme</button></div>`;
  return h;
}
const ago = d => { const k = diffDays(d, today()); return k === 0 ? "aujourd'hui" : k === 1 ? 'hier' : `il y a ${k} jours`; };

function renderLive() {
  const s = liveSession();
  if (!s) return `<div class="welcome"><h3>Aucune séance en cours</h3><p><a href="#salle">Choisis un programme</a> pour commencer.</p></div>`;
  const mins = Math.max(1, Math.round((Date.now() - s.startedAt) / 60000));
  const prog = S.get(s.progId);
  let h = `<section class="panel"><div class="panel-h"><h3>${esc(s.title)}</h3><span class="n" id="gymClock">${mins} min</span></div>
    <p class="muted">Remplis chaque série puis coche-la : le minuteur de repos se lance, avec une durée adaptée à chaque exercice.</p></section>`;
  h += (s.ex || []).map((e, ei) => {
    const ex = (prog?.exercises || []).find(x => x.id === e.exId) || e;
    const a = advice(ex), ll = lastLine(ex);
    return `<section class="panel gym-ex"><div class="panel-h"><h3>${esc(e.name)}</h3><span class="n mono">${esc(String(e.target || ''))}</span></div>
      <p class="hint">Repos : ${fmtRest(restOf(ex))}</p>${ex.note ? `<p class="hint">${esc(ex.note)}</p>` : ''}${ll ? `<p class="hint">${esc(ll)}</p>` : ''}${a ? `<p class="hint good-txt">${esc(a)}</p>` : ''}
      <div class="sets">${(e.sets || []).map((t, si) => `<div class="set${t.ok ? ' ok' : ''}"><span class="set-n">${si + 1}</span>
        <label><input inputmode="numeric" data-change="gym-set" data-e="${ei}" data-s="${si}" data-f="r" value="${esc(t.r ?? '')}" aria-label="Répétitions"><small>reps</small></label>
        <label><input inputmode="decimal" data-change="gym-set" data-e="${ei}" data-s="${si}" data-f="w" value="${esc(t.w == null ? '' : String(t.w).replace('.', ','))}" aria-label="Charge"><small>${e.assist ? 'kg assist.' : e.perSide ? 'kg/côté' : 'kg'}</small></label>
        <button class="check${t.ok ? ' on' : ''}" data-action="gym-set-ok" data-e="${ei}" data-s="${si}" aria-label="Série faite">${icon('check', 18)}</button></div>`).join('')}</div>
      <div class="acts"><button class="btn ghost sm" data-action="gym-set-add" data-e="${ei}">+ Série</button>${(e.sets || []).length > 1 ? `<button class="btn ghost sm" data-action="gym-set-del" data-e="${ei}">− Série</button>` : ''}</div></section>`;
  }).join('');
  h += `<div class="acts gym-end"><button class="btn" data-action="gym-finish">Terminer la séance</button><button class="btn ghost" data-action="gym-cancel">Abandonner</button></div>
    <div id="gymRest" class="gym-rest" hidden><span>Repos</span><b class="mono" id="gymRestT"></b><button class="btn sm ghost" data-action="gym-rest-stop">Passer</button></div>`;
  setTimeout(tickClock, 0);
  return h;
}

function renderHistory() {
  const list = sessions();
  if (!list.length) return `<div class="welcome"><h3>Pas encore de séance</h3><p>Tes séances terminées apparaîtront ici, avec les charges et les répétitions.</p></div>`;
  return `<ul class="list panel">${list.slice(0, 60).map(s => {
    const sets = (s.ex || []).flatMap(e => (e.sets || []).filter(t => t.ok));
    return `<li class="row"><button class="row-main" data-action="gym-sess" data-id="${esc(s.id)}"><span class="row-title">${esc(s.title)}</span><span class="row-meta"><span>${esc(new Date(s.date + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }))}</span><span>${s.minutes} min</span><span>${plural(sets.length, 'série')}</span></span></button></li>`;
  }).join('')}</ul>`;
}

/* ---------- minuteurs ---------- */
let clock = null, rest = null, restEnd = 0;
function tickClock() {
  clearInterval(clock);
  clock = setInterval(() => {
    const s = liveSession(), el = document.getElementById('gymClock');
    if (!s || !el) return clearInterval(clock);
    el.textContent = `${Math.max(1, Math.round((Date.now() - s.startedAt) / 60000))} min`;
  }, 15000);
  if (restEnd > Date.now()) showRest();
}
function showRest() {
  clearInterval(rest);
  const box = document.getElementById('gymRest'), t = document.getElementById('gymRestT');
  if (!box) return;
  const upd = () => {
    const left = Math.round((restEnd - Date.now()) / 1000);
    if (left <= 0) { box.hidden = true; clearInterval(rest); haptic(); toast('Repos terminé : série suivante'); return; }
    box.hidden = false; t.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  };
  upd(); rest = setInterval(upd, 1000);
}

/* ---------- actions ---------- */
const saveLive = s => S.save({ ...s });
function newSession(p) {
  return {
    kind: 'gymsession', status: 'live', progId: p.id, title: p.title, date: today(), startedAt: Date.now(),
    ex: (p.exercises || []).map(ex => {
      const l = lastOf(ex.id), [lo] = repRange(ex.reps), n = Math.max(1, +ex.sets || 3);
      const prev = l ? l.e.sets.filter(t => t.ok) : [];
      return { exId: ex.id, name: ex.name, target: `${n} × ${ex.reps || '10'}`, perSide: !!ex.perSide, assist: !!ex.assist,
        sets: [...Array(n)].map((_, i) => ({ r: prev[i]?.r ?? lo, w: ex.weight ?? prev[i]?.w ?? null, ok: false })) };
    }),
  };
}
async function finish(s) {
  const minutes = Math.min(180, Math.max(10, Math.round((Date.now() - s.startedAt) / 60000)));
  const w = { kind: 'workout', sport: 'muscu', intensity: 'normal', minutes, date: s.date, note: s.title, gymSessionId: s.id };
  w.kcal = sportKcal(w, currentKg() || 70);
  const wo = await S.save(w);
  // Les charges réussies deviennent les charges du programme pour la prochaine fois.
  const p = S.get(s.progId);
  if (p) {
    const exs = (p.exercises || []).map(ex => { const e = (s.ex || []).find(x => x.exId === ex.id), ok = (e?.sets || []).filter(t => t.ok); return ok.length ? { ...ex, weight: n2(ok[ok.length - 1].w) ?? ex.weight } : ex; });
    await S.save({ ...p, exercises: exs });
  }
  const g = S.get(GOAL_ID);
  if (g) { const k = goalKey(g, s.date); await S.save({ ...g, log: { ...(g.log || {}), [k]: (+(g.log || {})[k] || 0) + 1 } }); }
  await S.save({ ...s, status: 'done', endedAt: Date.now(), minutes, workoutId: wo.id });
  restEnd = 0; clearInterval(rest); clearInterval(clock);
  return { minutes, kcal: w.kcal };
}
function exForm(p, ex) {
  openForm({
    title: ex ? ex.name : 'Nouvel exercice', submitLabel: ex ? 'Enregistrer' : 'Ajouter',
    intro: ex ? historyOf(ex) : '',
    values: ex ? { ...ex, rest: ex.rest ? String(ex.rest) : '', weight: ex.weight == null ? '' : String(Math.abs(ex.weight)).replace('.', ',') } : { sets: 3, reps: '10' },
    fields: [
      { k: 'name', label: 'Exercice', required: true, full: true },
      { k: 'sets', label: 'Séries', type: 'number', min: 1, step: '1', default: 3 },
      { k: 'reps', label: 'Répétitions', placeholder: '10 ou 8-12' },
      { k: 'weight', label: 'Charge (kg)', optional: true, placeholder: 'Ex. 50 ou 12,5' },
      { k: 'perSide', label: 'Charge par côté (barre, machine à disques)', type: 'checkbox' },
      { k: 'assist', label: 'Assistance (tractions, dips assistés)', type: 'checkbox' },
      { k: 'rest', label: 'Repos entre les séries', type: 'select', options: [['', 'Automatique selon l’exercice'], ['45', '45 s'], ['60', '1 min'], ['75', '1 min 15'], ['90', '1 min 30'], ['120', '2 min'], ['150', '2 min 30'], ['180', '3 min'], ['240', '4 min']], full: true },
      { k: 'note', label: 'Note / technique', type: 'textarea', optional: true, full: true },
    ],
    onDelete: ex ? async () => { await S.save({ ...p, exercises: p.exercises.filter(x => x.id !== ex.id) }); toast('Exercice retiré'); } : null,
    onSubmit: async v => {
      const it = { ...(ex || { id: S.newId() }), name: v.name.trim(), sets: Math.max(1, Math.round(+v.sets || 3)), reps: String(v.reps || '10').trim(), weight: n2(v.weight) == null ? null : (v.assist ? -Math.abs(n2(v.weight)) : n2(v.weight)), perSide: !!v.perSide, assist: !!v.assist, rest: +v.rest || null, note: (v.note || '').trim() };
      await S.save({ ...p, exercises: ex ? p.exercises.map(x => x.id === ex.id ? it : x) : [...(p.exercises || []), it] });
      toast(ex ? 'Exercice mis à jour' : 'Exercice ajouté');
    },
  });
}
function historyOf(ex) {
  const rows = [];
  for (const s of sessions()) { const e = (s.ex || []).find(x => x.exId === ex.id); const ok = (e?.sets || []).filter(t => t.ok); if (ok.length) rows.push(`${new Date(s.date + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} : ${ok.map(t => `${t.r}×${fmtKg(Math.abs(n2(t.w) ?? 0))}`).join(', ')}`); if (rows.length >= 6) break; }
  const a = advice(ex);
  return (a ? `<p class="hint good-txt">${esc(a)}</p>` : '') + (rows.length ? `<p class="hint"><b>Historique</b><br>${rows.map(esc).join('<br>')}</p>` : '');
}

register({
  'gym-start': async el => {
    if (liveSession()) { location.hash = 'salle/seance'; return; }
    const p = S.get(el.dataset.id); if (!p) return;
    await S.save(newSession(p)); location.hash = 'salle/seance';
  },
  'gym-set': async inp => {
    const s = liveSession(); if (!s) return;
    const e = s.ex[+inp.dataset.e], t = e?.sets[+inp.dataset.s]; if (!t) return;
    t[inp.dataset.f] = inp.dataset.f === 'r' ? Math.round(n2(inp.value) ?? 0) : n2(inp.value);
    if (inp.dataset.f === 'w' && e.assist && t.w != null) t.w = -Math.abs(t.w);
    // Une charge changée sur une série se propage aux séries suivantes pas encore faites.
    if (inp.dataset.f === 'w') e.sets.forEach((x, i) => { if (i > +inp.dataset.s && !x.ok) x.w = t.w; });
    await saveLive(s);
  },
  'gym-set-ok': async el => {
    const s = liveSession(); if (!s) return;
    const t = s.ex[+el.dataset.e]?.sets[+el.dataset.s]; if (!t) return;
    t.ok = !t.ok; await saveLive(s); haptic();
    if (t.ok) { const e = s.ex[+el.dataset.e], ex = (S.get(s.progId)?.exercises || []).find(x => x.id === e.exId) || e; restEnd = Date.now() + restOf(ex) * 1000; setTimeout(showRest, 50); }
  },
  'gym-rest-stop': () => { restEnd = 0; clearInterval(rest); const b = document.getElementById('gymRest'); if (b) b.hidden = true; },
  'gym-set-add': async el => { const s = liveSession(); const e = s?.ex[+el.dataset.e]; if (!e) return; const l = e.sets[e.sets.length - 1] || {}; e.sets.push({ r: l.r ?? 10, w: l.w ?? null, ok: false }); await saveLive(s); },
  'gym-set-del': async el => { const s = liveSession(); const e = s?.ex[+el.dataset.e]; if (!e || e.sets.length < 2) return; e.sets.pop(); await saveLive(s); },
  'gym-finish': async () => {
    const s = liveSession(); if (!s) return;
    const nOk = (s.ex || []).flatMap(e => e.sets).filter(t => t.ok).length;
    if (!nOk && !(await confirmSheet('Terminer sans série ?', 'Aucune série n’est cochée. La séance sera quand même enregistrée.', 'Terminer', false))) return;
    const r = await finish(s);
    toast(`Séance enregistrée : ${r.minutes} min, ≈ ${r.kcal} kcal`); location.hash = 'salle';
  },
  'gym-cancel': async () => {
    const s = liveSession(); if (!s) return;
    if (!(await confirmSheet('Abandonner la séance ?', 'Les séries notées seront perdues.', 'Abandonner'))) return;
    await S.remove(s.id); restEnd = 0; location.hash = 'salle';
  },
  'gym-sess': el => {
    const s = S.get(el.dataset.id); if (!s) return;
    openSheet(`<h2>${esc(s.title)}</h2><p class="muted">${esc(new Date(s.date + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }))} · ${s.minutes} min</p>
      ${(s.ex || []).map(e => { const ok = (e.sets || []).filter(t => t.ok); return `<p><b>${esc(e.name)}</b><br><span class="muted">${ok.length ? ok.map(t => `${t.r} × ${esc(load(e, t.w))}`).join(' · ') : 'pas fait'}</span></p>`; }).join('')}
      <div class="acts"><button class="btn ghost" data-action="gym-sess-del" data-id="${esc(s.id)}">Supprimer</button><button class="btn" data-action="close-sheet">Fermer</button></div>`);
  },
  'gym-sess-del': async el => {
    const s = S.get(el.dataset.id); if (!s) return;
    if (!(await confirmSheet('Supprimer cette séance ?', 'Elle sera retirée de l’historique et des calories.', 'Supprimer'))) return;
    if (s.workoutId) await S.remove(s.workoutId);
    const g = S.get(GOAL_ID); if (g) { const k = goalKey(g, s.date); await S.save({ ...g, log: { ...(g.log || {}), [k]: Math.max(0, (+(g.log || {})[k] || 0) - 1) } }); }
    await S.remove(s.id); closeSheet(); toast('Séance supprimée');
  },
  'close-sheet': () => closeSheet(),
  'gym-ex-edit': el => { const p = S.get(el.dataset.p); const ex = p?.exercises.find(x => x.id === el.dataset.id); if (ex) exForm(p, ex); },
  'gym-ex-add': el => { const p = S.get(el.dataset.p); if (p) exForm(p, null); },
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
