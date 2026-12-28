// Gestes du doigt : tourner les pages (data-swipe) et découvrir les boutons d'une ligne (data-swrow).

/* Glisser pour tourner les pages (calendrier, emploi du temps) :
   gauche/droite partout dans la zone, haut/bas sur la grille (remonter = avant, descendre = après). */
let swipe = null, swipeAnim = null;
/** Après l'affichage : la page tournée arrive du bon côté. */
export function playSwipe() { if (!swipeAnim) return; document.querySelector('#view [data-swipe]')?.classList.add(swipeAnim); swipeAnim = null; }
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
