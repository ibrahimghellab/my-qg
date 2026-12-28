// Moments de la vie de l'appli : un module s'y accroche au lieu d'être appelé par app.js.
//   start    au lancement, avant la lecture des données
//   ready    3 secondes après le premier affichage (synchros, rafraîchissements)
//   visible  l'appli revient au premier plan
//   leave    on change d'écran
//   recovery l'utilisateur arrive par le lien « mot de passe oublié »
import { toast } from './dom.js';

const hooks = {};
export const on = (when, fn) => { (hooks[when] ||= []).push(fn); };
/** Lance les fonctions accrochées ; une erreur dans l'une n'arrête pas les autres. */
export const fire = when => (hooks[when] || []).forEach(fn => { try { Promise.resolve(fn()).catch(e => console.warn(when, e)); } catch (e) { console.error(when, e); } });
/** Redessine l'écran en cours. */
export const refresh = () => window.dispatchEvent(new Event('qg-render'));

/** Travail long d'un écran, un seul à la fois : run('nom', async () => …) affiche l'attente puis le résultat, ou l'erreur. */
export function busy() {
  let what = '';
  return {
    on: k => what === k, off: () => what ? ' disabled' : '',
    async run(k, fn) { if (what) return; what = k; refresh(); try { await fn(); } catch (e) { toast(e.message || 'Ça n’a pas marché, réessaie.'); } finally { what = ''; refresh(); } },
  };
}
