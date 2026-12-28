// « Complétude » : offres de cours (toutes les 2 min), élèves, heures et paie relevés dans l'espace intervenant.
import { plural } from '../../domain/format.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, icon, toast } from '../../ui/dom.js';
import { module, route } from '../../ui/router.js';
import { openForm, subnav } from '../../ui/sheet.js';
import { geocode, geocodePlaces, needGeocode } from './geocode.js';
import { COL, mountOffersMap, view } from './map.js';
import { activeOffers, ago, bestKm, daysText, dists, fitOf, fitText, kmS, markSeen, newOffers, passes, placeOf, places, prefs } from './model.js';
import { renderPay, renderStudents } from './students.js';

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
function renderOffers(arg) {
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

register({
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
}, { noUndo: true });

route('offres', { title: 'Complétude', render: renderOffers, mount: mountOffersMap });
module('offres', { group: 'Travail et études', ic: 'search', title: 'Complétude', order: 10, value: () => String(activeOffers().length), show: () => !!(S.get('completude-status') || activeOffers().length), badge: () => newOffers().length || '',
  sub: () => { const nOff = activeOffers().length, nNew = newOffers().length, nStu = S.all('cplstudent').filter(x => x.active !== false).length;
    return [nNew ? `${nNew} nouvelle${nNew > 1 ? 's' : ''}` : nOff ? plural(nOff, 'offre') : 'aucune offre', nStu ? plural(nStu, 'élève') : ''].filter(Boolean).join(' · '); } });
