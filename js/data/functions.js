// Appel d'une fonction Supabase réservée au propriétaire, avec un message d'erreur lisible.
import * as S from './store.js';

/** callFn('assistant', { action: 'ask', … }) → la réponse. Lève une erreur en français si ça ne marche pas. */
export async function callFn(name, body, { login = 'Connecte-toi dans Réglages pour utiliser cette fonction.', fail = 'Pas de réponse, réessaie dans un instant.' } = {}) {
  if (!S.supa || !S.session) throw new Error(login);
  if (!navigator.onLine) throw new Error('Il faut une connexion internet.');
  const { data, error } = await S.supa.functions.invoke(name, { body });
  if (error) { let m = fail; try { const j = await error.context?.json(); if (j?.error) m = j.error; } catch { /* pas de détail */ } throw new Error(m); }
  return data;
}
export const ai = (action, body) => callFn('assistant', { action, ...body });
