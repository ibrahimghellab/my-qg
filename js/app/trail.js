// Le chemin suivi dans l'appli, pour le bouton retour et le sens des transitions.
import { register } from '../ui/actions.js';
import { HOME, parseRoute } from '../ui/router.js';

/* Retour : on se souvient du chemin suivi dans l'appli. Changer d'onglet dans un même écran ne compte pas. */
const trail = [];
const isRoot = r => ['aujourdhui', 'calendrier', 'taches', 'plus'].includes(r.full);
export function backTo(r) {
  if (isRoot(r)) return '';
  if (trail.length) return trail[trail.length - 1];
  const up = document.querySelector('#view .back')?.getAttribute('href');
  return up ? up.slice(1) : r.def.tab;
}
register({ 'go-back': () => { location.hash = '#' + (backTo(parseRoute()) || HOME); return false; } }, { noUndo: true });
/** Met le chemin à jour et dit comment on arrive : 'push', 'pop', 'tab' ou 'same'. here = l'écran quitté. */
export function moveTrail(r, here, tabbed) {
  const tabs = [...document.querySelectorAll('#view .subnav a, #view .k-tabs a')].map(x => x.getAttribute('href'));
  if (isRoot(r)) { const back = !tabbed && trail.includes(r.full); trail.length = 0; return back ? 'pop' : 'tab'; }
  if (trail[trail.length - 1] === r.full) { trail.pop(); return 'pop'; }
  if (tabs.includes('#' + r.full)) return 'same';
  const i = trail.indexOf(r.full);
  if (i >= 0) { trail.length = i; return 'pop'; }
  trail.push(here); return 'push';
}
