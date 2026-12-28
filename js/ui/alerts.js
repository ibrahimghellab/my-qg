// Alertes affichées dans l'appli (cloche) et pastille sur l'icône.
import { ls, nowMin, today } from '../data/local.js';

const sources = [];
/** Un module déclare ses alertes : fn(jour, minute, out) ajoute { key, lvl: 'crit'|'warn'|'info', title, sub, href | id + act }. */
export const alertSource = (order, fn) => { sources.push({ order, fn }); sources.sort((a, b) => a.order - b.order); };

function computeAlerts() {
  const td = today(), nm = nowMin(), out = [], rank = { crit: 0, warn: 1, info: 2 };
  sources.forEach(s => s.fn(td, nm, out));
  return out.sort((a, b) => rank[a.lvl] - rank[b.lvl]);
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
