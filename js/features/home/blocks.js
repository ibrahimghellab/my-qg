// Accueil : couleur de la table.
import { ls } from '../../data/local.js';
import { TABLES, dark } from '../../ui/art.js';

export const tableColor = () => { const t = TABLES[ls.get('qg-table-couleur', 0)] || TABLES[0]; return [t[dark() ? 2 : 1], dark() ? '#f1f1f4' : '#14141a']; };
export const tableColors = c => `<div class="ch">${TABLES.map((t, i) => `<button data-action="table-color" data-i="${i}" aria-pressed="${i === c}"><i style="background:${t[dark() ? 2 : 1]}"></i>${t[0]}</button>`).join('')}</div>`;
