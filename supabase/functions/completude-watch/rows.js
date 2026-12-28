// Lire toutes les lignes d'une demande Supabase : le serveur en renvoie au plus 1 000 à la fois.
// Sert aux fonctions Supabase (copies faites par scripts/release.mjs).

/** make() prépare la demande (sans ordre ni limite). Lève une erreur au lieu de renvoyer une liste incomplète. */
export async function allRows(make, size = 1000) {
  const out = [];
  for (let i = 0; ; i += size) {
    const { data, error } = await make().order('id').range(i, i + size - 1);
    if (error) throw new Error(error.message);
    out.push(...data);
    if (data.length < size) return out;
  }
}
/** Découpe une liste (les filtres « id dans … » passent dans l'adresse, qui a une taille limitée). */
export const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, (i + 1) * n));
