// Briques d'affichage partagées entre les écrans.
import { canHandIn } from '../../domain/evals.js';
import { DAYS_S, WEEK_ORDER, fmtDM, fmtShort, plural } from '../../domain/format.js';
import { ruleLabel } from '../../domain/recurrence.js';
import { addDays, diffDays, dow, goalKey, goalPeriodEnd, goalProgress, habitDueOn, nextRuleDate, normRule, reminderDueOn, toMin } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, haptic, icon, toast } from '../../ui/dom.js';
import { editItem } from '../../ui/kinds.js';
import { exChip } from '../../ui/kit.js';
import { wirdRows } from '../wird/blocks.js';
import { wirdHabit, wirdStarted } from '../wird/model.js';
import { PR, REPEAT, activeGoals, catOk, sortTasks, streak } from './model.js';

function dueLabel(t) {
  if (!t.due) return '';
  const td = today(), tm = t.time ? ' · ' + t.time : '';
  if (t.due < td && !t.done) return `<span class="late">En retard · ${esc(fmtDM(t.due))}</span>`;
  if (t.due === td) return "Aujourd'hui" + tm;
  if (t.due === addDays(td, 1)) return 'Demain' + tm;
  return esc(fmtShort(t.due)) + tm;
}

export function taskRow(t, opts = {}) {
  const c = t.courseId ? S.get(t.courseId) : null;
  const meta = [
    dueLabel(t),
    normRule(t) ? `<span class="tag">${icon('repeat', 12)} ${esc(ruleLabel(normRule(t), t.anchor || t.due))}</span>` : '',
    t.category && !opts.noCat ? `<span class="tag">${esc(t.category)}</span>` : '',
    c && !opts.noCourse ? `<span class="cdot"><i style="background:${esc(c.color)}"></i>${esc(c.title)}</span>` : '',
    exChip(t)
  ].filter(Boolean).join('');
  const st = t.steps || [], sd = st.filter(x => x.done).length, so = openSteps.has(t.id);
  const stTag = st.length ? `<span class="tag">${icon('list', 12)} ${sd}/${st.length}</span>` : '';
  const sub = st.length && so ? `<li class="substeps"><ul class="list">${st.map((x, i) => `<li class="row${x.done ? ' done' : ''}"><button class="check${x.done ? ' on' : ''}" data-action="task-step" data-id="${esc(t.id)}" data-i="${i}" aria-label="${esc(x.t)}">${icon('check', 14)}</button><span class="row-main"><span class="row-title">${esc(x.t)}</span></span></li>`).join('')}</ul></li>` : '';
  return `<li class="row${t.done ? ' done' : ''}"${t.done ? '' : ' data-swrow'}>
    <button class="check${t.done ? ' on' : ''}" data-action="toggle-task" data-id="${esc(t.id)}" aria-label="${t.done ? 'Marquer comme à faire' : 'Marquer comme faite'}">${icon('check', 14)}</button>
    <button class="row-main" data-action="edit" data-id="${esc(t.id)}"><span class="row-title">${esc(t.title)}</span>${meta || stTag ? `<span class="row-meta">${stTag}${meta}</span>` : ''}</button>
    ${t.priority === 'haute' && !t.done ? '<span class="prio">Urgent</span>' : ''}
    ${st.length ? `<button class="chev${so ? ' up' : ''} iconbtn sm" data-action="task-steps" data-id="${esc(t.id)}" aria-expanded="${so}" aria-label="Étapes">${icon('chev-r', 16)}</button>` : ''}
    ${t.done ? '' : `<span class="sw-acts" aria-hidden="true"><button class="sw-tom" data-action="task-tomorrow" data-id="${esc(t.id)}" tabindex="-1">${icon('calendar', 18)}Demain</button><button class="sw-ok" data-action="toggle-task" data-id="${esc(t.id)}" tabindex="-1">${icon('check', 18)}Fait</button></span>`}
  </li>${sub}`;
}
const openSteps = new Set();

export function remRow(r, opts = {}) {
  const td = today(), done = r.lastDone === td;
  const label = r.repeat === 'weekly' ? (r.days || []).slice().sort((a, b) => WEEK_ORDER.indexOf(a) - WEEK_ORDER.indexOf(b)).map(d => DAYS_S[d]).join(' ')
    : r.repeat === 'once' ? (r.date ? 'Le ' + fmtShort(r.date) : 'Une fois') : REPEAT[r.repeat];
  return `<li class="row${r.active === false ? ' off' : ''}${done && !opts.toggle ? ' done' : ''}">
    <span class="time">${esc(r.time)}</span>
    <button class="row-main" data-action="edit" data-id="${esc(r.id)}"><span class="row-title">${esc(r.title)}</span><span class="row-meta">${esc(label)}${r.note ? ' · ' + esc(r.note) : ''}${exChip(r)}</span></button>
    ${opts.toggle
      ? `<button class="switch" role="switch" aria-checked="${r.active !== false}" aria-label="Rappel actif" data-action="toggle-active" data-id="${esc(r.id)}"></button>`
      : `<button class="check${done ? ' on' : ''}" data-action="done-reminder" data-id="${esc(r.id)}" aria-label="${done ? 'Annuler' : 'Fait pour aujourd’hui'}">${icon('check', 14)}</button>`}
  </li>`;
}

/* ---------- objectifs de la semaine / du mois ---------- */
const openGoals = new Set();
function pruneLog(log, keep = 60) { const keys = Object.keys(log).sort(); keys.slice(0, Math.max(0, keys.length - keep)).forEach(k => delete log[k]); return log; }
export function goalRow(g) {
  const td = today(), p = goalProgress(g, td), full = p.done >= p.total, open = openGoals.has(g.id);
  const left = diffDays(td, goalPeriodEnd(g, td));
  const when = g.period === 'month' ? `ce mois-ci · ${left === 0 ? 'dernier jour' : `encore ${left} j`}` : `cette semaine · ${left === 0 ? 'dernier jour' : `encore ${left} j`}`;
  const isList = g.steps && g.steps.length;
  const log = (g.log || {})[goalKey(g, td)];
  const set = new Set(Array.isArray(log) ? log : []);
  return `<li class="row${full ? ' done' : ''}"><span class="ring" style="--p:${p.done / p.total * 100}" aria-hidden="true"></span>
    <button class="row-main" data-action="goal-open" data-id="${esc(g.id)}" aria-expanded="${open}"><span class="row-title">${esc(g.title)}</span>
      <span class="row-meta"><span class="tag">Objectif</span><span class="mono">${p.done}/${p.total}</span><span>${esc(when)}</span>${exChip(g)}</span></button>
    ${isList ? `<span class="chev${open ? ' up' : ''}">${icon('chev-r', 16)}</span>` : `<span class="counter"><button class="iconbtn sm" data-action="goal-inc" data-id="${esc(g.id)}" data-d="-1" aria-label="Retirer une fois"${p.done ? '' : ' disabled'}>−</button><button class="iconbtn sm plus" data-action="goal-inc" data-id="${esc(g.id)}" data-d="1" aria-label="Ajouter une fois">+1</button></span>`}</li>
    ${isList && open ? `<li class="substeps"><ul class="list">${g.steps.map((s, i) => `<li class="row${set.has(i) ? ' done' : ''}"><button class="check${set.has(i) ? ' on' : ''}" data-action="goal-step" data-id="${esc(g.id)}" data-i="${i}" aria-label="${esc(s)}">${icon('check', 14)}</button><span class="row-main"><span class="row-title">${esc(s)}</span></span></li>`).join('')}
      <li class="row"><button class="link" data-action="edit" data-id="${esc(g.id)}">Modifier la liste</button></li></ul></li>` : ''}`;
}
function prune(log, keep = 400) {
  const min = addDays(today(), -keep);
  const out = {}; Object.keys(log).forEach(k => { if (k >= min) out[k] = log[k]; });
  return out;
}

register({
  'task-tomorrow': async el => {
    const t = S.get(el.dataset.id); if (!t) return;
    const d = addDays(today(), 1);
    await S.save({ ...t, due: !t.due || t.due < d ? d : addDays(t.due, 1) });
    toast('Reportée à demain');
  },
  'toggle-task': async el => {
    const t = S.get(el.dataset.id); if (!t) return;
    haptic();
    const stamp = new Date().toISOString();
    const rule = normRule(t);
    if (!t.done && rule && t.due) {
      const base = t.due > today() ? t.due : today();
      const next = nextRuleDate(rule, t.anchor || t.due, addDays(base, 1));
      const log = [...(t.doneLog || []).slice(-60), stamp];
      if (next) {
        await S.save({ ...t, due: next, anchor: t.anchor || t.due, doneLog: log, steps: (t.steps || []).map(x => ({ ...x, done: false })) });
        toast(`Fait. Prochaine fois : ${fmtShort(next)}`);
      } else {
        await S.save({ ...t, done: true, doneAt: stamp, doneLog: log });
        toast('Fait. C’était la dernière de la série.');
      }
    } else {
      await S.save({ ...t, done: !t.done, doneAt: t.done ? null : stamp });
      if (!t.done) toast('Bien joué, c’est fait');
    }
  },
  'task-steps': el => { const id = el.dataset.id; openSteps.has(id) ? openSteps.delete(id) : openSteps.add(id); },
  'task-step': async el => {
    const t = S.get(el.dataset.id); if (!t) return; haptic();
    const steps = (t.steps || []).map((x, i) => i === +el.dataset.i ? { ...x, done: !x.done } : x);
    const all = steps.length && steps.every(x => x.done);
    if (all && !t.done && !normRule(t)) { await S.save({ ...t, steps, done: true, doneAt: new Date().toISOString() }); openSteps.delete(t.id); toast('Dernière étape faite : tâche terminée'); }
    else await S.save({ ...t, steps });
  },
  'done-reminder': async el => {
    const r = S.get(el.dataset.id); if (!r) return; haptic();
    await S.save({ ...r, lastDone: r.lastDone === today() ? null : today() });
  },
  'toggle-active': async el => { const r = S.get(el.dataset.id); if (r) await S.save({ ...r, active: r.active === false }); },
  'toggle-habit': async el => {
    const h = S.get(el.dataset.id); if (!h) return; haptic();
    const d = el.dataset.date || today();
    const log = { ...(h.log || {}) };
    if (log[d]) delete log[d]; else log[d] = 1;
    await S.save({ ...h, log: prune(log) });
  },
  'goal-open': el => { const id = el.dataset.id; const g = S.get(id); if (g && !(g.steps && g.steps.length)) return editItem('goal', g); openGoals.has(id) ? openGoals.delete(id) : openGoals.add(id); },
  'goal-step': async el => {
    const g = S.get(el.dataset.id); if (!g) return; haptic();
    const k = goalKey(g, today()), i = +el.dataset.i, log = { ...(g.log || {}) };
    const cur = new Set(Array.isArray(log[k]) ? log[k] : []);
    cur.has(i) ? cur.delete(i) : cur.add(i);
    log[k] = [...cur];
    await S.save({ ...g, log: pruneLog(log) });
    if (cur.size === g.steps.length) toast(`${g.title} : objectif atteint`);
  },
  'goal-inc': async el => {
    const g = S.get(el.dataset.id); if (!g) return; haptic();
    const k = goalKey(g, today()), log = { ...(g.log || {}) };
    const total = Math.max(1, Math.round(+g.target || 1));
    log[k] = Math.max(0, Math.min(total, (+log[k] || 0) + +el.dataset.d));
    await S.save({ ...g, log: pruneLog(log) });
    if (log[k] === total && +el.dataset.d > 0) toast(`${g.title} : objectif atteint`);
  },
  'routine-step': async el => {
    const r = S.get(el.dataset.id); if (!r) return; haptic();
    const d = today(), i = +el.dataset.i;
    const log = { ...(r.log || {}) };
    const cur = new Set(log[d] || []);
    cur.has(i) ? cur.delete(i) : cur.add(i);
    log[d] = [...cur];
    await S.save({ ...r, log: prune(log, 60) });
    if (cur.size === (r.steps || []).length) toast(`${r.title} : terminée`);
  },
});
const open = new Set(); // routines dépliées

/* ---------- lignes spécifiques ---------- */
function habitRow(h, td) {
  const on = !!(h.log || {})[td], st = streak(h);
  return `<li class="row${on ? ' done' : ''}"><button class="check round${on ? ' on' : ''}" style="--c:${esc(h.color || '#3348D8')}" data-action="toggle-habit" data-id="${esc(h.id)}" aria-label="${on ? 'Annuler' : 'Fait aujourd’hui'}">${icon('check', 14)}</button>
    <a class="row-main" href="#quotidien"><span class="row-title">${esc(h.title)}</span><span class="row-meta"><span class="tag">Habitude</span>${st ? `<span>${st} jour${st > 1 ? 's' : ''} de suite</span>` : ''}${h.time ? `<span>${esc(h.time)}</span>` : ''}${exChip(h)}</span></a></li>`;
}
function routineRow(r, td) {
  const steps = r.steps || [], done = new Set((r.log || {})[td] || []), all = steps.length && done.size === steps.length;
  const expanded = open.has(r.id);
  return `<li class="row${all ? ' done' : ''}"><span class="ring" style="--p:${steps.length ? done.size / steps.length * 100 : 0}" aria-hidden="true"></span>
    <button class="row-main" data-action="routine-open" data-id="${esc(r.id)}" aria-expanded="${expanded}"><span class="row-title">${esc(r.title)}</span><span class="row-meta"><span class="tag">Routine</span><span>${done.size}/${steps.length} étapes</span>${r.time ? `<span>${esc(r.time)}</span>` : ''}</span></button>
    <span class="chev${expanded ? ' up' : ''}">${icon('chev-r', 16)}</span></li>
    ${expanded ? `<li class="substeps"><ul class="list">${steps.map((s, i) => `<li class="row${done.has(i) ? ' done' : ''}"><button class="check${done.has(i) ? ' on' : ''}" data-action="routine-step" data-id="${esc(r.id)}" data-i="${i}" aria-label="${esc(s)}">${icon('check', 14)}</button><span class="row-main"><span class="row-title">${esc(s)}</span></span></li>`).join('')}</ul></li>` : ''}`;
}
export function deadlineRow(d) {
  const td = today(), n = diffDays(td, d.date);
  return `<li class="row${d.done ? ' done' : ''}"><button class="check${d.done ? ' on' : ''}" data-action="toggle-deadline" data-id="${esc(d.id)}" aria-label="Marquer comme faite">${icon('check', 14)}</button>
    <button class="row-main" data-action="edit" data-id="${esc(d.id)}"><span class="row-title">${esc(d.title)}</span><span class="row-meta">${n < 0 ? `<span class="late">Dépassée · ${esc(fmtShort(d.date))}</span>` : n > 1 ? esc(fmtShort(d.date)) : ''}<span class="tag">Papiers</span>${d.org ? `<span>${esc(d.org)}</span>` : ''}${exChip(d)}</span></button></li>`;
}
export function examRow(e) {
  const c = e.courseId ? S.get(e.courseId) : null, hand = canHandIn(e), late = hand && !e.handedIn && e.date < today();
  return `<li class="row${e.handedIn ? ' done' : ''}">${hand ? `<button class="check${e.handedIn ? ' on' : ''}" data-action="hand-in" data-id="${esc(e.id)}" aria-label="${e.handedIn ? 'Pas encore rendu' : 'Marquer comme rendu'}">${icon('check', 14)}</button>` : '<span class="jbadge eval">Examen</span>'}<a class="row-main" href="#eval/${esc(e.id)}"><span class="row-title">${esc(e.title)}</span><span class="row-meta">${late ? `<span class="late">En retard · ${esc(fmtShort(e.date))}</span>` : esc(fmtShort(e.date))}${e.time ? ' · ' + esc(e.time) : ''}${hand ? '<span class="tag">Rendu</span>' : ''}${c ? ' · ' + esc(c.title) : ''}</span></a></li>`;
}
/** Devoirs à rendre dont la date est passée depuis moins de deux semaines (au-delà, on n'insiste plus). */
export const lateHandIns = td => S.all('exam').filter(e => canHandIn(e) && !e.handedIn && e.date < td && e.date >= addDays(td, -14)).sort((a, b) => a.date.localeCompare(b.date));
const linkRow = (href, ic, title, meta) => `<li class="row"><span class="mi-ic sm">${icon(ic, 16)}</span><a class="row-main" href="${href}"><span class="row-title">${esc(title)}</span><span class="row-meta">${meta}</span></a>${icon('chev-r', 16)}</li>`;
/** Tout ce qui est à faire aujourd'hui, trié : d'abord ce qui a une heure, puis le reste ; le fait en bas. */
export function todayEntries({ withLate = false, respectCat = false } = {}) {
  const td = today(), out = [];
  const add = (done, t, html, rank = 5) => out.push({ done, t: t ?? 2000, rank, html });
  const okCat = respectCat ? catOk : () => true;
  if (withLate) {
    S.all('task').filter(t => !t.done && t.due && t.due < td && okCat(t)).sort(sortTasks).forEach(t => add(false, -1, taskRow(t), 0));
    S.all('deadline').filter(d => !d.done && d.date && d.date < td).forEach(d => add(false, -1, deadlineRow(d), 0));
    lateHandIns(td).forEach(e => add(false, -1, examRow(e), 0));
  }
  wirdRows(td).forEach(x => add(x.done, x.t, x.html, x.rank));
  S.all('routine').forEach(r => { const n = (r.steps || []).length, k = ((r.log || {})[td] || []).length; add(n > 0 && k === n, toMin(r.time), routineRow(r, td), 2); });
  S.all('reminder').filter(r => reminderDueOn(r, td)).forEach(r => add(r.lastDone === td, toMin(r.time), remRow(r), 3));
  S.all('task').filter(t => t.due === td && okCat(t)).forEach(t => add(!!t.done, toMin(t.time), taskRow(t), 4 + (PR[t.priority] ?? 1) / 10));
  S.all('task').filter(t => !t.due && t.done && (t.doneAt || '').slice(0, 10) === td && okCat(t)).forEach(t => add(true, null, taskRow(t), 4));
  S.all('deadline').filter(d => d.date === td && !d.done).forEach(d => add(false, null, deadlineRow(d), 4));
  S.all('exam').filter(e => e.date === td).forEach(e => add(!!e.handedIn, toMin(e.time), examRow(e), 1));
  const hiddenHabit = wirdStarted() ? wirdHabit()?.id : null;
  S.all('habit').filter(h => h.id !== hiddenHabit && habitDueOn(h, td)).forEach(h => add(!!(h.log || {})[td], toMin(h.time), habitRow(h, td), 6));
  const cards = S.all('card').filter(k => !k.due || k.due <= td).length;
  if (cards) add(false, null, linkRow('#reviser/all', 'book', `Réviser ${plural(cards, 'fiche')}`, 'Fiches de révision'), 7);
  if (dow(td) === 0 && !S.get(`review-${isoWeekId(td)}`)) add(false, 19 * 60, linkRow('#quotidien/bilan', 'leaf', 'Faire le bilan de la semaine', '5 minutes pour faire le point'), 8);
  return out.sort((a, b) => (a.done - b.done) || ((b.rank === 0) - (a.rank === 0)) || a.t - b.t || a.rank - b.rank);
}
function isoWeekId(s) {
  const t = new Date(s + 'T00:00:00Z'); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return `${t.getUTCFullYear()}-W${String(Math.ceil(((t - y) / 864e5 + 1) / 7)).padStart(2, '0')}`;
}
export const todayProgress = entries => { const n = entries.filter(e => !e.html.includes('mi-ic')); return [n.filter(e => e.done).length, n.length]; };

/** Bloc « Objectifs » : ce qui est à faire dans la semaine ou le mois, sans date fixe. */
export function goalsPanel() {
  const gs = activeGoals();
  if (!gs.length) return '';
  const td = today();
  const done = gs.filter(g => { const p = goalProgress(g, td); return p.done >= p.total; }).length;
  const rows = [...gs].sort((a, b) => { const pa = goalProgress(a, td), pb = goalProgress(b, td); return (pa.done >= pa.total) - (pb.done >= pb.total); });
  return `<section class="panel"><div class="panel-h"><h3>Objectifs de la semaine${gs.some(g => g.period === 'month') ? ' et du mois' : ''}</h3><span class="n">${done}/${gs.length}</span><a class="link" href="#quotidien/objectifs">Gérer</a></div><ul class="list">${rows.map(goalRow).join('')}</ul></section>`;
}

register({
  'routine-open': el => { const id = el.dataset.id; open.has(id) ? open.delete(id) : open.add(id); },
});
