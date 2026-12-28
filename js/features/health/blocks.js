// Santé : prises à cocher, panneaux et plats réutilisés ailleurs.
import { num, plural } from '../../domain/format.js';
import { VERB, medDueOn, medTaken, toMin } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { esc, icon } from '../../ui/dom.js';
import { dayTotals, dishesSorted, medLeft, targets } from './model.js';

/** Lignes « à cocher » pour la liste du jour (Aujourd'hui / À faire). */
export function medRows(td = today()) {
  const out = [];
  S.all('med').filter(m => medDueOn(m, td)).forEach(m => m.times.forEach(t => {
    const done = medTaken(m, td, t);
    out.push({ done, t: toMin(t), html: `<li class="row${done ? ' done' : ''}"><span class="time">${esc(t)}</span><button class="check${done ? ' on' : ''}" data-action="med-take" data-id="${esc(m.id)}" data-t="${esc(t)}" aria-label="${done ? 'Annuler la prise' : 'Pris'}">${icon('check', 14)}</button>
      <a class="row-main" href="#sante/medicaments"><span class="row-title">${esc(VERB[m.action] || 'Prendre')} : ${esc(m.title)}</span><span class="row-meta"><span class="tag">Médicament</span>${m.dose ? `<span>${esc(m.dose)}</span>` : ''}${m.until ? `<span>${medLeft(m, td) === 0 ? 'dernier jour' : `encore ${plural(medLeft(m, td) + 1, 'jour')}`}</span>` : ''}</span></a></li>` });
  }));
  return out;
}

/** Encadré compact pour « Aujourd'hui » : une ligne par heure de prise encore à faire. */
export function medPanel(td = today()) {
  const byTime = {};
  S.all('med').filter(m => medDueOn(m, td)).forEach(m => m.times.forEach(t => (byTime[t] ||= []).push(m)));
  const all = Object.entries(byTime).sort(([a], [b]) => a.localeCompare(b));
  if (!all.length) return '';
  const pending = all.map(([t, ms]) => [t, ms.filter(m => !medTaken(m, td, t))]).filter(([, ms]) => ms.length);
  if (!pending.length) return '';
  const now = new Date().getHours() * 60 + new Date().getMinutes();
  const total = all.reduce((a, [, ms]) => a + ms.length, 0), done = total - pending.reduce((a, [, ms]) => a + ms.length, 0);
  return `<section class="panel"><div class="panel-h"><h3>Médicaments</h3><span class="n">${done}/${total}</span><a class="link" href="#sante/medicaments">Détails</a></div><ul class="list">${pending.map(([t, ms]) => `<li class="row"><span class="time${toMin(t) <= now ? ' late' : ''}">${esc(t)}</span>
    <span class="row-main"><span class="row-title">${ms.map(m => esc(m.title)).join(', ')}</span>${ms.some(m => m.dose) ? `<span class="row-meta">${ms.filter(m => m.dose).map(m => `${esc(m.title)} : ${esc(m.dose)}`).join(' · ')}</span>` : ''}</span>
    <button class="btn sm${toMin(t) <= now ? '' : ' ghost'}" data-action="med-take-all" data-t="${esc(t)}" data-ids="${esc(ms.map(m => m.id).join(','))}">${icon('check', 14)}Pris</button></li>`).join('')}</ul></section>`;
}
export const dishRow = d => `<li class="row"><button class="row-main" data-action="dish-open" data-id="${esc(d.id)}"><span class="row-title">${esc(d.title)}</span><span class="row-meta"><span>${num(d.kcal, 0)} kcal</span>${(d.items || []).length > 1 ? `<span>${(d.items || []).map(i => esc(i.name)).slice(0, 3).join(', ')}</span>` : ''}</span></button>
  <button class="btn sm" data-action="dish-add" data-id="${esc(d.id)}" aria-label="Ajouter ${esc(d.title)} au journal">${icon('plus', 14)}Ajouter</button></li>`;
export function dishPanel() {
  const ds = dishesSorted();
  if (!ds.length) return `<section class="panel"><div class="panel-h"><h3>Mes plats</h3></div><p class="empty">Quand tu ajoutes un repas, coche « Enregistrer dans Mes plats » : la prochaine fois, il s'ajoute en un geste, sans photo.</p></section>`;
  return `<section class="panel"><div class="panel-h"><h3>Mes plats</h3><span class="n">${ds.length}</span>${ds.length > 5 ? '<button class="link" data-action="dish-all">Tout voir</button>' : ''}</div><ul class="list">${ds.slice(0, 5).map(dishRow).join('')}</ul></section>`;
}

/** Petit panneau pour « Aujourd'hui ». */
function healthPanel() {
  const t = targets(), td = today(), d = dayTotals(td);
  if (!t && !d.meals.length) return '';
  const budget = t ? t.target + d.sport : 0, left = budget - d.kcal;
  return `<section class="panel"><div class="panel-h"><h3>Calories</h3><a class="link" href="#sante">Journal</a></div>
    ${t ? `<p><b class="mono">${num(d.kcal, 0)}</b> / ${num(budget, 0)} kcal · <span class="${left < 0 ? 'late' : ''}">${left >= 0 ? `reste ${num(left, 0)}` : `${num(-left, 0)} de trop`}</span></p><span class="meter"><i class="${left < 0 ? 'low' : 'good'}" style="width:${Math.min(100, d.kcal / budget * 100)}%"></i></span>` : `<p><b class="mono">${num(d.kcal, 0)}</b> kcal mangées</p>`}
    <div class="acts"><label class="btn sm">${icon('camera', 14)}Photo du repas<input type="file" accept="image/*" data-change="h-photo" hidden></label></div></section>`;
}
