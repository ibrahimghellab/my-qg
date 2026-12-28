// En-têtes de la présentation « Table » : chaque module a sa couleur, son dessin et un seul grand chiffre.
import * as S from '../data/store.js';
import { ART, FAMILY, paint } from '../ui/art.js';
import { calm, esc } from '../ui/dom.js';
import { counts } from '../ui/motion.js';
import { OBJ, read } from '../ui/objects.js';
import { HOME } from '../ui/router.js';
import { homePaint } from '../features/home/table.js';

/* Dessin de chaque écran (celui du module par défaut). */
const DRAW = { budget: 'budget', abonnements: 'budget', sante: 'kcal', salle: 'salle', etudes: 'exam', offres: 'offres', wird: 'wird', omra: 'omra', questions: 'questions', papiers: 'papiers', listes: 'listes', bilans: 'bilans' };
/* Écrans dont le chiffre vient d'un objet de la table. */
const FROM = { wird: 'wird', salle: 'salle', etudes: 'exam', offres: 'offres', listes: 'listes' };
const big = (n, s, art) => `<div class="hd-in"><div><b class="big-n${n.length > 6 ? ' long' : ''}">${esc(n)}</b><p>${esc(s)}</p></div>${art}</div>`;

function hero(r, v) {
  const full = r.full, k = FROM[full];
  if (full === 'sante') { // le jour affiché peut être un autre jour qu'aujourd'hui : on reprend le calcul de l'écran
    const n = v.querySelector('.kh-v')?.textContent, l = v.querySelector('.kh-l')?.textContent; if (!n) return '';
    const mini = v.querySelector('.kh-ring circle:nth-of-type(2)')?.getAttribute('stroke-dasharray')?.split(' ').map(parseFloat);
    v.querySelector('.kcal-hero2')?.classList.add('no-ring');
    return big(n, l, ART.kcal(mini ? 100 - mini[0] / mini[1] * 100 : 99));
  }
  if (k && OBJ[k].ok()) { const x = read(k); return big(x.n, x.s, x.art); }
  if (full === 'questions') { const n = S.all('qa').length; return n ? big(String(n), n > 1 ? 'réponses gardées, avec leur source' : 'réponse gardée, avec sa source', ART.questions()) : ''; }
  return '';
}

/** Habille l'écran après son affichage. Renvoie true si l'écran a un grand en-tête. */
export function frame(r, v) {
  const bar = document.querySelector('.topbar'), num = document.getElementById('tbNum');
  const root = r.full === HOME || ['calendrier', 'taches', 'plus', 'tour'].includes(r.full), col = FAMILY[r.base];
  const home = r.full === HOME && !!v.querySelector('#tab');
  const color = home ? homePaint() : !root && col ? paint(col) : '';
  bar.style.cssText = color; bar.classList.toggle('col', !!color); num.textContent = '';
  if (home || !color) return home;
  // Un écran qui a déjà son grand chiffre : on le met en tête, dans la couleur du module.
  const kh = [...v.children].slice(0, 4).find(e => e.classList.contains('k-hero'));
  if (kh) {
    kh.classList.add('hd'); kh.style.cssText = color; const art = kh.querySelector('.e-hero-main .k-ring, .e-hero-main svg') ? null : r.base === 'etudes' ? ART.crayon : ART[DRAW[r.base] || r.base];
    if (art) kh.insertAdjacentHTML('afterbegin', art()); else kh.classList.add('plain');
    v.prepend(kh);
    num.textContent = kh.querySelector('.k-num')?.textContent || ''; return true;
  }
  const h = hero(r, v); if (!h) return false;
  v.insertAdjacentHTML('afterbegin', `<section class="hd" style="${color}">${h}</section>`);
  num.textContent = v.querySelector('.hd .big-n').textContent;
  if (v.classList.contains('in')) counts(v.firstElementChild);
  return true;
}

/* ---------- passage d'un écran à l'autre ---------- */
let last = null;
document.addEventListener('click', e => { last = e.target.closest('a, button'); }, true);
const shown = e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.bottom > 60 && b.top < innerHeight - 60 && !e.closest('.beh, [inert]'); };
/** way : 'push' (on entre), 'pop' (on revient), 'tab' ou 'same'. Le dessin touché devient celui de l'en-tête. */
export function morph(way, draw) {
  const de = document.documentElement;
  if (!document.startViewTransition || calm() || way === 'same' || document.hidden) return draw();
  const pop = way === 'pop', find = s => [...document.querySelectorAll(s)].find(shown);
  let a = pop ? find('.hd .o') : way === 'push' && last?.isConnected ? last.querySelector('.o') || last.closest('.kc')?.querySelector('.o') || (last.closest('.dt') && document.querySelector('.op1 .ob[style*="z-index: 3"] .o')) : null, b;
  if (a && !shown(a)) a = null;
  const k = a?.dataset.o; if (a) a.style.viewTransitionName = 'obj';
  de.dataset.way = way;
  try {
    const t = document.startViewTransition(() => {
      if (a) a.style.viewTransitionName = '';
      draw();
      b = k && find(pop ? `#view .o[data-o="${k}"]` : `.hd .o[data-o="${k}"]`);
      if (b) b.style.viewTransitionName = 'obj';
    });
    t.finished.finally(() => { if (b) b.style.viewTransitionName = ''; delete de.dataset.way; });
    t.ready.catch(() => {});
  } catch { draw(); }
}
