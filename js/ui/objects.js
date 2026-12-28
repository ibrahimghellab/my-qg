// Les objets posés sur la table : chacun lit tes données et donne son chiffre, sa phrase, son détail et son geste.
import { fmtLong, fmtShort, num } from '../domain/format.js';
import { diffDays } from '../domain/schedule.js';
import { esc } from './dom.js';
import { modules } from './router.js';

export const hh = t => t.replace(/^0/, '');
export const dur = m => m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''}` : `${m} min`;
export const mod = id => modules.find(m => m.id === id);
export const dayWord = (d, td) => { const n = diffDays(td, d); return n === 0 ? 'aujourd’hui' : n === 1 ? 'demain' : n < 7 ? fmtLong(d).split(' ')[0] : fmtShort(d); };
/** Barres des 7 derniers jours : [{ label, v }], le dernier jour est aujourd'hui. */
export const bars = (xs, limit = 0) => { const mx = Math.max(1, limit, ...xs.map(x => x.v)); return `<div class="br" aria-hidden="true">${xs.map((x, i) => `<div>${x.v ? num(x.v, 0) : ''}<u class="${i === xs.length - 1 ? 'td' : ''}" style="height:${(x.v / mx * 74).toFixed(1)}%"></u>${esc(x.label)}</div>`).join('')}</div>`; };
export const rows = xs => xs.filter(Boolean).map(([a, b]) => `<div class="ln"><span>${esc(a)}</span><b>${esc(b)}</b></div>`).join('');

/* t titre, col couleur, art dessin, href écran complet, n grand chiffre, s phrase, more détail en HTML,
   act geste [libellé, attributs HTML], hot point rouge. ok() : l'objet a quelque chose à montrer.
   order : rang dans la liste ; start : posé sur la table au premier lancement. */
export const OBJ = {};
export const object = (id, def) => { OBJ[id] = def; };
export const read = id => { const o = OBJ[id]; return { id, ...o, ...o.get() }; };
export const ALL = () => Object.keys(OBJ).sort((a, b) => OBJ[a].order - OBJ[b].order);
/** Un lien ou un bouton selon les attributs donnés. */
export const tap = (cls, attrs, html) => attrs.startsWith('href') ? `<a class="${cls}" ${attrs}>${html}</a>` : `<button class="${cls}" ${attrs}>${html}</button>`;
