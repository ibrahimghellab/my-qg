// Salle : séances passées.
import { plural } from '../../domain/format.js';
import { exTimes, hms } from '../../domain/gym.js';
import { goalKey } from '../../domain/schedule.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, icon, toast } from '../../ui/dom.js';
import { closeSheet, confirmSheet, openSheet } from '../../ui/sheet.js';
import { GOAL_ID, gymAverages, hm, liveSession, load, programs, sessions } from './model.js';

export function renderHistory() {
  const list = sessions();
  if (!list.length) return `<div class="welcome"><h3>Pas encore de séance</h3><p>Tes séances terminées apparaîtront ici, avec les charges et les répétitions.</p></div>`;
  const all = gymAverages(), byProg = programs().map(p => ({ p, a: gymAverages(p.id) })).filter(x => x.a);
  const stats = all ? `<section class="panel"><div class="panel-h"><h3>Durée moyenne</h3><span class="n">${plural(all.n, 'séance')}</span></div>
    <div class="stat-row"><div class="stat"><b class="mono">${esc(hm(all.mins))}</b><span>par séance</span></div><div class="stat"><b class="mono">${esc(hms(all.perSet * 1000))}</b><span>par série (repos compris)</span></div>${all.restPct != null ? `<div class="stat"><b class="mono">${all.restPct} %</b><span>du temps en repos</span></div>` : ''}</div>
    ${byProg.length > 1 ? `<ul class="list">${byProg.map(({ p, a }) => `<li class="row"><span class="row-main"><span class="row-title">${esc(p.title)}</span><span class="row-meta">${plural(a.n, 'séance')}</span></span><b class="mono">${esc(hm(a.mins))}</b></li>`).join('')}</ul>` : ''}</section>` : '';
  return stats + `<ul class="list panel">${list.slice(0, 60).map(s => {
    const sets = (s.ex || []).flatMap(e => (e.sets || []).filter(t => t.ok));
    return `<li class="row"><button class="row-main" data-action="gym-sess" data-id="${esc(s.id)}"><span class="row-title">${esc(s.title)}</span><span class="row-meta"><span>${esc(new Date(s.date + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }))}</span><span>${icon('clock', 12)} ${esc(s.durationSec ? hms(s.durationSec * 1000) : (s.minutes || 0) + ' min')}</span><span>${plural(sets.length, 'série')}</span></span></button></li>`;
  }).join('')}</ul>`;
}

register({
  'gym-sess': el => {
    const s = S.get(el.dataset.id); if (!s) return;
    // Temps par exercice recalculés depuis les séries ; masqués si la séance a été corrigée après coup (horaires de saisie faux).
    const tl = s.edited ? [] : exTimes(s).length ? exTimes(s) : s.exTimes || [];
    openSheet(`<h2>${esc(s.title)}</h2><p class="muted">${esc(new Date(s.date + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }))} · ${icon('clock', 12)} ${esc(s.durationSec ? hms(s.durationSec * 1000) : (s.minutes || 0) + ' min')}${s.restSec ? ` · dont ${esc(hms(s.restSec * 1000))} de repos` : ''}</p>
      ${tl.length ? `<ul class="list">${tl.map(x => `<li class="row"><span class="row-main"><span class="row-title">${esc(x.name)}</span><span class="row-meta">${plural(x.sets, 'série')}</span></span><b class="mono">${esc(hms(x.sec * 1000))}</b></li>`).join('')}</ul>` : ''}
      ${(s.ex || []).map(e => { const ok = (e.sets || []).filter(t => t.ok); return `<p><b>${esc(e.name)}</b><br><span class="muted">${ok.length ? ok.map(t => `${t.r} × ${esc(load(e, t.w))}`).join(' · ') : 'pas fait'}</span>${e.sessNote ? `<br><span class="hint">${icon('note', 14)} ${esc(e.sessNote)}</span>` : ''}</p>`; }).join('')}
      <div class="acts"><button class="btn ghost" data-action="gym-sess-del" data-id="${esc(s.id)}">Supprimer</button><button class="btn ghost" data-action="gym-redo" data-id="${esc(s.id)}"${liveSession() ? ' disabled' : ''}>Refaire cette séance</button><button class="btn" data-action="close-sheet">Fermer</button></div>`);
  },
  'gym-sess-del': async el => {
    const s = S.get(el.dataset.id); if (!s) return;
    if (!(await confirmSheet('Supprimer cette séance ?', 'Elle sera retirée de l’historique et des calories.', 'Supprimer'))) return;
    if (s.workoutId) await S.remove(s.workoutId);
    const g = S.get(GOAL_ID); if (g) { const k = goalKey(g, s.date); await S.save({ ...g, log: { ...(g.log || {}), [k]: Math.max(0, (+(g.log || {})[k] || 0) - 1) } }); }
    await S.remove(s.id); closeSheet(); toast('Séance supprimée');
  },
});
