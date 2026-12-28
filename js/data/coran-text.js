// Lecture du texte des versets (data/coran.json), chargé à la demande.
let texts = null;
/** Texte arabe d'une sourate : [[page, verset], …]. Chargé une seule fois, disponible hors connexion. */
export async function surahText(s) {
  texts ??= fetch('./data/coran.json').then(r => { if (!r.ok) throw new Error('Texte indisponible'); return r.json(); }).catch(e => { texts = null; throw e; });
  return (await texts)[s] || [];
}
