// Accès à la page : raccourcis, icônes, messages en bas de l'écran, vibration.
export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const icon = (id, s = 20) => `<svg width="${s}" height="${s}" aria-hidden="true"><use href="#i-${id}"/></svg>`;

/** Présentation « Table » active ? (sinon : anciens styles, avec l'ancien accueil) */
export const isTable = () => document.documentElement.dataset.skin === 'table';
/** Animations coupées (réglage de l'appli ou du téléphone). */
export const calm = () => document.documentElement.classList.contains('calme') || matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Message en bas de l'écran. undo : fonction du bouton « Annuler » (facultatif). */
export const undoNow = { fn: null, has: () => false };
export function toast(msg, undo = undoNow.fn && undoNow.has() ? undoNow.fn : null) {
  const box = $('#toasts');
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  if (undo) {
    undoNow.fn = null;
    box.querySelectorAll('.toast.has-undo').forEach(x => x.remove());
    t.classList.add('has-undo');
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = 'Annuler';
    b.onclick = () => { t.remove(); undo(); };
    t.appendChild(b);
  }
  box.appendChild(t);
  setTimeout(() => t.remove(), undo ? 6000 : 3800);
  while (box.children.length > 3) box.firstChild.remove();
}

export function haptic() { try { navigator.vibrate && navigator.vibrate(8); } catch {} }
