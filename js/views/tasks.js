import * as S from '../store.js';
import { esc, icon, today, ls } from '../util.js';
import { addDays } from '../schedule.js';
import { taskRow, sortTasks, emptyBox, newBtn } from './common.js';
import { register } from '../actions.js';

const ui = Object.assign({ filter: 'open', cat: 'all' }, ls.get('qg-tasks-ui', {}));
const saveUi = () => ls.set('qg-tasks-ui', ui);

export function renderTasks() {
  const td = today();
  const all = S.all('task');
  const cats = [...new Set(all.map(t => t.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
  if (ui.cat !== 'all' && !cats.includes(ui.cat)) ui.cat = 'all';
  const list = all.filter(t => ui.cat === 'all' || t.category === ui.cat);

  let html = `<form class="quick" data-quick="tasks"><input id="quickTasks" placeholder="Nouvelle tâche…" enterkeyhint="done" autocomplete="off" aria-label="Nouvelle tâche"><button class="btn" aria-label="Ajouter">${icon('plus', 18)}</button></form>
  <div class="toolbar"><div class="seg" role="group" aria-label="Filtrer">
    <button data-action="task-filter" data-f="open" aria-pressed="${ui.filter === 'open'}">À faire</button>
    <button data-action="task-filter" data-f="done" aria-pressed="${ui.filter === 'done'}">Terminées</button></div>
    ${cats.length ? `<select id="catFilter" data-change="task-cat" aria-label="Catégorie"><option value="all">Toutes les catégories</option>${cats.map(c => `<option${c === ui.cat ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>` : ''}</div>`;

  if (!all.length) return html + emptyBox('Aucune tâche', 'Ajoute ta première tâche ci-dessus. Tu pourras lui donner une échéance, une heure de notification, une catégorie, et la faire revenir chaque semaine ou chaque mois.', newBtn('task', 'Nouvelle tâche'));

  if (ui.filter === 'done') {
    const done = list.filter(t => t.done).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || '')).slice(0, 100);
    return html + `<section class="panel">${done.length ? `<ul class="list">${done.map(t => taskRow(t)).join('')}</ul>` : '<p class="empty">Aucune tâche terminée pour le moment.</p>'}</section>`;
  }
  const open = list.filter(t => !t.done).sort(sortTasks);
  const tom = addDays(td, 1), wk = addDays(td, 7);
  const groups = [
    ['En retard', open.filter(t => t.due && t.due < td), 'crit'],
    ["Aujourd'hui", open.filter(t => t.due === td)],
    ['Demain', open.filter(t => t.due === tom)],
    ['Cette semaine', open.filter(t => t.due > tom && t.due <= wk)],
    ['Plus tard', open.filter(t => t.due > wk)],
    ['Sans date', open.filter(t => !t.due)],
  ].filter(g => g[1].length);
  if (!groups.length) return html + `<section class="panel"><p class="empty">Tout est fait. Ajoute une tâche ci-dessus quand quelque chose arrive.</p></section>`;
  return html + `<section class="panel">${groups.map(([name, arr, cls]) => `<h4 class="group-h ${cls || ''}">${name}<span class="mono">${arr.length}</span></h4><ul class="list">${arr.map(t => taskRow(t)).join('')}</ul>`).join('')}</section>`;
}
export const taskCat = () => ui.cat;

register({
  'task-filter': el => { ui.filter = el.dataset.f; saveUi(); },
  'task-cat': el => { ui.cat = el.value; saveUi(); },
});
