// Papiers et échéances : ce qui a une date limite, avec reprogrammation annuelle.
import * as S from '../store.js';
import { esc, icon, today, fmtDMY, plural, toast } from '../util.js';
import { diffDays, nextAfter } from '../schedule.js';
import { register } from '../actions.js';
import { route, module } from '../router.js';
import { emptyBox, newBtn, jLabel, exChip } from './common.js';
import { backLink, hero } from './kit.js';

/* ---------- papiers ---------- */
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
    value: nx ? (diffDays(td, nx.date) === 0 ? "Aujourd'hui" : `J-${diffDays(td, nx.date)}`) : '—', sub: nx ? `<b>${esc(nx.title)}</b> · ${esc(fmtDMY(nx.date))}${soon > 1 ? ` · ${plural(soon, 'échéance')} dans les 30 jours` : ''}` : '' }) + `<div class="toolbar">${newBtn('deadline', 'Nouvelle échéance')}</div>`;
  html += `<section class="panel">${groups.length ? groups.map(([t, arr, cls]) => `<h4 class="group-h ${cls || ''}">${t}<span class="mono">${arr.length}</span></h4><ul class="list">${arr.map(row).join('')}</ul>`).join('') : '<p class="empty">Rien en attente.</p>'}</section>`;
  if (done.length) html += `<section class="panel"><details><summary>Faites (${done.length})</summary><ul class="list">${done.map(row).join('')}</ul></details></section>`;
  return html;
}

route('papiers', { title: 'Papiers', render: renderPapers, add: () => ({ kind: 'deadline', label: 'Nouvelle échéance' }) });
module('papiers', { group: 'Organisation', ic: 'file', title: 'Papiers et échéances', order: 70, sub: () => { const n = S.all('deadline').filter(d => !d.done && d.date && diffDays(today(), d.date) <= 30).length; return n ? `${plural(n, 'échéance')} dans les 30 jours` : 'Papiers à renouveler'; } });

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
