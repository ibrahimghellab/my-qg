// Petites animations : chiffres qui défilent, dessins qui jouent. Tout s'arrête avec « Aucune » dans Réglages.
import { calm } from './util.js';
const gentle = () => calm() || document.documentElement.dataset.anim === 'soft';
export function play(e) { if (!e || calm()) return; e.classList.remove('go'); void e.offsetWidth; e.classList.add('go'); }
/** Fait défiler les grands chiffres d'un bloc, de 0 à leur valeur. */
export function counts(root) {
  if (!root || gentle()) return;
  root.querySelectorAll('.big-n, .ob b').forEach(el => {
    const txt = el.dataset.v || (el.dataset.v = el.textContent), m = txt.match(/^(J-)?(\d[\d\s\u202f\u00a0]*)(.*)$/);
    if (!m || txt.includes(':')) return;
    const to = parseInt(m[2].replace(/\D/g, ''), 10), from = m[1] ? to + 15 : 0, t0 = performance.now(), sp = /\s$/.test(m[2]) ? ' ' : '';
    if (!to) return;
    const f = t => { if (!el.isConnected) return; const p = Math.min(1, Math.max(0, (t - t0) / 650)), q = 1 - (1 - p) ** 3; el.textContent = p < 1 ? (m[1] || '') + Math.round(from + (to - from) * q).toLocaleString('fr-FR') + sp + m[3] : txt; if (p < 1) requestAnimationFrame(f); };
    requestAnimationFrame(f);
  });
}
/** Confettis, pour les vraies fins (tout est fait). */
export function party() {
  if (gentle()) return;
  const w = innerWidth, h = innerHeight;
  for (let i = 0; i < 30; i++) {
    const e = document.createElement('i'); e.className = 'cf'; e.style.background = ['#ffc400', '#00855f', '#ff4b2b', '#1d3fd1', '#ff9ec7', '#14141a'][i % 6]; e.style.left = w / 2 + 'px'; e.style.top = h * .5 + 'px'; document.body.append(e);
    const a = Math.random() * 6.28, r = 90 + Math.random() * 190;
    e.animate([{ transform: 'scale(0)' }, { transform: `translate(${Math.cos(a) * r}px,${Math.sin(a) * r - 110}px) rotate(${r * 2}deg)`, easing: 'cubic-bezier(.4,0,1,1)', offset: .45 }, { transform: `translate(${Math.cos(a) * r * 1.3}px,${h * .6}px) rotate(${r * 5}deg)` }], { duration: 1500 + Math.random() * 500, easing: 'cubic-bezier(.1,.8,.3,1)' }).onfinish = () => e.remove();
  }
}
