// Moments de la vie de l'appli : un module s'y accroche au lieu d'être appelé par app.js.
//   start    au lancement, avant la lecture des données
//   ready    3 secondes après le premier affichage (synchros, rafraîchissements)
//   visible  l'appli revient au premier plan
//   leave    on change d'écran
//   recovery l'utilisateur arrive par le lien « mot de passe oublié »
const hooks = {};
export const on = (when, fn) => { (hooks[when] ||= []).push(fn); };
/** Lance les fonctions accrochées ; une erreur dans l'une n'arrête pas les autres. */
export const fire = when => (hooks[when] || []).forEach(fn => { try { Promise.resolve(fn()).catch(e => console.warn(when, e)); } catch (e) { console.error(when, e); } });
/** Redessine l'écran en cours. */
export const refresh = () => window.dispatchEvent(new Event('qg-render'));
