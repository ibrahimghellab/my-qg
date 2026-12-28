// Accueil : objets choisis et leur ordre.
import { ls } from '../../data/local.js';
import * as S from '../../data/store.js';
import { ALL, OBJ } from '../../ui/objects.js';

/** Objets posés sur la table, dans ton ordre (gardé sur cet appareil). */
export function order() {
  const cfg = ls.get('qg-table-objets', null);
  if (cfg) return cfg.filter(k => OBJ[k]);
  const l = ALL().filter(k => OBJ[k].start && OBJ[k].ok());
  if (OBJ.omra.ok() && !S.get('omra')?.done) l.splice(1, 0, 'omra');
  return l.length > 1 ? l : ['prochain', 'budget', 'kcal'];
}
export const setOrder = l => ls.set('qg-table-objets', l);
