// Découpage des portions du wird par sourate (et non par page du mushaf), et texte arabe des versets.
// Une portion part du début de la sourate : si celle-ci commence au milieu d'une page, on prend le bas de cette page
// puis le haut de la suivante, jusqu'à faire environ une page (15 lignes), en s'arrêtant toujours à la fin d'un verset.
// Positions : Mushaf de Médine, 604 pages de 15 lignes. Texte : Encyclopédie du Noble Coran (paquet quran-json, CC BY 4.0).

/** [sourate, 1er verset, dernier verset, dernier verset de la 1re moitié, page, ligne de début, page, ligne de fin, partie n, sur n] */
export const PARTS = [
  [72,14,28,22,573,1,573,15,2,2], [71,1,15,7,570,7,571,4,1,2], [71,16,28,23,571,4,571,15,2,2],
  [70,1,26,11,568,11,569,8,1,2], [70,27,44,36,569,8,570,4,2,2], [69,1,22,11,566,11,567,9,1,2],
  [69,23,52,36,567,10,568,8,2,2], [68,1,30,15,564,8,565,8,1,2], [68,31,52,42,565,8,566,8,2,2],
  [67,1,15,7,562,3,563,3,1,2], [67,16,30,22,563,4,564,5,2,2], [66,1,7,4,560,3,560,15,1,2],
  [66,8,12,9,561,1,561,15,2,2], [65,1,5,2,558,2,558,15,1,2], [65,6,12,8,559,1,559,15,2,2],
  [64,1,9,5,556,2,556,15,1,2], [64,10,18,13,557,1,557,14,2,2], [63,1,6,3,554,9,555,4,1,2],
  [63,7,11,8,555,4,555,14,2,2], [62,1,11,6,553,3,554,6,1,1], [61,1,7,4,551,9,552,4,1,2],
  [61,8,14,11,552,5,552,15,2,2], [60,1,7,3,549,2,550,3,1,2], [60,8,13,10,550,4,551,6,2,2],
  [59,1,6,2,545,9,546,6,1,4], [59,7,10,8,546,6,547,3,2,4], [59,11,17,13,547,3,548,2,3,4],
  [59,18,24,21,548,2,548,14,4,4], [58,1,7,4,542,3,543,4,1,3], [58,8,13,10,543,4,544,5,2,3],
  [58,14,22,19,544,5,545,6,3,3], [57,1,9,5,537,13,538,11,1,5], [57,10,15,12,538,11,539,9,2,5],
  [57,16,20,18,539,10,540,7,3,5], [57,21,25,23,540,8,541,4,4,5], [57,26,29,27,541,4,541,15,5,5],
  [56,1,38,18,534,9,535,9,1,3], [56,39,68,54,535,9,536,10,2,3], [56,69,96,81,536,10,537,10,3,3],
  [55,1,28,14,531,7,532,6,1,3], [55,29,52,38,532,7,533,7,2,3], [55,53,78,64,533,7,534,6,3,3],
  [54,1,17,8,528,11,529,8,1,3], [54,18,36,27,529,9,530,7,2,3], [54,37,55,45,530,7,531,4,3,3],
  [53,1,30,22,526,2,527,5,1,2], [53,31,62,41,527,5,528,8,2,2], [52,1,20,13,523,10,524,6,1,3],
  [52,21,34,26,524,6,525,2,2,3], [52,35,49,42,525,3,525,14,3,3], [51,1,25,15,520,14,521,11,1,3],
  [51,26,43,34,521,11,522,9,2,3], [51,44,60,51,522,9,523,7,3,3],
];

/** « bas de la p. 566 et haut de la p. 567 » : où se trouve la portion dans le mushaf. */
export function where([, , , , p0, l0, p1, l1]) {
  if (p0 === p1) return `p. ${p0}`;
  return `${l0 > 8 ? 'bas de la p.' : 'p.'} ${p0} et ${l1 < 11 ? 'haut de la p.' : 'p.'} ${p1}`;
}
export const verses = (a, b) => a === b ? `verset ${a}` : `versets ${a} à ${b}`;

let texts = null;
/** Texte arabe d'une sourate : [[page, verset], …]. Chargé une seule fois, disponible hors connexion. */
export async function surahText(s) {
  texts ??= fetch('./data/coran.json').then(r => { if (!r.ok) throw new Error('Texte indisponible'); return r.json(); }).catch(e => { texts = null; throw e; });
  return (await texts)[s] || [];
}
export const arNum = n => String(n).replace(/\d/g, c => '٠١٢٣٤٥٦٧٨٩'[c]);
