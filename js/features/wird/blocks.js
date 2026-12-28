// Wird : lignes à cocher dans la journée.
import { plural } from '../../domain/format.js';
import { fmtPages, fragileToday, plan, revTitle, runs } from '../../domain/wird.js';
import { today } from '../../data/local.js';
import { esc, icon } from '../../ui/dom.js';
import { streakTxt, wird, wirdStarted, wirdStreak } from './model.js';

/* ---------- lignes pour « À faire » / « Aujourd'hui » ---------- */
export function wirdRows(td = today()) {
  if (!wirdStarted()) return [];
  const w = wird(), p = plan(td, w), t = w.time ? +w.time.slice(0, 2) * 60 + +w.time.slice(3) : null;
  const rows = [{ done: p.revDone, t, rank: 2.5, html: `<li class="row${p.revDone ? ' done' : ''}"><button class="check${p.revDone ? ' on' : ''}" data-action="wird-rev" aria-label="Révision faite">${icon('check', 14)}</button>
    <a class="row-main" href="#wird"><span class="row-title">Wird · ${esc(revTitle(p.rev))}</span><span class="row-meta"><span class="tag">Wird</span><span>${p.rev.rest ? `déjà fait : ${esc(runs(p.rev.doneList))}` : fmtPages(p.rev.pages)}</span>${(() => { const s = wirdStreak(w); return s.n ? `<span class="streak">${streakTxt(s)}</span>` : ''; })()}</span></a></li>` }];
  // Rattrapage de série : parties en plus faites aujourd'hui (cochées) et celles encore à faire.
  const k = wirdStreak(w), n = p.groups.length;
  p.extras.forEach(x => rows.push({ done: true, t, rank: 2.55, html: `<li class="row done"><button class="check on" data-action="wird-rev-less" aria-label="Annuler la partie en plus">${icon('check', 14)}</button><a class="row-main" href="#wird"><span class="row-title">Wird · partie en plus ${esc(x.key)} : ${esc(x.from)} → ${esc(x.to)}</span><span class="row-meta"><span class="tag">Wird</span><span>rattrapage / avance</span></span></a></li>` }));
  if (k.catchUp && n > 1) {
    const doneToday = p.revDone ? 1 + p.extras.length : 0;
    for (let i = Math.max(doneToday, 1); i < k.catchUp && i < n; i++) {
      const g = p.groups[(p.todayIdx + i) % n], first = i === Math.max(doneToday, 1);
      rows.push({ done: false, t, rank: 2.55, html: `<li class="row"><button class="check" data-action="${p.revDone && first ? 'wird-rev-more' : 'wird-rev'}" aria-label="Partie de rattrapage faite"${p.revDone && first ? '' : ' disabled'}>${icon('check', 14)}</button><a class="row-main" href="#wird"><span class="row-title">Wird · rattrapage : partie ${esc(g.key)} : ${esc(g.from)} → ${esc(g.to)}</span><span class="row-meta"><span class="tag">Wird</span><span>${p.revDone ? '' : 'après la révision du jour · '}pour garder ta série à ${k.catchStreak} jours</span></span></a></li>` });
    }
  }
  const fd = fragileToday(w, td, p), fr = fd.due;
  if (!fr.length && fd.done) rows.push({ done: true, t, rank: 2.58, html: `<li class="row done"><span class="check on" aria-hidden="true">${icon('check', 14)}</span><a class="row-main" href="#wird"><span class="row-title">Wird · nouvelles portions relues</span><span class="row-meta"><span class="tag">Wird</span><span>7 jours d’affilée</span></span></a></li>` });
  if (fr.length) rows.push({ done: false, t, rank: 2.58, html: `<li class="row"><button class="check" data-action="wird-frag-all" aria-label="Nouvelles portions relues">${icon('check', 14)}</button><a class="row-main" href="#wird"><span class="row-title">Wird · ${plural(fr.length, 'nouvelle portion', 'nouvelles portions')} à relire</span><span class="row-meta"><span class="tag">Wird</span><span>${esc([...new Set(fr.map(x => x.u.label.split(' — ')[0]))].join(', '))}</span></span></a></li>` });
  if (p.consolidation) rows.push({ done: !!((w.log || {})[td] || {}).conso, t, rank: 2.6, html: `<li class="row"><button class="check${((w.log || {})[td] || {}).conso ? ' on' : ''}" data-action="wird-conso" aria-label="Consolidation faite">${icon('check', 14)}</button><a class="row-main" href="#wird"><span class="row-title">Wird · consolidation de la semaine</span><span class="row-meta"><span class="tag">Wird</span><span>${plural(p.week.length, 'portion')} à réciter, pas de nouvelle portion</span></span></a></li>` });
  else if (p.news.length || p.newDone) rows.push({ done: p.newDone, t, rank: 2.6, html: `<li class="row${p.newDone ? ' done' : ''}"><span class="ring" style="--p:${p.newDone ? 100 : 0}" aria-hidden="true"></span><a class="row-main" href="#wird"><span class="row-title">Wird · nouvelle portion : ${esc(p.newDone ? 'acquise' : p.news.map(u => u.label).join(' + '))}</span><span class="row-meta"><span class="tag">Wird</span><span>${p.newDone ? 'Bravo, elle rejoint ta révision' : `${p.news.map(u => `${p.halfMode ? '' : u.vs + ', '}${u.where}`).join(' ; ')}`}</span></span></a></li>` });
  return rows;
}
