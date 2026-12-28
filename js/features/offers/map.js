// Offres : la carte.
import { ls } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc } from '../../ui/dom.js';
import { activeOffers, daysText, distText, newOffers, passes, places, prefs } from './model.js';

export const view = Object.assign({ mode: 'liste' }, ls.get('qg-offers-view', {}));

/* ---------- carte (Leaflet, fond CARTO / OpenStreetMap) ---------- */
let map = null, mapEl = null, layer = null;
export const COL = { nouvelle: '#E8960C', ok: '#178A5A', off: '#8A93A6', home: '#3348D8', place: '#8A3FD1' };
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

register({
  'offers-mode': el => { view.mode = el.dataset.m; ls.set('qg-offers-view', view); if (view.mode !== 'carte' && map) { map.remove(); map = null; mapEl = null; } },
}, { noUndo: true });
