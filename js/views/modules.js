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
  const mods = visible();
  // Chaque module en tuile vivante : son chiffre clé du moment, une ligne de contexte, un point s'il demande de l'attention.
  const tile = m => { const v = m.value?.() || ''; return `<a class="mod-live" href="#${m.id}">${m.badgeText || m.alert?.() ? '<i class="ml-dot"></i>' : ''}<span class="k-tl">${icon(m.ic, 16)}${esc(m.title)}</span>${v ? `<b class="ml-v">${esc(v)}</b>` : ''}<span class="ml-s${v ? '' : ' big'}">${esc(m.subText)}</span></a>`; };
  return GROUPS.map(g => [g, mods.filter(m => (m.group || 'Autres') === g)]).filter(([, ms]) => ms.length).map(([g, ms]) => `<div class="mod-label">${esc(g)}</div><div class="mod-grid">${ms.map(tile).join('')}</div>`).join('')
    + `<div class="menu" style="margin-top:14px"><a class="menu-item" href="#reglages"><span class="mi-ic">${icon('settings', 20)}</span><span class="row-main"><span class="row-title">Réglages</span><span class="row-meta">${esc(S.session ? `Thème, synchro · ${S.session.user.email}` : 'Thème, notifications, données')}</span></span>${icon('chev-r', 18)}</a></div>`;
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
