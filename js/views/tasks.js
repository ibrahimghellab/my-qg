// Onglet « À faire » : tout ce qu'il y a à faire, au même endroit, rangé par période.
// Tâches, rappels, habitudes, routines, papiers, examens et révisions.
import { route } from '../router.js';
import * as S from '../store.js';
import { esc, icon, today, ls, fmtShort, plural } from '../util.js';
import { addDays, diffDays, reminderDueOn, habitDueOn, dow, toMin } from '../schedule.js';
import { taskRow, remRow, sortTasks, emptyBox, newBtn, streak, exChip, PR, goalRow, activeGoals } from './common.js';
import { goalProgress } from '../schedule.js';
import { wirdRows, wirdStarted, wirdHabit } from './wird.js';
import { subnav } from '../ui.js';
import { taskLists } from './lists.js';
import { register } from '../actions.js';

export const TODO_TABS = [['taches', 'À faire'], ['taches/fait', 'Terminé'], ['wird', 'Wird'], ['quotidien/objectifs', 'Objectifs'], ['quotidien', 'Habitudes'], ['quotidien/routines', 'Routines'], ['quotidien/rappels', 'Rappels'], ['quotidien/bilan', 'Bilan']];

const ui = Object.assign({ cat: 'all' }, ls.get('qg-tasks-ui', {}));
const saveUi = () => ls.set('qg-tasks-ui', { cat: ui.cat });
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
function deadlineRow(d) {
  const td = today(), n = diffDays(td, d.date);
  return `<li class="row${d.done ? ' done' : ''}"><button class="check${d.done ? ' on' : ''}" data-action="toggle-deadline" data-id="${esc(d.id)}" aria-label="Marquer comme faite">${icon('check', 14)}</button>
    <button class="row-main" data-action="edit" data-id="${esc(d.id)}"><span class="row-title">${esc(d.title)}</span><span class="row-meta">${n < 0 ? `<span class="late">Dépassée · ${esc(fmtShort(d.date))}</span>` : n > 1 ? esc(fmtShort(d.date)) : ''}<span class="tag">Papiers</span>${d.org ? `<span>${esc(d.org)}</span>` : ''}${exChip(d)}</span></button></li>`;
}
function examRow(e) {
  const c = e.courseId ? S.get(e.courseId) : null;
  return `<li class="row"><span class="jbadge eval">Examen</span><a class="row-main" href="#eval/${esc(e.id)}"><span class="row-title">${esc(e.title)}</span><span class="row-meta">${esc(fmtShort(e.date))}${e.time ? ' · ' + esc(e.time) : ''}${c ? ' · ' + esc(c.title) : ''}</span></a></li>`;
}
const linkRow = (href, ic, title, meta) => `<li class="row"><span class="mi-ic sm">${icon(ic, 16)}</span><a class="row-main" href="${href}"><span class="row-title">${esc(title)}</span><span class="row-meta">${meta}</span></a>${icon('chev-r', 16)}</li>`;

/* ---------- ce qu'il y a à faire aujourd'hui ---------- */
const catOk = t => ui.cat === 'all' || t.category === ui.cat;
/** Tout ce qui est à faire aujourd'hui, trié : d'abord ce qui a une heure, puis le reste ; le fait en bas. */
export function todayEntries({ withLate = false, respectCat = false } = {}) {
  const td = today(), out = [];
  const add = (done, t, html, rank = 5) => out.push({ done, t: t ?? 2000, rank, html });
  const okCat = respectCat ? catOk : () => true;
  if (withLate) {
    S.all('task').filter(t => !t.done && t.due && t.due < td && okCat(t)).sort(sortTasks).forEach(t => add(false, -1, taskRow(t), 0));
    S.all('deadline').filter(d => !d.done && d.date && d.date < td).forEach(d => add(false, -1, deadlineRow(d), 0));
  }
  wirdRows(td).forEach(x => add(x.done, x.t, x.html, x.rank));
  S.all('routine').forEach(r => { const n = (r.steps || []).length, k = ((r.log || {})[td] || []).length; add(n > 0 && k === n, toMin(r.time), routineRow(r, td), 2); });
  S.all('reminder').filter(r => reminderDueOn(r, td)).forEach(r => add(r.lastDone === td, toMin(r.time), remRow(r), 3));
  S.all('task').filter(t => t.due === td && okCat(t)).forEach(t => add(!!t.done, toMin(t.time), taskRow(t), 4 + (PR[t.priority] ?? 1) / 10));
  S.all('task').filter(t => !t.due && t.done && (t.doneAt || '').slice(0, 10) === td && okCat(t)).forEach(t => add(true, null, taskRow(t), 4));
  S.all('deadline').filter(d => d.date === td && !d.done).forEach(d => add(false, null, deadlineRow(d), 4));
  S.all('exam').filter(e => e.date === td).forEach(e => add(false, toMin(e.time), examRow(e), 1));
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

/* ---------- jours suivants : tâches, papiers, examens ---------- */
function rangeEntries(from, to) {
  const out = [];
  S.all('task').filter(t => !t.done && t.due && t.due >= from && t.due <= to && catOk(t)).forEach(t => out.push({ d: t.due, t: toMin(t.time) ?? 2000, html: taskRow(t) }));
  S.all('deadline').filter(d => !d.done && d.date && d.date >= from && d.date <= to).forEach(d => out.push({ d: d.date, t: 1500, html: deadlineRow(d) }));
  S.all('exam').filter(e => e.date >= from && e.date <= to).forEach(e => out.push({ d: e.date, t: toMin(e.time) ?? 0, html: examRow(e) }));
  return out.sort((a, b) => a.d.localeCompare(b.d) || a.t - b.t);
}

function renderAll() {
  const td = today(), tom = addDays(td, 1), wk = addDays(td, 7);
  const cats = [...new Set(S.all('task').map(t => t.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
  if (ui.cat !== 'all' && !cats.includes(ui.cat)) ui.cat = 'all';
  let html = `<form class="quick" data-quick="task"><span class="qwrap"><input id="quickTodo" placeholder="« TP crypto vendredi 18h »" enterkeyhint="done" autocomplete="off" aria-label="Nouvelle tâche, avec date et heure si besoin"><span class="qp" hidden></span></span><button class="btn" aria-label="Ajouter">${icon('plus', 18)}</button></form>
    ${cats.length ? `<div class="toolbar"><select id="catFilter" data-change="task-cat" aria-label="Catégorie"><option value="all">Toutes les catégories</option>${cats.map(c => `<option${c === ui.cat ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></div>` : ''}`;

  const any = ['task', 'reminder', 'habit', 'routine', 'deadline', 'goal', 'wird'].some(k => S.all(k).length) || !!taskLists();
  if (!any) return html + emptyBox('Rien à faire pour l’instant', 'Ajoute une tâche ci-dessus. Tes rappels, habitudes, routines et papiers à faire apparaîtront aussi ici, rangés par jour.', newBtn('task', 'Nouvelle tâche'));

  const late = [
    ...S.all('task').filter(t => !t.done && t.due && t.due < td && catOk(t)).sort(sortTasks).map(taskRow),
    ...S.all('deadline').filter(d => !d.done && d.date && d.date < td).map(deadlineRow),
  ];
  const todayList = todayEntries({ respectCat: true });
  const [doneN, totN] = todayProgress(todayList);
  const group = (title, rows, cls = '', extra = '') => rows.length ? `<section class="panel"><div class="panel-h"><h3 class="${cls}">${title}</h3><span class="n">${extra || rows.length}</span></div><ul class="list">${rows.join('')}</ul></section>` : '';
  // Demain et le reste de la semaine ensemble : moins de sections, toujours triées par jour.
  const byDay = (from, to) => rangeEntries(from, to).map(x => x.html);
  const later = rangeEntries(addDays(wk, 1), '9999-12-31');
  const nodate = S.all('task').filter(t => !t.done && !t.due && catOk(t)).sort(sortTasks).map(taskRow);

  html += group('En retard', late, 'crit');
  html += `<section class="panel today-panel"><div class="panel-h"><h3>Aujourd'hui</h3><span class="n">${doneN}/${totN} fait${doneN > 1 ? 's' : ''}</span></div>
    <span class="meter"><i class="good" style="width:${totN ? doneN / totN * 100 : 0}%"></i></span>
    ${todayList.length ? `<ul class="list">${todayList.map(e => e.html).join('')}</ul>` : '<p class="empty">Rien de prévu aujourd’hui.</p>'}</section>`;
  html += goalsPanel();
  html += group('Cette semaine', byDay(tom, wk));
  if (ui.cat === 'all') html += taskLists();
  html += group('Plus tard', later.slice(0, 40).map(x => x.html), '', later.length);
  html += group('Un jour', nodate, '', nodate.length);
  const wkDone = S.all('task').filter(t => t.done && (t.doneAt || '') >= addDays(td, -6)).length;
  html += `<p class="hint sw-hint">Glisse une tâche vers la gauche pour la reporter à demain ou la cocher.</p><section class="panel"><ul class="list"><li class="row"><span class="mi-ic sm">${icon('check', 16)}</span><a class="row-main" href="#taches/fait"><span class="row-title">Faites</span><span class="row-meta">${plural(wkDone, 'tâche')} ces 7 derniers jours</span></a>${icon('chev-r', 16)}</li></ul></section>`;
  return html;
}

/** Bloc « Objectifs » : ce qui est à faire dans la semaine ou le mois, sans date fixe. */
export function goalsPanel() {
  const gs = activeGoals();
  if (!gs.length) return '';
  const td = today();
  const done = gs.filter(g => { const p = goalProgress(g, td); return p.done >= p.total; }).length;
  const rows = [...gs].sort((a, b) => { const pa = goalProgress(a, td), pb = goalProgress(b, td); return (pa.done >= pa.total) - (pb.done >= pb.total); });
  return `<section class="panel"><div class="panel-h"><h3>Objectifs de la semaine${gs.some(g => g.period === 'month') ? ' et du mois' : ''}</h3><span class="n">${done}/${gs.length}</span><a class="link" href="#quotidien/objectifs">Gérer</a></div><ul class="list">${rows.map(goalRow).join('')}</ul></section>`;
}

function renderDone() {
  const done = S.all('task').filter(t => t.done && catOk(t)).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || '')).slice(0, 100);
  return `<section class="panel">${done.length ? `<ul class="list">${done.map(t => taskRow(t)).join('')}</ul>` : '<p class="empty">Aucune tâche terminée pour le moment.</p>'}</section>`;
}

export function renderTasks(sub) {
  return subnav(TODO_TABS, sub === 'fait' ? 'taches/fait' : 'taches') + (sub === 'fait' ? renderDone() : renderAll());
}
export const taskCat = () => ui.cat;

register({
  'task-cat': el => { ui.cat = el.value; saveUi(); },
  'routine-open': el => { const id = el.dataset.id; open.has(id) ? open.delete(id) : open.add(id); },
});

route('taches', { title: 'Tâches', tab: 'taches', render: renderTasks, add: () => ({ kind: 'task', label: 'Nouvelle tâche' }) });
