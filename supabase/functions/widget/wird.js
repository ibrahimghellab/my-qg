// Wird : rotation des révisions, portions à réactiver, relecture sur 7 jours, série.
import { PARTS, verses, where } from './coran.js';
import { plural } from './format.js';
import { addDays, diffDays, dow } from './schedule.js';

/* ---------- données : sourates 51 à 78, page de début (Mushaf de Médine) ---------- */
const SURAHS = {
  51: ['Adh-Dhâriyât', 520], 52: ['At-Toûr', 523], 53: ['An-Najm', 526], 54: ['Al-Qamar', 528], 55: ['Ar-Rahmân', 531],
  56: ["Al-Wâqi'a", 534], 57: ['Al-Hadîd', 537], 58: ['Al-Moujâdala', 542], 59: ['Al-Hachr', 545], 60: ['Al-Moumtahana', 549],
  61: ['As-Saff', 551], 62: ["Al-Joumou'a", 553], 63: ['Al-Mounâfiqoûn', 554], 64: ['At-Taghâboun', 556], 65: ['At-Talâq', 558],
  66: ['At-Tahrîm', 560], 67: ['Al-Moulk', 562], 68: ['Al-Qalam', 564], 69: ['Al-Hâqqa', 566], 70: ["Al-Ma'ârij", 568],
  71: ['Noûh', 570], 72: ['Al-Jinn', 572], 73: ['Al-Mouzzammil', 574], 74: ['Al-Mouddaththir', 575], 75: ['Al-Qiyâma', 577],
  76: ['Al-Insân', 578], 77: ['Al-Moursalât', 580], 78: ["An-Naba' (Amma yatasâ'aloûn)", 582],
};
/** Noms des sourates 79 à 114 (juz' Amma), pour noter une révision faite en partie. */
const AMMA = ["An-Nâzi'ât", "'Abasa", 'At-Takwîr', 'Al-Infitâr', 'Al-Moutaffifîn', 'Al-Inchiqâq', 'Al-Bouroûj', 'At-Târiq', "Al-A'lâ (Sabbih)",
  'Al-Ghâchiya', 'Al-Fajr', 'Al-Balad', 'Ach-Chams', 'Al-Layl', 'Ad-Douhâ', 'Ach-Charh', 'At-Tîn', "Al-'Alaq", 'Al-Qadr', 'Al-Bayyina',
  'Az-Zalzala', "Al-'Âdiyât", "Al-Qâri'a", 'At-Takâthour', "Al-'Asr", 'Al-Houmaza', 'Al-Fîl', 'Qouraych', "Al-Mâ'oûn", 'Al-Kawthar',
  'Al-Kâfiroûn', 'An-Nasr', 'Al-Masad', 'Al-Ikhlâs', 'Al-Falaq', 'An-Nâs'];
export const surahName = s => s >= 79 ? AMMA[s - 79] : s === 78 ? "An-Naba' (Amma)" : SURAHS[s]?.[0] || `Sourate ${s}`;
const ORD = ['', '1re', '2e', '3e', '4e', '5e', '6e'];

/** Portions à réactiver, dans l'ordre : la fin d'Al-Jinn, puis Noûh, Al-Ma'ârij… jusqu'à Adh-Dhâriyât.
 *  Le découpage suit les sourates (js/coran.js) ; il y a autant de portions qu'avant, la progression enregistrée reste donc juste. */
export const UNITS = PARTS.map(p => {
  const [s, a, b, mid, page, , , , k, n] = p, name = SURAHS[s][0];
  return { s, a, b, mid, page, k, n, where: where(p), vs: verses(a, b), label: `${name} — ${n === 1 ? 'en entier' : `${ORD[k]} partie sur ${n}`}` };
});

/* ---------- état ---------- */
export const DEFAULT = { id: 'wird', kind: 'wird', unit: 0, half: 0, nextGroup: 0, pace: 0.5, consolidationDay: 5, time: null, log: {} };

/** Parties de la rotation (une par jour, au plus ~1 juz' = 20 pages) :
 *  A = An-Naba' → An-Nâs ; B = Al-Jinn (1re page) → Al-Moursalât, qui grossit à chaque demi-page apprise ;
 *  quand une partie atteint 20 pages, la suivante (C, D…) démarre. */
export const MAX_PAGES = 20;
export const fmtPages = n => `${String(n).replace('.', ',')} page${n > 1 ? 's' : ''}`;
export function groups(w) {
  const g = [{ key: 'A', from: 'An-Nâs', to: "An-Naba'", pages: 23, units: [] }];
  let cur = { key: 'B', from: 'Al-Moursalât', to: 'Al-Jinn (début)', pages: 10, units: [] };
  const learned = UNITS.slice(0, w.unit).map(u => ({ ...u, size: 1 }));
  if (+w.pace === 0.5 && w.half && UNITS[w.unit]) learned.push({ ...UNITS[w.unit], size: 0.5, half: true });
  const letters = 'CDEFGH';
  for (const u of learned) {
    if (cur.pages + u.size > MAX_PAGES) { g.push(cur); cur = { key: letters[g.length - 2] || '?', from: SURAHS[u.s][0], pages: 0, units: [] }; }
    cur.units.push(u); cur.pages += u.size;
  }
  g.push(cur);
  g.forEach(x => {
    if (!x.units.length) return;
    const last = x.units[x.units.length - 1];
    const lastIdx = UNITS.findIndex(u => u.page === last.page && u.s === last.s);
    const complete = !last.half && !UNITS.some((u, i) => i > lastIdx && u.s === last.s);
    x.to = SURAHS[last.s][0] + (complete ? '' : ' (en partie)');
  });
  // Affichage dans l'ordre du mushaf : de la sourate la plus haute à la plus basse (An-Naba' → An-Nâs).
  g.forEach(x => { [x.from, x.to] = [x.to, x.from]; });
  return g;
}

/** Sourates d'une partie de la rotation, dans l'ordre du mushaf. */
export function surahsOf(g) {
  const set = new Set(g.key === 'A' ? Array.from({ length: 37 }, (_, i) => 78 + i) : g.key === 'B' ? [72, 73, 74, 75, 76, 77] : []);
  (g.units || []).forEach(u => set.add(u.s));
  return [...set].sort((a, b) => a - b);
}
/** Suites de sourates consécutives : [[78..87], [90..92]] → « An-Naba' → Al-A'lâ, Al-Balad → Al-Layl ». */
export function runs(list) {
  const out = [];
  list.forEach(s => { const r = out[out.length - 1]; if (r && s === r[r.length - 1] + 1) r.push(s); else out.push([s]); });
  return out.map(r => r.length > 1 ? `${surahName(r[0])} → ${surahName(r[r.length - 1])}` : surahName(r[0])).join(', ');
}

/** Ce que tu dois faire un jour donné. */
export function plan(date, w) {
  const g = groups(w), log = (w.log || {})[date] || {};
  const extra = log.rev ? +log.revExtra || 0 : 0;
  const n = g.length, todayIdx = log.rev ? (((w.nextGroup - 1 - extra) % n) + n) % n : w.nextGroup % n;
  const rev = g[todayIdx], next = g[w.nextGroup % n];
  const extras = Array.from({ length: extra }, (_, i) => g[(todayIdx + 1 + i) % n]);
  const consolidation = dow(date) === +w.consolidationDay && !log.forceNew;
  const halfMode = +w.pace === 0.5;
  const base = consolidation ? [] : UNITS.slice(w.unit, w.unit + (log.unit === 'ok' ? 0 : halfMode ? 1 : Math.max(1, +w.pace || 1)));
  const news = halfMode ? base.map(u => ({ ...u, label: `${u.label} · ${w.half ? `${verses(Math.min(u.mid + 1, u.b), u.b)}, puis la portion entière` : verses(u.a, u.mid)}`, half: w.half ? 2 : 1 })) : base;
  const week = UNITS.slice(Math.max(0, w.unit - 6), w.unit);
  // Révision faite en partie : on ne garde que ce qui reste de la partie.
  let revShown = rev;
  if (w.part && w.part.key === rev.key && !log.rev) {
    const done = new Set(w.part.done || []), rest = surahsOf(rev).filter(x => !done.has(x));
    if (rest.length) revShown = { ...rev, rest, doneList: [...done].sort((a, b) => a - b) };
  }
  return { rev: revShown, next, extras, newExtra: +log.newExtra || 0, newMore: log.unit === 'more', forceNew: !!log.forceNew, todayIdx, halfMode, half: +w.half || 0, revDone: !!log.rev, news, newDone: log.unit === 'ok', consolidation, week, prev: UNITS[w.unit - 1] || null, groups: g };
}
/** Jours d'affilée avec la révision faite (aujourd'hui ne casse pas la série tant qu'il n'est pas fini). */
// Rattrapage : chaque partie révisée en plus un jour compte pour un jour manqué juste avant
// (tu rates mardi, tu fais 2 parties mercredi : la série continue).
export function streakFrom(count, start) {
  let d = start, n = 0, bank = 0, guard = 0;
  while (guard++ < 3650) {
    const c = count.get(d) || 0;
    if (c) { n++; bank += c - 1; d = addDays(d, -1); continue; }
    // Trou : on ne le comble que s'il est entièrement couvert ET qu'un jour fait existe juste avant.
    let k = 0, e = d;
    while (!count.get(e) && k <= bank) { k++; e = addDays(e, -1); }
    if (!n || k > bank || !count.get(e)) break;
    n += k; bank -= k; d = e;
  }
  return n;
}

/** Série en cours : wird enregistré, journal de l'ancienne habitude « wird », jour. */
export function streakOf(w, habitLog, td) {
  const count = new Map(Object.entries(w.log || {}).filter(([, l]) => l && (l.rev || l.part)).map(([d, l]) => [d, 1 + (+l.revExtra || 0)]));
  Object.keys(habitLog || {}).forEach(d => { if (!count.has(d)) count.set(d, 1); });
  const done = count.has(td), n = streakFrom(count, done ? td : addDays(td, -1));
  // Jours manqués juste avant aujourd'hui (3 max) : parties à faire aujourd'hui pour les rattraper.
  let gap = 0, e = addDays(td, -1);
  while (!count.has(e) && gap < 4) { gap++; e = addDays(e, -1); }
  const cur = count.get(td) || 0;
  let catchUp = gap >= 1 && gap <= 3 && count.has(e) ? gap + 1 : 0;
  if (catchUp && cur >= catchUp) catchUp = 0;
  return { n, today: done, catchUp, catchStreak: catchUp ? streakFrom(new Map(count).set(td, catchUp), td) : 0 };
}

export const groupLabel = x => x.rest ? `Partie ${x.key}, la suite : ${runs(x.rest)} (${plural(x.rest.length, 'sourate')})` : `Partie ${x.key} : ${x.from} → ${x.to} (${fmtPages(x.pages)})`;
export const revTitle = x => x.rest ? `partie ${x.key}, la suite : ${runs(x.rest)}` : `révision ${x.key} : ${x.from} → ${x.to}`;

/* ---------- nouvelles portions : relues 7 jours d'affilée ---------- */
// Une portion fraîchement acquise (ou qui a accroché) revient chaque jour, dès le lendemain, jusqu'à 7 jours relus.
// Un jour manqué ne remet pas à zéro : il se rajoute à la fin. Ensuite, elle ne compte plus que sur la rotation.
export const DAYS7 = 7;
/** Date d'acquisition de chaque portion (index dans UNITS), lue dans le journal. */
function acquired(w) {
  const out = {};
  Object.entries(w.log || {}).sort(([a], [b]) => a.localeCompare(b)).forEach(([d, l]) => {
    if (!l || !(l.unit === 'ok' || l.unit === 'more') || l.from == null) return;
    for (let i = 0; i <= (+l.newExtra || 0); i++) if (+l.from + i < w.unit) out[+l.from + i] = d;
  });
  return out;
}
/** Portions encore dans leurs 7 jours, la plus en retard d'abord : { i, u, n, due, late, hard }. */
function fragile(w, td) {
  const acq = acquired(w), st = w.frag || {}, out = [];
  new Set([...Object.keys(acq), ...Object.keys(st)]).forEach(k => {
    const i = +k, u = UNITS[i]; if (!u || i >= w.unit) return;
    const f = st[k] || (acq[k] && acq[k] >= addDays(td, -30) ? { base: acq[k], n: 0 } : null);
    if (!f || f.n >= DAYS7) return;
    const due = addDays(f.last || f.base, 1);
    out.push({ i, u, n: f.n, due, late: diffDays(due, td), hard: !!f.hard });
  });
  return out.sort((a, b) => a.due.localeCompare(b.due) || a.i - b.i);
}
/** À relire aujourd'hui, sans celles déjà dans la partie de révision du jour ; done : celles relues aujourd'hui. */
export function fragileToday(w, td, p = plan(td, w)) {
  const inRev = new Set(surahsOf(p.rev));
  const all = fragile(w, td), due = all.filter(x => x.due <= td);
  const done = Object.entries(w.frag || {}).filter(([i, f]) => f.last === td && UNITS[i] && !inRev.has(UNITS[i].s)).length;
  return { due: due.filter(x => !inRev.has(x.u.s)), inRev: due.filter(x => inRev.has(x.u.s)), soon: all.filter(x => x.due > td), done, all };
}
export const fragStep = (w, i, ok, td) => {
  const st = { ...(w.frag || {}) }, f = fragile(w, td).find(x => x.i === i);
  st[i] = ok ? { base: (w.frag || {})[i]?.base || addDays(td, -1), n: (f ? f.n : 0) + 1, last: td, hard: f?.hard } : { base: td, n: 0, last: null, hard: true };
  return { ...w, frag: st };
};
export const setLog = (w, patch, td) => ({ ...w, log: Object.fromEntries(Object.entries({ ...(w.log || {}), [td]: { ...((w.log || {})[td] || {}), ...patch } }).sort().slice(-400)) });
