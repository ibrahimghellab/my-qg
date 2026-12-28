// Panneau des notifications (cloche) et pastille.
import { pushState } from '../data/push.js';
import { register } from '../ui/actions.js';
import { activeAlerts, dismiss, updateAppBadge } from '../ui/alerts.js';
import { $, esc } from '../ui/dom.js';

function renderNotifs() {
  const al = activeAlerts();
  const ps = pushState();
  let h = al.length ? `<div><button class="link" data-action="dismiss-all">Tout masquer pour aujourd'hui</button></div>` + al.map(a => `<div class="alert ${a.lvl}"><span class="lvl"></span><div class="alert-main"><b>${esc(a.title)}</b><span>${esc(a.sub)}</span>
      <div class="alert-acts">${a.act ? `<button class="btn sm" data-action="${a.act}" data-id="${esc(a.id)}">C'est fait</button>` : ''}${a.href ? `<a class="btn sm" href="${a.href}" data-action="close-notifs">Voir</a>` : ''}<button class="btn sm ghost" data-action="dismiss" data-key="${esc(a.key)}">Masquer</button></div></div></div>`).join('')
    : `<p class="empty">Rien à signaler. Les tâches en retard, les rappels arrivés à l'heure, les cours qui commencent et les échéances proches apparaissent ici.</p>`;
  h += `<div class="push-box"><b>Notifications sur le téléphone</b><span>${esc(ps.label)}</span><a class="btn sm ghost" href="#reglages" data-action="close-notifs">Réglages</a></div>`;
  $('#notifBody').innerHTML = h;
}
function openNotifs() { renderNotifs(); $('#notif').hidden = false; $('#scrim').hidden = false; }
export function closeNotifs() { $('#notif').hidden = true; $('#scrim').hidden = true; }
export const notifsOpen = () => !$('#notif').hidden;

/** À chaque affichage : le nombre sur la cloche, et le panneau s'il est ouvert. */
export function updateNotifs() {
  const n = updateAppBadge(), b = $('#badge');
  b.hidden = !n; b.textContent = n;
  $('#bellBtn').setAttribute('aria-label', n ? `Notifications (${n} à traiter)` : 'Notifications');
  if (notifsOpen()) renderNotifs();
}

register({
  'open-notifs': () => { openNotifs(); return false; },
  'close-notifs': () => { closeNotifs(); return false; },
  'dismiss': el => dismiss([el.dataset.key]),
  'dismiss-all': () => dismiss(activeAlerts().map(x => x.key)),
}, { noUndo: true });
