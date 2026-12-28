// Offres : objet de la table et alerte de nouvelle offre.
import { today } from '../../data/local.js';
import { alertSource } from '../../ui/alerts.js';
import { ART } from '../../ui/art.js';
import { dayWord, mod, object, rows } from '../../ui/objects.js';
import * as D from '../study/model.js';
import { activeOffers, bestKm, fitOf, newOffers } from './model.js';

alertSource(80, (td, nm, out) => {
  newOffers().forEach(o => out.push({ key: `offer:${o.id}`, lvl: 'warn', title: `Offre : ${o.matiere} · ${o.niveau}`, sub: `${o.ville} (${String(o.distanceKm).replace('.', ',')} km) · ${o.frequence || ''}`, href: '#offres' }));
});

const km = v => String(Math.round(v * 10) / 10).replace('.', ',') + ' km';

object('offres', { order: 70, start: true, t: 'Complétude', col: 'gris', href: '#offres', ok: () => mod('offres').show(), get() {
  const all = activeOffers(), nw = newOffers(), near = [...all].sort((a, b) => bestKm(a) - bestKm(b))[0], f = near && fitOf(near).first;
  return { n: String(nw.length || all.length), s: nw.length ? `nouvelle${nw.length > 1 ? 's' : ''} offre${nw.length > 1 ? 's' : ''} de cours` : all.length > 1 ? 'offres de cours' : all.length ? 'offre de cours' : 'offre pour l’instant', art: ART.offres(), hot: nw.length > 0,
    more: near ? rows([['La plus proche', isFinite(bestKm(near)) ? km(bestKm(near)) : near.ville], [near.matiere, near.niveau], f && ['Dans ton agenda', `${dayWord(f.d, today())} ${D.hhmm(f.at).replace(/^0/, '')}`]]) : '', act: all.length ? ['Voir la carte', 'data-action="table-map"'] : null };
} });
