// Onglet « À faire » : tout ce qu'il y a à faire, au même endroit, rangé par période.
// Tâches, rappels, habitudes, routines, papiers, examens et révisions.
import { fmtShort, plural } from '../../domain/format.js';
import { addDays, toMin } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, icon, toast } from '../../ui/dom.js';
import { emptyBox, newBtn } from '../../ui/kit.js';
import { localParse, quickForm } from '../../ui/quick.js';
import { route } from '../../ui/router.js';
import { subnav } from '../../ui/sheet.js';
import { taskLists } from '../lists/blocks.js';
import { deadlineRow, examRow, goalsPanel, lateHandIns, taskRow, todayEntries, todayProgress } from './blocks.js';
import { TODO_TABS, catOk, saveUi, sortTasks, taskCat, ui } from './model.js';

/* ---------- jours suivants : tâches, papiers, examens ---------- */
function rangeEntries(from, to) {
  const out = [];
  S.all('task').filter(t => !t.done && t.due && t.due >= from && t.due <= to && catOk(t)).forEach(t => out.push({ d: t.due, t: toMin(t.time) ?? 2000, html: taskRow(t) }));
  S.all('deadline').filter(d => !d.done && d.date && d.date >= from && d.date <= to).forEach(d => out.push({ d: d.date, t: 1500, html: deadlineRow(d) }));
  S.all('exam').filter(e => !e.handedIn && e.date >= from && e.date <= to && (ui.cat === 'all' || ui.cat === 'Études')).forEach(e => out.push({ d: e.date, t: toMin(e.time) ?? 0, html: examRow(e) }));
  return out.sort((a, b) => a.d.localeCompare(b.d) || a.t - b.t);
}

function renderAll() {
  const td = today(), tom = addDays(td, 1), wk = addDays(td, 7);
  const cats = [...new Set(S.all('task').map(t => t.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
  if (ui.cat !== 'all' && !cats.includes(ui.cat)) ui.cat = 'all';
  let html = `<form class="quick" data-quick="task"><span class="qwrap"><input id="quickTodo" placeholder="« TP crypto vendredi 18h »" enterkeyhint="done" autocomplete="off" aria-label="Nouvelle tâche, avec date et heure si besoin"><span class="qp" hidden></span></span><button class="btn" aria-label="Ajouter">${icon('plus', 18)}</button></form>
    ${cats.length ? `<div class="toolbar"><select id="catFilter" data-change="task-cat" aria-label="Catégorie"><option value="all">Toutes les catégories</option>${cats.map(c => `<option${c === ui.cat ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></div>` : ''}`;

  const any = ['task', 'reminder', 'habit', 'routine', 'deadline', 'goal', 'wird'].some(k => S.all(k).length) || !!taskLists() || S.all('exam').some(e => !e.handedIn && e.date >= addDays(td, -14));
  if (!any) return html + emptyBox('Rien à faire pour l’instant', 'Ajoute une tâche ci-dessus. Tes rappels, habitudes, routines et papiers à faire apparaîtront aussi ici, rangés par jour.', newBtn('task', 'Nouvelle tâche'));

  const late = [
    ...S.all('task').filter(t => !t.done && t.due && t.due < td && catOk(t)).sort(sortTasks).map(taskRow),
    ...S.all('deadline').filter(d => !d.done && d.date && d.date < td).map(deadlineRow),
    ...(ui.cat === 'all' || ui.cat === 'Études' ? lateHandIns(td).map(examRow) : []),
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

function renderDone() {
  const done = S.all('task').filter(t => t.done && catOk(t)).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || '')).slice(0, 100);
  return `<section class="panel">${done.length ? `<ul class="list">${done.map(t => taskRow(t)).join('')}</ul>` : '<p class="empty">Aucune tâche terminée pour le moment.</p>'}</section>`;
}

function renderTasks(sub) {
  return subnav(TODO_TABS, sub === 'fait' ? 'taches/fait' : 'taches') + (sub === 'fait' ? renderDone() : renderAll());
}

register({
  'task-cat': el => { ui.cat = el.value; saveUi(); },
});

route('taches', { title: 'Tâches', tab: 'taches', render: renderTasks, add: () => ({ kind: 'task', label: 'Nouvelle tâche' }) });

/* ---------- ajout rapide ---------- */
quickForm('task', async (title, f) => {
  const L = localParse(title), cat = taskCat();
  await S.save({ kind: 'task', title: L.title, due: L.date || today(), time: L.time || null, priority: 'normale', category: cat !== 'all' ? cat : null, done: false });
  f.querySelector('.qp')?.replaceChildren();
  toast(`Ajoutée pour ${quickWhen(L) || "aujourd'hui"}`);
});
/* On montre en direct la date et l'heure comprises. */
const quickWhen = L => [L.date && L.date !== today() ? fmtShort(L.date) : L.time ? "aujourd'hui" : '', L.time || ''].filter(Boolean).join(' · ');
document.addEventListener('input', e => {
  const f = e.target.closest?.('[data-quick="task"]'); if (!f) return;
  const qp = f.querySelector('.qp'); if (!qp) return;
  const w = e.target.value.trim() ? quickWhen(localParse(e.target.value)) : '';
  qp.textContent = w; qp.hidden = !w;
});
