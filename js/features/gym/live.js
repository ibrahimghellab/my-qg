// Salle : la séance en cours, série par série.
import { plural } from '../../domain/format.js';
import { doneSets, exTimes, hms, lastDone, lineId, mmss, n2, restOf } from '../../domain/gym.js';
import { goalKey, sportKcal } from '../../domain/schedule.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, haptic, icon, toast } from '../../ui/dom.js';
import { closeSheet, confirmSheet, openSheet } from '../../ui/sheet.js';
import { currentKg } from '../health/model.js';
import { GOAL_ID, advice, cursor, defOf, doneLines, elapsed, ensureDef, exOf, fmtKg, gymAverages, hm, lastLine, lineFor, liveEx, liveSession, load, newSession, programs, runsOf, saveLive, setTxt } from './model.js';
import { pick, pickList, refreshPick, wirePick } from './programs.js';

/* ---------- record pendant la séance ---------- */
/** Nouvelle meilleure charge pour ce nombre de répétitions (ou plus) : bandeau + vibration, une fois par exercice et par charge. */
function recordCheck(s, e, t) {
  const w = n2(t.w), r = +t.r || 0; if (w == null || !r || t.drop || t.partial) return;
  const prior = runsOf(e.exId).flatMap(x => x.ok).filter(x => n2(x.w) != null);
  if (!prior.length) return;
  const sameReps = prior.filter(x => (+x.r || 0) >= r).map(x => n2(x.w)), best = sameReps.length ? Math.max(...sameReps) : null;
  if (best == null || w <= best) return;
  const key = `${e.exId}@${w}`; s.recs = s.recs || []; if (s.recs.includes(key)) return; s.recs.push(key);
  const bw = e.assist ? currentKg() : 0, eff = v => e.assist ? bw + v : v;
  const e1 = v => eff(v) * (1 + r / 30), bestE1 = Math.max(...prior.filter(x => (+x.r || 0) <= 15).map(x => eff(n2(x.w)) * (1 + (+x.r || 0) / 30)));
  const gain = e1(w) - bestE1;
  haptic(); try { navigator.vibrate?.([30, 60, 30]); } catch {}
  document.querySelector('.rec-banner')?.remove();
  const b = document.createElement('div'); b.className = 'rec-banner'; b.setAttribute('role', 'status');
  b.innerHTML = `<span class="rb-ic">${icon('star', 22)}</span><span><b>Nouveau record</b><small>${esc(e.name)} : ${esc(load(e, w))} × ${r} · avant ${esc(load(e, best))}${gain > 0 && (!e.assist || bw) ? ` · 1RM estimé +${esc(fmtKg(Math.round(gain * 2) / 2))} kg` : ''}</small></span>`;
  b.addEventListener('click', () => b.remove());
  document.body.appendChild(b); setTimeout(() => b.remove(), 5000);
}

export function renderLive() {
  const s = liveSession();
  if (!s) return `<div class="welcome"><h3>Aucune séance en cours</h3><p><a href="#salle">Choisis un programme</a> pour commencer.</p></div>`;
  const avg = gymAverages(s.progId), c = cursor(s), nEx = s.ex.length;
  let h = `<section class="panel gym-chrono"><div class="gc-l"><b>${esc(s.title)}</b><span class="muted">${s.pausedAt ? 'Chrono en pause' : plural(doneSets(s), 'série') + ' faite' + (doneSets(s) > 1 ? 's' : '')}${avg ? ` · d'habitude ${esc(hm(avg.mins))}` : ''}</span></div>
    <b class="mono gym-clock${s.pausedAt ? ' paused' : ''}" id="gymClock">${hms(elapsed(s))}</b><button class="btn sm ghost" data-action="gym-pause">${s.pausedAt ? 'Reprendre' : 'Pause'}</button></section>`;
  if (s.restFrom && !s.pausedAt) {
    // Écran de repos : il compte, tu le termines.
    const sec = Math.round((Date.now() - s.restFrom) / 1000), plan = s.restPlan || 90, ok = sec >= plan;
    const nx = c && s.ex[c.ei], nt = nx && nx.sets[c.si];
    h += `<section class="panel gym-focus gym-restcard${ok ? ' ready' : ''}" id="gymRest">
      <span class="eyebrow" id="gymRestL">${ok ? 'Tu peux y aller' : 'Repos'}</span>
      <b class="mono gym-big" id="gymRestT">${mmss(sec)}</b>
      <span class="muted">conseillé ≈ ${mmss(plan)}</span>
      ${nx ? `<p class="gym-next">Ensuite : <b>${esc(nx.name)}</b> · série ${c.si + 1}/${nx.sets.length} · ${esc(setTxt(nx, nt))}</p>` : '<p class="gym-next">C’était la dernière série.</p>'}
      ${(() => { const le = s.ex[s.lastEx ?? -1]; return le ? `<label class="gym-note"><span>Note sur ${esc(le.name)}</span><textarea rows="2" data-change="gym-note" data-e="${s.lastEx}" placeholder="Ex. plus léger pour bien cibler l’épaule, siège au cran 3…">${esc(le.sessNote ?? exOf(s, le).note ?? '')}</textarea><small class="muted">Gardée pour la prochaine fois.</small></label>` : ''; })()}
      <button class="btn big" data-action="gym-rest-stop">${nx ? 'Repos fini · série suivante' : 'Repos fini'}</button>${lastDone(s) ? '<button class="link gym-back" data-action="gym-back">↩ Revenir à la série d’avant</button>' : ''}</section>`;
  } else if (c) {
    const e = s.ex[c.ei], t = e.sets[c.si], ex = exOf(s, e), a = advice(ex, c.ei === 0)?.txt, ll = lastLine(ex, c.ei === 0);
    const done = e.sets.map((x, k) => x.ok ? `<span class="pill ok">S${k + 1} · ${esc(setTxt(e, x))}</span>` : '').join('');
    h += `<section class="panel gym-focus">
      <span class="eyebrow">Exercice ${c.ei + 1}/${nEx} · Série ${c.si + 1}/${e.sets.length}</span>
      <h2>${esc(e.name)}</h2>
      <p class="gym-target">Objectif : ${esc(String(e.target || ''))}${t.w != null ? ` · ${esc(load(e, t.w))}` : ''}</p>
      ${ll ? `<p class="hint">${esc(ll)}</p>` : ''}${a ? `<p class="hint good-txt">${esc(a)}</p>` : ''}${ex.note ? `<p class="hint">${esc(ex.note)}</p>` : ''}
      <p class="muted gym-did">Ce que tu as fait :</p>
      <div class="gym-do">
        <label><input inputmode="numeric" data-change="gym-set" data-e="${c.ei}" data-s="${c.si}" data-f="r" value="${esc(t.r ?? '')}" aria-label="Répétitions"><small>reps</small></label>
        <label><input inputmode="decimal" data-change="gym-set" data-e="${c.ei}" data-s="${c.si}" data-f="w" value="${esc(t.w == null ? '' : String(t.w).replace('.', ','))}" aria-label="Charge"><small>${e.assist ? 'kg assist.' : e.perSide ? 'kg/côté' : 'kg'}</small></label>
      </div>
      <button class="btn big ok" data-action="gym-set-ok" data-e="${c.ei}" data-s="${c.si}">${icon('check', 18)}Série faite</button>
      ${done ? `<div class="chips">${done}</div>` : ''}
      <div class="acts"><button class="btn ghost sm" data-action="gym-set-add" data-e="${c.ei}">+ Série</button>${e.sets.length > 1 && !e.sets[e.sets.length - 1].ok ? `<button class="btn ghost sm" data-action="gym-set-del" data-e="${c.ei}">− Série</button>` : ''}<button class="btn ghost sm" data-action="gym-skip-ex" data-e="${c.ei}">Passer l’exercice</button></div>${lastDone(s) ? '<button class="link gym-back" data-action="gym-back">↩ Revenir à la série d’avant</button>' : ''}</section>`;
  } else {
    h += `<section class="panel gym-focus"><h2>Toutes les séries sont faites</h2><p class="muted">Termine la séance pour l’enregistrer.</p><button class="btn big ok" data-action="gym-finish">Terminer la séance</button>${lastDone(s) ? '<button class="link gym-back" data-action="gym-back">↩ Revenir à la série d’avant</button>' : ''}</section>`;
  }
  // Vue d'ensemble : changer d'exercice (machine prise…) ou corriger une série.
  h += `<details class="panel gym-all"><summary><b>Toute la séance</b><span class="muted"> · changer d’exercice, corriger une série</span></summary>
    ${s.ex.map((e, ei) => { const okN = e.sets.filter(t => t.ok).length, cur = c && c.ei === ei; return `<div class="gym-ex${cur ? ' cur' : ''}"><div class="panel-h"><h3>${esc(e.name)}</h3><span class="n">${e.skipped ? 'passé' : `${okN}/${e.sets.length}`}</span></div>
      ${!cur && (e.skipped || okN < e.sets.length) ? `<button class="btn ghost sm" data-action="gym-focus" data-e="${ei}">Faire maintenant</button>` : ''}
      <div class="sets">${e.sets.map((t, si) => `<div class="set${t.ok ? ' ok' : ''}"><span class="set-n">${si + 1}</span>
        <label><input inputmode="numeric" data-change="gym-set" data-e="${ei}" data-s="${si}" data-f="r" value="${esc(t.r ?? '')}" aria-label="Répétitions"><small>reps</small></label>
        <label><input inputmode="decimal" data-change="gym-set" data-e="${ei}" data-s="${si}" data-f="w" value="${esc(t.w == null ? '' : String(t.w).replace('.', ','))}" aria-label="Charge"><small>${e.assist ? 'kg assist.' : e.perSide ? 'kg/côté' : 'kg'}</small></label>
        <button class="check${t.ok ? ' on' : ''}" data-action="gym-set-ok" data-e="${ei}" data-s="${si}" data-quiet="1" aria-label="Série faite">${icon('check', 18)}</button></div>`).join('')}</div></div>`; }).join('')}</details>`;
  h += `<div class="acts gym-end"><button class="btn ghost" data-action="gym-live-add">${icon('plus', 16)}Ajouter un exercice</button>${c ? '<button class="btn ghost" data-action="gym-finish">Terminer la séance</button>' : ''}<button class="btn ghost" data-action="gym-cancel">Abandonner</button></div>`;
  setTimeout(tickClock, 0);
  return h;
}

/* ---------- minuteurs ---------- */
let clock = null, rest = null, restBuzzed = 0;
/** Termine le repos en cours. Fini à la main : temps réel (10 min max). Oublié (série suivante cochée) : durée conseillée. */
function endRest(s, manual) {
  if (!s?.restFrom) return;
  const real = Math.round((Date.now() - s.restFrom) / 1000);
  s.restSec = (s.restSec || 0) + (manual ? Math.min(real, 600) : Math.min(real, s.restPlan || 0));
  s.restFrom = null;
}
function tickClock() {
  clearInterval(clock);
  clock = setInterval(() => {
    const s = liveSession(), el = document.getElementById('gymClock');
    if (!s || !el) return clearInterval(clock);
    el.textContent = hms(elapsed(s));
  }, 1000);
  showRest();
}
/** Repos : il compte vers le haut, avec la durée conseillée ; c'est toi qui le termines. */
function showRest() {
  clearInterval(rest);
  if (!document.getElementById('gymRest')) return;
  const upd = () => {
    const s = liveSession(), box = document.getElementById('gymRest');
    if (!box || !s?.restFrom || s.pausedAt) { clearInterval(rest); return; }
    const sec = Math.round((Date.now() - s.restFrom) / 1000), plan = s.restPlan || 90, ok = sec >= plan;
    box.classList.toggle('ready', ok);
    document.getElementById('gymRestT').textContent = mmss(sec);
    document.getElementById('gymRestL').textContent = ok ? 'Tu peux y aller' : 'Repos';
    if (ok && restBuzzed !== s.restFrom) { restBuzzed = s.restFrom; haptic(); navigator.vibrate?.([120, 80, 120]); }
  };
  upd(); rest = setInterval(upd, 1000);
}
async function finish(s) {
  if (s.pausedAt) { s.pausedMs = (s.pausedMs || 0) + Date.now() - s.pausedAt; s.pausedAt = null; }
  endRest(s, false);
  const durationSec = Math.round(elapsed({ ...s, endedAt: Date.now() }) / 1000);
  const minutes = Math.min(240, Math.max(10, Math.round(durationSec / 60)));
  const w = { kind: 'workout', sport: 'muscu', intensity: 'normal', minutes, date: s.date, note: s.title, gymSessionId: s.id };
  w.kcal = sportKcal(w, currentKg() || 70);
  const wo = await S.save(w);
  // Les notes prises pendant la séance vont sur la fiche de l'exercice ; les charges, elles, se lisent dans l'historique.
  for (const e of s.ex || []) { const d = defOf(e.exId); if (d && e.sessNote != null && e.sessNote !== d.note) await S.save({ ...d, note: e.sessNote }); }
  const g = S.get(GOAL_ID);
  if (g) { const k = goalKey(g, s.date); await S.save({ ...g, log: { ...(g.log || {}), [k]: (+(g.log || {})[k] || 0) + 1 } }); }
  await S.save({ ...s, status: 'done', endedAt: Date.now(), minutes, durationSec, restSec: Math.min(s.restSec || 0, durationSec), exTimes: exTimes(s), workoutId: wo.id });
  clearInterval(rest); clearInterval(clock);
  return { minutes, durationSec, kcal: w.kcal };
}
function liveAddSheet() {
  const s = liveSession(); if (!s) return;
  Object.assign(pick, { ids: [], multi: false });
  const el = openSheet(`<h2>Ajouter un exercice</h2>
    ${pickList(new Set(s.ex.map(e => e.exId)))}
    <label class="field full"><span class="lab">Ou un nouvel exercice</span><input id="gymNewEx" placeholder="Nom, ex. Pec fly (machine)" autocomplete="off"></label>
    <div class="sheet-foot"><span class="spacer"></span><button class="btn ghost" data-action="close-sheet">Annuler</button><button class="btn" id="gymPickGo" data-action="gym-live-add-go">Ajouter</button></div>`);
  el.querySelector('#gymNewEx').addEventListener('input', e => { if (e.target.value.trim()) { pick.ids = []; refreshPick(); } document.getElementById('gymPickGo').disabled = !pick.ids.length && !e.target.value.trim(); });
  wirePick(el);
}
/** Après une séance : séance habituelle modifiée (exercices ajoutés) ou séance composée → proposer de l'enregistrer. */
function tplPrompt(s) {
  if (!s) return;
  const p = s.progId && S.get(s.progId), done = doneLines(s);
  if (!done.length) return;
  const name = id => defOf(id)?.name || id;
  if (p) {
    const tpl = new Set((p.exercises || []).map(lineId)), added = done.filter(l => !tpl.has(l.exId));
    if (!added.length) return;
    openSheet(`<h2>Ta séance a changé</h2><p class="muted">Tu as ajouté ${esc(added.map(l => name(l.exId)).join(', '))} à « ${esc(p.title)} ».</p>
      <div class="acts col"><button class="btn" data-action="gym-tpl" data-m="add" data-id="${esc(s.id)}">Les ajouter à « ${esc(p.title)} »</button>
      <button class="btn ghost" data-action="gym-tpl" data-m="new" data-id="${esc(s.id)}">Enregistrer comme nouvelle séance habituelle</button>
      <button class="btn ghost" data-action="close-sheet">Ne rien changer</button></div>`);
  } else {
    openSheet(`<h2>Garder cette séance ?</h2><p class="muted">${esc(plural(done.length, 'exercice'))} : ${esc(done.map(l => name(l.exId)).join(', '))}.</p>
      <label class="field full"><span class="lab">Nom de la séance habituelle</span><input id="gymTplT" value="${esc(s.title)}" autocomplete="off"></label>
      <div class="acts col"><button class="btn" data-action="gym-tpl" data-m="new" data-id="${esc(s.id)}">L'enregistrer comme séance habituelle</button>
      <button class="btn ghost" data-action="close-sheet">Non merci</button></div>`);
  }
}

register({
  'gym-pt': el => { const c = document.getElementById('gymPt'); if (c) c.textContent = el.dataset.t; document.querySelectorAll('#modal .gc-dot').forEach(x => x.classList.remove('on')); el.previousElementSibling?.classList.add('on'); haptic(); },
  'gym-live-add': () => liveAddSheet(),
  'gym-live-add-go': async () => {
    const s = liveSession(); if (!s) return;
    const nm = (document.getElementById('gymNewEx')?.value || '').trim();
    const exId = pick.ids[0] || (nm ? await ensureDef(nm) : null); if (!exId) return;
    const first = !s.ex.some(e => (e.sets || []).some(t => t.ok));
    s.ex.push({ ...liveEx(lineFor(exId), first), added: true });
    if (!s.restFrom) s.cur = s.ex.length - 1;
    await saveLive(s); closeSheet(); toast(`${defOf(exId)?.name || nm} ajouté à la séance`);
  },
  'gym-tpl': async el => {
    const s = S.get(el.dataset.id); if (!s) return;
    const done = doneLines(s), p = s.progId && S.get(s.progId);
    if (el.dataset.m === 'add' && p) {
      // Les nouveaux exercices prennent leur place dans la séance habituelle, juste après celui qui les précédait.
      const ex = [...(p.exercises || [])], tpl = new Set(ex.map(lineId));
      done.forEach((l, i) => { if (tpl.has(l.exId)) return; const prev = done.slice(0, i).reverse().find(x => ex.some(y => lineId(y) === x.exId)); const at = prev ? ex.findIndex(y => lineId(y) === prev.exId) + 1 : 0; ex.splice(at, 0, l); tpl.add(l.exId); });
      await S.save({ ...p, exercises: ex }); toast(`« ${p.title} » mise à jour`);
    } else {
      const title = (document.getElementById('gymTplT')?.value || '').trim() || (p ? `${p.title} (variante)` : s.title);
      const np = await S.save({ kind: 'gymprog', title, order: programs().length, exercises: done });
      if (!p) await S.save({ ...s, progId: np.id });
      toast(`« ${title} » ajoutée à tes séances habituelles`);
    }
    closeSheet();
  },
  'gym-start': async el => {
    if (liveSession()) { location.hash = 'salle/seance'; return; }
    const p = S.get(el.dataset.id); if (!p) return;
    await S.save(newSession(p)); location.hash = 'salle/seance';
  },
  'gym-back': async () => {
    const s = liveSession(); if (!s) return; const l = lastDone(s); if (!l) return;
    const t = s.ex[l.ei].sets[l.si]; t.ok = false; t.at = null;
    s.restFrom = null; s.cur = l.ei; s.ex[l.ei].skipped = false;
    await saveLive(s); clearInterval(rest); haptic(); toast('Série rouverte : corrige puis valide-la'); window.scrollTo({ top: 0 });
  },
  'gym-note': async inp => { const s = liveSession(); const e = s?.ex[+inp.dataset.e]; if (!e) return; e.sessNote = inp.value.trim(); await saveLive(s); toast('Note enregistrée'); },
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
    t.ok = !t.ok; t.at = t.ok ? Date.now() : null;
    if (t.ok) recordCheck(s, s.ex[+el.dataset.e], t);
    // Repos réellement pris : de la série précédente à celle-ci, au plus la durée prévue.
    endRest(s, false);
    if (t.ok) { const e0 = s.ex[+el.dataset.e]; s.cur = +el.dataset.e; s.lastEx = +el.dataset.e; if (!el.dataset.quiet && cursor(s)) { s.restFrom = Date.now(); s.restPlan = restOf(exOf(s, e0)); } }
    await saveLive(s); haptic();
  },
  'gym-pause': async () => {
    const s = liveSession(); if (!s) return;
    if (s.pausedAt) { s.pausedMs = (s.pausedMs || 0) + Date.now() - s.pausedAt; s.pausedAt = null; toast('Chrono relancé'); }
    else { endRest(s, true); s.pausedAt = Date.now(); clearInterval(rest); toast('Chrono en pause'); }
    await saveLive(s);
  },
  'gym-focus': async el => { const s = liveSession(); if (!s) return; const e = s.ex[+el.dataset.e]; if (!e) return; e.skipped = false; s.cur = +el.dataset.e; endRest(s, true); await saveLive(s); window.scrollTo({ top: 0, behavior: 'smooth' }); },
  'gym-skip-ex': async el => { const s = liveSession(); const e = s?.ex[+el.dataset.e]; if (!e) return; e.skipped = true; s.cur = null; await saveLive(s); toast(`${e.name} passé, tu pourras y revenir dans « Toute la séance »`); },
  'gym-rest-stop': async () => { const s = liveSession(); if (s?.restFrom) { endRest(s, true); await saveLive(s); haptic(); } clearInterval(rest); window.scrollTo({ top: 0 }); },
  'gym-set-add': async el => { const s = liveSession(); const e = s?.ex[+el.dataset.e]; if (!e) return; const l = e.sets[e.sets.length - 1] || {}; e.sets.push({ r: l.r ?? 10, w: l.w ?? null, ok: false }); await saveLive(s); },
  'gym-set-del': async el => { const s = liveSession(); const e = s?.ex[+el.dataset.e]; if (!e || e.sets.length < 2) return; e.sets.pop(); await saveLive(s); },
  'gym-finish': async () => {
    const s = liveSession(); if (!s) return;
    const nOk = (s.ex || []).flatMap(e => e.sets).filter(t => t.ok).length;
    if (!nOk && !(await confirmSheet('Terminer sans série ?', 'Aucune série n’est cochée. La séance sera quand même enregistrée.', 'Terminer', false))) return;
    const r = await finish(s);
    toast(`Séance enregistrée : ${hms(r.durationSec * 1000)}, ≈ ${r.kcal} kcal`); location.hash = 'salle';
    tplPrompt(S.get(s.id));
  },
  'gym-cancel': async () => {
    const s = liveSession(); if (!s) return;
    if (!(await confirmSheet('Abandonner la séance ?', 'Les séries notées seront perdues.', 'Abandonner'))) return;
    await S.remove(s.id); clearInterval(rest); location.hash = 'salle';
  },
});
