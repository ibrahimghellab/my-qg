// Point d'entrée : routes, rendu, délégation d'événements.
import * as S from './store.js';
import { $, esc, icon, today, toast, ls, fmtShort, isTable, calm } from './util.js';
import { withUndo } from './undo.js';
import { frame, morph } from './frame.js';
import { actions } from './actions.js';
import { closeSheet, sheetOpen } from './ui.js';
import { activeAlerts, dismiss, updateAppBadge } from './alerts.js';
import { parseRoute, titleOf, HOME } from './router.js';
import { taskCat } from './views/tasks.js';
import { checkTimer, resetReview } from './views/study.js';
import { openPasswordForm, authDo } from './views/settings.js';
import { autoRefresh } from './views/calendars.js';
import { syncCourses } from './courses-sync.js';
// Chaque écran s'enregistre dans le routeur à l'import (route() / module()). L'ordre n'a pas d'importance.
import './views/today.js';
import { mountTable, closeObject } from './views/table.js';
import './views/bilans.js';
import './views/tasks.js';
import './views/plan.js';
import './views/daily.js';
import './views/wird.js';
import './views/calendar.js';
import './views/calendars.js';
import './views/offers.js';
import './views/health.js';
import './views/gym.js';
import './views/study.js';
import './views/evals.js';
import './views/focus.js';
import './views/school.js';
import { sync as syncMoodle } from './moodle.js';
import './views/questions.js';
import './views/budget.js';
import './views/subs.js';
import './views/papers.js';
import { groupsOf } from './views/lists.js';
import './views/omra.js';
import './views/settings.js';
import './views/modules.js';
import { pushState, syncPush } from './push.js';
import { smartAdd, localParse } from './quickadd.js';
import { saidTwins } from './finance.js';
import { initLock } from './lock.js';
initLock();
import './views/common.js';

/* ---------- thème ---------- */
/* Thème (Papier, Brume, Nuit calme ou Classique) + apparence (auto, clair, sombre). */
window.applyTheme = () => {
  const root = document.documentElement, t = ls.get('qg-theme', 'auto'), sk = ls.get('qg-skin', 'table');
  if (t === 'auto') root.removeAttribute('data-theme'); else root.dataset.theme = t;
  if (sk === 'classique') root.removeAttribute('data-skin'); else root.dataset.skin = sk;
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.mode = dark ? 'dark' : 'light';
  root.classList.toggle('calme', ls.get('qg-anim', 'full') === 'off');
  root.dataset.anim = ls.get('qg-anim', 'full');
  const bg = getComputedStyle(root).getPropertyValue('--bg').trim();
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', bg || (dark ? '#0E1120' : '#F1F3F7'));
};
window.applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', window.applyTheme);

/* ---------- rendu ---------- */
let rendering = false, pending = false, booted = false, entered = false;
function render() {
  if (rendering) { pending = true; return; }
  rendering = true;
  requestAnimationFrame(() => {
    try { doRender(booted && !entered); if (booted) entered = true; if (swipeAnim) { const z = $('#view [data-swipe]'); z?.classList.add(swipeAnim); swipeAnim = null; } } catch (e) { console.error(e); $('#view').innerHTML = `<div class="welcome"><h3>Oups, un problème d’affichage</h3><p>${esc(e.message)}</p><div class="acts"><a class="btn" href="#aujourdhui">Revenir à l'accueil</a></div></div>`; }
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

  const n = updateAppBadge();
  const b = $('#badge'); b.hidden = !n; b.textContent = n;
  $('#bellBtn').setAttribute('aria-label', n ? `Notifications (${n} à traiter)` : 'Notifications');
  if (!$('#notif').hidden) renderNotifs();
  const sd = $('#syncDot');
  sd.dataset.s = !S.supa ? 'local' : !S.session ? 'off' : S.status.state;
  sd.title = !S.supa ? 'Données sur cet appareil' : !S.session ? 'Non connecté' : S.status.state === 'synced' ? 'Synchronisé' : S.status.state === 'error' ? 'Erreur de synchro' : S.status.state === 'syncing' ? 'Synchronisation…' : 'Hors connexion';
}

/* ---------- notifications dans l'appli ---------- */
function renderNotifs() {
  const al = activeAlerts();
  const ps = pushState();
  let h = al.length ? `<div><button class="link" data-action="dismiss-all">Tout masquer pour aujourd'hui</button></div>` + al.map(a => `<div class="alert ${a.lvl}"><span class="lvl"></span><div class="alert-main"><b>${esc(a.title)}</b><span>${esc(a.sub)}</span>
      <div class="alert-acts">${a.act ? `<button class="btn sm" data-action="${a.act}" data-id="${esc(a.id)}">C'est fait</button>` : ''}${a.href ? `<a class="btn sm" href="${a.href}" data-action="close-notifs">Voir</a>` : ''}<button class="btn sm ghost" data-action="dismiss" data-key="${esc(a.key)}">Masquer</button></div></div></div>`).join('')
    : `<p class="empty">Rien à signaler. Les tâches en retard, les rappels arrivés à l'heure, les cours qui commencent et les échéances proches apparaissent ici.</p>`;
  h += `<div class="push-box"><b>Notifications sur le téléphone</b><span>${esc(ps.label)}</span><a class="btn sm ghost" href="#reglages" data-action="close-notifs">Réglages</a></div>`;
  $('#notifBody').innerHTML = h;
}
function openNotifs() { renderNotifs(); $('#notif').hidden = false; $('#scrim').hidden = false; }
function closeNotifs() { $('#notif').hidden = true; $('#scrim').hidden = true; }

/* ---------- événements ---------- */
// Actions qui parlent à un service extérieur ou qui ne changent pas tes données : pas de bouton « Annuler ».
const NO_UNDO = /^(auth|sync|push|lock|skin|theme|anim|export|import|moodle|ecole|myefrei|offers|apple|cal-|calsub|go-back|quick-add|copy|h-photo|h-scan)/;
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-action]');
  if (!el || el.closest('#modal form') && el.dataset.ui) return;
  const a = el.dataset.action;
  if (a === 'open-notifs') return openNotifs();
  if (a === 'close-notifs') { closeNotifs(); return; }
  if (a === 'dismiss') { dismiss([el.dataset.key]); render(); return; }
  if (a === 'dismiss-all') { dismiss(activeAlerts().map(x => x.key)); render(); return; }
  const fn = actions[a];
  if (!fn) return;
  if (el.tagName === 'A' && !el.getAttribute('href')) e.preventDefault();
  let res;
  try { res = NO_UNDO.test(a) ? await fn(el, e) : await withUndo(() => fn(el, e)); } catch (err) { console.error(err); toast('Action impossible : ' + (err.message || err)); }
  if (res !== false) render();
});
/* Glisser pour tourner les pages (calendrier, emploi du temps) :
   gauche/droite partout dans la zone, haut/bas sur la grille (remonter = avant, descendre = après). */
let swipe = null, swipeAnim = null;
document.addEventListener('touchstart', e => {
  const z = e.target.closest('[data-swipe]');
  if (!z || e.touches.length > 1 || e.target.closest('input, textarea, select')) { swipe = null; return; }
  const t = e.touches[0]; swipe = { x: t.clientX, y: t.clientY, at: Date.now(), v: !!e.target.closest('[data-swipe-v]'), z };
}, { passive: true });
document.addEventListener('touchend', e => {
  const s = swipe; swipe = null;
  if (!s || Date.now() - s.at > 900) return;
  const t = e.changedTouches[0], dx = t.clientX - s.x, dy = t.clientY - s.y;
  let d = 0, axis = 'x';
  if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) d = dx < 0 ? 1 : -1;
  else if (s.v && Math.abs(dy) > 40 && Math.abs(dy) > 1.5 * Math.abs(dx)) { d = dy < 0 ? 1 : -1; axis = 'y'; }
  if (!d) return;
  const btn = s.z.querySelector(`[data-action="${s.z.dataset.swipe}"][data-d="${d}"]`);
  if (!btn) return;
  swipeAnim = `swipe-${axis}${d > 0 ? 'n' : 'p'}`;
  navigator.vibrate?.(8);
  btn.click();
}, { passive: true });

document.addEventListener('change', async e => {
  const k = e.target.dataset && e.target.dataset.change;
  if (k && actions[k]) { await actions[k](e.target, e); render(); }
});
document.addEventListener('submit', async e => {
  if (e.target.id === 'authForm') { e.preventDefault(); await authDo('in'); render(); return; }
  const f = e.target.closest('[data-quick]');
  if (!f) return;
  e.preventDefault();
  const inp = f.querySelector('input');
  const title = inp.value.trim();
  if (!title) return;
  inp.value = '';
  const q = f.dataset.quick;
  if (q === 'weight') { await actions['quick-weight'](title); return; }
  if (q === 'today') { if (f.closest('#modal')) closeSheet(); await smartAdd(title); return; }
  if (q === 'task') {
    const L = localParse(title), cat = taskCat();
    await S.save({ kind: 'task', title: L.title, due: L.date || today(), time: L.time || null, priority: 'normale', category: cat !== 'all' ? cat : null, done: false });
    f.querySelector('.qp')?.replaceChildren();
    toast(`Ajoutée pour ${quickWhen(L) || "aujourd'hui"}`); return;
  }
  if (q === 'list') {
    const l = S.get(f.dataset.id);
    if (l) {
      // « Maman · abaya » ou « Maman : abaya » range l'élément dans la sous-catégorie si elle existe.
      let g = f.dataset.g || '', t = title;
      const m = !g && title.match(/^(.+?)\s*[·:]\s*(.+)$/);
      if (m && groupsOf(l).some(x => x.toLowerCase() === m[1].trim().toLowerCase())) { g = groupsOf(l).find(x => x.toLowerCase() === m[1].trim().toLowerCase()); t = m[2].trim(); }
      await S.save({ ...l, entries: [...(l.entries || []), g ? { t, d: false, g } : { t, d: false }] });
    }
  } else {
    const cat = taskCat();
    await S.save({ kind: 'task', title, due: q === 'today' ? today() : null, priority: 'normale', category: q === 'tasks' && cat !== 'all' ? cat : null, done: false });
    toast('Tâche ajoutée');
  }
});
/* Ajout rapide de tâche : on montre en direct la date et l'heure comprises. */
const quickWhen = L => [L.date && L.date !== today() ? fmtShort(L.date) : L.time ? "aujourd'hui" : '', L.time || ''].filter(Boolean).join(' · ');
document.addEventListener('input', e => {
  const f = e.target.closest?.('[data-quick="task"]'); if (!f) return;
  const qp = f.querySelector('.qp'); if (!qp) return;
  const w = e.target.value.trim() ? quickWhen(localParse(e.target.value)) : '';
  qp.textContent = w; qp.hidden = !w;
});

/* Glisser une tâche vers la gauche : « Demain » ou « Fait ». */
let sw = null;
const closeSw = except => document.querySelectorAll('[data-swrow].sw-open').forEach(r => r !== except && r.classList.remove('sw-open'));
document.addEventListener('touchstart', e => {
  const r = e.target.closest('[data-swrow]');
  if (!r || e.target.closest('.sw-acts')) { if (!e.target.closest('.sw-acts')) closeSw(); sw = null; return; }
  const t = e.touches[0]; sw = { r, x: t.clientX, y: t.clientY, dx: 0, on: false, base: r.classList.contains('sw-open') ? -164 : 0 };
}, { passive: true });
document.addEventListener('touchmove', e => {
  if (!sw) return;
  const t = e.touches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y;
  if (!sw.on) { if (Math.abs(dx) < 10 || Math.abs(dx) < 1.5 * Math.abs(dy)) { if (Math.abs(dy) > 10) sw = null; return; } sw.on = true; closeSw(sw.r); sw.r.classList.add('sw-drag'); }
  sw.dx = dx; sw.r.style.setProperty('--sx', Math.max(-200, Math.min(0, sw.base + dx)) + 'px');
}, { passive: true });
document.addEventListener('touchend', () => {
  const s = sw; sw = null; if (!s || !s.on) return;
  s.r.classList.remove('sw-drag'); s.r.style.removeProperty('--sx');
  const x = s.base + s.dx;
  s.r.classList.toggle('sw-open', x < -70);
  if (x < -70) navigator.vibrate?.(8);
  const stop = ev => { ev.stopPropagation(); ev.preventDefault(); };
  document.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => document.removeEventListener('click', stop, { capture: true }), 350);
}, { passive: true });

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (sheetOpen()) closeSheet(); else if (!$('#notif').hidden) closeNotifs(); }
});
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeSheet(); });

const scrollTop = () => { const m = document.querySelector('main'); if (m) m.scrollTop = 0; window.scrollTo(0, 0); };
/* Retour : on se souvient du chemin suivi dans l'appli. Changer d'onglet dans un même écran ne compte pas. */
const trail = [], scrolls = {};
let here = parseRoute().full;
const isRoot = r => ['aujourdhui', 'calendrier', 'taches', 'plus'].includes(r.full);
function backTo(r) {
  if (isRoot(r)) return '';
  if (trail.length) return trail[trail.length - 1];
  const up = document.querySelector('#view .back')?.getAttribute('href');
  return up ? up.slice(1) : r.def.tab;
}
actions['go-back'] = () => { const t = backTo(parseRoute()); location.hash = '#' + (t || HOME); return false; };
function moveTrail(r) {
  const tabs = [...document.querySelectorAll('#view .subnav a, #view .k-tabs a')].map(x => x.getAttribute('href'));
  if (isRoot(r)) { const back = !tabbed && trail.includes(r.full); trail.length = 0; return back ? 'pop' : 'tab'; }
  if (trail[trail.length - 1] === r.full) { trail.pop(); return 'pop'; }
  if (tabs.includes('#' + r.full)) return 'same';
  const i = trail.indexOf(r.full);
  if (i >= 0) { trail.length = i; return 'pop'; }
  trail.push(here); return 'push';
}
/* Toucher l'onglet où l'on est déjà : on remonte en haut (et on referme l'objet ouvert sur la table). */
let tabbed = false;
document.addEventListener('click', e => {
  const a = e.target.closest('.tabbar a'); tabbed = !!a;
  if (!a || !isTable() || a.getAttribute('href') !== '#' + parseRoute().full) return;
  e.preventDefault(); if (closeObject()) render();
  $('main').scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' });
}, true);
window.addEventListener('hashchange', () => {
  resetReview(); closeNotifs();
  const r = parseRoute();
  if (!isTable() || r.full === here) { here = r.full; render(); scrollTop(); return; }
  const m = $('main');
  scrolls[here] = m.scrollTop;
  const way = moveTrail(r), top = way === 'pop' ? scrolls[r.full] || 0 : 0;
  here = r.full;
  morph(way, () => { try { doRender(way !== 'same'); } catch (e) { console.error(e); render(); } m.scrollTop = top; window.scrollTo(0, 0); onScroll(); });
});
const onScroll = () => document.documentElement.classList.toggle('sc', $('main').scrollTop > 120);
$('main').addEventListener('scroll', onScroll, { passive: true });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { checkTimer(); render(); autoRefresh(); syncMoodle().catch(() => {}); } });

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
window.addEventListener('qg-recovery', () => { location.hash = 'reglages'; setTimeout(() => openPasswordForm(true), 200); });
S.subscribe(render);
// Dépense dictée puis reçue aussi de la banque : on garde la ligne de la banque, avec ta catégorie et tes mots.
S.subscribe(() => {
  if (S.status.state !== 'synced') return;
  const pairs = saidTwins(S.all('expense'));
  if (pairs.length) S.saveMany(pairs.flatMap(([s, b]) => [{ ...s, deleted: true }, { ...b, said: s.title, ...((b.category || 'Autre') === 'Autre' && s.category !== 'Autre' ? { category: s.category } : {}) }]));
});
checkTimer();
S.init().then(() => { booted = true; render(); setTimeout(() => { syncCourses(); autoRefresh(); syncPush(); syncMoodle().catch(() => {}); }, 3000); });
render();
