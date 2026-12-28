// Omra : étapes et avancement.
import * as S from '../../data/store.js';

export const st = () => ({ step: 0, tawaf: 0, sai: 0, done: false, ...(S.get('omra') || {}) });
export const put = patch => S.save({ ...(S.get('omra') || {}), id: 'omra', kind: 'omra', ...patch });
const AFTER = /7 tours|zamzam|sortant de la mosquée/i; // douas du tawaf qui viennent après les tours

export const STEPS = [
  { id: 'ihram', t: 'Ihram', s: 'Avant et au miqat', grp: /ihram/i,
    todo: ['Lave-toi et mets ton ihram. Pas de parfum sur les vêtements d’ihram.', 'Au miqat, formule ton intention, puis répète la talbiya jusqu’au début du tawaf.', 'En état d’ihram : pas de parfum, pas de cheveux ni d’ongles coupés, pas de rapports ni de chasse. Hommes : tête découverte et pas de vêtements cousus.'] },
  { id: 'tawaf', t: 'Tawaf', s: '7 tours de la Kaaba', count: 'tawaf', grp: /tawaf/i, not: AFTER,
    todo: ['Aie tes ablutions. La Kaaba reste à ta gauche.', 'Commence et finis chaque tour à la Pierre Noire. De loin, fais un signe de la main en disant « Allahou Akbar ».', 'Hommes : épaule droite découverte, et pas rapide sur les 3 premiers tours si la foule le permet.', 'Il n’y a pas de doua fixée par tour : dis ce que tu veux.'] },
  { id: 'priere', t: 'Prière et Zamzam', s: '2 rakaat', grp: /tawaf/i, only: AFTER,
    todo: ['Recouvre ton épaule droite.', 'Prie 2 rakaat derrière la station d’Ibrahim si c’est possible, sinon n’importe où dans la mosquée.', 'Bois de l’eau de Zamzam, puis va vers Safa.'] },
  { id: 'sai', t: 'Sa’y', s: '7 trajets entre Safa et Marwa', count: 'sai', grp: /sa.y/i,
    todo: ['Commence à Safa. Safa vers Marwa compte pour 1, Marwa vers Safa compte pour 2. Tu finis à Marwa.', 'Sur Safa et sur Marwa, tourne-toi vers la Kaaba et fais tes douas.', 'Hommes : pas rapide entre les repères verts.'] },
  { id: 'cheveux', t: 'Cheveux', s: 'Fin de l’ihram',
    todo: ['Hommes : rase-toi la tête, ou raccourcis tous les cheveux. Femmes : coupe la longueur d’un bout de doigt.', 'Ta Omra est finie, l’ihram aussi.'] },
];
export const cur = () => Math.min(st().step, STEPS.length - 1);

/* ---------- compteur ---------- */
export const COUNT = { tawaf: { one: 'Tour', end: 'Tour terminé', all: '7 tours faits' }, sai: { one: 'Trajet', end: 'Trajet terminé', all: '7 trajets faits' } };
export const countText = k => { const n = st()[k], c = COUNT[k]; return n >= 7 ? c.all : `${c.one} ${n + 1} sur 7`; };
/** Pour l'accueil : la Omra en cours, sinon null. */
export const omraNow = () => { const x = st(), s = STEPS[cur()]; return !x.done && (x.step > 0 || x.tawaf > 0) ? { title: `Omra : ${s.t}`, sub: s.count ? countText(s.count) : s.s, href: `#omra/etape/${s.id}` } : null; };
