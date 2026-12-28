// Ramadan sur l'accueil : tuile, objet de la table et rappel des horaires.
import { dayNo, isOn, moment, reading, toMakeUp } from '../../domain/ramadan.js';
import { today } from '../../data/local.js';
import { alertSource } from '../../ui/alerts.js';
import { ART } from '../../ui/art.js';
import { object, rows } from '../../ui/objects.js';
import { module } from '../../ui/router.js';
import { ramadan, ramadanOn, visible } from './model.js';
import { nowMin, span } from './view.js';

module('ramadan', { group: 'Foi', ic: 'moon', title: 'Ramadan', order: 21, show: visible,
  value: () => { const r = ramadan(), n = dayNo(r, today()); return n < 1 ? `J-${1 - n}` : isOn(r, today()) ? `${n}/${r.length}` : ''; },
  sub: () => { const r = ramadan(), td = today(), n = dayNo(r, td), rd = reading(r, td); return n < 1 ? Object.keys(r.times).length ? 'tout est prêt' : 'ajoute le calendrier' : ramadanOn() ? `${rd.now} pages sur ${rd.today}` : 'jours à rattraper'; } });
object('ramadan', { order: 5, start: true, t: 'Ramadan', col: 'bleu', href: '#ramadan', ok: () => ramadanOn(), get() {
  const r = ramadan(), td = today(), m = moment(r, td, nowMin()), rd = reading(r, td), t = r.times[td];
  const n = dayNo(r, td); if (!isOn(r, td)) return { n: n < 1 ? `J-${1 - n}` : String(toMakeUp(r)), s: n < 1 ? 'avant le Ramadan' : 'jours à rattraper', art: ART.ramadan(), act: ['Ouvrir', 'href="#ramadan"'] };
  return { ...(m?.left != null ? { n: span(m.left), s: m.phase === 'jeune' ? 'avant l’iftar' : 'avant la fin du souhour' } : { n: `${n}/${r.length}`, s: 'jours de Ramadan' }), art: ART.ramadan(),
    more: rows([t?.maghrib && ['Iftar', t.maghrib], t?.isha && ['Isha', t.isha], ['Lecture', `${rd.now} sur ${rd.today} pages`]]), act: ['Ma soirée', 'href="#ramadan"'] };
} });
alertSource(35, (td, nm, out) => {
  const r = ramadan(), n = dayNo(r, td);
  if (n > -10 && n <= r.length && !r.times[n < 1 ? r.start : td]) out.push({ key: `ramadan:${n < 1 ? 'avant' : td}`, lvl: 'info', title: n < 1 ? `Ramadan dans ${1 - n} jour${n < 0 ? 's' : ''}` : 'Horaires du jour manquants', sub: 'Ajoute le calendrier de ta mosquée', href: '#ramadan/horaires' });
});
