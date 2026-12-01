// « Offres Complétude » : offres de cours relevées toutes les 15 min dans l'espace intervenant.
import * as S from '../store.js';
import { esc, icon, ls, toast, plural } from '../util.js';
import { openForm } from '../ui.js';
import { register } from '../actions.js';

const SEEN = 'qg-offers-seen';
const view = Object.assign({ mode: 'liste' }, ls.get('qg-offers-view', {}));

/* ---------- carte (Leaflet, fond CARTO / OpenStreetMap) ---------- */
let map = null, mapEl = null, layer = null;
const COL = { nouvelle: '#E8960C', ok: '#178A5A', off: '#8A93A6', home: '#3348D8' };
const isDark = () => document.documentElement.dataset.theme === 'dark' || (document.documentElement.dataset.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
/** Monte la carte dans #offersMap. Entre deux rendus, la même carte est déplacée dans le nouvel emplacement (zoom conservé). */
export function mountOffersMap() {
  const slot = document.getElementById('offersMap');
  if (!slot || !window.L) return;
  if (map && mapEl && mapEl !== slot) { slot.replaceWith(mapEl); setTimeout(() => map.invalidateSize(), 0); drawMarkers(false); return; }
  if (map) return;
  mapEl = slot;
  map = L.map(slot, { zoomControl: true, attributionControl: true, tap: true });
  L.tileLayer(`https://{s}.basemaps.cartocdn.com/${isDark() ? 'dark_all' : 'light_all'}/{z}/{x}/{y}{r}.png`, {
    maxZoom: 16, subdomains: 'abcd', attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> © <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>',
  }).addTo(map);
  layer = L.layerGroup().addTo(map);
  drawMarkers(true);
}
function drawMarkers(fit) {
  if (!map) return;
  layer.clearLayers();
  const p = prefs(), fresh = new Set(newOffers().map(o => o.id)), st = S.get('completude-status') || {};
  const list = activeOffers().filter(o => o.lat != null && o.lng != null && (!p.skipIncompatible || !o.incompatible));
  const pts = [];
  list.forEach(o => {
    const c = fresh.has(o.id) ? COL.nouvelle : o.incompatible ? COL.off : COL.ok;
    const html = `<b>${esc(o.matiere)} · ${esc(o.niveau)}</b><br>${esc(o.ville)} · ${esc(String(o.distanceKm).replace('.', ','))} km<br>${esc(o.frequence || '')}${o.duree ? ', ' + esc(o.duree) : ''}<br><span style="color:${COL.ok};font-weight:600">${esc((o.prix || '').split(' soit')[0])}</span>${fresh.has(o.id) ? '<br><b style="color:#E8960C">Nouvelle</b>' : ''}`;
    L.circle([o.lat, o.lng], { radius: 800, color: c, weight: 2, fillColor: c, fillOpacity: .22 }).bindPopup(html).addTo(layer);
    L.circleMarker([o.lat, o.lng], { radius: 6, color: '#fff', weight: 2, fillColor: c, fillOpacity: 1 }).bindPopup(html).addTo(layer);
    pts.push([o.lat, o.lng]);
  });
  if (st.home && st.home.lat != null) {
    L.circleMarker([st.home.lat, st.home.lng], { radius: 8, color: '#fff', weight: 3, fillColor: COL.home, fillOpacity: 1 }).bindTooltip('Chez toi', { direction: 'top' }).addTo(layer);
    pts.push([st.home.lat, st.home.lng]);
  }
  if (fit) { if (pts.length > 1) map.fitBounds(pts, { padding: [36, 36], maxZoom: 13 }); else if (pts.length) map.setView(pts[0], 12); else map.setView([48.75, 2.35], 10); }
}

export const seenIds = () => new Set(ls.get(SEEN, []));
const markSeen = ids => ls.set(SEEN, [...new Set([...seenIds(), ...ids])].slice(-500));
export const activeOffers = () => S.all('offer').filter(o => o.active).sort((a, b) => (b.firstSeen || '').localeCompare(a.firstSeen || ''));
/** Offres apparues depuis moins de 3 jours et pas encore vues dans l'appli. */
const prefs = () => ({ enabled: true, maxKm: 50, skipIncompatible: true, ...(S.settings().completude || {}) });
const passes = (o, p = prefs()) => (!p.skipIncompatible || !o.incompatible) && o.distanceKm <= (+p.maxKm || 50);
export const newOffers = () => { const s = seenIds(), p = prefs(); return activeOffers().filter(o => passes(o, p) && !s.has(o.id) && Date.now() - new Date(o.firstSeen).getTime() < 3 * 864e5); };
const ago = iso => { if (!iso) return 'jamais'; const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 1 ? "à l'instant" : m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : `le ${new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`; };

function card(o, isNew) {
  const dispo = [o.semaine && 'semaine', o.weekend && 'week-end', o.vacances && 'vacances'].filter(Boolean);
  return `<article class="offer${o.incompatible ? ' off' : ''}">
    <div class="offer-top"><h3>${esc(o.matiere)} <span class="muted">· ${esc(o.niveau)}</span></h3>${isNew ? '<span class="pill warn">Nouvelle</span>' : ''}${o.incompatible ? '<span class="pill">Incompatible</span>' : ''}</div>
    <div class="offer-meta"><span>${icon('map', 14)} ${esc(o.ville)} · <b class="mono">${esc(String(o.distanceKm).replace('.', ','))} km</b></span><span>${esc(o.frequence || '')}${o.duree ? ', ' + esc(o.duree) : ''}</span></div>
    <p class="offer-price">${esc((o.prix || '').replace(' nets avant PAS', ' net avant impôt'))}</p>
    <div class="row-meta">${o.debut ? `<span>${esc(o.debut)}</span>` : ''}${dispo.length ? `<span class="tag">Compatible ${esc(dispo.join(', '))}</span>` : ''}${o.eleve ? `<span>${esc(o.eleve)}</span>` : ''}<span>repérée ${esc(ago(o.firstSeen))}</span></div>
  </article>`;
}

export function renderOffers() {
  const st = S.get('completude-status') || {};
  const p = prefs();
  const list = activeOffers();
  const fresh = new Set(newOffers().map(o => o.id));
  const gone = S.all('offer').filter(o => !o.active).sort((a, b) => (b.goneAt || '').localeCompare(a.goneAt || '')).slice(0, 10);
  setTimeout(() => markSeen(list.map(o => o.id)), 2500);
  const shown = list.filter(o => passes(o, p));
  const hidden = list.length - shown.length;
  const geo = shown.filter(o => o.lat != null).length;
  return `<a class="back" href="#plus">${icon('chev-l', 16)}Plus</a>
  <div class="banner${st.ok === false ? ' bad' : ''}">${icon(st.ok === false ? 'bell' : 'repeat', 20)}<div>
    <b>${st.ok === false ? 'La surveillance a un problème' : p.enabled ? 'Surveillance active' : 'Surveillance en pause'}</b>
    <span>${st.ok === false ? esc(st.error || '') : `Vérifié ${esc(ago(st.lastCheck))}. Toutes les 15 minutes de 7 h à 22 h, avec une notification pour chaque nouvelle offre.`}</span></div>
    <button class="btn sm" data-action="offers-check">Vérifier maintenant</button></div>
  <div class="toolbar"><a class="btn" href="https://professeur.completude.com/cap" target="_blank" rel="noopener">${icon('share', 16)}Ouvrir mon espace intervenant</a><button class="btn ghost" data-action="offers-prefs">${icon('settings', 16)}Filtres</button></div>
  <div class="toolbar"><div class="seg" role="group" aria-label="Affichage"><button data-action="offers-mode" data-m="liste" aria-pressed="${view.mode === 'liste'}">Liste</button><button data-action="offers-mode" data-m="carte" aria-pressed="${view.mode === 'carte'}">Carte</button></div></div>
  ${view.mode === 'carte' ? `<div id="offersMap" class="offers-map" role="region" aria-label="Carte des offres"></div>
    <div class="map-legend"><span><i style="background:${COL.nouvelle}"></i>Nouvelle</span><span><i style="background:${COL.ok}"></i>Compatible</span>${p.skipIncompatible ? '' : `<span><i style="background:${COL.off}"></i>Incompatible</span>`}<span><i style="background:${COL.home}"></i>Chez toi</span></div>
    <p class="hint">Positions approximatives (à environ 1 km près) : la zone colorée indique le secteur, pas l'adresse. ${geo < shown.length ? `${shown.length - geo} offre(s) sans position apparaîtront après la prochaine vérification.` : ''} Touche une zone pour voir l'offre.</p>` : ''}
  ${view.mode === 'carte' ? '' : shown.length ? `<div class="offers">${shown.map(o => card(o, fresh.has(o.id))).join('')}</div>`
    : `<div class="welcome"><h3>Aucune offre pour l'instant</h3><p>${st.lastCheck ? 'Dès qu’une offre apparaît dans ton espace intervenant, elle s’affiche ici et tu reçois une notification.' : 'La première vérification n’a pas encore eu lieu.'}</p></div>`}
  ${hidden ? `<p class="hint">${plural(hidden, 'offre masquée')} par tes filtres (incompatibles ou au-delà de ${esc(String(p.maxKm))} km).</p>` : ''}
  ${gone.length ? `<section class="panel"><details><summary>Offres disparues récemment (${gone.length})</summary><ul class="list">${gone.map(o => `<li class="row done"><span class="row-main"><span class="row-title">${esc(o.matiere)} · ${esc(o.niveau)} à ${esc(o.ville)}</span><span class="row-meta">disparue ${esc(ago(o.goneAt))}, sans doute attribuée</span></span></li>`).join('')}</ul></details></section>` : ''}
  <p class="hint">Ces offres contiennent des informations sur des familles : elles restent privées, dans ton compte uniquement.</p>`;
}

register({
  'offers-mode': el => { view.mode = el.dataset.m; ls.set('qg-offers-view', view); if (view.mode !== 'carte' && map) { map.remove(); map = null; mapEl = null; } },
  'offers-check': async el => {
    if (!S.supa || !S.session) return toast('Connecte-toi pour lancer une vérification.');
    el.disabled = true; el.textContent = 'Vérification…';
    const { data, error } = await S.supa.functions.invoke('completude-watch', { body: {} });
    if (error) { let m = 'La vérification a échoué.'; try { const j = await error.context?.json(); if (j?.error) m = j.error; } catch {} toast(m); }
    else toast(data.new ? `${plural(data.new, 'nouvelle offre')} !` : `Aucune nouvelle offre (${plural(data.offers, 'offre')} en ce moment)`);
    await S.sync();
  },
  'offers-prefs': () => {
    const p = prefs(), n = S.settings().notif;
    openForm({
      title: 'Surveillance des offres',
      values: { enabled: p.enabled, notify: n.offers !== false, maxKm: p.maxKm, skipIncompatible: p.skipIncompatible },
      fields: [
        { k: 'enabled', label: 'Surveiller mon espace intervenant', type: 'checkbox' },
        { k: 'notify', label: 'Notification pour chaque nouvelle offre', type: 'checkbox' },
        { k: 'skipIncompatible', label: 'Ignorer les offres incompatibles avec mon profil', type: 'checkbox' },
        { k: 'maxKm', label: 'Distance maximale (km)', type: 'number', step: '1', min: 1, full: true },
      ],
      onSubmit: async v => {
        await S.updateSettings({ completude: { enabled: v.enabled, maxKm: Math.min(50, Math.max(1, +v.maxKm || 50)), skipIncompatible: v.skipIncompatible }, notif: { ...S.settings().notif, offers: v.notify } });
        toast('Réglages enregistrés');
      },
    });
  },
});
