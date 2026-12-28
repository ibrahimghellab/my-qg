// Listes : lignes d'une liste, listes à acheter dans « À faire ».
import * as S from '../../data/store.js';
import { esc, icon } from '../../ui/dom.js';

// Un élément sur plusieurs lignes (doua, citation) : titre, puis arabe en grand, phonétique, traduction.
const AR = /[\u0600-\u06FF]/;
export const itemText = t => { const [h, ...m] = String(t || '').split('\n'); return `<span class="row-title">${esc(h)}</span>${m.filter(Boolean).map(x => AR.test(x) ? `<span class="li-ar" lang="ar" dir="rtl">${esc(x)}</span>` : `<span class="li-more">${esc(x)}</span>`).join('')}`; };
export const sorted = rows => rows.sort((a, b) => (a.d ? 1 : 0) - (b.d ? 1 : 0));
export const href = (id, g) => '#liste/' + encodeURIComponent(id) + (g ? '/' + encodeURIComponent(g) : '');

/** Une liste peut aussi s'afficher dans l'onglet Tâches (l.inTasks) : ce sont les mêmes cases, cochées aux deux endroits. */
export const taskLists = () => S.all('list').filter(l => l.inTasks && !l.noCheck).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)).map(l => {
  const e = sorted((l.entries || []).map((x, i) => ({ ...x, i }))), left = e.filter(x => !x.d).length;
  return `<section class="panel"><div class="panel-h"><h3>${esc(l.title)}</h3><span class="n">${left}</span><a class="link" href="${href(l.id)}">Ouvrir</a></div>${e.length ? `<ul class="list">${e.map(x => `<li class="row${x.d ? ' done' : ''}"><button class="check${x.d ? ' on' : ''}" data-action="list-toggle" data-id="${esc(l.id)}" data-i="${x.i}" aria-label="${esc(String(x.t).split('\n')[0])}">${icon('check', 14)}</button><span class="row-main">${itemText(x.t)}${x.g ? `<span class="row-meta">${esc(x.g)}</span>` : ''}</span></li>`).join('')}</ul>` : '<p class="empty">Liste vide.</p>'}</section>`;
}).join('');
