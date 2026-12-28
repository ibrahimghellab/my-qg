// Fusion à trois : ce qu'un appareil et le serveur ont changé chacun de leur côté depuis la même version.
// Ce qu'un seul côté a modifié est gardé ; si les deux ont modifié la même valeur, l'appareil l'emporte.

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

/** Repère chaque élément d'une liste : par son id ou son texte (les listes ont { t, d, g }), ou par sa valeur. null si impossible. */
function keyed(list) {
  if (!Array.isArray(list)) return null;
  const out = new Map(), n = {};
  for (const x of list) {
    const k = isObj(x) ? x.id ?? (x.t == null ? null : `${x.g ?? ''}/${x.t}`) : typeof x === 'object' ? null : x;
    if (k == null) return null;
    const i = n[k] = (n[k] || 0) + 1;
    out.set(`${typeof k}:${k}#${i}`, x);
  }
  return out;
}

export function merge3(base, local, remote) {
  if (same(local, base)) return remote;
  if (same(remote, base) || same(local, remote)) return local;
  if (isObj(local) && isObj(remote)) {
    const out = {};
    for (const k of new Set([...Object.keys(remote), ...Object.keys(local)])) {
      const v = merge3(base?.[k], local[k], remote[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  const l = keyed(local), r = keyed(remote), b = keyed(base ?? []);
  if (l && r && b) return [...new Set([...r.keys(), ...l.keys()])].map(k => merge3(b.get(k), l.get(k), r.get(k))).filter(v => v !== undefined);
  return local;
}
