// Briques d'affichage partagées entre les écrans.
import * as S from '../store.js';
import { esc, icon, today, nowMin, fmtDM, fmtShort, DAYS_S, WEEK_ORDER, toast, haptic, plural } from '../util.js';
import { addDays, toMin, diffDays, nextAfter, reminderDueOn, habitDueOn, nextOccurrence, normRule, nextRuleDate, dow, goalKey, goalProgress, goalPeriodEnd } from '../schedule.js';
import { register } from '../actions.js';
import { editItem, KINDS, REPEAT } from '../kinds.js';
import { showSubEvent } from './calendars.js';

export const PR = { haute: 0, normale: 1, basse: 2 };

const NTH = ['', '1er', '2e', '3e', '4e', '5e'];
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const DAYS_F = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
/** Texte lisible d'une règle de répétition : « toutes les 2 semaines (lun., jeu.) ». */
export function ruleLabel(rule, anchor) {
  if (!rule) return '';
  const n = Math.max(1, +rule.interval || 1);
  let t = '';
  switch (rule.freq) {
    case 'daily': t = n === 1 ? 'chaque jour' : `tous les ${n} jours`; break;
    case 'weekly': {
      const days = (rule.days && rule.days.length ? rule.days : anchor ? [dow(anchor)] : []).slice().sort((a, b) => WEEK_ORDER.indexOf(a) - WEEK_ORDER.indexOf(b));
      t = (n === 1 ? 'chaque semaine' : `toutes les ${n} semaines`) + (days.length ? ` (${days.map(d => DAYS_S[d]).join(' ')})` : '');
      break;
    }
    case 'monthly': {
      t = n === 1 ? 'chaque mois' : `tous les ${n} mois`;
      if (anchor) {
        if (rule.by === 'last') t += `, le dernier ${DAYS_F[dow(anchor)]}`;
        else if (rule.by === 'weekday') { const k = Math.ceil(+anchor.slice(8) / 7); t += k >= 5 ? `, le dernier ${DAYS_F[dow(anchor)]}` : `, le ${NTH[k]} ${DAYS_F[dow(anchor)]}`; }
        else t += `, le ${+anchor.slice(8) === 1 ? '1er' : +anchor.slice(8)}`;
      }
      break;
    }
    case 'yearly': t = (n === 1 ? 'chaque année' : `tous les ${n} ans`) + (anchor ? `, le ${+anchor.slice(8) === 1 ? '1er' : +anchor.slice(8)} ${MONTHS[+anchor.slice(5, 7) - 1]}` : ''); break;
  }
  if (rule.until) t += ` jusqu'au ${fmtDM(rule.until)}`;
  return t;
}
export function sortTasks(a, b) {
  return (a.due || '9999').localeCompare(b.due || '9999') || (PR[a.priority] ?? 1) - (PR[b.priority] ?? 1)
    || (a.time || '99').localeCompare(b.time || '99') || (a.createdAt || 0) - (b.createdAt || 0);
}
export function dueLabel(t) {
  if (!t.due) return '';
  const td = today(), tm = t.time ? ' · ' + t.time : '';
  if (t.due < td && !t.done) return `<span class="late">En retard · ${esc(fmtDM(t.due))}</span>`;
  if (t.due === td) return "Aujourd'hui" + tm;
  if (t.due === addDays(td, 1)) return 'Demain' + tm;
  return esc(fmtShort(t.due)) + tm;
}
export const jLabel = d => d === 0 ? "Aujourd'hui" : d === 1 ? 'Demain' : d < 0 ? `Il y a ${plural(-d, 'jour')}` : `J-${d}`;
export const exChip = it => it.example ? '<span class="ex">exemple</span>' : '';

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

export function slotRow(c, s, date) {
  let pill = '';
  if (date === today()) {
    const nm = nowMin(), st = toMin(s.start), en = toMin(s.end) ?? st + 60;
    if (nm >= st && nm < en) pill = '<span class="pill ok">En cours</span>';
    else if (st > nm && st - nm <= 120) pill = `<span class="pill warn">Dans ${st - nm < 60 ? (st - nm) + ' min' : Math.floor((st - nm) / 60) + ' h ' + String((st - nm) % 60).padStart(2, '0')}</span>`;
    else if (nm >= en) pill = '<span class="pill">Terminé</span>';
  }
  const place = s.place || c.place;
  return `<li class="row"><span class="bar" style="background:${esc(c.color)}"></span>
    <a class="row-main" href="#cours/${esc(c.id)}"><span class="row-title">${esc(c.title)}</span>
    <span class="row-meta"><span class="mono">${esc(s.start)}–${esc(s.end)}</span>${place ? `<span>${esc(place)}</span>` : ''}</span></a>${pill}</li>`;
}

export const emptyBox = (title, text, acts = '') => `<div class="welcome"><h3>${esc(title)}</h3><p>${esc(text)}</p>${acts ? `<div class="acts">${acts}</div>` : ''}</div>`;
export const newBtn = (kind, label, preset) => `<button class="btn" data-action="new" data-kind="${kind}"${preset ? ` data-preset="${esc(JSON.stringify(preset))}"` : ''}>${icon('plus', 18)}${esc(label)}</button>`;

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
export const activeGoals = () => S.all('goal').filter(g => !g.archived).sort((a, b) => (a.period === b.period ? 0 : a.period === 'week' ? -1 : 1) || (a.createdAt || 0) - (b.createdAt || 0));

/* ---------- habitudes ---------- */
export function streak(h, from = today()) {
  const log = h.log || {};
  let d = from, n = 0, guard = 0;
  if (!log[d]) d = addDays(d, -1); // la journée en cours ne casse pas la série
  while (guard++ < 1000) {
    if (habitDueOn(h, d)) { if (log[d]) n++; else break; }
    d = addDays(d, -1);
    if (h.createdAt && d < new Date(h.createdAt - 864e5).toISOString().slice(0, 10)) break;
  }
  return n;
}
export function rate(h, days = 30) {
  const log = h.log || {}; let due = 0, ok = 0, d = today();
  for (let i = 0; i < days; i++) { if (habitDueOn(h, d)) { due++; if (log[d]) ok++; } d = addDays(d, -1); }
  return due ? Math.round(ok / due * 100) : 0;
}
function prune(log, keep = 400) {
  const min = addDays(today(), -keep);
  const out = {}; Object.keys(log).forEach(k => { if (k >= min) out[k] = log[k]; });
  return out;
}

/* ---------- actions communes ---------- */
register({
  'new': el => {
    const preset = el.dataset.preset ? JSON.parse(el.dataset.preset) : {};
    editItem(el.dataset.kind, preset);
  },
  'edit': el => {
    const it = S.get(el.dataset.id); if (!it) return;
    if (it.kind === 'event' && it.sub) return showSubEvent(it, el.dataset.date);
    if (KINDS[it.kind]) editItem(it.kind, it, { occurrence: el.dataset.date || null });
  },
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

export { nextOccurrence, diffDays, reminderDueOn, habitDueOn, addDays, toMin };
