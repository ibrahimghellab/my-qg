// Offres : place les adresses sur la carte.
import * as S from '../../data/store.js';
import { PLACE_DEF } from './model.js';

/* ---------- adresses → coordonnées (Géoplateforme / Base Adresse Nationale, depuis le téléphone) ---------- */
export async function geocode(q) {
  const e = encodeURIComponent(q);
  for (const u of [`https://data.geopf.fr/geocodage/search?q=${e}&limit=1`, `https://api-adresse.data.gouv.fr/search/?q=${e}&limit=1`]) {
    try { const r = await fetch(u); if (!r.ok) continue; const f = (await r.json()).features?.[0]; if (f) return { lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], found: f.properties.label }; } catch {}
  }
  return null;
}
export const needGeocode = p => Object.keys(PLACE_DEF).some(k => { const x = (p.places || {})[k]; return x && x.address && x.lat == null && !x.notFound; });
let geocoding = false;
/** Adresse saisie mais pas encore localisée : on la localise une fois, puis on l'enregistre dans les réglages. */
export async function geocodePlaces(p) {
  if (geocoding) return; geocoding = true;
  try {
    const pl = { ...(p.places || {}) };
    for (const k of Object.keys(PLACE_DEF)) {
      const x = pl[k]; if (!x || !x.address || x.lat != null) continue;
      const g = await geocode(x.address);
      pl[k] = g ? { ...x, ...g, notFound: false } : { ...x, notFound: true };
    }
    await S.updateSettings({ completude: { ...(S.settings().completude || {}), places: pl } });
  } finally { geocoding = false; }
}
