// Alertes affichées dans l'appli (cloche) et pastille sur l'icône.
import * as S from './store.js';
import { today, nowMin, fmtDM, ls } from './util.js';
import { toMin, reminderDueOn, slotsOn, diffDays, eventOccursOn, budgetLevels } from './schedule.js';
import { newOffers } from './views/offers.js';

export function computeAlerts() {
  const td = today(), nm = nowMin(), out = [];
  S.all('task').filter(t => !t.done && t.due).forEach(t => {
    if (t.due < td) out.push({ key: 'late:' + t.id + ':' + t.due, lvl: 'crit', title: t.title, sub: 'En retard depuis le ' + fmtDM(t.due), id: t.id, act: 'toggle-task' });
    else if (t.due === td && t.time && toMin(t.time) <= nm) out.push({ key: 'due:' + t.id + ':' + td, lvl: 'warn', title: t.title, sub: 'Prévu à ' + t.time, id: t.id, act: 'toggle-task' });
  });
  S.all('reminder').filter(r => reminderDueOn(r, td) && r.lastDone !== td && toMin(r.time) <= nm).forEach(r => {
    out.push({ key: 'rem:' + r.id + ':' + td, lvl: 'warn', title: r.title, sub: 'Rappel de ' + r.time, id: r.id, act: 'done-reminder' });
  });
  slotsOn(S.all('course'), td).forEach(({ c, s }) => {
    const st = toMin(s.start), en = toMin(s.end) ?? st + 60;
    if (st - nm > 0 && st - nm <= 60) out.push({ key: `course:${c.id}:${td}:${s.start}`, lvl: 'info', title: c.title, sub: `Commence dans ${st - nm} min${(s.place || c.place) ? ' · ' + (s.place || c.place) : ''}` });
    else if (nm >= st && nm < en) out.push({ key: `now:${c.id}:${td}:${s.start}`, lvl: 'info', title: c.title, sub: `En cours jusqu'à ${s.end}` });
  });
  S.all('event').filter(e => !e.allDay && e.start && eventOccursOn(e, td)).forEach(e => {
    const st = toMin(e.start), en = toMin(e.end) ?? st + 60;
    if (st - nm > 0 && st - nm <= 60) out.push({ key: `ev:${e.id}:${td}`, lvl: 'warn', title: e.title, sub: `Dans ${st - nm} min${e.place ? ' · ' + e.place : ''}` });
    else if (nm >= st && nm < en) out.push({ key: `evnow:${e.id}:${td}`, lvl: 'info', title: e.title, sub: `En cours${e.end ? " jusqu'à " + e.end : ''}` });
  });
  S.all('exam').forEach(e => {
    const d = e.date ? diffDays(td, e.date) : -1;
    if (d === 0 || d === 1) out.push({ key: `exam:${e.id}:${td}`, lvl: 'warn', title: e.title, sub: d === 0 ? `Examen aujourd'hui${e.time ? ' à ' + e.time : ''}` : `Examen demain${e.time ? ' à ' + e.time : ''}` });
  });
  budgetLevels(S.all('expense'), S.settings(), td).forEach(b => out.push({ key: `budget:${b.cat}:${td.slice(0, 7)}:${b.thr}`, lvl: b.thr === 100 ? 'crit' : 'warn', title: `${b.cat === '_total' ? 'Budget du mois' : b.cat} : ${b.thr === 100 ? 'plafond dépassé' : '80 % du plafond'}`, sub: `${Math.round(b.spent)} € sur ${Math.round(b.cap)} €`, href: '#budget' }));
  S.all('deadline').filter(d => !d.done && d.date).forEach(d => {
    const n = diffDays(td, d.date);
    if (n < 0) out.push({ key: `dl:${d.id}:${d.date}`, lvl: 'crit', title: d.title, sub: 'Échéance dépassée depuis le ' + fmtDM(d.date) });
    else if (n <= Math.min(+d.remindDays || 7, 7)) out.push({ key: `dl:${d.id}:${d.date}`, lvl: n <= 1 ? 'warn' : 'info', title: d.title, sub: n === 0 ? "Échéance aujourd'hui" : `Échéance dans ${n} jour${n > 1 ? 's' : ''}` });
  });
  newOffers().forEach(o => out.push({ key: `offer:${o.id}`, lvl: 'warn', title: `Offre : ${o.matiere} · ${o.niveau}`, sub: `${o.ville} (${String(o.distanceKm).replace('.', ',')} km) · ${o.frequence || ''}`, href: '#offres' }));
  const order = { crit: 0, warn: 1, info: 2 };
  return out.sort((a, b) => order[a.lvl] - order[b.lvl]);
}

const dismissed = () => { const d = ls.get('qg-dismissed', { date: '', keys: [] }); return d.date === today() ? d.keys : []; };
export const isDismissed = k => dismissed().includes(k);
export const dismiss = keys => ls.set('qg-dismissed', { date: today(), keys: [...new Set([...dismissed(), ...keys])] });
export const activeAlerts = () => { const dk = dismissed(); return computeAlerts().filter(a => !dk.includes(a.key)); };

/** Pastille sur l'icône de l'appli (iOS 16.4+ une fois installée). */
export function updateAppBadge() {
  const n = activeAlerts().filter(a => a.lvl !== 'info').length;
  try { if ('setAppBadge' in navigator) n ? navigator.setAppBadge(n) : navigator.clearAppBadge(); } catch {}
  return n;
}
