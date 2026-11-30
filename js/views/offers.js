// « Offres Complétude » : offres de cours relevées toutes les 15 min dans l'espace intervenant.
import * as S from '../store.js';
import { esc, icon, ls, toast, plural } from '../util.js';
import { openForm } from '../ui.js';
import { register } from '../actions.js';

const SEEN = 'qg-offers-seen';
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
  return `<a class="back" href="#plus">${icon('chev-l', 16)}Plus</a>
  <div class="banner${st.ok === false ? ' bad' : ''}">${icon(st.ok === false ? 'bell' : 'repeat', 20)}<div>
    <b>${st.ok === false ? 'La surveillance a un problème' : p.enabled ? 'Surveillance active' : 'Surveillance en pause'}</b>
    <span>${st.ok === false ? esc(st.error || '') : `Vérifié ${esc(ago(st.lastCheck))}. Toutes les 15 minutes de 7 h à 22 h, avec une notification pour chaque nouvelle offre.`}</span></div>
    <button class="btn sm" data-action="offers-check">Vérifier maintenant</button></div>
  <div class="toolbar"><a class="btn" href="https://professeur.completude.com/cap" target="_blank" rel="noopener">${icon('share', 16)}Ouvrir mon espace intervenant</a><button class="btn ghost" data-action="offers-prefs">${icon('settings', 16)}Filtres</button></div>
  ${shown.length ? `<div class="offers">${shown.map(o => card(o, fresh.has(o.id))).join('')}</div>`
    : `<div class="welcome"><h3>Aucune offre pour l'instant</h3><p>${st.lastCheck ? 'Dès qu’une offre apparaît dans ton espace intervenant, elle s’affiche ici et tu reçois une notification.' : 'La première vérification n’a pas encore eu lieu.'}</p></div>`}
  ${hidden ? `<p class="hint">${plural(hidden, 'offre masquée')} par tes filtres (incompatibles ou au-delà de ${esc(String(p.maxKm))} km).</p>` : ''}
  ${gone.length ? `<section class="panel"><details><summary>Offres disparues récemment (${gone.length})</summary><ul class="list">${gone.map(o => `<li class="row done"><span class="row-main"><span class="row-title">${esc(o.matiere)} · ${esc(o.niveau)} à ${esc(o.ville)}</span><span class="row-meta">disparue ${esc(ago(o.goneAt))}, sans doute attribuée</span></span></li>`).join('')}</ul></details></section>` : ''}
  <p class="hint">Ces offres contiennent des informations sur des familles : elles restent privées, dans ton compte uniquement.</p>`;
}

register({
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
