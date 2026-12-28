// Thème (Table, Papier, Brume, Nuit calme ou Classique), apparence (auto, clair, sombre) et animations.
import { ls } from '../data/local.js';

export const applyTheme = () => {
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
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
