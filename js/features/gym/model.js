// Salle : séances, programmes, records, conseils de charge.
import { num } from '../../domain/format.js';
import { better, doneSets, guessMuscle, lineId, n2, repRange, slug, targetOf } from '../../domain/gym.js';
import { addDays, diffDays } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';

export const GOAL_ID = 'goal-salle';
const REST = 90; // secondes de repos par défaut
export const fmtRest = sec => `${Math.floor(sec / 60)} min${sec % 60 ? ' ' + String(sec % 60).padStart(2, '0') : ''}`;
export const fmtKg = v => v == null || v === '' ? '' : `${num(v, 2)}`;

export const programs = () => S.all('gymprog').sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || (a.title || '').localeCompare(b.title || '', 'fr'));
export const sessions = () => S.all('gymsession').filter(s => s.status === 'done').sort((a, b) => (b.endedAt || 0) - (a.endedAt || 0));
export const liveSession = () => S.all('gymsession').find(s => s.status === 'live') || null;
export const mondayOf = d => addDays(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7));
export function weekCount(d = today()) { const m = mondayOf(d); return sessions().filter(s => s.date >= m && s.date <= addDays(m, 6)).length; }
export const weekGoal = () => +(S.get(GOAL_ID)?.target) || 3;

/** Charge affichée : « 50 kg », « 10 kg / côté », « assistance 11,3 kg ». */
export function load(ex, w = ex.weight) {
  if (w == null || w === '') return ex.assist ? 'assistance ?' : 'charge libre';
  if (ex.assist) return +w ? `assistance ${fmtKg(Math.abs(w))} kg` : 'sans assistance';
  return `${fmtKg(w)} kg${ex.perSide ? ' / côté' : ''}`;
}

/* ---------- bibliothèque d'exercices ---------- */
export const library = () => S.all('gymex').sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr'));
export const defOf = exId => S.get('gx-' + exId);
export const ZONE = { abdos: [6, 16] };
export const muscleOf = (exId, name) => defOf(exId)?.muscle || guessMuscle(defOf(exId)?.name || name);
/** Ligne de programme complète : fiche de l'exercice + séries / répétitions du programme (ancien format accepté). */
export function lineOf(line) {
  const id = line.exId || line.id, d = defOf(id) || line;
  return { ...d, sets: line.sets ?? d.sets ?? 3, reps: line.reps ?? d.reps ?? '10', id, exId: id };
}
export const linesOf = p => (p?.exercises || []).map(lineOf);
/** Séries et répétitions par défaut d'un exercice hors programme : celles d'un programme qui le contient, sinon de la dernière fois. */
function defaultLine(exId) {
  for (const p of programs()) { const l = (p.exercises || []).find(x => lineId(x) === exId); if (l) return { sets: l.sets ?? 3, reps: l.reps ?? '10' }; }
  const r = runsOf(exId)[0], m = r && String(r.e.target || '').match(/^\s*(\d+)\s*×\s*(.+)$/);
  return m ? { sets: +m[1], reps: m[2].trim() } : { sets: 3, reps: '10' };
}
/** Crée (ou retrouve par son nom) une fiche d'exercice ; renvoie son exId. */
export async function ensureDef(name, fiche = {}) {
  const same = library().find(d => (d.name || '').toLowerCase() === name.toLowerCase());
  if (same) return same.exId;
  let exId = slug(name); if (defOf(exId)) exId += '-' + S.newId().slice(0, 4);
  await S.save({ id: 'gx-' + exId, kind: 'gymex', exId, name, perSide: false, assist: false, rest: null, note: '', weight: null, ...fiche });
  return exId;
}
/** Exercice prêt pour une séance en direct, à la position donnée (first : rien n'a encore été fait). */
export function liveEx(ex, first) {
  const [lo] = repRange(ex.reps), n = Math.max(1, +ex.sets || 3), w = startW(ex, first);
  return { exId: ex.id, name: ex.name, target: `${n} × ${ex.reps || '10'}`, perSide: !!ex.perSide, assist: !!ex.assist, sets: [...Array(n)].map(() => ({ r: lo, w, ok: false })) };
}
export const lineFor = exId => ({ ...lineOf({ exId }), ...defaultLine(exId) });

/* ---------- historique et charge de départ ---------- */
export const fmtD = d => new Date(d + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
/** Exécutions passées d'un exercice, de la plus récente à la plus ancienne. first : fait en 1er dans la séance.
 *  w : charge de travail (la plus haute des séries réussies, hors dégressives). */
export function runsOf(exId, before = Infinity) {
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
/** Conseil de progression : sur la séance de référence, toutes les séries réussies au moins au haut de l'objectif
 *  d'alors, à la charge de référence → on monte (2,5 kg, ou 2,5 kg d'assistance en moins). */
export function advice(ex, first) {
  const r = refOf(ex.id, first); if (!r) return null;
  const { n, range: [, hi] } = targetOf(r.e.target, ex.reps), atW = r.ok.filter(t => n2(t.w) === r.w);
  if (atW.length < (n || +ex.sets || 3) || !atW.every(t => (+t.r || 0) >= hi)) return null;
  if (r.w == null) return { txt: 'Toutes les séries réussies : augmente un peu la difficulté.' };
  if (ex.assist) { const w = -Math.max(0, Math.abs(r.w) - 2.5); return { w, txt: `Toutes les séries à ${hi} ou plus : réduis l'assistance à ${fmtKg(Math.abs(w))} kg.` }; }
  const w = r.w + 2.5; return { w, txt: `Toutes les séries à ${hi} ou plus à ${fmtKg(r.w)} kg : passe à ${fmtKg(w)} kg${ex.perSide ? ' / côté' : ''}.` };
}
/** Charge proposée au départ : conseil de progression, sinon référence, sinon charge saisie sur la fiche. */
export const startW = (ex, first) => advice(ex, first)?.w ?? refOf(ex.id, first)?.w ?? (ex.weight ?? null);
export const lastLine = (ex, first) => {
  const r = refOf(ex.id, first); if (!r) return '';
  const fmt = x => `${fmtD(x.s.date)} : ${x.ok.map(t => t.r).join(' · ')} × ${load(x.e, x.w)}`;
  return r.kept ? `Dernière fois (${fmt(r.last)}), plus léger que la fois d'avant (${fmt(r)}) : on repart de ${load(r.e, r.w)}.` : `Dernière fois${r.first !== !!first ? '' : first ? ' en 1er' : ''} (${fmt(r)})`;
};
/* ---------- accueil : dernière séance et progression ---------- */
export const volOf = s => (s.ex || []).reduce((a, e) => a + (e.sets || []).filter(t => t.ok).reduce((b, t) => { const w = n2(t.w), r = +t.r || 0; return b + (w > 0 ? w * r * (e.perSide ? 2 : 1) : 0); }, 0), 0);
export const kgFmt = v => `${Math.round(v).toLocaleString('fr-FR')} kg`;

/* ---------- chrono ---------- */
export const elapsed = s => Math.max(0, (s.pausedAt || s.endedAt || Date.now()) - s.startedAt - (s.pausedMs || 0));
export const hm = min => { min = Math.round(min); return min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}` : `${min} min`; };
export const durMin = s => s.durationSec ? s.durationSec / 60 : +s.minutes || 0;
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
export const ago = d => { const k = diffDays(d, today()); return k === 0 ? "aujourd'hui" : k === 1 ? 'hier' : `il y a ${k} jours`; };

/** Série en cours : l'exercice choisi (s.cur) s'il lui reste des séries, sinon le premier exercice pas fini. */
export function cursor(s) {
  const left = e => e && !e.skipped && (e.sets || []).some(t => !t.ok);
  let ei = left(s.ex[s.cur]) ? +s.cur : s.ex.findIndex(left);
  if (ei < 0) return null;
  return { ei, si: s.ex[ei].sets.findIndex(t => !t.ok) };
}
export const exOf = (s, e) => { const l = (S.get(s.progId)?.exercises || []).find(x => lineId(x) === e.exId); return l ? lineOf(l) : { ...(defOf(e.exId) || e), id: e.exId }; };
export const setTxt = (e, t) => `${t.r ?? '?'} × ${load(e, t.w)}`;

/** Séance habituelle suggérée : celle qui n'a pas été faite depuis le plus longtemps (jamais faite d'abord). */
export function suggestion() {
  const l = programs().filter(p => (p.exercises || []).length).map(p => ({ p, last: sessions().find(s => s.progId === p.id) }));
  l.sort((a, b) => (a.last?.endedAt || 0) - (b.last?.endedAt || 0) || (a.p.order ?? 99) - (b.p.order ?? 99));
  return l[0] || null;
}
export const record = (ex, runs) => runs.filter(r => r.w != null).reduce((best, r) => !best || better(ex, r.w, best.w) || (r.w === best.w && Math.max(...r.ok.map(t => +t.r || 0)) > Math.max(...best.ok.map(t => +t.r || 0))) ? r : best, null);
export const setsTxt = r => `${r.ok.map(t => t.r).join(' · ')} × ${load(r.e, r.w)}`;
export const sign = v => (v > 0 ? '+' : v < 0 ? '−' : '') + fmtKg(Math.abs(v));

/* ---------- actions ---------- */
export const saveLive = s => S.save({ ...s });
export function newSession(p) {
  return {
    kind: 'gymsession', status: 'live', progId: p.id || null, title: p.title, date: today(), startedAt: Date.now(),
    ex: (p.lines || linesOf(p)).map((ex, i) => liveEx(ex, i === 0)),
  };
}
export const lastRun = exId => runsOf(exId)[0];
/** Exercices réellement faits, dans l'ordre, avec leurs séries / répétitions visées. */
export const doneLines = s => (s.ex || []).filter(e => (e.sets || []).some(t => t.ok)).map(e => { const m = String(e.target || '').match(/^\s*(\d+)\s*×\s*(.+)$/); return { exId: e.exId, sets: m ? +m[1] : e.sets.length, reps: m ? m[2].trim() : '10' }; });
