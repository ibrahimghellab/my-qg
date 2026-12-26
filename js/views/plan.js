// Planifier ma journée (le matin) et bilan du soir.
import { route } from '../router.js';
import * as S from '../store.js';
import { esc, icon, today, fmtShort, plural, toast, haptic, num } from '../util.js';
import { addDays, toMin } from '../schedule.js';
import * as D from '../study-data.js';
import { register } from '../actions.js';
import { taskRow, sortTasks } from './common.js';
import { tiles, note } from './kit.js';
import { targets, dayTotals } from './health.js';
import { wirdStarted, plan as wirdPlan, wirdStreak } from './wird.js';

const MAX = 3, DEF_EST = 45;
export const planId = d => `dayplan-${d}`;
export const dayPlan = (d = today()) => S.get(planId(d));
const hm = D.hhmm;
const dur = m => m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''}` : `${m} min`;

/** Créneaux libres du jour (au moins `min` minutes), entre 9 h (ou maintenant) et 21 h. */
export function freeSlots(d, min = 20) {
  const busy = D.busyOn(d);
  S.all('exam').filter(e => e.date === d && e.time).forEach(e => busy.push([toMin(e.time), toMin(e.time) + 120]));
  busy.sort((a, b) => a[0] - b[0]);
  let cur = 9 * 60; const out = [];
  if (d === today()) { const n = new Date(); cur = Math.max(cur, Math.ceil((n.getHours() * 60 + n.getMinutes()) / 15) * 15); }
  for (const [a, b] of [...busy, [21 * 60, 24 * 60]]) { const st = Math.ceil(cur / 15) * 15, end = Math.min(a, 21 * 60); if (end - st >= min) out.push([st, end]); cur = Math.max(cur, b); }
  return out;
}

/* ---------- Planifier ---------- */
const st = { step: 1, pick: [], est: {} };
const estOf = t => st.est[t.id] || t.est || DEF_EST;
function candidates(td) {
  const wk = addDays(td, 7);
  return S.all('task').filter(t => !t.done && (!t.due || t.due <= wk)).sort((a, b) => ((a.due || '9') <= td ? 0 : 1) - ((b.due || '9') <= td ? 0 : 1) || sortTasks(a, b)).slice(0, 14);
}
/** Place les tâches choisies dans les trous, dans l'ordre, sans en couper une. */
function placement(td) {
  const slots = freeSlots(td).map(([a, b]) => [a, b]), out = [];
  st.pick.map(id => S.get(id)).filter(Boolean).forEach(t => {
    const m = estOf(t), s = slots.find(([a, b]) => b - a >= m);
    if (s) { out.push({ t, at: s[0], m }); s[0] += m + 15; } else out.push({ t, at: null, m });
  });
  return out;
}
function renderPlan() {
  const td = today(), slots = freeSlots(td), free = slots.reduce((a, [x, y]) => a + y - x, 0);
  const steps = `<div class="pl-steps">${[1, 2, 3].map(i => `<i class="${i <= st.step ? 'on' : ''}"></i>`).join('')}</div>`;
  if (st.step === 1) {
    const fixed = D.busyOn(td).length;
    return steps + `<section class="panel"><div class="panel-h"><h3>Étape 1 · Ce qui est déjà fixé</h3></div>
      <p class="hint">${fixed ? `${(fixed > 1 ? fixed + ' créneaux' : '1 créneau')} occupé${fixed > 1 ? 's' : ''} aujourd’hui (cours, rendez-vous, tâches avec heure).` : 'Rien de fixé aujourd’hui.'}</p>
      <div class="pl-free"><b class="k-num">${dur(free)}</b><span>libres entre ${hm(Math.max(9 * 60, slots[0]?.[0] ?? 9 * 60))} et 21:00</span></div>
      ${slots.length ? `<ul class="list k-list">${slots.map(([a, b]) => `<li class="row k-row"><span class="k-ic">${icon('clock', 18)}</span><span class="row-main"><span class="row-title">${hm(a)} – ${hm(b)}</span><span class="row-meta">${dur(b - a)} libres</span></span></li>`).join('')}</ul>` : '<p class="empty">Plus de trou libre aujourd’hui.</p>'}</section>
      <div class="pl-acts"><a class="btn ghost" href="#aujourdhui">Annuler</a><button class="btn" data-action="plan-step" data-d="1">Continuer</button></div>`;
  }
  if (st.step === 2) {
    const list = candidates(td), need = st.pick.reduce((a, id) => a + (S.get(id) ? estOf(S.get(id)) : 0), 0);
    const rows = list.map(t => {
      const on = st.pick.includes(t.id), late = t.due && t.due < td;
      return `<li class="row k-row${on ? ' pl-on' : ''}"><button class="check${on ? ' on' : ''}" data-action="plan-pick" data-id="${esc(t.id)}" aria-label="Choisir">${icon('check', 14)}</button>
        <span class="row-main"><span class="row-title">${esc(t.title)}</span><span class="row-meta">${t.due ? (late ? `<span class="late">En retard · ${esc(fmtShort(t.due))}</span>` : t.due === td ? 'Aujourd’hui' : esc(fmtShort(t.due))) : 'Un jour'}${t.category ? ` · ${esc(t.category)}` : ''}</span></span>
        ${on ? `<select class="pl-est" data-change="plan-est" data-id="${esc(t.id)}" aria-label="Durée">${[15, 30, 45, 60, 90, 120, 180].map(m => `<option value="${m}"${m === estOf(t) ? ' selected' : ''}>${dur(m)}</option>`).join('')}</select>` : ''}</li>`;
    }).join('');
    const ok = need <= free;
    return steps + `<section class="panel"><div class="panel-h"><h3>Étape 2 · Qu’est-ce que tu fais aujourd’hui ?</h3><span class="n">${st.pick.length} / ${MAX}</span></div>
      <p class="hint">Coche ${MAX} choses maximum. Le reste attend sans culpabiliser.</p>
      ${list.length ? `<ul class="list k-list">${rows}</ul>` : '<p class="empty">Aucune tâche ouverte. Ajoute-en dans Tâches.</p>'}</section>
      ${st.pick.length ? `<section class="panel"><div class="panel-h"><h3>Temps disponible</h3></div><div class="pl-free"><b class="k-num">${dur(free)}</b><span>libres aujourd’hui</span></div>
        <span class="meter"><i class="${ok ? 'good' : 'bad'}" style="width:${Math.min(100, free ? need / free * 100 : 100)}%"></i></span>
        <div class="pl-sum"><span>Estimé : ${dur(need)}</span><span>${ok ? `Marge : ${dur(free - need)}` : `Il manque ${dur(need - free)}`}</span></div>
        ${note(ok ? 'clock' : 'alert', ok ? 'Ça rentre.' : 'Ça ne rentre pas : enlève une tâche ou raccourcis une durée.', ok ? '' : 'warn')}</section>` : ''}
      <div class="pl-acts"><button class="btn ghost" data-action="plan-step" data-d="-1">Retour</button><button class="btn" data-action="plan-step" data-d="1"${st.pick.length ? '' : ' disabled'}>Voir le placement</button></div>`;
  }
  const pl = placement(td);
  return steps + `<section class="panel"><div class="panel-h"><h3>Étape 3 · Ta journée</h3></div>
    <ul class="list k-list">${pl.map(x => `<li class="row k-row"><span class="pl-at mono">${x.at != null ? hm(x.at) : '–'}</span><span class="row-main"><span class="row-title">${esc(x.t.title)}</span><span class="row-meta">${dur(x.m)}${x.at == null ? ' · pas de trou assez long, à faire quand tu peux' : ` · jusqu’à ${hm(x.at + x.m)}`}</span></span></li>`).join('')}</ul>
    <p class="hint">Chaque tâche reçoit cette heure : tu as une notification au bon moment. Tu peux la changer ensuite.</p></section>
    <div class="pl-acts"><button class="btn ghost" data-action="plan-step" data-d="-1">Retour</button><button class="btn" data-action="plan-save">${icon('calendar', 18)}Placer dans l’agenda</button></div>`;
}

/** Bloc « Mes priorités du jour » pour l'accueil (null s'il n'y a pas de plan). */
export function planPanel(td = today()) {
  const p = dayPlan(td); if (!p) return '';
  const ts = (p.ids || []).map(id => S.get(id)).filter(Boolean);
  if (!ts.length) return '';
  const done = ts.filter(t => t.done).length;
  return `<section class="panel today-panel"><div class="panel-h"><h3>Mes priorités du jour</h3><span class="n">${done}/${ts.length}</span><a class="link" href="#planifier">Refaire</a></div>
    <span class="meter"><i class="good" style="width:${done / ts.length * 100}%"></i></span><ul class="list">${ts.map(t => taskRow(t)).join('')}</ul></section>`;
}

/* ---------- Bilan du soir ---------- */
export const eveningId = d => `evening-${d}`;
const ev = { mood: null, good: null };
export function renderEvening(full = true) {
  const td = today(), cur = S.get(eveningId(td)) || {};
  const mood = ev.mood ?? cur.mood ?? null, good = ev.good ?? cur.good ?? '';
  const p = dayPlan(td), pts = p ? (p.ids || []).map(id => S.get(id)).filter(Boolean) : [];
  const doneToday = S.all('task').filter(t => (t.doneAt || '').slice(0, 10) === td || (t.doneLog || []).some(x => x.slice(0, 10) === td)).length;
  const tl = [{ href: '#taches/fait', ic: 'check', label: 'Tâches', value: p && pts.length ? `${pts.filter(t => t.done).length} / ${pts.length}` : String(doneToday), sub: p && pts.length ? 'du plan du matin' : 'faites aujourd’hui' }];
  const t = targets(), d = dayTotals(td);
  if (t || d.meals.length) { const b = t ? t.target + d.sport : 0, diff = Math.round(d.kcal - b); tl.push({ href: '#sante', ic: 'flame', color: 'var(--amber)', label: 'Calories', value: num(d.kcal, 0), tone: b && diff > 150 ? 'bad' : '', sub: !b ? 'mangées' : Math.abs(diff) <= 150 ? 'pile l’objectif' : diff > 0 ? `${diff} de trop` : `${-diff} sous l’objectif` }); }
  if (wirdStarted()) { const w = wirdPlan(td), s = wirdStreak(); tl.push({ href: '#wird', ic: 'moon', label: 'Wird', value: w.revDone ? 'Fait' : 'Pas encore', tone: w.revDone ? 'good' : '', sub: s.n ? plural(s.n, 'jour') + ' d’affilée' : '' }); }
  const gs = S.all('gymsession').filter(s => s.status === 'done' && s.date === td), wo = S.all('workout').filter(w => w.date === td);
  if (gs.length || wo.length) tl.push({ href: '#salle', ic: 'dumbbell', color: 'var(--ok)', label: 'Sport', value: gs[0]?.title || wo[0]?.note || 'Fait', tone: 'good', sub: wo.length ? `${wo.reduce((a, w) => a + (+w.minutes || 0), 0)} min` : '' });
  const left = S.all('task').filter(t => !t.done && t.due && t.due <= td).sort(sortTasks);
  return `${full ? `<section class="panel"><div class="panel-h"><h3>Ta journée</h3></div>${tiles(tl)}</section>` : ''}
    <section class="panel"><div class="panel-h"><h3>Comment tu te sens ?</h3></div><div class="ev-mood">${[1, 2, 3, 4, 5].map(i => `<button class="${mood === i ? 'on' : ''}" data-action="ev-mood" data-v="${i}" aria-pressed="${mood === i}">${i}</button>`).join('')}</div><div class="ev-scale"><span>épuisé</span><span>en forme</span></div></section>
    <section class="panel"><div class="panel-h"><h3>Une chose qui s’est bien passée</h3></div><textarea id="evGood" rows="2" placeholder="Même petite.">${esc(good)}</textarea></section>
    ${left.length ? `<section class="panel"><div class="panel-h"><h3>Pas fait aujourd’hui</h3><span class="n">${left.length}</span><button class="link" data-action="ev-tomorrow">Tout passer à demain</button></div><ul class="list">${left.map(t => taskRow(t)).join('')}</ul><p class="hint">Glisse une tâche vers la gauche pour la passer à demain une par une.</p></section>` : ''}
    <div class="pl-acts"><button class="btn" data-action="ev-save">${icon('moon', 18)}${cur.at ? 'Mettre à jour' : 'Terminer la journée'}</button></div>`;
}

register({
  'plan-step': el => { st.step = Math.max(1, Math.min(3, st.step + +el.dataset.d)); window.scrollTo(0, 0); },
  'plan-pick': el => { const id = el.dataset.id, i = st.pick.indexOf(id); haptic(); if (i >= 0) st.pick.splice(i, 1); else if (st.pick.length >= MAX) toast(`${MAX} maximum : enlève-en une d’abord`); else st.pick.push(id); },
  'plan-est': el => { st.est[el.dataset.id] = +el.value; },
  'plan-save': async () => {
    const td = today(), pl = placement(td);
    await S.saveMany(pl.map(x => ({ ...x.t, due: td, time: x.at != null ? hm(x.at) : x.t.due === td ? x.t.time : null, est: x.m })));
    await S.save({ id: planId(td), kind: 'dayplan', date: td, ids: pl.map(x => x.t.id) });
    st.step = 1; st.pick = []; st.est = {};
    toast('Journée planifiée'); location.hash = '#aujourdhui';
  },
  'ev-mood': el => { ev.good = document.getElementById('evGood')?.value ?? ev.good; ev.mood = +el.dataset.v; haptic(); },
  'ev-tomorrow': async () => {
    ev.good = document.getElementById('evGood')?.value ?? ev.good;
    const td = today(), tom = addDays(td, 1), ts = S.all('task').filter(t => !t.done && t.due && t.due <= td);
    await S.saveMany(ts.map(t => ({ ...t, due: tom })));
    toast(`${plural(ts.length, 'tâche')} passée${ts.length > 1 ? 's' : ''} à demain`);
  },
  'ev-save': async () => {
    const td = today(), cur = S.get(eveningId(td)) || {};
    const good = (document.getElementById('evGood')?.value || '').trim();
    await S.save({ ...cur, id: eveningId(td), kind: 'evening', date: td, mood: ev.mood ?? cur.mood ?? null, good, at: new Date().toISOString() });
    ev.mood = null; ev.good = null;
    toast('Bonne nuit'); location.hash = '#aujourdhui';
  },
});

route('planifier', { title: 'Planifier ma journée', tab: 'aujourdhui', eyebrow: () => 'Aujourd’hui', render: renderPlan });
route('soir', { title: 'Bilan du soir', tab: 'aujourdhui', eyebrow: () => fmtShort(today()), render: () => renderEvening() });
