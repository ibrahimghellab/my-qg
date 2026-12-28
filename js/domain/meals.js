// « Je mange quoi ? » : des repas qui remplissent ce qu'il reste dans la journée, surtout en protéines.
import { addDays } from './schedule.js';

/* Aliments simples, pour 100 g (poids cuit), valeurs moyennes arrondies : kcal, protéines, glucides, lipides, fibres. */
const FOOD = {
  'Poulet': [165, 31, 0, 4, 0], 'Riz cuit': [130, 3, 28, .3, .4], 'Yaourt nature': [62, 4, 6, 2.5, 0], 'Skyr nature': [60, 10, 4, .2, 0], 'Œufs': [145, 12.5, .8, 10, 0],
  'Thon au naturel': [116, 26, 0, 1, 0], 'Pain complet': [247, 9, 41, 3.4, 7], 'Banane': [90, 1, 20, .3, 2.6], 'Amandes': [600, 21, 8, 51, 12], 'Lentilles cuites': [116, 9, 17, .6, 8],
  'Pois chiches cuits': [150, 8, 20, 2.6, 7], 'Pâtes cuites': [158, 6, 30, .9, 1.8], 'Huile d’olive': [900, 0, 0, 100, 0], 'Flocons d’avoine': [372, 13, 59, 7, 10], 'Fromage blanc 0 %': [48, 7.5, 4.5, .2, 0],
  'Steak haché 5 %': [160, 25, 0, 6, 0], 'Haricots verts': [30, 2, 4, .2, 3.4], 'Saumon': [200, 22, 0, 12, 0], 'Pommes de terre': [80, 2, 17, .1, 1.8], 'Pomme': [54, .3, 12, .2, 2.4],
};
const KEYS = ['kcal', 'protein', 'carbs', 'fat', 'fiber'];
export const total = items => Object.fromEntries(KEYS.map(k => [k, Math.round(items.reduce((a, i) => a + (+i[k] || 0), 0))]));
const food = ([name, grams, part]) => ({ name, grams, ...(part ? { portion: part } : {}), ...Object.fromEntries(KEYS.map((k, n) => [k, Math.round(FOOD[name][n] * grams / 100)])) });
/* Repas tout simples, riches en protéines : [nom, moments, aliments]. */
const MAIN = ['dejeuner', 'diner'], IDEAS = [
  ['Poulet, riz, yaourt', MAIN, [['Poulet', 150], ['Riz cuit', 150], ['Yaourt nature', 125, 'un pot']]],
  ['Omelette au thon, pain', MAIN, [['Œufs', 150, '3 œufs'], ['Thon au naturel', 100], ['Pain complet', 50]]],
  ['Pâtes au thon', MAIN, [['Pâtes cuites', 200], ['Thon au naturel', 110, 'une boîte'], ['Huile d’olive', 5]]],
  ['Salade de pois chiches au thon', MAIN, [['Pois chiches cuits', 150], ['Thon au naturel', 110, 'une boîte'], ['Huile d’olive', 5]]],
  ['Lentilles et œufs durs', MAIN, [['Lentilles cuites', 200], ['Œufs', 100, '2 œufs']]],
  ['Steak haché, haricots verts, pain', MAIN, [['Steak haché 5 %', 150], ['Haricots verts', 200], ['Pain complet', 50]]],
  ['Saumon, pommes de terre', MAIN, [['Saumon', 150], ['Pommes de terre', 200]]],
  ['Skyr, flocons d’avoine, banane', ['petitdej', 'collation', 'diner'], [['Skyr nature', 200], ['Flocons d’avoine', 40], ['Banane', 120, 'une']]],
  ['Œufs et pain complet', ['petitdej', 'diner'], [['Œufs', 150, '3 œufs'], ['Pain complet', 60]]],
  ['Skyr, banane, amandes', ['petitdej', 'collation', 'diner'], [['Skyr nature', 200], ['Banane', 120, 'une'], ['Amandes', 20]]],
  ['Fromage blanc et pomme', ['petitdej', 'collation'], [['Fromage blanc 0 %', 200], ['Pomme', 150, 'une']]],
  ['Pain complet et thon', ['collation', 'petitdej'], [['Pain complet', 50], ['Thon au naturel', 60]]],
  ['Skyr nature', ['collation', 'diner'], [['Skyr nature', 200]]],
];
/* Petits ajouts qui complètent un de tes repas ; les deux derniers seulement si le plat n'a ni viande, ni poisson, ni œufs. */
const EXTRA = [['un skyr', [['Skyr nature', 150]]], ['2 œufs durs', [['Œufs', 100, '2 œufs']]], ['100 g de poulet', [['Poulet', 100]]]];
const MEAT = /poulet|viande|b(œ|oe)uf|steak|kofta|merguez|mouton|agneau|dinde|bolognaise|saumon|thon|poisson|crevette|(œ|oe)uf|omelette|nugget|tender|pizza|kebab|tacos|burger/i;
const SWEET = /gateau|chocolat|cassonade|bonbon|bon bon|dessert|granola|glace|biscuit|sirop|\bjus\b/;

const SHARE = { petitdej: .25, dejeuner: .35, collation: .1, diner: .3 }, ORDER = Object.keys(SHARE);
/** Part de ce qu'il reste à manger qui revient à ce repas, selon les repas encore à venir. */
export const mealShare = (type, order = ORDER, share = SHARE) => { const rest = order.slice(Math.max(0, order.indexOf(type))); return share[type] / rest.reduce((a, k) => a + share[k], 0); };

const key = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const PART = /^\s*(\d+\s*e\b|\d\/\d|[½¼])|assiette|\bparts?\b|dessert|cuill/i; // morceaux de repas, pas des idées

/**
 * Idées de repas, la meilleure d'abord.
 * meals, dishes : tes repas notés et tes plats ; left : { kcal, protein } restants dans la journée ; type : le repas à venir.
 * Chaque idée : { title, items, kcal, protein, …, mine: 'plat' | 'habitude' | '', n, ref } ; plus = ce qui a été ajouté.
 */
export function mealIdeas({ meals = [], dishes = [], td, type, left, share = mealShare(type) }) {
  const room = left.kcal * share, want = Math.max(10, left.protein * share); if (room < 80) return [];
  const main = MAIN.includes(type), same = t => main ? MAIN.includes(t) : t === type;
  const seen = new Map();
  meals.filter(m => m.date >= addDays(td, -60) && m.date <= td && m.kcal > 0 && same(m.mealType || 'collation') && !PART.test(m.title || '')).forEach(m => {
    const k = key(m.title), x = seen.get(k), last = m.date;
    if (!x) seen.set(k, { title: m.title, items: m.items?.length ? m.items : [{ name: m.title, grams: 0, ...total([m]) }], mine: 'habitude', n: 1, last, ref: m.dishId || null });
    else { x.n++; if (last > x.last) { x.last = last; if (m.items?.length) x.items = m.items; } }
  });
  dishes.filter(d => d.kcal > 0 && (main || seen.has(key(d.title)))).forEach(d => { const k = key(d.title), x = seen.get(k); seen.set(k, { title: d.title, items: d.items?.length ? d.items : [{ name: d.title, grams: 0, ...total([d]) }], mine: 'plat', n: Math.max(d.uses || 0, x?.n || 0), last: x?.last || '', ref: d.id }); });
  const own = [...seen.values()].filter(x => x.last !== td).map(x => ({ ...x, ...total(x.items) })).filter(x => x.kcal >= Math.max(room * .3, main ? 150 : 60) && x.kcal <= room * 1.1 && x.protein * 4 >= x.kcal * .08 && !SWEET.test(key(x.title)));
  // Un de tes repas à qui il manque des protéines : on propose l'ajout qui tient dans les calories.
  const plus = own.map(x => {
    if (x.protein >= want * .9) return x;
    const add = (main && !MEAT.test(x.title) ? EXTRA : EXTRA.slice(0, 1)).map(([t, l]) => ({ t, items: l.map(food) })).map(e => ({ ...e, ...total(e.items) })).filter(e => x.kcal + e.kcal <= room * 1.1 && !key(x.title).includes(key(e.t.split(' ').pop()))).sort((a, b) => Math.abs(want - x.protein - a.protein) - Math.abs(want - x.protein - b.protein))[0];
    return add ? { ...x, title: `${x.title} + ${add.t}`, plus: add.t, items: [...x.items, ...add.items], ...total([...x.items, ...add.items]) } : x;
  });
  const simple = IDEAS.filter(i => i[1].includes(type)).map(([title, , l]) => { const items = l.map(food); return { title, items, mine: '', n: 0, last: '', ref: null, ...total(items) }; }).filter(x => x.kcal <= room * 1.1);
  const score = x => Math.min(1.2, x.protein / want) * 50 + Math.min(x.n, 4) * 3 + (x.mine ? 6 : 0) - (x.last >= addDays(td, -1) ? 12 : 0) - Math.abs(x.kcal - room * .9) / room * 20;
  const by = l => l.map(x => ({ ...x, score: score(x) })).sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  // Tes repas en premier, au plus deux sur trois, pour qu'il y ait toujours une idée simple.
  const A = by(plus), B = by(simple), out = [];
  while (A.length || B.length) { out.push(...A.splice(0, 2)); out.push(...B.splice(0, 3 - (out.length % 3))); }
  return out;
}
