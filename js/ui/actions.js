// Registre des actions déclenchées par data-action="…" ou data-change="…" dans les écrans.
export const actions = {};
const silent = new Set();
/** noUndo : true (tout le bloc) ou une liste d'actions qui ne proposent pas « Annuler »,
 *  parce qu'elles parlent à un service extérieur ou ne changent pas tes données. */
export const register = (obj, { noUndo = false } = {}) => {
  (Array.isArray(noUndo) ? noUndo : noUndo ? Object.keys(obj) : []).forEach(k => silent.add(k));
  return Object.assign(actions, obj);
};
export const canUndo = k => !silent.has(k);
