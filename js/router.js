// Registre des écrans : chaque vue déclare sa route, son titre, son onglet et son bouton « + ».
// Ajouter un écran = appeler route() dans son fichier, puis l'importer dans app.js.
//
// route(id, {
//   title: 'Budget' | (arg) => string,     titre de l'en-tête
//   tab: 'plus',                            onglet du bas mis en avant (aujourdhui, calendrier, taches, plus)
//   eyebrow: (arg) => string,               petit sur-titre (facultatif)
//   add: (arg) => ({ kind, label, preset, action }) | null,   bouton « + » de l'en-tête
//   render: (arg) => html,
//   mount: (arg) => void,                   après insertion dans la page (carte, minuteur…)
// })
// module(id, { ic, title, order, sub, badge, show }) : tuile de l'écran Modules.

export const routes = {};
export const route = (id, def) => { routes[id] = { tab: 'plus', ...def }; };

export const modules = [];
export const module = (id, def) => { modules.push({ id, order: 50, show: () => true, badge: () => '', ...def }); modules.sort((a, b) => a.order - b.order); };

export const HOME = 'aujourdhui';
export function parseRoute(hash = location.hash) {
  const h = decodeURIComponent(hash.replace(/^#\/?/, ''));
  const [base, ...rest] = h.split('/');
  if (!routes[base]) return { base: HOME, arg: '', full: HOME, def: routes[HOME] };
  return { base, arg: rest.join('/'), full: h, def: routes[base] };
}
export const titleOf = r => typeof r.def.title === 'function' ? r.def.title(r.arg) : r.def.title;
