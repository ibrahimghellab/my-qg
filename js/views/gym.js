// « Salle » : programmes de musculation, séance en direct (séries, charges, repos), historique et progression.
// Une séance terminée crée une activité « Musculation » (calories) et compte pour l'objectif « 3 séances par semaine ».
// Bibliothèque : chaque exercice est une fiche « gymex » (id gx-<exId> : nom, réglages, technique). Un programme ne garde
// que des références { exId, sets, reps } ; la charge de départ vient de l'historique de l'exercice.
import { route, module } from '../router.js';
import * as S from '../store.js';
import { esc, icon, today, num, toast, haptic, plural } from '../util.js';
import { addDays, diffDays, goalKey, sportKcal } from '../schedule.js';
import { register } from '../actions.js';
import { openForm, openSheet, closeSheet, confirmSheet, subnav } from '../ui.js';
import { currentKg } from './health.js';

const TABS = [['salle', 'Séances'], ['salle/exercices', 'Exercices'], ['salle/historique', 'Historique']];
const GOAL_ID = 'goal-salle';
const REST = 90; // secondes de repos par défaut
/** Repos conseillé selon l'exercice : polyarticulaire lourd 2 min 30, intermédiaire 2 min, isolation 1 min 15, mollets/abdos 1 min. */
export function restFor(name = '') {
  const t = name.toLowerCase();
  if (/(développé|developpe|couché|squat|soulevé|leg press|traction|tirage|rowing|hip thrust|dips)/.test(t)) return 150;
  if (/(shoulder|militaire|presse|press|fente|ischio|hamstring|leg curl)/.test(t)) return 120;
  if (/(mollet|crunch|abdo|gainage|planche)/.test(t)) return 60;
  return 75;
}
const restOf = ex => +ex.rest || restFor(ex.name);
const fmtRest = sec => `${Math.floor(sec / 60)} min${sec % 60 ? ' ' + String(sec % 60).padStart(2, '0') : ''}`;
const n2 = v => { const x = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(x) ? x : null; };
const fmtKg = v => v == null || v === '' ? '' : `${num(v, 2)}`;

export const programs = () => S.all('gymprog').sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || (a.title || '').localeCompare(b.title || '', 'fr'));
const sessions = () => S.all('gymsession').filter(s => s.status === 'done').sort((a, b) => (b.endedAt || 0) - (a.endedAt || 0));
export const liveSession = () => S.all('gymsession').find(s => s.status === 'live') || null;
const mondayOf = d => addDays(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7));
export function weekCount(d = today()) { const m = mondayOf(d); return sessions().filter(s => s.date >= m && s.date <= addDays(m, 6)).length; }
const weekGoal = () => +(S.get(GOAL_ID)?.target) || 3;

/** Charge affichée : « 50 kg », « 10 kg / côté », « assistance 11,3 kg ». */
function load(ex, w = ex.weight) {
  if (w == null || w === '') return ex.assist ? 'assistance ?' : 'charge libre';
  if (ex.assist) return +w ? `assistance ${fmtKg(Math.abs(w))} kg` : 'sans assistance';
  return `${fmtKg(w)} kg${ex.perSide ? ' / côté' : ''}`;
}
const repRange = r => { const m = String(r || '').match(/(\d+)\s*[-–à]\s*(\d+)/); const one = parseInt(r, 10); return m ? [+m[1], +m[2]] : Number.isFinite(one) ? [one, one] : [8, 12]; };

/* ---------- bibliothèque d'exercices ---------- */
export const library = () => S.all('gymex').sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr'));
const defOf = exId => S.get('gx-' + exId);
/* ---------- muscles ---------- */
export const MUSCLES = [['pecs', 'Pectoraux'], ['dos', 'Dos'], ['epaules', 'Épaules'], ['biceps', 'Biceps'], ['triceps', 'Triceps'], ['jambes', 'Jambes'], ['abdos', 'Abdos']];
const ZONE = { abdos: [6, 16] };
const fold = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Muscle principal deviné d'après le nom (modifiable dans la fiche de l'exercice). */
export function guessMuscle(name) {
  const n = fold(name), has = (...k) => k.some(x => n.includes(x));
  if (has('leg', 'squat', 'presse', 'fente', 'ischio', 'hamstring', 'adducteur', 'abducteur', 'mollet', 'hip', 'mollets', 'souleve de terre roumain')) return 'jambes';
  if (has('abdo', 'crunch', 'gainage', 'planche', 'releve de jambes')) return 'abdos';
  if (has('inverse', 'oiseau', 'face pull', 'elevation', 'lateral', 'shoulder', 'militaire', 'epaule', 'arnold')) return 'epaules';
  if (has('triceps', 'barre au front', 'dips', 'kickback', 'pushdown', 'extension')) return 'triceps';
  if (has('curl', 'biceps', 'marteau', 'spider')) return 'biceps';
  if (has('developpe', 'pec', 'ecarte', 'pompe', 'butterfly', 'chest', 'fly')) return 'pecs';
  if (has('traction', 'tirage', 'rowing', 'row', 'pull', 'lat', 'shrug', 'souleve', 'dos')) return 'dos';
  return null;
}
const muscleOf = (exId, name) => defOf(exId)?.muscle || guessMuscle(defOf(exId)?.name || name);
/** Ligne de programme complète : fiche de l'exercice + séries / répétitions du programme (ancien format accepté). */
function lineOf(line) {
  const id = line.exId || line.id, d = defOf(id) || line;
  return { ...d, sets: line.sets ?? d.sets ?? 3, reps: line.reps ?? d.reps ?? '10', id, exId: id };
}
export const linesOf = p => (p?.exercises || []).map(lineOf);
const lineId = x => x.exId || x.id;
/** Séries et répétitions par défaut d'un exercice hors programme : celles d'un programme qui le contient, sinon de la dernière fois. */
function defaultLine(exId) {
  for (const p of programs()) { const l = (p.exercises || []).find(x => lineId(x) === exId); if (l) return { sets: l.sets ?? 3, reps: l.reps ?? '10' }; }
  const r = runsOf(exId)[0], m = r && String(r.e.target || '').match(/^\s*(\d+)\s*×\s*(.+)$/);
  return m ? { sets: +m[1], reps: m[2].trim() } : { sets: 3, reps: '10' };
}
const slug = t => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'exo';
/** Crée (ou retrouve par son nom) une fiche d'exercice ; renvoie son exId. */
async function ensureDef(name, fiche = {}) {
  const same = library().find(d => (d.name || '').toLowerCase() === name.toLowerCase());
  if (same) return same.exId;
  let exId = slug(name); if (defOf(exId)) exId += '-' + S.newId().slice(0, 4);
  await S.save({ id: 'gx-' + exId, kind: 'gymex', exId, name, perSide: false, assist: false, rest: null, note: '', weight: null, ...fiche });
  return exId;
}
/** Exercice prêt pour une séance en direct, à la position donnée (first : rien n'a encore été fait). */
function liveEx(ex, first) {
  const [lo] = repRange(ex.reps), n = Math.max(1, +ex.sets || 3), w = startW(ex, first);
  return { exId: ex.id, name: ex.name, target: `${n} × ${ex.reps || '10'}`, perSide: !!ex.perSide, assist: !!ex.assist, sets: [...Array(n)].map(() => ({ r: lo, w, ok: false })) };
}
const lineFor = exId => ({ ...lineOf({ exId }), ...defaultLine(exId) });

/* ---------- historique et charge de départ ---------- */
const fmtD = d => new Date(d + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
/** Exécutions passées d'un exercice, de la plus récente à la plus ancienne. first : fait en 1er dans la séance.
 *  w : charge de travail (la plus haute des séries réussies, hors dégressives). */
function runsOf(exId, before = Infinity) {
  const out = [];
  for (const s of sessions()) {
    if ((s.endedAt || 0) >= before) continue;
    const done = (s.ex || []).filter(x => (x.sets || []).some(t => t.ok)), i = done.findIndex(x => x.exId === exId);
    if (i < 0) continue;
    const e = done[i], ok = e.sets.filter(t => t.ok && !t.drop && !t.partial), ws = ok.map(t => n2(t.w)).filter(w => w != null);
    out.push({ s, e, first: i === 0, ok, w: ws.length ? Math.max(...ws) : null });
  }
  return out;
}
/** Charge de référence, sur les séances où l'exercice était à la même place (en 1er ou après d'autres) :
 *  la dernière charge, sauf si elle est plus basse que celle d'avant, auquel cas on repart de celle d'avant. */
function refOf(exId, first) {
  const all = runsOf(exId), same = all.filter(r => r.first === !!first), runs = same.length ? same : all;
  const [a, b] = runs; if (!a) return null;
  return b && a.w != null && b.w != null && b.w > a.w ? { ...b, last: a, kept: true } : { ...a, last: a };
}
const targetOf = (t, reps) => { const m = String(t || '').match(/^\s*(\d+)\s*×\s*(.+)$/); return m ? { n: +m[1], range: repRange(m[2]) } : { n: 0, range: repRange(reps) }; };
/** Conseil de progression : sur la séance de référence, toutes les séries réussies au moins au haut de l'objectif
 *  d'alors, à la charge de référence → on monte (2,5 kg, ou 2,5 kg d'assistance en moins). */
function advice(ex, first) {
  const r = refOf(ex.id, first); if (!r) return null;
  const { n, range: [, hi] } = targetOf(r.e.target, ex.reps), atW = r.ok.filter(t => n2(t.w) === r.w);
  if (atW.length < (n || +ex.sets || 3) || !atW.every(t => (+t.r || 0) >= hi)) return null;
  if (r.w == null) return { txt: 'Toutes les séries réussies : augmente un peu la difficulté.' };
  if (ex.assist) { const w = -Math.max(0, Math.abs(r.w) - 2.5); return { w, txt: `Toutes les séries à ${hi} ou plus : réduis l'assistance à ${fmtKg(Math.abs(w))} kg.` }; }
  const w = r.w + 2.5; return { w, txt: `Toutes les séries à ${hi} ou plus à ${fmtKg(r.w)} kg : passe à ${fmtKg(w)} kg${ex.perSide ? ' / côté' : ''}.` };
}
/** Charge proposée au départ : conseil de progression, sinon référence, sinon charge saisie sur la fiche. */
const startW = (ex, first) => advice(ex, first)?.w ?? refOf(ex.id, first)?.w ?? (ex.weight ?? null);
const lastLine = (ex, first) => {
  const r = refOf(ex.id, first); if (!r) return '';
  const fmt = x => `${fmtD(x.s.date)} : ${x.ok.map(t => t.r).join(' · ')} × ${load(x.e, x.w)}`;
  return r.kept ? `Dernière fois (${fmt(r.last)}), plus léger que la fois d'avant (${fmt(r)}) : on repart de ${load(r.e, r.w)}.` : `Dernière fois${r.first !== !!first ? '' : first ? ' en 1er' : ''} (${fmt(r)})`;
};

/* ---------- vues ---------- */
export function renderGym(arg) {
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
/* ---------- accueil : dernière séance et progression ---------- */
const volOf = s => (s.ex || []).reduce((a, e) => a + (e.sets || []).filter(t => t.ok).reduce((b, t) => { const w = n2(t.w), r = +t.r || 0; return b + (w > 0 ? w * r * (e.perSide ? 2 : 1) : 0); }, 0), 0);
const kgFmt = v => `${Math.round(v).toLocaleString('fr-FR')} kg`;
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

/* ---------- record pendant la séance ---------- */
/** Nouvelle meilleure charge pour ce nombre de répétitions (ou plus) : bandeau + vibration, une fois par exercice et par charge. */
function recordCheck(s, e, t) {
  const w = n2(t.w), r = +t.r || 0; if (w == null || !r || t.drop || t.partial) return;
  const prior = runsOf(e.exId).flatMap(x => x.ok).filter(x => n2(x.w) != null);
  if (!prior.length) return;
  const sameReps = prior.filter(x => (+x.r || 0) >= r).map(x => n2(x.w)), best = sameReps.length ? Math.max(...sameReps) : null;
  if (best == null || w <= best) return;
  const key = `${e.exId}@${w}`; s.recs = s.recs || []; if (s.recs.includes(key)) return; s.recs.push(key);
  const bw = e.assist ? currentKg() : 0, eff = v => e.assist ? bw + v : v;
  const e1 = v => eff(v) * (1 + r / 30), bestE1 = Math.max(...prior.filter(x => (+x.r || 0) <= 15).map(x => eff(n2(x.w)) * (1 + (+x.r || 0) / 30)));
  const gain = e1(w) - bestE1;
  haptic(); try { navigator.vibrate?.([30, 60, 30]); } catch {}
  document.querySelector('.rec-banner')?.remove();
  const b = document.createElement('div'); b.className = 'rec-banner'; b.setAttribute('role', 'status');
  b.innerHTML = `<span class="rb-ic">${icon('star', 22)}</span><span><b>Nouveau record</b><small>${esc(e.name)} : ${esc(load(e, w))} × ${r} · avant ${esc(load(e, best))}${gain > 0 && (!e.assist || bw) ? ` · 1RM estimé +${esc(fmtKg(Math.round(gain * 2) / 2))} kg` : ''}</small></span>`;
  b.addEventListener('click', () => b.remove());
  document.body.appendChild(b); setTimeout(() => b.remove(), 5000);
}

/* ---------- chrono ---------- */
const elapsed = s => Math.max(0, (s.pausedAt || s.endedAt || Date.now()) - s.startedAt - (s.pausedMs || 0));
const hms = ms => { const t = Math.floor(ms / 1000), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, x = t % 60; return `${h ? h + ':' : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(x).padStart(2, '0')}`; };
const hm = min => { min = Math.round(min); return min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}` : `${min} min`; };
const durMin = s => s.durationSec ? s.durationSec / 60 : +s.minutes || 0;
const doneSets = s => (s.ex || []).flatMap(e => (e.sets || []).filter(t => t.ok)).length;
/** Temps passé sur chaque exercice : du dernier exercice terminé (ou du début) à sa dernière série cochée. */
function exTimes(s) {
  const out = []; let prev = s.startedAt;
  (s.ex || []).map(e => ({ e, ats: (e.sets || []).filter(t => t.ok && t.at).map(t => t.at) })).filter(x => x.ats.length)
    .sort((a, b) => Math.min(...a.ats) - Math.min(...b.ats))
    .forEach(({ e, ats }) => { const end = Math.max(...ats); out.push({ name: e.name, sec: Math.max(0, Math.round((end - prev) / 1000)), sets: ats.length }); prev = end; });
  return out;
}
/** Moyennes sur les séances terminées (toutes, ou d'un programme). */
export function gymAverages(progId) {
  const l = sessions().filter(s => !progId || s.progId === progId).slice(0, 10);
  if (!l.length) return null;
  const mins = l.reduce((a, s) => a + durMin(s), 0) / l.length;
  const sets = l.reduce((a, s) => a + doneSets(s), 0);
  const perSet = sets ? l.reduce((a, s) => a + durMin(s) * 60, 0) / sets : 0;
  const rest = l.filter(s => s.restSec != null);
  return { n: l.length, mins, perSet, restPct: rest.length ? Math.round(rest.reduce((a, s) => a + s.restSec, 0) / rest.reduce((a, s) => a + (s.durationSec || durMin(s) * 60), 0) * 100) : null };
}
const ago = d => { const k = diffDays(d, today()); return k === 0 ? "aujourd'hui" : k === 1 ? 'hier' : `il y a ${k} jours`; };

/** Série en cours : l'exercice choisi (s.cur) s'il lui reste des séries, sinon le premier exercice pas fini. */
function cursor(s) {
  const left = e => e && !e.skipped && (e.sets || []).some(t => !t.ok);
  let ei = left(s.ex[s.cur]) ? +s.cur : s.ex.findIndex(left);
  if (ei < 0) return null;
  return { ei, si: s.ex[ei].sets.findIndex(t => !t.ok) };
}
const exOf = (s, e) => { const l = (S.get(s.progId)?.exercises || []).find(x => lineId(x) === e.exId); return l ? lineOf(l) : { ...(defOf(e.exId) || e), id: e.exId }; };
/** Dernière série cochée (la plus récente). */
const lastDone = s => { let best = null; s.ex.forEach((e, ei) => e.sets.forEach((t, si) => { if (t.ok && (!best || (t.at || 0) >= best.at)) best = { ei, si, at: t.at || 0 }; })); return best; };
const setTxt = (e, t) => `${t.r ?? '?'} × ${load(e, t.w)}`;

function renderLive() {
  const s = liveSession();
  if (!s) return `<div class="welcome"><h3>Aucune séance en cours</h3><p><a href="#salle">Choisis un programme</a> pour commencer.</p></div>`;
  const avg = gymAverages(s.progId), c = cursor(s), nEx = s.ex.length;
  let h = `<section class="panel gym-chrono"><div class="gc-l"><b>${esc(s.title)}</b><span class="muted">${s.pausedAt ? 'Chrono en pause' : plural(doneSets(s), 'série') + ' faite' + (doneSets(s) > 1 ? 's' : '')}${avg ? ` · d'habitude ${esc(hm(avg.mins))}` : ''}</span></div>
    <b class="mono gym-clock${s.pausedAt ? ' paused' : ''}" id="gymClock">${hms(elapsed(s))}</b><button class="btn sm ghost" data-action="gym-pause">${s.pausedAt ? 'Reprendre' : 'Pause'}</button></section>`;
  if (s.restFrom && !s.pausedAt) {
    // Écran de repos : il compte, tu le termines.
    const sec = Math.round((Date.now() - s.restFrom) / 1000), plan = s.restPlan || 90, ok = sec >= plan;
    const nx = c && s.ex[c.ei], nt = nx && nx.sets[c.si];
    h += `<section class="panel gym-focus gym-restcard${ok ? ' ready' : ''}" id="gymRest">
      <span class="eyebrow" id="gymRestL">${ok ? 'Tu peux y aller' : 'Repos'}</span>
      <b class="mono gym-big" id="gymRestT">${mmss(sec)}</b>
      <span class="muted">conseillé ≈ ${mmss(plan)}</span>
      ${nx ? `<p class="gym-next">Ensuite : <b>${esc(nx.name)}</b> · série ${c.si + 1}/${nx.sets.length} · ${esc(setTxt(nx, nt))}</p>` : '<p class="gym-next">C’était la dernière série.</p>'}
      ${(() => { const le = s.ex[s.lastEx ?? -1]; return le ? `<label class="gym-note"><span>Note sur ${esc(le.name)}</span><textarea rows="2" data-change="gym-note" data-e="${s.lastEx}" placeholder="Ex. plus léger pour bien cibler l’épaule, siège au cran 3…">${esc(le.sessNote ?? exOf(s, le).note ?? '')}</textarea><small class="muted">Gardée pour la prochaine fois.</small></label>` : ''; })()}
      <button class="btn big" data-action="gym-rest-stop">${nx ? 'Repos fini · série suivante' : 'Repos fini'}</button>${lastDone(s) ? '<button class="link gym-back" data-action="gym-back">↩ Revenir à la série d’avant</button>' : ''}</section>`;
  } else if (c) {
    const e = s.ex[c.ei], t = e.sets[c.si], ex = exOf(s, e), a = advice(ex, c.ei === 0)?.txt, ll = lastLine(ex, c.ei === 0);
    const done = e.sets.map((x, k) => x.ok ? `<span class="pill ok">S${k + 1} · ${esc(setTxt(e, x))}</span>` : '').join('');
    h += `<section class="panel gym-focus">
      <span class="eyebrow">Exercice ${c.ei + 1}/${nEx} · Série ${c.si + 1}/${e.sets.length}</span>
      <h2>${esc(e.name)}</h2>
      <p class="gym-target">Objectif : ${esc(String(e.target || ''))}${t.w != null ? ` · ${esc(load(e, t.w))}` : ''}</p>
      ${ll ? `<p class="hint">${esc(ll)}</p>` : ''}${a ? `<p class="hint good-txt">${esc(a)}</p>` : ''}${ex.note ? `<p class="hint">${esc(ex.note)}</p>` : ''}
      <p class="muted gym-did">Ce que tu as fait :</p>
      <div class="gym-do">
        <label><input inputmode="numeric" data-change="gym-set" data-e="${c.ei}" data-s="${c.si}" data-f="r" value="${esc(t.r ?? '')}" aria-label="Répétitions"><small>reps</small></label>
        <label><input inputmode="decimal" data-change="gym-set" data-e="${c.ei}" data-s="${c.si}" data-f="w" value="${esc(t.w == null ? '' : String(t.w).replace('.', ','))}" aria-label="Charge"><small>${e.assist ? 'kg assist.' : e.perSide ? 'kg/côté' : 'kg'}</small></label>
      </div>
      <button class="btn big ok" data-action="gym-set-ok" data-e="${c.ei}" data-s="${c.si}">${icon('check', 18)}Série faite</button>
      ${done ? `<div class="chips">${done}</div>` : ''}
      <div class="acts"><button class="btn ghost sm" data-action="gym-set-add" data-e="${c.ei}">+ Série</button>${e.sets.length > 1 && !e.sets[e.sets.length - 1].ok ? `<button class="btn ghost sm" data-action="gym-set-del" data-e="${c.ei}">− Série</button>` : ''}<button class="btn ghost sm" data-action="gym-skip-ex" data-e="${c.ei}">Passer l’exercice</button></div>${lastDone(s) ? '<button class="link gym-back" data-action="gym-back">↩ Revenir à la série d’avant</button>' : ''}</section>`;
  } else {
    h += `<section class="panel gym-focus"><h2>Toutes les séries sont faites</h2><p class="muted">Termine la séance pour l’enregistrer.</p><button class="btn big ok" data-action="gym-finish">Terminer la séance</button>${lastDone(s) ? '<button class="link gym-back" data-action="gym-back">↩ Revenir à la série d’avant</button>' : ''}</section>`;
  }
  // Vue d'ensemble : changer d'exercice (machine prise…) ou corriger une série.
  h += `<details class="panel gym-all"><summary><b>Toute la séance</b><span class="muted"> · changer d’exercice, corriger une série</span></summary>
    ${s.ex.map((e, ei) => { const okN = e.sets.filter(t => t.ok).length, cur = c && c.ei === ei; return `<div class="gym-ex${cur ? ' cur' : ''}"><div class="panel-h"><h3>${esc(e.name)}</h3><span class="n">${e.skipped ? 'passé' : `${okN}/${e.sets.length}`}</span></div>
      ${!cur && (e.skipped || okN < e.sets.length) ? `<button class="btn ghost sm" data-action="gym-focus" data-e="${ei}">Faire maintenant</button>` : ''}
      <div class="sets">${e.sets.map((t, si) => `<div class="set${t.ok ? ' ok' : ''}"><span class="set-n">${si + 1}</span>
        <label><input inputmode="numeric" data-change="gym-set" data-e="${ei}" data-s="${si}" data-f="r" value="${esc(t.r ?? '')}" aria-label="Répétitions"><small>reps</small></label>
        <label><input inputmode="decimal" data-change="gym-set" data-e="${ei}" data-s="${si}" data-f="w" value="${esc(t.w == null ? '' : String(t.w).replace('.', ','))}" aria-label="Charge"><small>${e.assist ? 'kg assist.' : e.perSide ? 'kg/côté' : 'kg'}</small></label>
        <button class="check${t.ok ? ' on' : ''}" data-action="gym-set-ok" data-e="${ei}" data-s="${si}" data-quiet="1" aria-label="Série faite">${icon('check', 18)}</button></div>`).join('')}</div></div>`; }).join('')}</details>`;
  h += `<div class="acts gym-end"><button class="btn ghost" data-action="gym-live-add">${icon('plus', 16)}Ajouter un exercice</button>${c ? '<button class="btn ghost" data-action="gym-finish">Terminer la séance</button>' : ''}<button class="btn ghost" data-action="gym-cancel">Abandonner</button></div>`;
  setTimeout(tickClock, 0);
  return h;
}

/** Séance habituelle suggérée : celle qui n'a pas été faite depuis le plus longtemps (jamais faite d'abord). */
export function suggestion() {
  const l = programs().filter(p => (p.exercises || []).length).map(p => ({ p, last: sessions().find(s => s.progId === p.id) }));
  l.sort((a, b) => (a.last?.endedAt || 0) - (b.last?.endedAt || 0) || (a.p.order ?? 99) - (b.p.order ?? 99));
  return l[0] || null;
}

/* ---------- page Exercices : progression et records ---------- */
const better = (ex, a, b) => a > b; // charge plus haute = mieux ; l'assistance est négative, donc moins d'assistance = mieux
const record = (ex, runs) => runs.filter(r => r.w != null).reduce((best, r) => !best || better(ex, r.w, best.w) || (r.w === best.w && Math.max(...r.ok.map(t => +t.r || 0)) > Math.max(...best.ok.map(t => +t.r || 0))) ? r : best, null);
const setsTxt = r => `${r.ok.map(t => t.r).join(' · ')} × ${load(r.e, r.w)}`;
const sign = v => (v > 0 ? '+' : v < 0 ? '−' : '') + fmtKg(Math.abs(v));
/** Mini courbe décorative (la valeur exacte est écrite à côté). */
function spark(runs) {
  const pts = runs.filter(r => r.w != null).slice(0, 12).reverse(); if (pts.length < 2) return '';
  const ws = pts.map(r => r.w), lo = Math.min(...ws), hi = Math.max(...ws), W = 64, H = 22, k = hi > lo ? (H - 6) / (hi - lo) : 0;
  const xy = pts.map((r, i) => [3 + i * (W - 6) / (pts.length - 1), hi > lo ? H - 3 - (r.w - lo) * k : H / 2]);
  return `<svg class="gym-spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><polyline points="${xy.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ')}"/><circle cx="${xy[xy.length - 1][0].toFixed(1)}" cy="${xy[xy.length - 1][1].toFixed(1)}" r="2.5"/></svg>`;
}
function renderExercises() {
  const rows = library().map(d => { const runs = runsOf(d.exId); return { d, runs }; })
    .sort((a, b) => (b.runs[0]?.s.endedAt || 0) - (a.runs[0]?.s.endedAt || 0) || a.d.name.localeCompare(b.d.name, 'fr'));
  if (!rows.length) return `<div class="welcome"><h3>Pas encore d’exercice</h3><p>Ils apparaîtront ici dès que tu en ajoutes à une séance.</p></div>`;
  return `<p class="hint">Touche un exercice pour voir sa progression, ses records et sa fiche.</p><section class="panel"><ul class="list">${rows.map(({ d, runs }) => {
    const last = runs[0], rec = record(d, runs), first = runs.filter(r => r.w != null).pop(), delta = last && first && last !== first && last.w != null ? last.w - first.w : 0;
    return `<li class="row"><button class="row-main" data-action="gym-exo" data-id="${esc(d.exId)}"><span class="row-title">${esc(d.name)}</span><span class="row-meta">${last ? `<span>${esc(fmtD(last.s.date))} : ${esc(setsTxt(last))}</span>${rec ? `<span>record ${esc(load(d, rec.w))}</span>` : ''}${delta ? `<span class="tag${delta > 0 ? ' ok' : ''}">${esc(sign(d.assist ? -delta : delta))} kg${d.assist ? ' d’assistance' : ''}</span>` : ''}` : '<span>jamais fait</span>'}</span></button>${spark(runs)}</li>`;
  }).join('')}</ul></section>`;
}
/** Courbe de la charge de travail, séance après séance (une série, pas de légende ; toucher un point affiche le détail). */
function progressChart(ex, runs) {
  const pts = runs.filter(r => r.w != null).slice(0, 20).reverse(); if (pts.length < 2) return '';
  const W = 320, H = 150, L = 40, R = 14, T = 16, B = 24, ws = pts.map(r => r.w);
  let lo = Math.min(...ws), hi = Math.max(...ws); if (hi === lo) { lo -= 2.5; hi += 2.5; }
  const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
  const x = i => L + i * (W - L - R) / (pts.length - 1), y = w => T + (hi - w) * (H - T - B) / (hi - lo);
  const yl = v => ex.assist ? fmtKg(Math.abs(v)) : fmtKg(v), last = pts[pts.length - 1];
  const grid = [hi - pad, lo + pad].map(v => `<line class="gc-grid" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="gc-ax" x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${esc(yl(v))}</text>`).join('');
  const line = `<polyline class="gc-line" points="${pts.map((r, i) => `${x(i).toFixed(1)},${y(r.w).toFixed(1)}`).join(' ')}"/>`;
  const dots = pts.map((r, i) => `<circle class="gc-dot" cx="${x(i).toFixed(1)}" cy="${y(r.w).toFixed(1)}" r="4"/><circle class="gc-hit" data-action="gym-pt" data-t="${esc(`${fmtD(r.s.date)}${r.first ? ' (en 1er)' : ''} : ${setsTxt(r)}`)}" cx="${x(i).toFixed(1)}" cy="${y(r.w).toFixed(1)}" r="14"><title>${esc(`${fmtD(r.s.date)} : ${setsTxt(r)}`)}</title></circle>`).join('');
  const xl = `<text class="gc-ax" x="${L}" y="${H - 6}">${esc(fmtD(pts[0].s.date))}</text><text class="gc-ax" x="${W - R}" y="${H - 6}" text-anchor="end">${esc(fmtD(last.s.date))}</text>`;
  const lab = `<text class="gc-lab" x="${(x(pts.length - 1) - 8).toFixed(1)}" y="${(y(last.w) - 9).toFixed(1)}" text-anchor="end">${esc(load(ex, last.w))}</text>`;
  return `<figure class="gym-chart"><figcaption class="muted">Charge de travail par séance${ex.assist ? ' (assistance : plus haut = moins assisté)' : ''}</figcaption>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Progression de ${esc(ex.name)} : de ${esc(load(ex, pts[0].w))} le ${esc(fmtD(pts[0].s.date))} à ${esc(load(ex, last.w))} le ${esc(fmtD(last.s.date))}">${grid}${line}${dots}${lab}${xl}</svg>
    <p class="hint" id="gymPt">Touche un point pour voir la séance.</p></figure>`;
}
function exoSheet(exId) {
  const d = defOf(exId); if (!d) return;
  const runs = runsOf(exId), last = runs[0], rec = record(d, runs), first = runs.filter(r => r.w != null).pop();
  const progs = programs().filter(p => (p.exercises || []).some(x => lineId(x) === exId)).map(p => p.title);
  const bw = d.assist ? currentKg() : 0, eff = w => d.assist ? bw + (n2(w) || 0) : n2(w) || 0;
  const e1 = (!d.assist || bw) && runs.slice(0, 8).flatMap(r => r.ok.filter(t => (+t.r || 0) <= 15).map(t => ({ r, t, v: eff(t.w) * (1 + (+t.r || 0) / 30) }))).filter(x => x.v > 0).sort((a, b) => b.v - a.v)[0];
  const r25 = v => Math.round(v / 2.5) * 2.5;
  const goals = e1 ? [[5, 'Force'], [8, 'Volume'], [12, 'Endurance']].map(([n, l]) => { const w = e1.v / (1 + n / 30); return `<li class="row k-row"><span class="row-main"><span class="row-title">${l} · ${n} répétitions</span></span><span class="k-right"><b class="mono">${d.assist ? (bw - w >= 0 ? `assistance ${esc(fmtKg(r25(bw - w)))} kg` : `lest ${esc(fmtKg(r25(w - bw)))} kg`) : `${esc(fmtKg(r25(w)))} kg${d.perSide ? ' / côté' : ''}`}</b></span></li>`; }).join('') : '';
  const stats = last ? `<div class="stat-row">
      <div class="stat"><b class="mono">${esc(load(d, last.w))}</b><span>dernière fois, ${esc(fmtD(last.s.date))} (${esc(last.ok.map(t => t.r).join(' · '))})</span></div>
      ${rec ? `<div class="stat"><b class="mono">${esc(load(d, rec.w))}</b><span>record, ${esc(fmtD(rec.s.date))}</span></div>` : ''}
      ${first && first !== last && last.w != null ? `<div class="stat"><b class="mono">${esc(sign(d.assist ? -(last.w - first.w) : last.w - first.w))} kg</b><span>${d.assist ? 'd’assistance ' : ''}depuis le ${esc(fmtD(first.s.date))}</span></div>` : ''}
      ${e1 ? `<div class="stat"><b class="mono">≈ ${esc(fmtKg(Math.round(e1.v * 2) / 2))} kg</b><span>1RM estimé : max sur 1 répétition${d.perSide ? ' (par côté)' : ''}${d.assist ? `, poids du corps compris (${esc(fmtKg(Math.round(bw)))} kg)` : ''}</span></div>` : ''}
    </div>${goals ? `<h4 class="group-h">Charges pour tes objectifs</h4><ul class="list k-list">${goals}</ul><p class="hint">Calculé depuis ta meilleure série récente (formule d’Epley). Ce sont des repères : garde 1 ou 2 répétitions en réserve.</p>` : ''}` : '<p class="muted">Pas encore fait : sa progression apparaîtra après ta première séance.</p>';
  const table = runs.length ? `<table class="gym-table"><thead><tr><th>Date</th><th>Place</th><th>Séries</th></tr></thead><tbody>${runs.slice(0, 20).map(r => `<tr><td>${esc(fmtD(r.s.date))}</td><td>${r.first ? '1er' : 'après'}</td><td>${esc(setsTxt(r))}</td></tr>`).join('')}</tbody></table>` : '';
  openSheet(`<h2>${esc(d.name)}</h2><p class="muted">${progs.length ? `Dans ${esc(progs.join(', '))}` : 'Dans aucune séance habituelle'}${d.perSide ? ' · charge par côté' : ''}${d.assist ? ' · assistance' : ''}</p>
    ${d.note ? `<p class="hint">${icon('note', 14)} ${esc(d.note)}</p>` : ''}${stats}${progressChart(d, runs)}${table}
    <div class="acts"><button class="btn ghost" data-action="gym-exo-edit" data-id="${esc(exId)}">Modifier la fiche</button><button class="btn" data-action="close-sheet">Fermer</button></div>`);
}
function exoForm(d) {
  openForm({ title: d.name, values: { ...d, muscle: d.muscle ?? guessMuscle(d.name) ?? '', rest: d.rest ? String(d.rest) : '', weight: d.weight == null ? '' : String(Math.abs(d.weight)).replace('.', ',') }, fields: [
    { k: 'name', label: 'Exercice', required: true, full: true },
    { k: 'perSide', label: 'Charge par côté (barre, machine à disques)', type: 'checkbox' },
    { k: 'assist', label: 'Assistance (tractions, dips assistés)', type: 'checkbox' },
    { k: 'muscle', label: 'Muscle travaillé', type: 'select', options: [['', 'Autre'], ...MUSCLES], default: guessMuscle(d.name) || '' },
    { k: 'rest', label: 'Repos entre les séries', type: 'select', options: [['', 'Automatique selon l’exercice'], ['45', '45 s'], ['60', '1 min'], ['75', '1 min 15'], ['90', '1 min 30'], ['120', '2 min'], ['150', '2 min 30'], ['180', '3 min'], ['240', '4 min']], full: true },
    { k: 'weight', label: 'Charge de départ (tant qu’il n’y a pas d’historique)', optional: true },
    { k: 'note', label: 'Note / technique', type: 'textarea', optional: true, full: true },
  ], onSubmit: async v => { await S.save({ ...d, name: v.name.trim(), muscle: v.muscle || null, perSide: !!v.perSide, assist: !!v.assist, rest: +v.rest || null, note: (v.note || '').trim(), weight: n2(v.weight) == null ? null : (v.assist ? -Math.abs(n2(v.weight)) : n2(v.weight)) }); toast('Fiche enregistrée'); } });
}

function renderHistory() {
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

/* ---------- minuteurs ---------- */
let clock = null, rest = null, restBuzzed = 0;
const mmss = sec => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
/** Termine le repos en cours. Fini à la main : temps réel (10 min max). Oublié (série suivante cochée) : durée conseillée. */
function endRest(s, manual) {
  if (!s?.restFrom) return;
  const real = Math.round((Date.now() - s.restFrom) / 1000);
  s.restSec = (s.restSec || 0) + (manual ? Math.min(real, 600) : Math.min(real, s.restPlan || 0));
  s.restFrom = null;
}
function tickClock() {
  clearInterval(clock);
  clock = setInterval(() => {
    const s = liveSession(), el = document.getElementById('gymClock');
    if (!s || !el) return clearInterval(clock);
    el.textContent = hms(elapsed(s));
  }, 1000);
  showRest();
}
/** Repos : il compte vers le haut, avec la durée conseillée ; c'est toi qui le termines. */
function showRest() {
  clearInterval(rest);
  if (!document.getElementById('gymRest')) return;
  const upd = () => {
    const s = liveSession(), box = document.getElementById('gymRest');
    if (!box || !s?.restFrom || s.pausedAt) { clearInterval(rest); return; }
    const sec = Math.round((Date.now() - s.restFrom) / 1000), plan = s.restPlan || 90, ok = sec >= plan;
    box.classList.toggle('ready', ok);
    document.getElementById('gymRestT').textContent = mmss(sec);
    document.getElementById('gymRestL').textContent = ok ? 'Tu peux y aller' : 'Repos';
    if (ok && restBuzzed !== s.restFrom) { restBuzzed = s.restFrom; haptic(); navigator.vibrate?.([120, 80, 120]); }
  };
  upd(); rest = setInterval(upd, 1000);
}

/* ---------- actions ---------- */
const saveLive = s => S.save({ ...s });
function newSession(p) {
  return {
    kind: 'gymsession', status: 'live', progId: p.id || null, title: p.title, date: today(), startedAt: Date.now(),
    ex: (p.lines || linesOf(p)).map((ex, i) => liveEx(ex, i === 0)),
  };
}
async function finish(s) {
  if (s.pausedAt) { s.pausedMs = (s.pausedMs || 0) + Date.now() - s.pausedAt; s.pausedAt = null; }
  endRest(s, false);
  const durationSec = Math.round(elapsed({ ...s, endedAt: Date.now() }) / 1000);
  const minutes = Math.min(240, Math.max(10, Math.round(durationSec / 60)));
  const w = { kind: 'workout', sport: 'muscu', intensity: 'normal', minutes, date: s.date, note: s.title, gymSessionId: s.id };
  w.kcal = sportKcal(w, currentKg() || 70);
  const wo = await S.save(w);
  // Les notes prises pendant la séance vont sur la fiche de l'exercice ; les charges, elles, se lisent dans l'historique.
  for (const e of s.ex || []) { const d = defOf(e.exId); if (d && e.sessNote != null && e.sessNote !== d.note) await S.save({ ...d, note: e.sessNote }); }
  const g = S.get(GOAL_ID);
  if (g) { const k = goalKey(g, s.date); await S.save({ ...g, log: { ...(g.log || {}), [k]: (+(g.log || {})[k] || 0) + 1 } }); }
  await S.save({ ...s, status: 'done', endedAt: Date.now(), minutes, durationSec, restSec: Math.min(s.restSec || 0, durationSec), exTimes: exTimes(s), workoutId: wo.id });
  clearInterval(rest); clearInterval(clock);
  return { minutes, durationSec, kcal: w.kcal };
}
/** Fiche d'exercice dans un programme : réglages communs (bibliothèque) + séries / répétitions propres au programme. */
/* ---------- réordonner un programme : appui long puis glisser ---------- */
(function sortable() {
  let timer = null, drag = null, sx = 0, sy = 0;
  const cancel = () => { clearTimeout(timer); timer = null; };
  const start = (li, y) => {
    const ul = li.parentElement, items = [...ul.children], r = li.getBoundingClientRect();
    drag = { li, ul, y0: y, h: r.height, from: items.indexOf(li), to: items.indexOf(li), items };
    li.classList.add('dragging'); ul.classList.add('sorting'); haptic && haptic();
  };
  const move = y => {
    const d = drag, dy = y - d.y0; d.li.style.transform = `translateY(${dy}px)`;
    const to = Math.max(0, Math.min(d.items.length - 1, d.from + Math.round(dy / d.h)));
    if (to !== d.to) { d.to = to; haptic && haptic(); }
    d.items.forEach((it, i) => { if (it === d.li) return; let off = 0; if (d.from < d.to && i > d.from && i <= d.to) off = -d.h; if (d.from > d.to && i >= d.to && i < d.from) off = d.h; it.style.transform = off ? `translateY(${off}px)` : ''; });
  };
  const end = async () => {
    const d = drag; drag = null; if (!d) return;
    d.items.forEach(it => { it.style.transform = ''; }); d.li.classList.remove('dragging'); d.ul.classList.remove('sorting');
    // Le relâcher ne doit pas ouvrir la fiche de l'exercice.
    const stop = e => { e.stopPropagation(); e.preventDefault(); }; document.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => document.removeEventListener('click', stop, { capture: true }), 400);
    if (d.from === d.to) return;
    const p = S.get(d.ul.dataset.sortP); if (!p) return;
    const ex = [...(p.exercises || [])], [m] = ex.splice(d.from, 1); ex.splice(d.to, 0, m);
    await S.save({ ...p, exercises: ex }); toast('Ordre enregistré');
  };
  const pt = e => e.touches ? e.touches[0] : e;
  const down = e => {
    const li = e.target.closest?.('.sortable > li'); if (!li || (e.button != null && e.button !== 0)) return;
    const t = pt(e); sx = t.clientX; sy = t.clientY; cancel();
    timer = setTimeout(() => { timer = null; start(li, sy); }, 380);
  };
  const mv = e => {
    const t = pt(e);
    if (timer && Math.hypot(t.clientX - sx, t.clientY - sy) > 8) cancel();
    if (drag) { e.preventDefault(); move(t.clientY); }
  };
  document.addEventListener('touchstart', down, { passive: true });
  document.addEventListener('touchmove', mv, { passive: false });
  document.addEventListener('touchend', () => { cancel(); end(); });
  document.addEventListener('touchcancel', () => { cancel(); end(); });
  document.addEventListener('mousedown', down);
  document.addEventListener('mousemove', e => drag && mv(e));
  document.addEventListener('mouseup', () => { cancel(); end(); });
  document.addEventListener('contextmenu', e => { if (e.target.closest?.('.sortable > li')) e.preventDefault(); });
})();

/** Bibliothèque d'exercices : on coche ceux à mettre dans la séance (ajout en fin de liste), recherche en haut. */
function libPicker(p) {
  const inProg = new Set((p.exercises || []).map(lineId));
  const rows = library().map(d => `<li><button class="lib-row${inProg.has(d.exId) ? ' on' : ''}" aria-pressed="${inProg.has(d.exId)}" data-action="gym-lib-add" data-p="${esc(p.id)}" data-ex="${esc(d.exId)}" data-q="${esc((d.name || '').toLowerCase())}">
    <span class="lib-ck" aria-hidden="true">${icon('check', 14)}</span><span class="lib-n">${esc(d.name)}</span><span class="muted">${esc(load(d))}</span></button></li>`).join('');
  const sh = openSheet(`<h2>Ajouter à ${esc(p.title)}</h2><p class="hint">Touche un exercice pour l’ajouter à la fin (touche encore pour le retirer). Tu changes l’ordre ensuite en restant appuyé dessus.</p>
    <input type="search" class="lib-q" placeholder="Rechercher un exercice" aria-label="Rechercher un exercice">
    <ul class="lib-list">${rows || '<li class="empty">Ta bibliothèque est vide.</li>'}</ul>
    <div class="acts"><button class="btn ghost" data-action="gym-lib-new" data-p="${esc(p.id)}">${icon('plus', 14)}Nouvel exercice</button><button class="btn" data-action="close-sheet">Terminé</button></div>`);
  sh.querySelector('.lib-q')?.addEventListener('input', e => { const q = e.target.value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); sh.querySelectorAll('.lib-row').forEach(b => { b.parentElement.hidden = !!q && !b.dataset.q.normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(q); }); });
}
function exForm(p, ex) {
  const inProg = new Set((p.exercises || []).map(lineId)), pickable = library().filter(d => !inProg.has(d.exId));
  openForm({
    title: ex ? ex.name : 'Ajouter un exercice', submitLabel: ex ? 'Enregistrer' : 'Ajouter',
    intro: ex ? historyOf(ex) : '<p class="hint">Choisis un exercice déjà enregistré (son historique et ses charges le suivent), ou crée-en un nouveau.</p>',
    values: ex ? { ...ex, rest: ex.rest ? String(ex.rest) : '', weight: ex.weight == null ? '' : String(Math.abs(ex.weight)).replace('.', ',') } : { sets: 3, reps: '10', pick: '' },
    fields: [
      ...(ex || !pickable.length ? [] : [{ k: 'pick', label: 'Exercice de ta bibliothèque', type: 'select', full: true, options: [['', 'Nouvel exercice…'], ...pickable.map(d => [d.exId, d.name])] }]),
      { k: 'name', label: ex ? 'Exercice' : 'Nom (nouvel exercice)', required: !!ex, full: true },
      { k: 'sets', label: 'Séries', type: 'number', min: 1, step: '1', default: 3 },
      { k: 'reps', label: 'Répétitions', placeholder: '10 ou 8-12' },
      { k: 'weight', label: 'Charge de départ (tant qu’il n’y a pas d’historique)', optional: true, placeholder: 'Ex. 50 ou 12,5' },
      { k: 'perSide', label: 'Charge par côté (barre, machine à disques)', type: 'checkbox' },
      { k: 'assist', label: 'Assistance (tractions, dips assistés)', type: 'checkbox' },
      { k: 'rest', label: 'Repos entre les séries', type: 'select', options: [['', 'Automatique selon l’exercice'], ['45', '45 s'], ['60', '1 min'], ['75', '1 min 15'], ['90', '1 min 30'], ['120', '2 min'], ['150', '2 min 30'], ['180', '3 min'], ['240', '4 min']], full: true },
      { k: 'note', label: 'Note / technique', type: 'textarea', optional: true, full: true },
    ],
    deleteLabel: 'Retirer du programme',
    onDelete: ex ? async () => { await S.save({ ...p, exercises: p.exercises.filter(x => lineId(x) !== ex.id) }); toast('Exercice retiré du programme (il reste dans ta bibliothèque)'); } : null,
    onSubmit: async v => {
      const line = { sets: Math.max(1, Math.round(+v.sets || 3)), reps: String(v.reps || '10').trim() };
      const fiche = { perSide: !!v.perSide, assist: !!v.assist, rest: +v.rest || null, note: (v.note || '').trim(), weight: n2(v.weight) == null ? null : (v.assist ? -Math.abs(n2(v.weight)) : n2(v.weight)) };
      let exId = ex?.id || v.pick;
      if (exId) {
        const d = defOf(exId) || { id: 'gx-' + exId, kind: 'gymex', exId, name: ex?.name };
        // Exercice choisi dans la bibliothèque : on garde sa fiche telle quelle.
        if (ex) await S.save({ ...d, ...fiche, name: v.name.trim() || d.name });
      } else {
        const name = (v.name || '').trim(); if (!name) return 'Choisis un exercice de ta bibliothèque ou donne un nom au nouvel exercice.';
        exId = await ensureDef(name, fiche);
      }
      await S.save({ ...p, exercises: ex ? p.exercises.map(x => lineId(x) === ex.id ? { exId, ...line } : x) : [...(p.exercises || []), { exId, ...line }] });
      toast(ex ? 'Exercice mis à jour' : 'Exercice ajouté');
    },
  });
}
function historyOf(ex) {
  const rows = [];
  for (const s of sessions()) { const e = (s.ex || []).find(x => x.exId === ex.id); const ok = (e?.sets || []).filter(t => t.ok); if (ok.length) rows.push(`${new Date(s.date + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} : ${ok.map(t => `${t.r}×${fmtKg(Math.abs(n2(t.w) ?? 0))}`).join(', ')}`); if (rows.length >= 6) break; }
  const a = advice(ex)?.txt;
  return (a ? `<p class="hint good-txt">${esc(a)}</p>` : '') + (rows.length ? `<p class="hint"><b>Historique</b><br>${rows.map(esc).join('<br>')}</p>` : '');
}

/* ---------- composer une séance, ajouter un exercice, mettre à jour une séance habituelle ---------- */
const pick = { ids: [], multi: true };
const lastRun = exId => runsOf(exId)[0];
/** Liste des exercices de la bibliothèque, les plus récemment faits en premier, avec un champ de recherche. */
function pickList(exclude = new Set()) {
  const rows = library().filter(d => !exclude.has(d.exId)).map(d => ({ d, r: lastRun(d.exId) }))
    .sort((a, b) => (b.r?.s.endedAt || 0) - (a.r?.s.endedAt || 0) || a.d.name.localeCompare(b.d.name, 'fr'));
  return `<div class="field full"><input type="search" id="gymPickQ" placeholder="Rechercher un exercice" autocomplete="off" aria-label="Rechercher un exercice"></div>
    <ul class="list pick-list">${rows.map(({ d, r }) => `<li class="row" data-name="${esc(d.name.toLowerCase())}"><button class="row-main pick-row" data-action="gym-pick" data-id="${esc(d.exId)}"><span class="pick-n" aria-hidden="true"></span><span class="pick-t"><span class="row-title">${esc(d.name)}</span><span class="row-meta">${r ? `${esc(fmtD(r.s.date))} · ${esc(load(r.e, r.w))}` : 'jamais fait'}</span></span></button></li>`).join('')}</ul>`;
}
function wirePick(el) {
  const q = el.querySelector('#gymPickQ');
  q?.addEventListener('input', () => { const t = q.value.trim().toLowerCase(); el.querySelectorAll('.pick-list li').forEach(li => { li.hidden = !!t && !li.dataset.name.includes(t); }); });
  refreshPick();
}
function refreshPick() {
  document.querySelectorAll('#modal .pick-row').forEach(b => { const i = pick.ids.indexOf(b.dataset.id); b.classList.toggle('on', i >= 0); b.querySelector('.pick-n').innerHTML = i >= 0 ? (pick.multi ? String(i + 1) : icon('check', 12)) : ''; });
  const go = document.getElementById('gymPickGo'); if (go) { go.disabled = !pick.ids.length; go.textContent = pick.multi ? `Commencer${pick.ids.length ? ` (${pick.ids.length})` : ''}` : 'Ajouter'; }
}
function composeSheet(ids = [], title = 'Séance libre') {
  Object.assign(pick, { ids: [...ids], multi: true });
  const el = openSheet(`<h2>Composer une séance</h2>
    <label class="field full"><span class="lab">Nom</span><input id="gymCmpT" value="${esc(title)}" autocomplete="off"></label>
    <p class="hint">Touche les exercices dans l'ordre où tu veux les faire. Les charges de départ suivent ton historique.</p>
    ${pickList()}
    <div class="sheet-foot"><span class="spacer"></span><button class="btn ghost" data-action="close-sheet">Annuler</button><button class="btn" id="gymPickGo" data-action="gym-compose-go">Commencer</button></div>`);
  wirePick(el);
}
function liveAddSheet() {
  const s = liveSession(); if (!s) return;
  Object.assign(pick, { ids: [], multi: false });
  const el = openSheet(`<h2>Ajouter un exercice</h2>
    ${pickList(new Set(s.ex.map(e => e.exId)))}
    <label class="field full"><span class="lab">Ou un nouvel exercice</span><input id="gymNewEx" placeholder="Nom, ex. Pec fly (machine)" autocomplete="off"></label>
    <div class="sheet-foot"><span class="spacer"></span><button class="btn ghost" data-action="close-sheet">Annuler</button><button class="btn" id="gymPickGo" data-action="gym-live-add-go">Ajouter</button></div>`);
  el.querySelector('#gymNewEx').addEventListener('input', e => { if (e.target.value.trim()) { pick.ids = []; refreshPick(); } document.getElementById('gymPickGo').disabled = !pick.ids.length && !e.target.value.trim(); });
  wirePick(el);
}
/** Exercices réellement faits, dans l'ordre, avec leurs séries / répétitions visées. */
const doneLines = s => (s.ex || []).filter(e => (e.sets || []).some(t => t.ok)).map(e => { const m = String(e.target || '').match(/^\s*(\d+)\s*×\s*(.+)$/); return { exId: e.exId, sets: m ? +m[1] : e.sets.length, reps: m ? m[2].trim() : '10' }; });
/** Après une séance : séance habituelle modifiée (exercices ajoutés) ou séance composée → proposer de l'enregistrer. */
function tplPrompt(s) {
  if (!s) return;
  const p = s.progId && S.get(s.progId), done = doneLines(s);
  if (!done.length) return;
  const name = id => defOf(id)?.name || id;
  if (p) {
    const tpl = new Set((p.exercises || []).map(lineId)), added = done.filter(l => !tpl.has(l.exId));
    if (!added.length) return;
    openSheet(`<h2>Ta séance a changé</h2><p class="muted">Tu as ajouté ${esc(added.map(l => name(l.exId)).join(', '))} à « ${esc(p.title)} ».</p>
      <div class="acts col"><button class="btn" data-action="gym-tpl" data-m="add" data-id="${esc(s.id)}">Les ajouter à « ${esc(p.title)} »</button>
      <button class="btn ghost" data-action="gym-tpl" data-m="new" data-id="${esc(s.id)}">Enregistrer comme nouvelle séance habituelle</button>
      <button class="btn ghost" data-action="close-sheet">Ne rien changer</button></div>`);
  } else {
    openSheet(`<h2>Garder cette séance ?</h2><p class="muted">${esc(plural(done.length, 'exercice'))} : ${esc(done.map(l => name(l.exId)).join(', '))}.</p>
      <label class="field full"><span class="lab">Nom de la séance habituelle</span><input id="gymTplT" value="${esc(s.title)}" autocomplete="off"></label>
      <div class="acts col"><button class="btn" data-action="gym-tpl" data-m="new" data-id="${esc(s.id)}">L'enregistrer comme séance habituelle</button>
      <button class="btn ghost" data-action="close-sheet">Non merci</button></div>`);
  }
}

register({
  'gym-prog-ex': el => { progEx = el.value; },
  'gym-compose': () => { if (!liveSession()) composeSheet(); },
  'gym-exo': el => exoSheet(el.dataset.id),
  'gym-exo-edit': el => { const d = defOf(el.dataset.id); if (d) { closeSheet(); exoForm(d); } },
  'gym-pt': el => { const c = document.getElementById('gymPt'); if (c) c.textContent = el.dataset.t; document.querySelectorAll('#modal .gc-dot').forEach(x => x.classList.remove('on')); el.previousElementSibling?.classList.add('on'); haptic(); },
  'gym-redo': el => { const s = S.get(el.dataset.id); if (!s || liveSession()) return; closeSheet(); composeSheet(doneLines(s).map(l => l.exId).filter(defOf), s.title); },
  'gym-pick': el => {
    const id = el.dataset.id, i = pick.ids.indexOf(id);
    if (pick.multi) { if (i >= 0) pick.ids.splice(i, 1); else pick.ids.push(id); }
    else { pick.ids = i >= 0 ? [] : [id]; const n = document.getElementById('gymNewEx'); if (n && pick.ids.length) n.value = ''; }
    haptic(); refreshPick();
  },
  'gym-compose-go': async () => {
    if (!pick.ids.length || liveSession()) return;
    const title = (document.getElementById('gymCmpT')?.value || '').trim() || 'Séance libre';
    await S.save(newSession({ id: null, title, lines: pick.ids.map(lineFor) })); closeSheet(); location.hash = 'salle/seance';
  },
  'gym-live-add': () => liveAddSheet(),
  'gym-live-add-go': async () => {
    const s = liveSession(); if (!s) return;
    const nm = (document.getElementById('gymNewEx')?.value || '').trim();
    const exId = pick.ids[0] || (nm ? await ensureDef(nm) : null); if (!exId) return;
    const first = !s.ex.some(e => (e.sets || []).some(t => t.ok));
    s.ex.push({ ...liveEx(lineFor(exId), first), added: true });
    if (!s.restFrom) s.cur = s.ex.length - 1;
    await saveLive(s); closeSheet(); toast(`${defOf(exId)?.name || nm} ajouté à la séance`);
  },
  'gym-tpl': async el => {
    const s = S.get(el.dataset.id); if (!s) return;
    const done = doneLines(s), p = s.progId && S.get(s.progId);
    if (el.dataset.m === 'add' && p) {
      // Les nouveaux exercices prennent leur place dans la séance habituelle, juste après celui qui les précédait.
      const ex = [...(p.exercises || [])], tpl = new Set(ex.map(lineId));
      done.forEach((l, i) => { if (tpl.has(l.exId)) return; const prev = done.slice(0, i).reverse().find(x => ex.some(y => lineId(y) === x.exId)); const at = prev ? ex.findIndex(y => lineId(y) === prev.exId) + 1 : 0; ex.splice(at, 0, l); tpl.add(l.exId); });
      await S.save({ ...p, exercises: ex }); toast(`« ${p.title} » mise à jour`);
    } else {
      const title = (document.getElementById('gymTplT')?.value || '').trim() || (p ? `${p.title} (variante)` : s.title);
      const np = await S.save({ kind: 'gymprog', title, order: programs().length, exercises: done });
      if (!p) await S.save({ ...s, progId: np.id });
      toast(`« ${title} » ajoutée à tes séances habituelles`);
    }
    closeSheet();
  },
  'gym-start': async el => {
    if (liveSession()) { location.hash = 'salle/seance'; return; }
    const p = S.get(el.dataset.id); if (!p) return;
    await S.save(newSession(p)); location.hash = 'salle/seance';
  },
  'gym-back': async () => {
    const s = liveSession(); if (!s) return; const l = lastDone(s); if (!l) return;
    const t = s.ex[l.ei].sets[l.si]; t.ok = false; t.at = null;
    s.restFrom = null; s.cur = l.ei; s.ex[l.ei].skipped = false;
    await saveLive(s); clearInterval(rest); haptic(); toast('Série rouverte : corrige puis valide-la'); window.scrollTo({ top: 0 });
  },
  'gym-note': async inp => { const s = liveSession(); const e = s?.ex[+inp.dataset.e]; if (!e) return; e.sessNote = inp.value.trim(); await saveLive(s); toast('Note enregistrée'); },
  'gym-set': async inp => {
    const s = liveSession(); if (!s) return;
    const e = s.ex[+inp.dataset.e], t = e?.sets[+inp.dataset.s]; if (!t) return;
    t[inp.dataset.f] = inp.dataset.f === 'r' ? Math.round(n2(inp.value) ?? 0) : n2(inp.value);
    if (inp.dataset.f === 'w' && e.assist && t.w != null) t.w = -Math.abs(t.w);
    // Une charge changée sur une série se propage aux séries suivantes pas encore faites.
    if (inp.dataset.f === 'w') e.sets.forEach((x, i) => { if (i > +inp.dataset.s && !x.ok) x.w = t.w; });
    await saveLive(s);
  },
  'gym-set-ok': async el => {
    const s = liveSession(); if (!s) return;
    const t = s.ex[+el.dataset.e]?.sets[+el.dataset.s]; if (!t) return;
    t.ok = !t.ok; t.at = t.ok ? Date.now() : null;
    if (t.ok) recordCheck(s, s.ex[+el.dataset.e], t);
    // Repos réellement pris : de la série précédente à celle-ci, au plus la durée prévue.
    endRest(s, false);
    if (t.ok) { const e0 = s.ex[+el.dataset.e]; s.cur = +el.dataset.e; s.lastEx = +el.dataset.e; if (!el.dataset.quiet && cursor(s)) { s.restFrom = Date.now(); s.restPlan = restOf(exOf(s, e0)); } }
    await saveLive(s); haptic();
  },
  'gym-pause': async () => {
    const s = liveSession(); if (!s) return;
    if (s.pausedAt) { s.pausedMs = (s.pausedMs || 0) + Date.now() - s.pausedAt; s.pausedAt = null; toast('Chrono relancé'); }
    else { endRest(s, true); s.pausedAt = Date.now(); clearInterval(rest); toast('Chrono en pause'); }
    await saveLive(s);
  },
  'gym-focus': async el => { const s = liveSession(); if (!s) return; const e = s.ex[+el.dataset.e]; if (!e) return; e.skipped = false; s.cur = +el.dataset.e; endRest(s, true); await saveLive(s); window.scrollTo({ top: 0, behavior: 'smooth' }); },
  'gym-skip-ex': async el => { const s = liveSession(); const e = s?.ex[+el.dataset.e]; if (!e) return; e.skipped = true; s.cur = null; await saveLive(s); toast(`${e.name} passé, tu pourras y revenir dans « Toute la séance »`); },
  'gym-rest-stop': async () => { const s = liveSession(); if (s?.restFrom) { endRest(s, true); await saveLive(s); haptic(); } clearInterval(rest); window.scrollTo({ top: 0 }); },
  'gym-set-add': async el => { const s = liveSession(); const e = s?.ex[+el.dataset.e]; if (!e) return; const l = e.sets[e.sets.length - 1] || {}; e.sets.push({ r: l.r ?? 10, w: l.w ?? null, ok: false }); await saveLive(s); },
  'gym-set-del': async el => { const s = liveSession(); const e = s?.ex[+el.dataset.e]; if (!e || e.sets.length < 2) return; e.sets.pop(); await saveLive(s); },
  'gym-finish': async () => {
    const s = liveSession(); if (!s) return;
    const nOk = (s.ex || []).flatMap(e => e.sets).filter(t => t.ok).length;
    if (!nOk && !(await confirmSheet('Terminer sans série ?', 'Aucune série n’est cochée. La séance sera quand même enregistrée.', 'Terminer', false))) return;
    const r = await finish(s);
    toast(`Séance enregistrée : ${hms(r.durationSec * 1000)}, ≈ ${r.kcal} kcal`); location.hash = 'salle';
    tplPrompt(S.get(s.id));
  },
  'gym-cancel': async () => {
    const s = liveSession(); if (!s) return;
    if (!(await confirmSheet('Abandonner la séance ?', 'Les séries notées seront perdues.', 'Abandonner'))) return;
    await S.remove(s.id); clearInterval(rest); location.hash = 'salle';
  },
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
  'close-sheet': () => closeSheet(),
  'gym-ex-edit': el => { const p = S.get(el.dataset.p); const l = p?.exercises.find(x => lineId(x) === el.dataset.id); if (l) exForm(p, lineOf(l)); },
  'gym-ex-add': el => { const p = S.get(el.dataset.p); if (p) libPicker(p); },
  'gym-lib-add': async el => {
    const p = S.get(el.dataset.p), exId = el.dataset.ex; if (!p || !exId) return;
    const has = (p.exercises || []).some(x => lineId(x) === exId);
    if (has) { await S.save({ ...p, exercises: p.exercises.filter(x => lineId(x) !== exId) }); el.classList.remove('on'); el.setAttribute('aria-pressed', 'false'); return; }
    // Séries et répétitions : celles d'un autre programme qui contient déjà cet exercice, sinon 3 × 10.
    const other = programs().flatMap(q => q.exercises || []).find(x => lineId(x) === exId);
    await S.save({ ...p, exercises: [...(p.exercises || []), { exId, sets: other?.sets || 3, reps: other?.reps || '10' }] });
    el.classList.add('on'); el.setAttribute('aria-pressed', 'true'); haptic && haptic();
  },
  'gym-lib-new': el => { const p = S.get(el.dataset.p); if (p) exForm(p, null); },
  'gym-prog-add': () => openForm({ title: 'Nouveau programme', fields: [{ k: 'title', label: 'Nom', required: true, full: true, placeholder: 'Ex. Épaules abdos' }], submitLabel: 'Créer',
    onSubmit: async v => { await S.save({ kind: 'gymprog', title: v.title.trim(), order: programs().length, exercises: [] }); toast('Programme créé : ajoute ses exercices'); } }),
  'gym-prog-edit': el => {
    const p = S.get(el.dataset.id); if (!p) return;
    openForm({ title: 'Programme', values: { title: p.title, goal: weekGoal() }, fields: [
      { k: 'title', label: 'Nom', required: true, full: true },
      { k: 'goal', label: 'Objectif de séances de salle par semaine (tous programmes)', type: 'number', min: 1, step: '1', full: true },
    ], onDelete: async () => { await S.remove(p.id); toast('Programme supprimé'); },
    onSubmit: async v => { await S.save({ ...p, title: v.title.trim() }); const g = S.get(GOAL_ID); if (g && +v.goal > 0) await S.save({ ...g, target: Math.round(+v.goal), title: `${Math.round(+v.goal)} séances de salle` }); toast('Enregistré'); } });
  },
});

route('salle', { title: 'Salle', render: renderGym });
module('salle', { group: 'Corps', ic: 'dumbbell', title: 'Salle', order: 30, value: () => programs().length ? `${weekCount()} / ${+(S.get('goal-salle')?.target) || 3}` : '', sub: () => liveSession() ? 'Séance en cours' : programs().length ? (suggestion() ? `cette semaine · suggérée : ${suggestion().p.title}` : 'cette semaine') : 'Programmes, séries, charges' });
