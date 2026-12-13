// Point d'entrée : routes, rendu, délégation d'événements.
import * as S from './store.js';
import { $, esc, icon, today, toast, ls, fmtLong } from './util.js';
import { actions } from './actions.js';
import { closeSheet, sheetOpen } from './ui.js';
import { activeAlerts, dismiss, updateAppBadge } from './alerts.js';
import { renderToday } from './views/today.js';
import { renderTasks, taskCat } from './views/tasks.js';
import { renderStudy, renderCourse, renderReview, mountFocus, checkTimer, resetReview } from './views/study.js';
import { renderDaily } from './views/daily.js';
import { renderCalendar, calSelected } from './views/calendar.js';
import { openPasswordForm } from './views/more.js';
import { renderCalendars, autoRefresh } from './views/calendars.js';
import { renderOffers, mountOffersMap } from './views/offers.js';
import { syncCourses } from './courses-sync.js';
import { renderWird } from './views/wird.js';
import { renderHealth } from './views/health.js';
import { renderGym } from './views/gym.js';
import { renderQuestions } from './views/questions.js';
import { renderMoreRoute, authDo } from './views/more.js';
import { pushState, syncPush } from './push.js';
import { smartAdd } from './quickadd.js';
import { initLock } from './lock.js';
initLock();
import './views/common.js';

/* ---------- thème ---------- */
/* Thème (Papier, Brume, Nuit calme ou Classique) + apparence (auto, clair, sombre). */
window.applyTheme = () => {
  const root = document.documentElement, t = ls.get('qg-theme', 'auto'), sk = ls.get('qg-skin', 'papier');
  if (t === 'auto') root.removeAttribute('data-theme'); else root.dataset.theme = t;
  if (sk === 'classique') root.removeAttribute('data-skin'); else root.dataset.skin = sk;
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.mode = dark ? 'dark' : 'light';
  const bg = getComputedStyle(root).getPropertyValue('--bg').trim();
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', bg || (dark ? '#0E1120' : '#F1F3F7'));
};
window.applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', window.applyTheme);

/* ---------- routes ---------- */
const TITLES = { aujourdhui: "Aujourd'hui", calendrier: 'Agenda', calendriers: 'Mes calendriers', offres: 'Complétude', wird: 'Wird', taches: 'Tâches', etudes: 'Études', cours: 'Cours', reviser: 'Révision', quotidien: 'Tâches', plus: 'Modules', papiers: 'Papiers', abonnements: 'Abonnements', budget: 'Budget', listes: 'Listes', liste: 'Liste', reglages: 'Réglages', sante: 'Santé', salle: 'Salle', questions: 'Questions religieuses' };
const TAB_OF = { aujourdhui: 'aujourdhui', calendrier: 'calendrier', calendriers: 'calendrier', taches: 'taches', quotidien: 'taches', wird: 'taches' };
const NEW_OF = {
  'aujourdhui': ['task', 'Ajouter'], 'taches': ['task', 'Nouvelle tâche'], 'calendrier': ['event', 'Nouveau rendez-vous'],
  'etudes': ['course', 'Nouveau cours'], 'etudes/notes': ['grade', 'Nouvelle note'], 'etudes/examens': ['exam', 'Nouvel examen'], 'etudes/fiches': ['card', 'Nouvelle fiche'],
  'quotidien': ['habit', 'Nouvelle habitude'], 'quotidien/objectifs': ['goal', 'Nouvel objectif'], 'quotidien/routines': ['routine', 'Nouvelle routine'], 'quotidien/rappels': ['reminder', 'Nouveau rappel'],
  'papiers': ['deadline', 'Nouvelle échéance'], 'abonnements': ['subscription', 'Nouvel abonnement'], 'budget': ['expense', 'Nouvelle opération'], 'listes': ['list', 'Nouvelle liste'],
};

function parseRoute() {
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  const [base, arg] = h.split('/');
  return { base: TITLES[base] ? base : 'aujourdhui', arg: arg || '', full: TITLES[base] ? h : 'aujourdhui' };
}

let rendering = false, pending = false;
function render() {
  if (rendering) { pending = true; return; }
  rendering = true;
  requestAnimationFrame(() => {
    try { doRender(); if (swipeAnim) { const z = $('#view [data-swipe]'); z?.classList.add(swipeAnim); swipeAnim = null; } } catch (e) { console.error(e); $('#view').innerHTML = `<div class="welcome"><h3>Oups, un problème d’affichage</h3><p>${esc(e.message)}</p><div class="acts"><a class="btn" href="#aujourdhui">Revenir à l'accueil</a></div></div>`; }
    rendering = false;
    if (pending) { pending = false; render(); }
  });
}

function doRender() {
  const r = parseRoute();
  const tab = TAB_OF[r.base] || 'plus';
  document.querySelectorAll('[data-tab]').forEach(a => a.dataset.tab === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  let title = TITLES[r.base];
  if (r.base === 'cours') title = S.get(r.arg)?.title || 'Cours';
  if (r.base === 'liste') title = 'Listes';
  $('#viewTitle').textContent = title;
  const eb = $('#viewEyebrow'), ebt = r.base === 'aujourdhui' ? fmtLong(today()) : '';
  eb.hidden = !ebt; eb.textContent = ebt;
  document.documentElement.dataset.route = r.base;
  document.title = title === "Aujourd'hui" ? 'Mon QG' : `${title} · Mon QG`;

  const nk = r.base === 'cours' ? ['task', 'Nouveau devoir'] : NEW_OF[r.full] || NEW_OF[r.base + (r.arg ? '/' + r.arg : '')] || null;
  const nb = $('#newBtn');
  nb.hidden = !nk;
  nb.dataset.action = r.base === 'aujourdhui' ? 'quick-add' : 'new';
  if (nk) { nb.dataset.kind = nk[0]; nb.setAttribute('aria-label', nk[1]); $('#newLabel').textContent = nk[1]; nb.dataset.preset = r.base === 'cours' ? JSON.stringify({ courseId: r.arg, category: 'Études' }) : r.base === 'aujourdhui' ? JSON.stringify({ due: today() }) : r.base === 'calendrier' ? JSON.stringify({ date: calSelected() }) : ''; }

  const v = $('#view');
  const ae = document.activeElement;
  const keep = ae && v.contains(ae) && ae.id && ae.tagName === 'INPUT' ? { id: ae.id, val: ae.value, s: ae.selectionStart } : null;
  let html;
  switch (r.base) {
    case 'taches': html = renderTasks(r.arg); break;
    case 'calendrier': html = renderCalendar(); break;
    case 'calendriers': html = renderCalendars(); break;
    case 'offres': html = renderOffers(r.arg); break;
    case 'wird': html = renderWird(); break;
    case 'sante': html = renderHealth(r.arg); break;
    case 'salle': html = renderGym(r.arg); break;
    case 'questions': html = renderQuestions(); break;
    case 'etudes': html = renderStudy(r.arg); break;
    case 'cours': html = renderCourse(r.arg); break;
    case 'reviser': html = renderReview(r.arg || 'all'); break;
    case 'quotidien': html = renderDaily(r.arg); break;
    case 'aujourdhui': html = renderToday(); break;
    default: html = renderMoreRoute(r.base, r.arg);
  }
  v.innerHTML = html;
  if (!window.QG_BOOTED) { window.QG_BOOTED = true; try { sessionStorage.removeItem('qg-repaired'); } catch {} }
  if (keep) { const el = document.getElementById(keep.id); if (el) { el.value = keep.val; el.focus(); try { el.setSelectionRange(keep.s, keep.s); } catch {} } }
  if (r.full === 'etudes/focus') mountFocus();
  if (r.base === 'offres') mountOffersMap();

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
  try { await fn(el, e); } catch (err) { console.error(err); toast('Action impossible : ' + (err.message || err)); }
  render();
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
  if (q === 'list') {
    const l = S.get(f.dataset.id);
    if (l) await S.save({ ...l, entries: [...(l.entries || []), { t: title, d: false }] });
  } else {
    const cat = taskCat();
    await S.save({ kind: 'task', title, due: q === 'today' ? today() : null, priority: 'normale', category: q === 'tasks' && cat !== 'all' ? cat : null, done: false });
    toast('Tâche ajoutée');
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (sheetOpen()) closeSheet(); else if (!$('#notif').hidden) closeNotifs(); }
});
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeSheet(); });

const scrollTop = () => { const m = document.querySelector('main'); if (m) m.scrollTop = 0; window.scrollTo(0, 0); };
window.addEventListener('hashchange', () => { resetReview(); closeNotifs(); render(); scrollTop(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { checkTimer(); render(); autoRefresh(); } });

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

window.addEventListener('qg-recovery', () => { location.hash = 'reglages'; setTimeout(() => openPasswordForm(true), 200); });
S.subscribe(render);
checkTimer();
S.init().then(() => { render(); setTimeout(() => { syncCourses(); autoRefresh(); syncPush(); }, 3000); });
render();
