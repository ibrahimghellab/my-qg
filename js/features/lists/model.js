// Listes : sous-catégories et listes de la Omra.
import * as S from '../../data/store.js';

/* ---------- listes ---------- */
// Les listes du voyage s'affichent dans le module Omra.
export const omraLists = () => S.all('list').filter(l => /\bomra\b/i.test(l.title || '')).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
export const plain = () => { const o = omraLists(); return S.all('list').filter(l => !o.includes(l)); };
/* Sous-catégories : un élément peut porter un groupe (g). Les groupes existent
   aussi vides, dans l.groups, pour garder l'ordre choisi. */
export const groupsOf = l => { const g = [...(l.groups || [])]; for (const x of l.entries || []) if (x.g && !g.includes(x.g)) g.push(x.g); return g; };
