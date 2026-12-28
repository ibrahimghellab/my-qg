// Papiers et échéances : ce qui a une date limite, avec reprogrammation annuelle.
import { fmtDM, fmtDMY, fmtShort, jLabel, plural } from '../../domain/format.js';
import { diffDays, nextAfter } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { alertSource } from '../../ui/alerts.js';
import { ART } from '../../ui/art.js';
import { esc, icon, toast } from '../../ui/dom.js';
import { kind } from '../../ui/kinds.js';
import { backLink, emptyBox, exChip, hero, newBtn } from '../../ui/kit.js';
import { object, rows } from '../../ui/objects.js';
import { module, route } from '../../ui/router.js';

alertSource(70, (td, nm, out) => {
  S.all('deadline').filter(d => !d.done && d.date).forEach(d => {
    const n = diffDays(td, d.date);
    if (n < 0) out.push({ key: `dl:${d.id}:${d.date}`, lvl: 'crit', title: d.title, sub: 'Échéance dépassée depuis le ' + fmtDM(d.date) });
    else if (n <= Math.min(+d.remindDays || 7, 7)) out.push({ key: `dl:${d.id}:${d.date}`, lvl: n <= 1 ? 'warn' : 'info', title: d.title, sub: n === 0 ? "Échéance aujourd'hui" : `Échéance dans ${n} jour${n > 1 ? 's' : ''}` });
  });
});

kind('deadline', ['Nouvelle échéance', "Modifier l'échéance"], {
  label: 'échéance', fem: true,
  fields: () => [
    { k: 'title', label: 'Quoi', required: true, full: true, placeholder: 'Ex. Déclaration d’impôts, Passeport expire' },
    { k: 'date', label: 'Date limite', type: 'date', required: true },
    { k: 'org', label: 'Organisme', optional: true, placeholder: 'CAF, impots.gouv…' },
    { k: 'remindDays', label: 'Me prévenir', type: 'select', options: [['1', '1 jour avant'], ['3', '3 jours avant'], ['7', '1 semaine avant'], ['14', '2 semaines avant'], ['30', '1 mois avant'], ['60', '2 mois avant']], default: '7' },
    { k: 'recur', label: 'Répétition', type: 'select', options: [['', 'Une seule fois'], ['monthly', 'Tous les mois'], ['yearly', 'Tous les ans']] },
    { k: 'notes', label: 'Notes, documents à prévoir', type: 'textarea', full: true, optional: true },
  ],
  defaults: { done: false },
});
const nextPapers = () => S.all('deadline').filter(d => !d.done && d.date).sort((a, b) => a.date.localeCompare(b.date));

object('papiers', { order: 100, t: 'Papiers', col: 'bleu', href: '#papiers', ok: () => nextPapers().length > 0, get() {
  const td = today(), l = nextPapers(), k = l.filter(d => diffDays(td, d.date) <= 30).length;
  return { n: String(k), s: 'à faire dans les 30 jours', art: ART.papiers(), hot: l.some(d => d.date < td), more: rows(l.slice(0, 3).map(d => [d.title, d.date < td ? 'dépassé' : fmtShort(d.date)])), act: ['Ajouter', 'data-action="new" data-kind="deadline"'] };
} });

/* ---------- papiers ---------- */
const MO = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
/** Frise des 6 prochains mois : chaque échéance à sa place, en alternant au-dessus et en dessous. */
function frise(open, td) {
  const span = 183, items = open.filter(d => d.date >= td && diffDays(td, d.date) <= span).slice(0, 8);
  if (!items.length) return '';
  const pos = d => Math.max(3, Math.min(97, diffDays(td, d) / span * 100));
  // Placement des libellés sur 4 lignes (2 au-dessus, 2 en dessous) pour qu'ils ne se chevauchent pas.
  const lanes = [[], [], [], []], order = [1, 2, 0, 3], W = 330;
  const marks = items.map(d => { const n = diffDays(td, d.date), c = n <= 15 ? 'var(--amber)' : n <= 45 ? 'var(--accent)' : 'var(--muted)', x = pos(d.date);
    const t = d.title.length > 18 ? d.title.slice(0, 17) + '…' : d.title, w = Math.max(48, t.length * 6.6) / W * 100;
    const al = x < 14 ? 'l' : x > 86 ? 'r' : 'c', [lo, hi] = al === 'l' ? [x - 2, x + w] : al === 'r' ? [x - w, x + 2] : [x - w / 2, x + w / 2];
    const k = order.find(k => lanes[k].every(([a, b]) => hi + 2 < a || lo > b + 2)); if (k == null) return `<i class="fr-d" style="left:${x}%;background:${c}"></i>`;
    lanes[k].push([lo, hi]);
    return `<button class="fr-l a${al} k${k}" style="left:${x}%" data-action="edit" data-id="${esc(d.id)}"><b>${esc(t)}</b><span>${+d.date.slice(8)} ${MO[+d.date.slice(5, 7) - 1]}</span></button><i class="fr-d" style="left:${x}%;background:${c}"></i><i class="fr-s k${k}" style="left:${x}%"></i>`; }).join('');
  const months = Array.from({ length: 6 }, (_, k) => { const m = (+td.slice(5, 7) - 1 + k + 1) % 12, y = +td.slice(0, 4) + Math.floor((+td.slice(5, 7) + k) / 12), first = `${y}-${String(m + 1).padStart(2, '0')}-01`; return `<span style="left:${pos(first)}%">${MO[m]}</span>`; }).join('');
  return `<section class="panel"><div class="panel-h"><h3>Les 6 prochains mois</h3></div><div class="fr"><div class="fr-line"></div><i class="fr-now"></i>${marks}</div><div class="fr-m">${months}</div></section>`;
}
function renderPapers() {
  const td = today();
  const ds = S.all('deadline').sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  let html = `${backLink()}<div class="toolbar">${newBtn('deadline', 'Nouvelle échéance')}</div>`;
  if (!ds.length) return html + emptyBox('Aucune échéance', 'Note ici tout ce qui a une date limite : déclaration d’impôts, dossier CAF, renouvellement du passeport ou de la carte Vitale, fin de bail, contrôle technique… Tu es prévenu à l’avance, et les échéances annuelles se reprogramment toutes seules.');
  const open = ds.filter(d => !d.done), done = ds.filter(d => d.done).slice(-15).reverse();
  const groups = [
    ['Dépassées', open.filter(d => d.date < td), 'crit'],
    ['Dans les 30 jours', open.filter(d => d.date >= td && diffDays(td, d.date) <= 30)],
    ['Plus tard', open.filter(d => diffDays(td, d.date) > 30)],
  ].filter(g => g[1].length);
  const row = d => {
    const n = diffDays(td, d.date);
    return `<li class="row${d.done ? ' done' : ''}"><button class="check${d.done ? ' on' : ''}" data-action="toggle-deadline" data-id="${esc(d.id)}" aria-label="${d.done ? 'Rouvrir' : 'Marquer comme faite'}">${icon('check', 14)}</button>
      <button class="row-main" data-action="edit" data-id="${esc(d.id)}"><span class="row-title">${esc(d.title)}</span><span class="row-meta">${esc(fmtDMY(d.date))}${d.org ? ' · ' + esc(d.org) : ''}${d.recur ? ` · <span class="tag">${d.recur === 'yearly' ? 'chaque année' : 'chaque mois'}</span>` : ''}${exChip(d)}</span></button>
      ${d.done ? '' : `<span class="jbadge${n <= 7 ? ' hot' : ''}">${n < 0 ? 'Dépassée' : jLabel(n)}</span>`}</li>`;
  };
  const nx = open.find(d => d.date >= td), late = open.filter(d => d.date < td).length, soon = open.filter(d => d.date >= td && diffDays(td, d.date) <= 30).length;
  if (open.length) html = `${backLink()}` + hero({ eyebrow: late ? `${plural(late, 'échéance dépassée', 'échéances dépassées')}` : 'Prochaine échéance', tone: late ? 'bad' : nx && diffDays(td, nx.date) <= 7 ? 'warn' : '',
    value: nx ? (diffDays(td, nx.date) === 0 ? "Aujourd'hui" : `J-${diffDays(td, nx.date)}`) : '—', sub: nx ? `<b>${esc(nx.title)}</b> · ${esc(fmtDMY(nx.date))}${soon > 1 ? ` · ${plural(soon, 'échéance')} dans les 30 jours` : ''}` : '',
    extra: nx ? `<div class="acts"><button class="btn" data-action="toggle-deadline" data-id="${esc(nx.id)}">${icon('check', 16)}C’est fait</button><button class="btn ghost" data-action="edit" data-id="${esc(nx.id)}">Détails</button></div>` : '' }) + frise(open, td) + `<div class="toolbar">${newBtn('deadline', 'Nouvelle échéance')}</div>`;
  html += `<section class="panel">${groups.length ? groups.map(([t, arr, cls]) => `<h4 class="group-h ${cls || ''}">${t}<span class="mono">${arr.length}</span></h4><ul class="list">${arr.map(row).join('')}</ul>`).join('') : '<p class="empty">Rien en attente.</p>'}</section>`;
  if (done.length) html += `<section class="panel"><details><summary>Faites (${done.length})</summary><ul class="list">${done.map(row).join('')}</ul></details></section>`;
  return html;
}

route('papiers', { title: 'Papiers', render: renderPapers, add: () => ({ kind: 'deadline', label: 'Nouvelle échéance' }) });
module('papiers', { group: 'Organisation', ic: 'file', title: 'Papiers', order: 70, value: () => { const n = S.all('deadline').filter(d => !d.done && d.date).sort((a, b) => a.date.localeCompare(b.date))[0]; return n ? (diffDays(today(), n.date) < 0 ? 'Dépassée' : 'J-' + diffDays(today(), n.date)) : ''; },
  alert: () => S.all('deadline').some(d => !d.done && d.date && diffDays(today(), d.date) <= 15), sub: () => { const n = S.all('deadline').filter(d => !d.done && d.date && diffDays(today(), d.date) <= 30).length; return n ? `${plural(n, 'échéance')} dans les 30 jours` : 'Papiers à renouveler'; } });

register({
  'toggle-deadline': async el => {
    const d = S.get(el.dataset.id); if (!d) return;
    if (!d.done && d.recur) {
      const next = nextAfter(d.date, d.recur);
      await S.save({ ...d, date: next, lastDone: today() });
      toast(`Fait. Prochaine échéance : ${fmtDMY(next)}`);
    } else await S.save({ ...d, done: !d.done, doneAt: d.done ? null : new Date().toISOString() });
  },
});
