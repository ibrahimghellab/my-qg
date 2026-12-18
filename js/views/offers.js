// « Complétude » : offres de cours (toutes les 2 min), élèves, heures et paie relevés dans l'espace intervenant.
import { route, module } from '../router.js';
import * as S from '../store.js';
import { esc, icon, ls, toast, plural, num, DAYS_S, today } from '../util.js';
import { addDays } from '../schedule.js';
import { freeSlots } from './plan.js';
import { openForm, subnav } from '../ui.js';
import { register } from '../actions.js';

const SEEN = 'qg-offers-seen';
const view = Object.assign({ mode: 'liste' }, ls.get('qg-offers-view', {}));

/* ---------- carte (Leaflet, fond CARTO / OpenStreetMap) ---------- */
let map = null, mapEl = null, layer = null;
const COL = { nouvelle: '#E8960C', ok: '#178A5A', off: '#8A93A6', home: '#3348D8', place: '#8A3FD1' };
const isDark = () => document.documentElement.dataset.theme === 'dark' || (document.documentElement.dataset.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
/** Monte la carte dans #offersMap. Entre deux rendus, la même carte est déplacée dans le nouvel emplacement (zoom conservé). */
export function mountOffersMap() {
  const slot = document.getElementById('offersMap');
  if (!slot || !window.L) return;
  if (map && mapEl && mapEl !== slot) { slot.replaceWith(mapEl); setTimeout(() => map.invalidateSize(), 0); drawMarkers(false); return; }
  if (map) return;
  mapEl = slot;
  map = L.map(slot, { zoomControl: true, attributionControl: true, tap: true });
  // Fond OpenStreetMap standard (CARTO exige désormais une clé). En mode sombre, les tuiles sont assombries en CSS.
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 17, className: 'osm-tiles', attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
  }).addTo(map);
  layer = L.layerGroup().addTo(map);
  drawMarkers(true);
}
function drawMarkers(fit) {
  if (!map) return;
  layer.clearLayers();
  const p = prefs(), fresh = new Set(newOffers().map(o => o.id)), st = S.get('completude-status') || {};
  const list = activeOffers().filter(o => o.lat != null && o.lng != null && passes(o, p));
  const pts = [];
  list.forEach(o => {
    const c = fresh.has(o.id) ? COL.nouvelle : o.incompatible ? COL.off : COL.ok;
    const html = `<b>${esc(o.matiere)} · ${esc(o.niveau)}</b><br>${esc(o.ville)} · ${esc(distText(o, p))}<br>${esc(o.frequence || '')}${o.duree ? ', ' + esc(o.duree) : ''}<br><span style="color:${COL.ok};font-weight:600">${esc((o.prix || '').split(' soit')[0])}</span>${fresh.has(o.id) ? '<br><b style="color:#E8960C">Nouvelle</b>' : ''}`;
    L.circle([o.lat, o.lng], { radius: 800, color: c, weight: 2, fillColor: c, fillOpacity: .22 }).bindPopup(html).addTo(layer);
    L.circleMarker([o.lat, o.lng], { radius: 6, color: '#fff', weight: 2, fillColor: c, fillOpacity: 1 }).bindPopup(html).addTo(layer);
    pts.push([o.lat, o.lng]);
  });
  if (st.home && st.home.lat != null) {
    L.circleMarker([st.home.lat, st.home.lng], { radius: 8, color: '#fff', weight: 3, fillColor: COL.home, fillOpacity: 1 }).bindTooltip('Chez toi', { direction: 'top' }).addTo(layer);
    pts.push([st.home.lat, st.home.lng]);
  }
  for (const pl of places(p)) {
    L.circleMarker([pl.lat, pl.lng], { radius: 8, color: '#fff', weight: 3, fillColor: COL.place, fillOpacity: 1 }).bindTooltip(`${pl.label} (${daysText(pl.days)})`, { direction: 'top' }).addTo(layer);
    pts.push([pl.lat, pl.lng]);
  }
  if (fit) { if (pts.length > 1) map.fitBounds(pts, { padding: [36, 36], maxZoom: 13 }); else if (pts.length) map.setView(pts[0], 12); else map.setView([48.75, 2.35], 10); }
}

export const seenIds = () => new Set(ls.get(SEEN, []));
const markSeen = ids => ls.set(SEEN, [...new Set([...seenIds(), ...ids])].slice(-500));
export const activeOffers = () => S.all('offer').filter(o => o.active).sort((a, b) => (b.firstSeen || '').localeCompare(a.firstSeen || ''));
/** Offres apparues depuis moins de 3 jours et pas encore vues dans l'appli. */
const prefs = () => ({ enabled: true, maxKm: 50, skipIncompatible: true, noGirls: false, ...(S.settings().completude || {}) });

/* ---------- distances : chez toi, travail, école ---------- */
// Les adresses et leurs coordonnées sont dans tes réglages (privés), jamais dans le code.
const PLACE_DEF = { work: { label: 'Travail', days: [1, 2, 3] }, school: { label: 'École', days: [4, 5] } };
const placeOf = (p, k) => ({ k, ...PLACE_DEF[k], ...((p.places || {})[k] || {}) });
const places = (p = prefs()) => Object.keys(PLACE_DEF).map(k => placeOf(p, k)).filter(x => x.lat != null && x.lng != null && (x.days || []).length);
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
const kmS = v => `${String(v).replace('.', ',')} km`;
const distText = (o, p) => dists(o, p).map(d => `${d.label} ${kmS(d.km)}`).join(' · ');
const passes = (o, p = prefs()) => (!p.skipIncompatible || !o.incompatible) && !(p.noGirls && o.eleve === 'Élève fille') && bestKm(o, p) <= (+p.maxKm || 50);
export const newOffers = () => { const s = seenIds(), p = prefs(); return activeOffers().filter(o => passes(o, p) && !s.has(o.id) && Date.now() - new Date(o.firstSeen).getTime() < 3 * 864e5); };
const ago = iso => { if (!iso) return 'jamais'; const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 1 ? "à l'instant" : m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : `le ${new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`; };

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
const fitText = f => f.n ? `${plural(f.n, 'créneau')} libre${f.n > 1 ? 's' : ''} sur 3 semaines · ex. ${DS[f.first.w]} ${+f.first.d.slice(8)} à ${fmtH(f.first.at)}` : 'pas de créneau assez long dans ton agenda';

function card(o, isNew, p = prefs()) {
  const ds = dists(o, p), b = Math.min(...ds.map(d => d.km));
  const dist = `<div class="offer-dist">${ds.map(d => `<span class="${d.km === b ? 'best' : ''}">${esc(d.label)}${d.days ? ` <small>(${esc(daysText(d.days))})</small>` : ''} <b class="mono">${esc(kmS(d.km))}</b></span>`).join('')}</div>`;
  const dispo = [o.semaine && 'semaine', o.weekend && 'week-end', o.vacances && 'vacances'].filter(Boolean);
  return `<article class="offer${o.incompatible ? ' off' : ''}">
    <div class="offer-top"><h3>${esc(o.matiere)} <span class="muted">· ${esc(o.niveau)}</span></h3>${isNew ? '<span class="pill warn">Nouvelle</span>' : ''}${o.incompatible ? '<span class="pill">Incompatible</span>' : ''}</div>
    <div class="offer-meta"><span>${icon('map', 14)} ${esc(o.ville)}</span><span>${esc(o.frequence || '')}${o.duree ? ', ' + esc(o.duree) : ''}</span></div>
    ${dist}
    <p class="offer-price">${esc((o.prix || '').replace(' nets avant PAS', ' net avant impôt'))}</p>
    ${(() => { const f = fitOf(o); return `<p class="offer-fit${f.n ? ' ok' : ' no'}">${icon(f.n ? 'calendar' : 'alert', 14)} ${esc(fitText(f))}</p>`; })()}
    <div class="row-meta">${o.debut ? `<span>${esc(o.debut)}</span>` : ''}${dispo.length ? `<span class="tag">Compatible ${esc(dispo.join(', '))}</span>` : ''}${o.eleve ? `<span>${esc(o.eleve)}</span>` : ''}<span>repérée ${esc(ago(o.firstSeen))}</span></div>
  </article>`;
}

const TABS = [['offres', 'Offres'], ['offres/eleves', 'Élèves'], ['offres/paie', 'Paie']];
export function renderOffers(arg) {
  const head = `<a class="back" href="#plus">${icon('chev-l', 16)}Modules</a>${subnav(TABS, arg ? 'offres/' + arg : 'offres')}`;
  if (arg === 'eleves') return head + renderStudents();
  if (arg === 'paie') return head + renderPay();
  return head + renderOfferList();
}

function renderOfferList() {
  const st = S.get('completude-status') || {};
  const p = prefs();
  const list = activeOffers();
  const fresh = new Set(newOffers().map(o => o.id));
  const gone = S.all('offer').filter(o => !o.active).sort((a, b) => (b.goneAt || '').localeCompare(a.goneAt || '')).slice(0, 10);
  setTimeout(() => markSeen(list.map(o => o.id)), 2500);
  const fits = new Map(list.map(o => [o.id, fitOf(o).n > 0]));
  const shown = list.filter(o => passes(o, p)).sort((a, b) => (fits.get(b.id) - fits.get(a.id)) || bestKm(a, p) - bestKm(b, p));
  if (needGeocode(p)) geocodePlaces(p);
  const hidden = list.length - shown.length;
  const geo = shown.filter(o => o.lat != null).length;
  return `<div class="banner${st.ok === false ? ' bad' : ''}">${icon(st.ok === false ? 'bell' : 'repeat', 20)}<div>
    <b>${st.ok === false ? 'La surveillance a un problème' : p.enabled ? 'Surveillance active' : 'Surveillance en pause'}</b>
    <span>${st.ok === false ? esc(st.error || '') : `Vérifié ${esc(ago(st.lastCheck))}. Toutes les 2 minutes de 8 h à 20 h, avec une notification pour chaque nouvelle offre.`}</span></div>
    <button class="btn sm" data-action="offers-check">Vérifier maintenant</button></div>
  <div class="toolbar"><a class="btn" href="https://professeur.completude.com/cap" target="_blank" rel="noopener">${icon('share', 16)}Ouvrir mon espace intervenant</a><button class="btn ghost" data-action="offers-prefs">${icon('settings', 16)}Filtres</button></div>
  <div class="toolbar"><div class="seg" role="group" aria-label="Affichage"><button data-action="offers-mode" data-m="liste" aria-pressed="${view.mode === 'liste'}">Liste</button><button data-action="offers-mode" data-m="carte" aria-pressed="${view.mode === 'carte'}">Carte</button></div></div>
  ${view.mode === 'carte' ? `<div id="offersMap" class="offers-map" role="region" aria-label="Carte des offres"></div>
    <div class="map-legend"><span><i style="background:${COL.nouvelle}"></i>Nouvelle</span><span><i style="background:${COL.ok}"></i>Compatible</span>${p.skipIncompatible ? '' : `<span><i style="background:${COL.off}"></i>Incompatible</span>`}<span><i style="background:${COL.home}"></i>Chez toi</span>${places(p).length ? `<span><i style="background:${COL.place}"></i>Travail / école</span>` : ''}</div>
    <p class="hint">Positions approximatives (à environ 1 km près) : la zone colorée indique le secteur, pas l'adresse. ${geo < shown.length ? `${shown.length - geo} offre(s) sans position apparaîtront après la prochaine vérification.` : ''} Touche une zone pour voir l'offre.</p>` : ''}
  ${view.mode === 'carte' ? '' : shown.length ? `<div class="offers">${shown.map(o => card(o, fresh.has(o.id), p)).join('')}</div>`
    : `<div class="welcome"><h3>Aucune offre pour l'instant</h3><p>${st.lastCheck ? 'Dès qu’une offre apparaît dans ton espace intervenant, elle s’affiche ici et tu reçois une notification.' : 'La première vérification n’a pas encore eu lieu.'}</p></div>`}
  ${shown.length && view.mode !== 'carte' ? `<p class="hint">D’abord celles qui rentrent dans ton agenda (cours + trajet aller-retour, en semaine après 16 h 30, le week-end en journée), puis de la plus proche à la plus loin, en comptant le lieu le plus pratique : chez toi, ou le travail / l'école les jours où tu y es.${places(p).length ? '' : ' Ajoute les adresses de ton travail et de ton école dans « Filtres ».'} Depuis le travail et l'école, distance à vol d'oiseau (à 1 km près).</p>` : ''}
  ${hidden ? `<p class="hint">${plural(hidden, 'offre masquée')} par tes filtres (${[p.skipIncompatible && 'incompatibles', p.noGirls && 'élèves filles', `au-delà de ${esc(String(p.maxKm))} km`].filter(Boolean).join(', ')}).</p>` : ''}
  ${gone.length ? `<section class="panel"><details><summary>Offres disparues récemment (${gone.length})</summary><ul class="list">${gone.map(o => `<li class="row done"><span class="row-main"><span class="row-title">${esc(o.matiere)} · ${esc(o.niveau)} à ${esc(o.ville)}</span><span class="row-meta">disparue ${esc(ago(o.goneAt))}, sans doute attribuée</span></span></li>`).join('')}</ul></details></section>` : ''}
  <p class="hint">Ces offres contiennent des informations sur des familles : elles restent privées, dans ton compte uniquement.</p>`;
}

/* ---------- élèves et argent ---------- */
const eur = v => `${num(v, 2)} €`;
/** « 1h30 » → 1,5 ; « 45 min » → 0,75 ; « 2h » → 2 */
export function hoursOf(s) {
  const t = String(s || '').toLowerCase(), h = t.match(/(\d+)\s*h\s*(\d+)?/), m = t.match(/(\d+)\s*min/);
  return h ? +h[1] + (+h[2] || 0) / 60 : m ? +m[1] / 60 : 0;
}
/** Nombre de cours par mois (hors vacances) d'après le libellé de fréquence. */
export function perMonth(s) {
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

function renderStudents() {
  const st = S.get('completude-status') || {};
  const list = students(), act = list.filter(s => s.active !== false), old = list.filter(s => s.active === false);
  const tot = act.reduce((a, s) => { const m = money(s); a.monthly += m.monthly; a.paid += m.paid; a.toCome += m.toCome; a.pending += m.pending; return a; }, { monthly: 0, paid: 0, toCome: 0, pending: 0 });
  let html = `<div class="banner${st.accountError ? ' bad' : ''}">${icon('repeat', 20)}<div><b>${st.accountError ? 'Synchro des élèves en erreur' : 'Synchronisé avec ton espace intervenant'}</b><span>${st.accountError ? esc(st.accountError) : `Mis à jour ${esc(ago(st.accountAt || st.lastCheck))}, toutes les 10 minutes de 8 h à 20 h.`}</span></div><button class="btn sm" data-action="offers-check">Actualiser</button></div>`;
  if (!list.length) return html + `<div class="welcome"><h3>Aucun élève pour l'instant</h3><p>Dès qu'une famille te sera attribuée, elle apparaîtra ici avec ton tarif et tes heures.</p></div>`;
  html += `<section class="panel"><div class="panel-h"><h3>Ce que tu gagnes</h3></div>
    <div class="stat-row"><div class="stat"><b class="mono">${eur(tot.monthly)}</b><span>par mois (estimation, hors vacances)</span></div>
    <div class="stat"><b class="mono">${eur(tot.paid)}</b><span>déjà réglé</span></div>
    <div class="stat"><b class="mono">${eur(tot.toCome + tot.pending)}</b><span>à venir${tot.pending ? ' (dont en attente de validation)' : ''}</span></div></div>
    <p class="hint">Montants nets avant impôt, calculés avec ton salaire horaire Complétude.</p></section>`;
  html += act.map(studentCard).join('');
  if (old.length) html += `<section class="panel"><details><summary>Anciens élèves (${old.length})</summary><ul class="list">${old.map(s => `<li class="row done"><span class="row-main"><span class="row-title">${esc(s.eleve || '')} · ${esc(s.matieres || '')}</span><span class="row-meta">${esc(s.classe || '')} · ${s.heures?.reglees ? `${num(s.heures.reglees)} h réglées` : 'aucune heure réglée'}</span></span></li>`).join('')}</ul></details></section>`;
  return html + `<p class="hint">Ces informations concernent des familles : elles restent privées, dans ton compte uniquement.</p>`;
}
function studentCard(s) {
  const m = money(s), h = s.heures || {};
  const pill = s.codeEtat === 1 ? 'warn' : /confirm|cours|actif/i.test(s.etat || '') ? 'ok' : '';
  const addr = [s.adresse, s.codePostal, s.ville].filter(Boolean).join(' ');
  const decl = (s.declarations || []).length;
  return `<section class="panel student"><div class="panel-h"><h3>${esc(s.eleve || 'Élève')}</h3><span class="pill ${pill}">${esc(s.etat || '')}</span></div>
    <p class="row-meta"><span>${esc(s.matieres || '')}</span><span>${esc(s.classe || '')}</span>${s.dureeCours ? `<span>${esc(s.dureeCours)}</span>` : ''}${s.frequence ? `<span>${esc(s.frequence)}</span>` : ''}</p>
    ${(s.aFaire || []).length ? `<div class="banner warn-soft">${icon('bell', 18)}<div><b>À faire : ${esc(s.aFaire.join(', '))}</b><span>Dans ton espace intervenant, fiche de l'élève.</span></div></div>` : ''}
    <div class="stat-row">
      <div class="stat"><b class="mono">${eur(m.taux)}</b><span>net / heure</span></div>
      <div class="stat"><b class="mono">${eur(m.perLesson)}</b><span>par cours</span></div>
      <div class="stat"><b class="mono">${eur(m.monthly)}</b><span>par mois (estim.)</span></div>
    </div>
    <p class="macros"><span><b>${num(h.reglees || 0)}</b> h réglées</span><span><b>${num(h.valide || 0)}</b> h validées</span><span><b>${num(h.attente || 0)}</b> h en attente</span>${decl ? `<span><b>${decl}</b> déclaration${decl > 1 ? 's' : ''}</span>` : ''}</p>
    ${s.premierCours ? `<p class="muted">Premier cours : ${esc(new Date(s.premierCours).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }))}</p>` : '<p class="muted">Premier cours pas encore fixé.</p>'}
    <div class="acts">${(s.telephones || []).map(t => `<a class="btn sm ghost" href="tel:${esc(String(t.numero || '').replace(/\s/g, ''))}">${icon('bell', 14)}${esc(t.libelle || 'Appeler')}</a>`).join('')}
      ${addr ? `<a class="btn sm ghost" href="https://maps.apple.com/?daddr=${encodeURIComponent(addr)}" target="_blank" rel="noopener">${icon('map', 14)}Itinéraire</a>` : ''}
      <a class="btn sm ghost" href="https://professeur.completude.com/eleves/detail/${esc(String(s.idAff))}" target="_blank" rel="noopener">${icon('share', 14)}Fiche Complétude</a></div>
    ${(s.historique || []).length ? `<details><summary>Historique (${s.historique.length})</summary><ul class="list">${s.historique.map(x => `<li class="row"><span class="row-main"><span class="row-title">${esc(x.libelle || '')}</span><span class="row-meta">${x.date ? esc(new Date(x.date).toLocaleDateString('fr-FR')) : ''}</span></span></li>`).join('')}</ul></details>` : ''}
  </section>`;
}

/* ---------- paie : affichage tolérant (le format exact n'est connu qu'avec de vraies fiches) ---------- */
const rowsOf = x => Array.isArray(x) ? x : Array.isArray(x?.Data) ? x.Data : [];
const isMoneyKey = k => /(Montant|Net|Brut|Salaire|Total|Euro|Acompte)/i.test(k);
const fmtVal = (k, v) => typeof v === 'number' ? (isMoneyKey(k) ? eur(v) : num(v, 2)) : /^\d{4}-\d{2}-\d{2}T/.test(String(v)) ? new Date(v).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', day: 'numeric' }) : String(v);
const label = k => k.replace(/Euro$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^Nb /, 'Nombre ').toLowerCase().replace(/^./, c => c.toUpperCase());
function payRow(r) {
  const entries = Object.entries(r || {}).filter(([k, v]) => v != null && v !== '' && typeof v !== 'object' && !/^Id|Token|Url|Guid/i.test(k));
  const title = entries.find(([k]) => /(Periode|Libelle|Mois|Date)/i.test(k));
  const amount = entries.find(([k]) => /(NetAPayer|Net|Montant)/i.test(k) && typeof r[k] === 'number');
  const rest = entries.filter(e => e !== title && e !== amount);
  return `<li class="row"><span class="row-main"><span class="row-title">${title ? esc(fmtVal(title[0], title[1])) : 'Fiche'}</span><span class="row-meta">${rest.slice(0, 8).map(([k, v]) => `<span>${esc(label(k))} : ${esc(fmtVal(k, v))}</span>`).join('')}</span></span>${amount ? `<span class="amount mono good">${eur(amount[1])}</span>` : ''}</li>`;
}
function renderPay() {
  const p = S.get('completude-pay') || {};
  const paies = rowsOf(p.paies), acomptes = rowsOf(p.acomptes), recaps = Object.values(p.recaps || {});
  let html = `<div class="toolbar"><a class="btn" href="https://professeur.completude.com/documents/paie" target="_blank" rel="noopener">${icon('share', 16)}Télécharger mes fiches (PDF)</a></div>`;
  const sec = (t, arr, empty) => `<section class="panel"><div class="panel-h"><h3>${t}</h3><span class="n">${arr.length || ''}</span></div>${arr.length ? `<ul class="list">${arr.map(payRow).join('')}</ul>` : `<p class="empty">${empty}</p>`}</section>`;
  html += sec('Fiches de paie', paies, 'Aucune fiche de paie pour l’instant. Elles apparaîtront ici après ton premier mois de cours, avec une notification.');
  html += sec('Acomptes', acomptes, 'Aucun acompte.');
  if (recaps.length) html += recaps.map(r => { const d = r.data, list = rowsOf(d); return `<section class="panel"><div class="panel-h"><h3>Récapitulatif ${esc(r.libelle || '')}</h3></div>${list.length ? `<ul class="list">${list.map(payRow).join('')}</ul>` : d && typeof d === 'object' ? `<ul class="list">${payRow(d)}</ul>` : '<p class="empty">Vide.</p>'}</section>`; }).join('');
  else html += `<section class="panel"><div class="panel-h"><h3>Récapitulatif annuel</h3></div><p class="empty">Pas encore de récapitulatif (il arrive avec les premières paies).</p></section>`;
  return html + `<p class="hint">Mis à jour ${esc(ago(p.at))}.</p>`;
}

/* ---------- adresses → coordonnées (Géoplateforme / Base Adresse Nationale, depuis le téléphone) ---------- */
async function geocode(q) {
  const e = encodeURIComponent(q);
  for (const u of [`https://data.geopf.fr/geocodage/search?q=${e}&limit=1`, `https://api-adresse.data.gouv.fr/search/?q=${e}&limit=1`]) {
    try { const r = await fetch(u); if (!r.ok) continue; const f = (await r.json()).features?.[0]; if (f) return { lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], found: f.properties.label }; } catch {}
  }
  return null;
}
const needGeocode = p => Object.keys(PLACE_DEF).some(k => { const x = (p.places || {})[k]; return x && x.address && x.lat == null && !x.notFound; });
let geocoding = false;
/** Adresse saisie mais pas encore localisée : on la localise une fois, puis on l'enregistre dans les réglages. */
async function geocodePlaces(p) {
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

register({
  'offers-mode': el => { view.mode = el.dataset.m; ls.set('qg-offers-view', view); if (view.mode !== 'carte' && map) { map.remove(); map = null; mapEl = null; } },
  'offers-check': async el => {
    if (!S.supa || !S.session) return toast('Connecte-toi pour lancer une vérification.');
    el.disabled = true; el.textContent = 'Vérification…';
    const { data, error } = await S.supa.functions.invoke('completude-watch', { body: {} });
    if (error) { let m = 'La vérification a échoué.'; try { const j = await error.context?.json(); if (j?.error) m = j.error; } catch {} toast(m); }
    else toast(data.new ? `${plural(data.new, 'nouvelle offre')}` : 'Aucune nouvelle offre');
    await S.sync();
  },
  'offers-prefs': () => {
    const p = prefs(), n = S.settings().notif;
    openForm({
      title: 'Surveillance des offres',
      values: { enabled: p.enabled, notify: n.offers !== false, maxKm: p.maxKm, skipIncompatible: p.skipIncompatible, noGirls: p.noGirls,
        workAddr: placeOf(p, 'work').address || '', workDays: placeOf(p, 'work').days, schoolAddr: placeOf(p, 'school').address || '', schoolDays: placeOf(p, 'school').days },
      fields: [
        { k: 'enabled', label: 'Surveiller mon espace intervenant', type: 'checkbox' },
        { k: 'notify', label: 'Notification pour chaque nouvelle offre', type: 'checkbox' },
        { k: 'skipIncompatible', label: 'Ignorer les offres incompatibles avec mon profil', type: 'checkbox' },
        { k: 'noGirls', label: 'Masquer les élèves filles (ni affichées, ni notifiées)', type: 'checkbox' },
        { k: 'maxKm', label: 'Distance maximale (km), depuis le lieu le plus proche', type: 'number', step: '1', min: 1, full: true },
        { k: 'workAddr', label: 'Adresse du travail', placeholder: 'N°, rue, code postal, ville', optional: true, full: true },
        { k: 'workDays', label: 'Jours au travail', type: 'days' },
        { k: 'schoolAddr', label: "Adresse de l'école", placeholder: 'N°, rue, code postal, ville', optional: true, full: true },
        { k: 'schoolDays', label: "Jours à l'école", type: 'days', hint: 'Chez toi compte tous les jours, week-end compris. Les adresses restent dans ton compte.' },
      ],
      onSubmit: async v => {
        const old = p.places || {}, pl = {}, miss = [];
        for (const [k, a, d] of [['work', v.workAddr, v.workDays], ['school', v.schoolAddr, v.schoolDays]]) {
          const addr = (a || '').trim(); if (!addr) continue;
          let x = old[k] && old[k].address === addr && old[k].lat != null ? old[k] : null;
          if (!x) { const g = await geocode(addr); if (!g) { miss.push(addr); continue; } x = { address: addr, ...g }; }
          pl[k] = { address: addr, lat: x.lat, lng: x.lng, found: x.found, days: d || [] };
        }
        if (miss.length) return `Adresse introuvable : « ${miss[0]} ». Vérifie-la (numéro, rue, code postal, ville) ou ta connexion.`;
        await S.updateSettings({ completude: { enabled: v.enabled, maxKm: Math.min(50, Math.max(1, +v.maxKm || 50)), skipIncompatible: v.skipIncompatible, noGirls: v.noGirls, places: pl }, notif: { ...S.settings().notif, offers: v.notify } });
        toast(Object.keys(pl).length ? `Réglages enregistrés · ${Object.values(pl).map(x => x.found).join(' · ')}` : 'Réglages enregistrés');
      },
    });
  },
});

route('offres', { title: 'Complétude', render: renderOffers, mount: mountOffersMap });
module('offres', { group: 'Travail et études', ic: 'search', title: 'Complétude', order: 10, value: () => String(activeOffers().length), show: () => !!(S.get('completude-status') || activeOffers().length), badge: () => newOffers().length || '',
  sub: () => { const nOff = activeOffers().length, nNew = newOffers().length, nStu = S.all('cplstudent').filter(x => x.active !== false).length;
    return [nNew ? `${nNew} nouvelle${nNew > 1 ? 's' : ''}` : nOff ? plural(nOff, 'offre') : 'aucune offre', nStu ? plural(nStu, 'élève') : ''].filter(Boolean).join(' · '); } });
