// Offres : distances, préférences, compatibilité avec l'agenda, élèves et gains.
import { DAYS_S, plural } from '../../domain/format.js';
import { addDays } from '../../domain/schedule.js';
import { ls, today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { freeSlots } from '../plan/model.js';

const SEEN = 'qg-offers-seen';

const seenIds = () => new Set(ls.get(SEEN, []));
export const markSeen = ids => ls.set(SEEN, [...new Set([...seenIds(), ...ids])].slice(-500));
export const activeOffers = () => S.all('offer').filter(o => o.active).sort((a, b) => (b.firstSeen || '').localeCompare(a.firstSeen || ''));
/** Offres apparues depuis moins de 3 jours et pas encore vues dans l'appli. */
export const prefs = () => ({ enabled: true, maxKm: 50, skipIncompatible: true, noGirls: false, ...(S.settings().completude || {}) });

/* ---------- distances : chez toi, travail, école ---------- */
// Les adresses et leurs coordonnées sont dans tes réglages (privés), jamais dans le code.
export const PLACE_DEF = { work: { label: 'Travail', days: [1, 2, 3] }, school: { label: 'École', days: [4, 5] } };
export const placeOf = (p, k) => ({ k, ...PLACE_DEF[k], ...((p.places || {})[k] || {}) });
export const places = (p = prefs()) => Object.keys(PLACE_DEF).map(k => placeOf(p, k)).filter(x => x.lat != null && x.lng != null && (x.days || []).length);
const crow = (a, b) => { const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r, h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
/** « lun.–mer. », « jeu., ven. »… */
export const daysText = days => { const d = [1, 2, 3, 4, 5, 6, 0].filter(x => (days || []).includes(x)), run = d.length > 1 && d.every((x, i) => i === 0 || x === d[i - 1] + 1); return run ? `${DAYS_S[d[0]]}–${DAYS_S[d[d.length - 1]]}` : d.map(x => DAYS_S[x]).join(', '); };
/** Distances d'une offre : depuis chez toi (toujours, calculée par Complétude), puis depuis le travail et l'école
 *  les jours concernés, si l'offre se fait en semaine. Ces deux-là sont à vol d'oiseau, à environ 1 km près. */
export function dists(o, p = prefs()) {
  const out = [{ k: 'home', label: 'Chez toi', km: +o.distanceKm || 0 }];
  if (o.semaine !== false && o.lat != null && o.lng != null) for (const pl of places(p)) out.push({ k: pl.k, label: pl.label, days: pl.days, km: Math.round(crow(o, pl) * 10) / 10 });
  return out;
}
export const bestKm = (o, p = prefs()) => Math.min(...dists(o, p).map(d => d.km));
export const kmS = v => `${String(v).replace('.', ',')} km`;
export const distText = (o, p) => dists(o, p).map(d => `${d.label} ${kmS(d.km)}`).join(' · ');
export const passes = (o, p = prefs()) => (!p.skipIncompatible || !o.incompatible) && !(p.noGirls && o.eleve === 'Élève fille') && bestKm(o, p) <= (+p.maxKm || 50);
export const newOffers = () => { const s = seenIds(), p = prefs(); return activeOffers().filter(o => passes(o, p) && !s.has(o.id) && Date.now() - new Date(o.firstSeen).getTime() < 3 * 864e5); };
export const ago = iso => { if (!iso) return 'jamais'; const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 1 ? "à l'instant" : m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : `le ${new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`; };

/* ---------- compatibilité avec l'agenda ---------- */
const durMin = o => { const m = String(o.duree || '').match(/(\d+)\s*h\s*(\d*)/); return m ? +m[1] * 60 + (+m[2] || 0) : 60; };
const travel = o => Math.max(20, Math.round(bestKm(o) * 2.2 / 5) * 5); // transports : environ 2 min par km, aller
const fmtH = m => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
const DS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
/** Créneaux libres des 2 prochaines semaines où le cours tient (trajet aller-retour compris), aux heures habituelles. */
export function fitOf(o) {
  const need = durMin(o) + 2 * travel(o), td = today(), out = [];
  const start = (o.debut || '').match(/(\d{2})\/(\d{2})\/(\d{4})/), from = start ? `${start[3]}-${start[2]}-${start[1]}` : td;
  for (let i = 0; i < 21 && out.length < 12; i++) {
    const d = addDays(from > td ? from : td, i), w = new Date(d + 'T12:00:00Z').getUTCDay(), we = w === 0 || w === 6;
    if ((we && !o.weekend) || (!we && o.semaine === false)) continue;
    const [a0, b0] = we ? [9 * 60, 19 * 60] : [16 * 60 + 30, 20 * 60 + 30];
    freeSlots(d, need).forEach(([a, b]) => { const st = Math.max(a, a0), en = Math.min(b, b0 + travel(o)); if (en - st >= need) out.push({ d, at: st + travel(o), w }); });
  }
  return { n: out.length, first: out[0] || null, need };
}
export const fitText = f => f.n ? `${plural(f.n, 'créneau')} libre${f.n > 1 ? 's' : ''} sur 3 semaines · ex. ${DS[f.first.w]} ${+f.first.d.slice(8)} à ${fmtH(f.first.at)}` : 'pas de créneau assez long dans ton agenda';
/** « 1h30 » → 1,5 ; « 45 min » → 0,75 ; « 2h » → 2 */
function hoursOf(s) {
  const t = String(s || '').toLowerCase(), h = t.match(/(\d+)\s*h\s*(\d+)?/), m = t.match(/(\d+)\s*min/);
  return h ? +h[1] + (+h[2] || 0) / 60 : m ? +m[1] / 60 : 0;
}
/** Nombre de cours par mois (hors vacances) d'après le libellé de fréquence. */
function perMonth(s) {
  const t = String(s || '').toLowerCase();
  let m;
  if ((m = t.match(/(\d+)\s*fois.*semaine/))) return +m[1] * 4.33;
  if ((m = t.match(/tous les\s*(\d+)\s*j/))) return 30.4 / +m[1];
  if ((m = t.match(/(\d+)\s*fois.*mois/))) return +m[1];
  if (/semaine|hebdo/.test(t)) return 4.33;
  if (/mois|mensuel/.test(t)) return 1;
  return 0;
}
export const students = () => S.all('cplstudent').sort((a, b) => (b.active !== false) - (a.active !== false) || (a.eleve || '').localeCompare(b.eleve || '', 'fr'));
export function money(st) {
  const taux = +st.taux || 0, h = st.heures || {}, perLesson = taux * hoursOf(st.dureeCours);
  return { taux, perLesson, monthly: perLesson * perMonth(st.frequence), paid: taux * (+h.reglees || 0), toCome: taux * Math.max(0, (+h.valide || 0) - (+h.reglees || 0)), pending: taux * (+h.attente || 0) };
}
/** Tâches Complétude à faire (bilans, déclarations…) pour la page Aujourd'hui. */
export const cplTodo = () => students().filter(s => s.active !== false && (s.aFaire || []).length);
