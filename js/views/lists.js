// Listes : courses, idées, à lire…
import * as S from '../store.js';
import { esc, icon, plural } from '../util.js';
import { register } from '../actions.js';
import { route, module } from '../router.js';
import { emptyBox, newBtn, exChip } from './common.js';
import { backLink } from './kit.js';

/* ---------- listes ---------- */
function renderLists() {
  const ls_ = S.all('list').sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  let html = `${backLink()}<div class="toolbar">${newBtn('list', 'Nouvelle liste')}</div>`;
  if (!ls_.length) return html + emptyBox('Aucune liste', 'Liste de courses, idées de cadeaux, livres à lire, films à voir, choses à acheter pour l’appart…');
  return html + `<div class="menu">${ls_.map(l => { const e = l.entries || [], left = e.filter(x => !x.d).length; return `<a class="menu-item" href="#liste/${esc(l.id)}"><span class="mi-ic">${icon('list', 20)}</span><span class="row-main"><span class="row-title">${esc(l.title)} ${exChip(l)}</span><span class="row-meta">${left ? plural(left, 'élément') + ' à faire' : e.length ? 'Tout est coché' : 'Vide'}</span></span>${icon('chev-r', 18)}</a>`; }).join('')}</div>`;
}
export function renderList(id) {
  const l = S.get(id);
  if (!l) return emptyBox('Liste introuvable', 'Elle a peut-être été supprimée.', '<a class="btn" href="#listes">Mes listes</a>');
  const e = l.entries || [];
  const order = e.map((x, i) => ({ ...x, i })).sort((a, b) => (a.d ? 1 : 0) - (b.d ? 1 : 0));
  return `${backLink('#listes', 'Listes')}
    <div class="course-head"><h2>${esc(l.title)}</h2><button class="btn ghost sm" data-action="edit" data-id="${esc(id)}">Renommer</button></div>
    <form class="quick" data-quick="list" data-id="${esc(id)}"><input id="quickList" placeholder="Ajouter…" enterkeyhint="done" autocomplete="off" aria-label="Ajouter un élément"><button class="btn" aria-label="Ajouter">${icon('plus', 18)}</button></form>
    <section class="panel">${e.length ? `<ul class="list">${order.map(x => `<li class="row${x.d ? ' done' : ''}"><button class="check${x.d ? ' on' : ''}" data-action="list-toggle" data-id="${esc(id)}" data-i="${x.i}" aria-label="${esc(x.t)}">${icon('check', 14)}</button><span class="row-main"><span class="row-title">${esc(x.t)}</span></span><button class="iconbtn sm ghost" data-action="list-rm" data-id="${esc(id)}" data-i="${x.i}" aria-label="Retirer">${icon('x', 14)}</button></li>`).join('')}</ul>` : '<p class="empty">Liste vide. Ajoute un élément ci-dessus.</p>'}</section>
    ${e.some(x => x.d) ? `<div class="toolbar"><button class="btn ghost sm" data-action="list-clear" data-id="${esc(id)}">Retirer les éléments cochés</button></div>` : ''}`;
}

route('listes', { title: 'Listes', render: renderLists, add: () => ({ kind: 'list', label: 'Nouvelle liste' }) });
route('liste', { title: 'Listes', render: renderList });
module('listes', { group: 'Organisation', ic: 'list', title: 'Listes', order: 90, value: () => S.all('list').length ? String(S.all('list').length) : '', sub: () => { const n = S.all('list').length; return n ? S.all('list').map(l => l.title).filter(Boolean).join(', ') : 'Courses, idées, à lire…'; } });

register({
  'list-toggle': async el => { const l = S.get(el.dataset.id); if (!l) return; const e = (l.entries || []).slice(); const i = +el.dataset.i; e[i] = { ...e[i], d: !e[i].d }; await S.save({ ...l, entries: e }); },
  'list-rm': async el => { const l = S.get(el.dataset.id); if (!l) return; const e = (l.entries || []).filter((_, i) => i !== +el.dataset.i); await S.save({ ...l, entries: e }); },
  'list-clear': async el => { const l = S.get(el.dataset.id); if (l) await S.save({ ...l, entries: (l.entries || []).filter(x => !x.d) }); },
});
