// Point d'entrée : affiche l'écran demandé et transmet les gestes aux modules.
// Il ne connaît aucun module en particulier : chacun s'enregistre tout seul (voir app/modules.js et ARCHITECTURE.md).
import { today } from './data/local.js';
import * as S from './data/store.js';
import { actions, canUndo } from './ui/actions.js';
import { $, calm, esc, isTable, toast } from './ui/dom.js';
import { fire } from './ui/hooks.js';
import { quickForms } from './ui/quick.js';
import { HOME, parseRoute, titleOf } from './ui/router.js';
import { closeSheet, sheetOpen } from './ui/sheet.js';
import { applyTheme } from './ui/theme.js';
import { withUndo } from './ui/undo.js';
import { frame, morph } from './app/frame.js';
import { playSwipe } from './app/gestures.js';
import { closeNotifs, notifsOpen, updateNotifs } from './app/notifs.js';
import { backTo, moveTrail } from './app/trail.js';
import './app/modules.js';
import { closeObject, mountTable } from './features/home/table.js';
import { initLock } from './features/settings/lock.js';

initLock();
applyTheme();

/* ---------- rendu ---------- */
let rendering = false, pending = false, booted = false, entered = false;
function render() {
  if (rendering) { pending = true; return; }
  rendering = true;
  requestAnimationFrame(() => {
    try { doRender(booted && !entered); if (booted) entered = true; playSwipe(); } catch (e) { console.error(e); $('#view').innerHTML = `<div class="welcome"><h3>Oups, un problème d’affichage</h3><p>${esc(e.message)}</p><div class="acts"><a class="btn" href="#aujourdhui">Revenir à l'accueil</a></div></div>`; }
    rendering = false;
    if (pending) { pending = false; render(); }
  });
}

function doRender(enter = false) {
  let r = parseRoute(); const table = isTable();
  if (table && r.full === 'soir') r = parseRoute('#bilans'); // le bilan du soir vit dans Bilans
  const def = r.def;
  document.querySelectorAll('[data-tab]').forEach(a => a.dataset.tab === def.tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  const title = titleOf(r);
  $('#viewTitle').textContent = title;
  const eb = $('#viewEyebrow'), ebt = def.eyebrow ? def.eyebrow(r.arg) : '';
  eb.hidden = !ebt; eb.textContent = ebt;
  document.documentElement.dataset.route = r.base;
  document.title = r.base === 'aujourdhui' ? 'Mon QG' : `${title} · Mon QG`;

  // Bouton « + » de l'en-tête, déclaré par l'écran
  const add = def.add ? def.add(r.arg) : null, nb = $('#newBtn');
  nb.hidden = !add;
  if (add) {
    nb.dataset.action = add.action || 'new'; nb.dataset.kind = add.kind || '';
    nb.setAttribute('aria-label', add.label); $('#newLabel').textContent = add.label;
    nb.dataset.preset = add.preset ? JSON.stringify(add.preset) : '';
  }

  const v = $('#view');
  const ae = document.activeElement;
  const keep = ae && v.contains(ae) && ae.id && ae.tagName === 'INPUT' ? { id: ae.id, val: ae.value, s: ae.selectionStart } : null;
  v.innerHTML = def.render(r.arg);
  if (!window.QG_BOOTED) { window.QG_BOOTED = true; try { sessionStorage.removeItem('qg-repaired'); } catch {} }
  if (keep) { const el = document.getElementById(keep.id); if (el) { el.value = keep.val; el.focus(); try { el.setSelectionRange(keep.s, keep.s); } catch {} } }
  v.classList.toggle('in', enter && !calm());
  document.documentElement.classList.toggle('has-hd', table && frame(r, v));
  $('#backBtn').hidden = !table || !backTo(r);
  def.mount?.(r.arg);
  if (table && r.base === HOME) mountTable();
  v.querySelector(table ? ':is(.k-tabs, .subnav) [aria-current]' : '.k-tabs [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });

  updateNotifs();
  const sd = $('#syncDot');
  sd.dataset.s = !S.supa ? 'local' : !S.session ? 'off' : S.status.state;
  sd.title = !S.supa ? 'Données sur cet appareil' : !S.session ? 'Non connecté' : S.status.state === 'synced' ? 'Synchronisé' : S.status.state === 'error' ? 'Erreur de synchro' : S.status.state === 'syncing' ? 'Synchronisation…' : 'Hors connexion';
}

/* ---------- événements ---------- */
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-action]');
  if (!el || el.closest('#modal form') && el.dataset.ui) return;
  const a = el.dataset.action, fn = actions[a];
  if (!fn) return;
  if (el.tagName === 'A' && !el.getAttribute('href')) e.preventDefault();
  let res;
  try { res = canUndo(a) ? await withUndo(() => fn(el, e)) : await fn(el, e); } catch (err) { console.error(err); toast('Action impossible : ' + (err.message || err)); }
  if (res !== false) render();
});
document.addEventListener('change', async e => {
  const k = e.target.dataset && e.target.dataset.change;
  if (k && actions[k]) { await actions[k](e.target, e); render(); }
});
document.addEventListener('submit', async e => {
  const f = e.target.closest('[data-quick]'); if (!f) return;
  e.preventDefault();
  const inp = f.querySelector('input'), text = inp.value.trim(); if (!text) return;
  inp.value = '';
  await quickForms[f.dataset.quick]?.(text, f);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (sheetOpen()) closeSheet(); else if (notifsOpen()) closeNotifs(); }
});
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeSheet(); });

const scrollTop = () => { const m = document.querySelector('main'); if (m) m.scrollTop = 0; window.scrollTo(0, 0); };

/* ---------- navigation ---------- */
let here = parseRoute().full;
const scrolls = {};
/* Toucher l'onglet où l'on est déjà : on remonte en haut (et on referme l'objet ouvert sur la table). */
let tabbed = false;
document.addEventListener('click', e => {
  const a = e.target.closest('.tabbar a'); tabbed = !!a;
  if (!a || !isTable() || a.getAttribute('href') !== '#' + parseRoute().full) return;
  e.preventDefault(); if (closeObject()) render();
  $('main').scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' });
}, true);
window.addEventListener('hashchange', () => {
  fire('leave'); closeNotifs();
  const r = parseRoute();
  if (!isTable() || r.full === here) { here = r.full; render(); scrollTop(); return; }
  const m = $('main');
  scrolls[here] = m.scrollTop;
  const way = moveTrail(r, here, tabbed), top = way === 'pop' ? scrolls[r.full] || 0 : 0;
  here = r.full;
  morph(way, () => { try { doRender(way !== 'same'); } catch (e) { console.error(e); render(); } m.scrollTop = top; window.scrollTo(0, 0); onScroll(); });
});
const onScroll = () => document.documentElement.classList.toggle('sc', $('main').scrollTop > 120);
$('main').addEventListener('scroll', onScroll, { passive: true });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { render(); fire('visible'); } });

/* ---------- horloge : rafraîchit l'affichage toutes les 30 s ---------- */
let lastDay = today();
setInterval(() => {
  const typing = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
  if (today() !== lastDay || (!typing && !sheetOpen())) { lastDay = today(); render(); }
}, 30000);

/* ---------- service worker ---------- */
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').catch(err => console.warn('SW', err));
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !sessionStorage.getItem('qg-reloaded')) { sessionStorage.setItem('qg-reloaded', '1'); location.reload(); } });
  navigator.serviceWorker.addEventListener('message', ev => { if (ev.data?.type === 'navigate' && ev.data.url) location.hash = new URL(ev.data.url, location.href).hash; });
}

window.addEventListener('qg-render', render);
window.addEventListener('qg-recovery', () => fire('recovery'));
S.subscribe(render);
fire('start');
S.init().then(() => { booted = true; render(); setTimeout(() => fire('ready'), 3000); });
render();
