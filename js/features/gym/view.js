// « Salle » : programmes de musculation, séance en direct (séries, charges, repos), historique et progression.
// Une séance terminée crée une activité « Musculation » (calories) et compte pour l'objectif « 3 séances par semaine ».
// Bibliothèque : chaque exercice est une fiche « gymex » (id gx-<exId> : nom, réglages, technique). Un programme ne garde
// que des références { exId, sets, reps } ; la charge de départ vient de l'historique de l'exercice.
import { plural } from '../../domain/format.js';
import { MUSCLES, doneSets, n2, restOf } from '../../domain/gym.js';
import { diffDays } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, icon } from '../../ui/dom.js';
import { module, route } from '../../ui/router.js';
import { subnav } from '../../ui/sheet.js';
import { renderExercises } from './exercises.js';
import { renderHistory } from './history.js';
import { renderLive } from './live.js';
import { ZONE, advice, ago, durMin, fmtD, fmtKg, fmtRest, gymAverages, hm, kgFmt, library, linesOf, liveSession, load, mondayOf, muscleOf, programs, runsOf, sessions, startW, suggestion, volOf, weekCount, weekGoal } from './model.js';

const TABS = [['salle', 'Séances'], ['salle/exercices', 'Exercices'], ['salle/historique', 'Historique']];

/* ---------- vues ---------- */
function renderGym(arg) {
  const head = `<a class="back" href="#plus">${icon('chev-l', 16)}Modules</a>${arg === 'seance' ? '' : subnav(TABS, arg ? 'salle/' + arg : 'salle')}`;
  if (arg === 'seance') return head + renderLive();
  if (arg === 'historique') return head + renderHistory();
  if (arg === 'exercices') return head + renderExercises();
  return head + renderHome();
}

function renderHome() {
  const live = liveSession(), wk = weekCount(), goal = weekGoal();
  let h = live ? `<a class="banner offer-banner" href="#salle/seance">${icon('flame', 20)}<div><b>Séance en cours : ${esc(live.title)}</b><span>Reprendre</span></div>${icon('chev-r', 18)}</a>` : '';
  const dots = Array.from({ length: Math.max(goal, wk) }, (_, i) => `<span class="gw-dot${i < wk ? ' on' : ''}">${i < wk ? icon('check', 15) : ''}</span>`).join('');
  h += `<section class="panel"><div class="gw"><div class="gw-dots">${dots}</div><div class="gw-txt"><b>${wk >= goal ? 'Objectif tenu cette semaine' : `Objectif ${plural(goal, 'séance')}`}</b><span class="muted">${wk >= goal ? 'Bravo, tout ce qui vient en plus est du bonus.' : `encore ${goal - wk} d’ici dimanche (grappling compté à part)`}</span></div></div></section>`;
  h += lastPanel() + musclePanel() + progressPanel();
  const sg = !live && suggestion();
  if (sg) h += `<section class="panel gym-suggest"><div class="panel-h"><h3>Séance suggérée : ${esc(sg.p.title)}</h3></div>
    <p class="muted">${sg.last ? `Dernière fois ${esc(ago(sg.last.date))} : c'est celle que tu n'as pas faite depuis le plus longtemps.` : 'Tu ne l’as encore jamais faite.'}</p>
    <div class="acts"><button class="btn" data-action="gym-start" data-id="${esc(sg.p.id)}">${icon('flame', 16)}Commencer ${esc(sg.p.title)}</button></div></section>`;
  h += `<div class="acts"><button class="btn ghost" data-action="gym-compose"${live ? ' disabled' : ''}>${icon('plus', 16)}Composer une séance</button></div>`;
  const progs = programs();
  h += progs.map(p => {
    const last = sessions().find(s => s.progId === p.id);
    return `<section class="panel gym-prog"><div class="panel-h"><h3>${esc(p.title)}</h3><button class="link" data-action="gym-prog-edit" data-id="${esc(p.id)}">Modifier</button></div>
      <p class="row-meta"><span>${plural(linesOf(p).length, 'exercice')}</span><span>${last ? `dernière fois ${esc(ago(last.date))}` : 'jamais faite'}</span>${(() => { const a = gymAverages(p.id); return a ? `<span>${icon('clock', 12)} ${esc(hm(a.mins))} en moyenne</span>` : ''; })()}</p>
      <ul class="list sortable" data-sort-p="${esc(p.id)}">${linesOf(p).map((ex, i) => { const a = advice(ex, i === 0); return `<li class="row" data-sort-id="${esc(ex.id)}"><button class="row-main" data-action="gym-ex-edit" data-p="${esc(p.id)}" data-id="${esc(ex.id)}"><span class="row-title">${esc(ex.name)}</span><span class="row-meta"><span class="mono">${esc(String(ex.sets || 3))} × ${esc(String(ex.reps || '10'))}</span><span>${esc(load(ex, startW(ex, i === 0)))}</span><span>repos ${fmtRest(restOf(ex))}</span>${a ? `<span class="tag ok">${esc('à monter')}</span>` : ''}${ex.note ? `<span>${esc(ex.note)}</span>` : ''}</span></button></li>`; }).join('')}</ul>
      ${linesOf(p).length > 1 ? '<p class="hint">Reste appuyé sur un exercice puis fais-le glisser pour changer l’ordre.</p>' : ''}
      <div class="acts"><button class="btn" data-action="gym-start" data-id="${esc(p.id)}"${live ? ' disabled' : ''}>${icon('flame', 16)}Commencer</button><button class="btn ghost sm" data-action="gym-ex-add" data-p="${esc(p.id)}">${icon('plus', 14)}Ajouter des exercices</button></div></section>`;
  }).join('');
  h += `<div class="acts"><button class="btn ghost" data-action="gym-prog-add">Nouvelle séance habituelle (vide)</button></div>`;
  return h;
}
function lastPanel() {
  const all = sessions(), s = all[0]; if (!s) return '';
  const prev = all.find(x => x !== s && x.progId && x.progId === s.progId), v = volOf(s), pv = prev ? volOf(prev) : 0;
  const sets = doneSets(s), exN = (s.ex || []).filter(e => (e.sets || []).some(t => t.ok)).length;
  const recs = (s.ex || []).map(e => {
    const runs = runsOf(e.exId), mine = runs.find(r => r.s === s); if (!mine || mine.w == null) return null;
    const before = runs.filter(r => (r.s.endedAt || 0) < (s.endedAt || 0) && r.w != null); if (!before.length) return null;
    const best = Math.max(...before.map(r => r.w)); return mine.w > best ? { e, w: mine.w, d: mine.w - best, reps: Math.max(...mine.ok.map(t => +t.r || 0)) } : null;
  }).filter(Boolean);
  const tile = (ic, l, val, sub) => `<div class="k-tile"><span class="k-tl">${icon(ic, 15)}${l}</span><b class="k-tv">${val}</b><span class="k-ts">${sub}</span></div>`;
  return `<section class="panel"><div class="panel-h"><h3>Dernière séance</h3><span class="n">${esc(fmtD(s.date))}${durMin(s) ? ' · ' + esc(hm(durMin(s))) : ''}</span></div>
    <div class="gl-t">${esc(s.title || 'Séance')}</div>
    <div class="k-tiles">${tile('dumbbell', 'Volume', v ? kgFmt(v) : '—', pv && v ? `${v >= pv ? '+' : '−'}${Math.abs(Math.round((v - pv) / pv * 100))} % vs la précédente` : 'charge × répétitions')}${tile('list', 'Séries', sets, plural(exN, 'exercice'))}</div>
    ${recs.length ? `<ul class="list k-list">${recs.map(r => `<li class="row k-row"><span class="gl-star">${icon('star', 16)}</span><span class="row-main"><span class="row-title">${esc(r.e.name)} · ${esc(load(r.e, r.w))}${r.reps ? ' × ' + r.reps : ''}</span><span class="row-meta">record · +${esc(fmtKg(r.d))} kg</span></span></li>`).join('')}</ul>` : ''}</section>`;
}
/** Séries réussies par muscle cette semaine, avec la zone conseillée (10 à 20 séries). */
function musclePanel() {
  const m = mondayOf(today()), cnt = {};
  sessions().filter(x => x.date >= m).forEach(x => (x.ex || []).forEach(e => { const k = muscleOf(e.exId, e.name); if (k) cnt[k] = (cnt[k] || 0) + (e.sets || []).filter(t => t.ok && !t.drop).length; }));
  const used = new Set(library().map(d => muscleOf(d.exId, d.name)).filter(Boolean));
  const rows = MUSCLES.filter(([k]) => used.has(k) || cnt[k]);
  if (!rows.length || !sessions().length) return '';
  const MAX = 24;
  let low = null;
  const bars = rows.map(([k, l]) => {
    const v = cnt[k] || 0, [lo, hi] = ZONE[k] || [10, 20], tone = v >= lo ? 'good' : v >= lo / 2 ? 'warn' : 'bad';
    if (v < lo && k !== 'abdos' && (!low || lo - v > low.miss)) low = { k, l, miss: lo - v };
    return `<div class="gm-r"><div class="gm-h"><b>${esc(l)}</b><span class="mono t-${tone}">${plural(v, 'série')}</span></div><span class="gm-bar"><em style="left:${lo / MAX * 100}%;width:${(hi - lo) / MAX * 100}%"></em><i class="t-${tone}" style="width:${Math.min(100, v / MAX * 100)}%"></i></span></div>`;
  }).join('');
  const prog = low && programs().find(p => linesOf(p).some(x => muscleOf(x.id, x.name) === low.k));
  const tip = low && new Date().getDay() !== 0 ? `<div class="k-note t-warn">${icon('alert', 18)}<span>${esc(low.l)} en retard${prog ? ` : la séance « ${esc(prog.title)} » peut rattraper ${plural(low.miss, 'série')}` : ''}.</span></div>` : '';
  return `<section class="panel"><div class="panel-h"><h3>Séries par muscle</h3><span class="n">cette semaine</span></div>${bars}<p class="hint">Zone claire : 10 à 20 séries par semaine, ce qui marche pour progresser.</p>${tip}</section>`;
}
let progEx = null;
function progressPanel() {
  const cnt = new Map();
  sessions().slice(0, 30).forEach(s => (s.ex || []).forEach(e => { if ((e.sets || []).some(t => t.ok && n2(t.w) != null)) cnt.set(e.exId, (cnt.get(e.exId) || 0) + 1); }));
  const opts = [...cnt].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([id]) => ({ id, name: library().find(d => d.exId === id)?.name || runsOf(id)[0]?.e.name || id }));
  if (!opts.length) return '';
  if (!opts.some(o => o.id === progEx)) progEx = opts[0].id;
  const ex = library().find(d => d.exId === progEx) || runsOf(progEx)[0]?.e || {};
  const pts = runsOf(progEx).filter(r => r.w != null).slice(0, 10).reverse();
  const W = 340, H = 110, ws = pts.map(r => r.w), lo = Math.min(...ws), hi = Math.max(...ws), k = hi > lo ? (H - 34) / (hi - lo) : 0;
  const xy = pts.map((r, i) => [14 + i * (W - 28) / Math.max(1, pts.length - 1), hi > lo ? H - 12 - (r.w - lo) * k : H / 2]);
  const lab = (i) => i === 0 || i === pts.length - 1 || pts[i].w !== pts[i - 1].w;
  const svg = `<svg class="gp-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Charge sur les ${pts.length} dernières fois"><polyline points="${xy.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ')}"/>${xy.map(([x, y], i) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5"/>${lab(i) ? `<text x="${x.toFixed(1)}" y="${(y - 9).toFixed(1)}" text-anchor="middle">${esc(fmtKg(Math.abs(pts[i].w)))}</text>` : ''}`).join('')}</svg>`;
  const d = pts.length > 1 ? pts[pts.length - 1].w - pts[0].w : 0, weeks = pts.length > 1 ? Math.max(1, Math.round(diffDays(pts[0].s.date, pts[pts.length - 1].s.date) / 7)) : 0;
  return `<section class="panel"><div class="panel-h"><h3>Progression</h3><select class="gp-sel" data-change="gym-prog-ex" aria-label="Exercice">${opts.map(o => `<option value="${esc(o.id)}"${o.id === progEx ? ' selected' : ''}>${esc(o.name)}</option>`).join('')}</select></div>
    ${svg}<p class="hint">${d ? (ex.assist ? `Assistance ${d > 0 ? 'réduite' : 'augmentée'} de ${esc(fmtKg(Math.abs(d)))} kg` : `${d > 0 ? '+' : '−'}${esc(fmtKg(Math.abs(d)))} kg`) + ` en ${plural(weeks, 'semaine')}` : 'Charge stable'} · charge la plus lourde de chaque séance.</p></section>`;
}

register({
  'gym-prog-ex': el => { progEx = el.value; },
});

route('salle', { title: 'Salle', render: renderGym });
module('salle', { group: 'Corps', ic: 'dumbbell', title: 'Salle', order: 30, value: () => programs().length ? `${weekCount()} / ${+(S.get('goal-salle')?.target) || 3}` : '', sub: () => liveSession() ? 'Séance en cours' : programs().length ? (suggestion() ? `cette semaine · suggérée : ${suggestion().p.title}` : 'cette semaine') : 'Programmes, séries, charges' });
