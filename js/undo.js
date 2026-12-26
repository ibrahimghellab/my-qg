// « Annuler » : enveloppe une action et propose de revenir en arrière dans le message qui la confirme.
import * as S from './store.js';
import { undoNow } from './util.js';

export async function withUndo(fn) {
  const j = S.track();
  const back = () => S.undo(j);
  undoNow.fn = back; undoNow.has = () => j.size > 0 && !j.mixed;
  try { return await fn(); } finally { S.untrack(j); if (undoNow.fn === back) undoNow.fn = null; }
}
