// Planifier ma journée (le matin) et bilan du soir.
import { fmtShort } from '../../domain/format.js';
import { addDays } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, haptic, icon, toast } from '../../ui/dom.js';
import { note } from '../../ui/kit.js';
import { route } from '../../ui/router.js';
import * as D from '../study/model.js';
import { sortTasks } from '../tasks/model.js';
import { dur, freeSlots, hm, planId } from './model.js';

const MAX = 3, DEF_EST = 45;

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
});

route('planifier', { title: 'Planifier ma journée', tab: 'aujourdhui', eyebrow: () => 'Aujourd’hui', render: renderPlan });
