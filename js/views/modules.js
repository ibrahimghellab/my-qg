// Écran Modules : les tuiles épinglées puis la liste. Chaque écran déclare sa tuile avec module() (router.js).
import * as S from '../store.js';
import { esc, icon, ls } from '../util.js';
import { openSheet } from '../ui.js';
import { register } from '../actions.js';
import { route, modules } from '../router.js';

const GROUPS = ['Argent', 'Corps', 'Travail et études', 'Foi', 'Organisation', 'Autres'];
const DEFAULT_PINS = ['sante', 'salle', 'offres', 'budget'];
const visible = () => modules.filter(m => m.show()).map(m => ({ ...m, subText: m.sub(), badgeText: m.badge() }));

function renderModules() {
  const mods = visible(), pins = ls.get('qg-pins', DEFAULT_PINS).filter(id => mods.some(m => m.id === id));
  const tile = m => `<a class="mod-tile" href="#${m.id}"><span class="mt-top"><span class="mt-ic">${icon(m.ic, 20)}</span>${m.badgeText ? `<span class="mt-badge">${esc(String(m.badgeText))}</span>` : ''}</span><span><b>${esc(m.title)}</b><br><span class="mt-sub">${esc(m.subText)}</span></span></a>`;
  const item = m => `<a class="menu-item" href="#${m.id}"><span class="mi-ic">${icon(m.ic, 20)}</span><span class="row-main"><span class="row-title">${esc(m.title)}${m.badgeText ? ` <span class="pill warn">${esc(String(m.badgeText))}</span>` : ''}</span><span class="row-meta">${esc(m.subText)}</span></span>${icon('chev-r', 18)}</a>`;
  const rest = mods.filter(m => !pins.includes(m.id));
  return `${pins.length ? `<div class="mod-label">Épinglés<button class="link" data-action="mod-pins">Personnaliser</button></div><div class="mod-pins">${pins.map(id => tile(mods.find(m => m.id === id))).join('')}</div>` : ''}
    ${GROUPS.map(g => [g, rest.filter(m => (m.group || 'Autres') === g)]).filter(([, ms]) => ms.length).map(([g, ms], i) => `<div class="mod-label">${esc(g)}${!pins.length && !i ? '<button class="link" data-action="mod-pins">Épingler</button>' : ''}</div><div class="menu">${ms.map(item).join('')}</div>`).join('')}
    <div class="menu">${item({ id: 'reglages', ic: 'settings', title: 'Réglages', subText: S.session ? `Thème, synchro · ${S.session.user.email}` : 'Thème, notifications, données' })}</div>`;
}

function pinsSheet() {
  const pins = ls.get('qg-pins', DEFAULT_PINS);
  openSheet(`<h2>Modules épinglés</h2><p class="muted">Ils s'affichent en grandes tuiles en haut de Modules, dans cet ordre.</p>
    <ul class="list">${visible().map(m => `<li class="row"><span class="row-main"><span class="row-title">${esc(m.title)}</span></span><button class="switch" role="switch" aria-checked="${pins.includes(m.id)}" aria-label="Épingler ${esc(m.title)}" data-action="mod-pin" data-id="${m.id}"></button></li>`).join('')}</ul>
    <div class="acts"><button class="btn" data-action="close-sheet">Terminé</button></div>`);
}

route('plus', { title: 'Modules', render: renderModules });

register({
  'mod-pins': () => pinsSheet(),
  'mod-pin': el => { const p = ls.get('qg-pins', DEFAULT_PINS), id = el.dataset.id; ls.set('qg-pins', p.includes(id) ? p.filter(x => x !== id) : [...p, id]); pinsSheet(); },
});
