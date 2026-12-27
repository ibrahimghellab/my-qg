// Wird : programme de révision du Coran (mourâja'a).
// - Rotation des parties déjà solides : une partie par jour, en alternance (A, B, puis C, D quand elles grossissent).
// - Une nouvelle portion par jour (≈ 1 page), découpée par sourate, en remontant de la fin d'Al-Jinn
//   jusqu'à Adh-Dhâriyât. Une portion « acquise » rejoint la rotation.
// - Le vendredi : pas de nouvelle portion, on consolide les portions de la semaine.
import { route, module } from '../router.js';
import * as S from '../store.js';
import { esc, icon, today, fmtShort, plural, toast, haptic } from '../util.js';
import { addDays, dow, diffDays } from '../schedule.js';
import { register } from '../actions.js';
import { openForm, openSheet, subnav } from '../ui.js';
import { TODO_TABS } from './tasks.js';
import { PARTS, where, verses, surahText, arNum } from '../coran.js';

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
const DEFAULT = { id: 'wird', kind: 'wird', unit: 0, half: 0, nextGroup: 0, pace: 0.5, consolidationDay: 5, time: null, log: {} };
export const wird = () => ({ ...DEFAULT, ...(S.get('wird') || {}) });
const saveWird = w => S.save({ ...w, id: 'wird', kind: 'wird' });
export const wirdStarted = () => !!S.get('wird');

/** Parties de la rotation (une par jour, au plus ~1 juz' = 20 pages) :
 *  A = An-Naba' → An-Nâs ; B = Al-Jinn (1re page) → Al-Moursalât, qui grossit à chaque demi-page apprise ;
 *  quand une partie atteint 20 pages, la suivante (C, D…) démarre. */
export const MAX_PAGES = 20;
const fmtPages = n => `${String(n).replace('.', ',')} page${n > 1 ? 's' : ''}`;
export function groups(w = wird()) {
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
export function plan(date = today(), w = wird()) {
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

/** Habitude « … wird … » existante : elle est suivie ici, plus affichée à part. */
export const wirdHabit = () => S.all('habit').find(x => /wird/i.test(x.title || ''));
/** Jours d'affilée avec la révision faite (aujourd'hui ne casse pas la série tant qu'il n'est pas fini). */
// Rattrapage : chaque partie révisée en plus un jour compte pour un jour manqué juste avant
// (tu rates mardi, tu fais 2 parties mercredi : la série continue).
function streakFrom(count, start) {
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
export function wirdStreak(w = wird()) {
  const count = new Map(Object.entries(w.log || {}).filter(([, l]) => l && (l.rev || l.part)).map(([d, l]) => [d, 1 + (+l.revExtra || 0)]));
  Object.keys((wirdHabit() || {}).log || {}).forEach(d => { if (!count.has(d)) count.set(d, 1); });
  const td = today(), done = count.has(td);
  const n = streakFrom(count, done ? td : addDays(td, -1));
  // Jours manqués juste avant aujourd'hui (3 max) : parties à faire aujourd'hui pour les rattraper.
  let gap = 0, e = addDays(td, -1);
  while (!count.has(e) && gap < 4) { gap++; e = addDays(e, -1); }
  const cur = count.get(td) || 0;
  let catchUp = gap >= 1 && gap <= 3 && count.has(e) ? gap + 1 : 0;
  if (catchUp && cur >= catchUp) catchUp = 0;
  const best = catchUp ? streakFrom(new Map(count).set(td, catchUp), td) : 0;
  return { n, today: done, catchUp, catchStreak: catchUp ? best : 0 };
}
const streakTxt = s => s.n ? `${s.n} jour${s.n > 1 ? 's' : ''} d'affilée` : 'Commence ta série aujourd’hui';

const groupLabel = x => x.rest ? `Partie ${x.key}, la suite : ${runs(x.rest)} (${plural(x.rest.length, 'sourate')})` : `Partie ${x.key} : ${x.from} → ${x.to} (${fmtPages(x.pages)})`;
const revTitle = x => x.rest ? `partie ${x.key}, la suite : ${runs(x.rest)}` : `révision ${x.key} : ${x.from} → ${x.to}`;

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

/* ---------- lire une portion ---------- */
const readBtn = (u, label = 'Lire') => `<button class="btn sm ghost" data-action="wird-read" data-s="${u.s}" data-a="${u.half === 2 ? Math.min(u.mid + 1, u.b) : u.a}" data-b="${u.half === 1 ? u.mid : u.b}">${icon('book', 14)}${esc(label)}</button>`;
/** Texte arabe des versets a à b, avec un repère à chaque changement de page du mushaf. */
async function readSheet(s, a, b) {
  let list;
  try { list = await surahText(s); } catch { return toast('Texte indisponible hors connexion pour l’instant. Ouvre-le une fois avec du réseau.'); }
  const part = list.slice(a - 1, b), whole = a === 1 && b === list.length;
  let page = 0;
  const body = part.map(([p, t], i) => { const sep = p !== page ? `${i ? '</p>' : ''}<span class="cq-p">Page ${p}</span><p class="cq" lang="ar" dir="rtl">` : ''; page = p; return `${sep}${esc(t)} <span class="cq-n">﴿${arNum(a + i)}﴾</span> `; }).join('') + '</p>';
  openSheet(`<h2>${esc(surahName(s))}</h2><p class="muted">${whole ? 'Sourate entière' : esc(verses(a, b).replace(/^./, c => c.toUpperCase()))}</p>
    <div class="cq-box">${a === 1 ? '<p class="cq cq-b" lang="ar" dir="rtl">بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ</p>' : ''}${body}</div>
    <div class="acts">${whole ? '' : `<button class="btn ghost" data-action="wird-read" data-s="${s}" data-a="1" data-b="${list.length}">Toute la sourate</button>`}<button class="btn" data-action="close-sheet">Fermer</button></div>
    <p class="hint">Texte du Mushaf de Médine (lecture Hafs), Encyclopédie du Noble Coran.</p>`, { wide: true });
}

/* ---------- écran #wird ---------- */
/** Régularité sur 6 semaines : révision entière, partielle ou manquée, du lundi au dimanche. */
function regularity(w) {
  const td = today(), hab = (wirdHabit() || {}).log || {}, log = w.log || {};
  const start = addDays(td, -((new Date(td + 'T12:00').getDay() + 6) % 7) - 35);
  let full = 0, part = 0, miss = 0;
  const first = [...Object.keys(log).filter(d => log[d] && (log[d].rev || log[d].part)), ...Object.keys(hab)].sort()[0] || td;
  const cells = Array.from({ length: 42 }, (_, i) => {
    const d = addDays(start, i), l = log[d] || {};
    if (d > td) return '<span class="wr-c fut"></span>';
    if (d < first) return '<span class="wr-c pre"></span>';
    const st = l.rev || hab[d] ? 'full' : l.part ? 'part' : d === td ? 'now' : 'miss';
    if (st === 'full') full++; else if (st === 'part') part++; else if (st === 'miss') miss++;
    return `<span class="wr-c ${st}" title="${d}"></span>`;
  }).join('');
  if (!full && !part) return '';
  return `<section class="panel"><div class="panel-h"><h3>Régularité</h3><span class="n">6 semaines</span></div>
    <div class="wr-g">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(x => `<span class="wr-h">${x}</span>`).join('')}${cells}</div>
    <div class="wr-lg"><span><i class="wr-c full"></i>${full} entières</span><span><i class="wr-c part"></i>${part} partielles</span><span><i class="wr-c miss"></i>${miss} manquées</span></div></section>`;
}

export function renderWird() {
  if (!wirdStarted()) return subnav(TODO_TABS, 'wird') + `
    <div class="welcome"><h3>Programme de révision du wird</h3>
    <p>Chaque jour : une partie de ta révision (en alternance) et une nouvelle portion d'environ une page, en remontant depuis la fin d'Al-Jinn jusqu'à Adh-Dhâriyât. Chaque portion acquise rejoint ta révision. Le vendredi, pas de nouvelle portion : tu consolides la semaine.</p>
    <p>Aujourd'hui, quelle partie dois-tu réviser ?</p>
    <div class="acts"><button class="btn" data-action="wird-start" data-g="0">A : An-Nâs → An-Naba'</button><button class="btn ghost" data-action="wird-start" data-g="1">B : Al-Moursalât → Al-Jinn</button></div></div>`;
  const td = today(), w = wird(), p = plan(td, w);
  const left = UNITS.length - w.unit;
  const perWeek = (+w.consolidationDay >= 0 ? 6 : 7) * (+w.pace || 1);
  const end = left ? addDays(td, Math.ceil((left - (+w.pace === 0.5 && w.half ? 0.5 : 0)) / perWeek * 7)) : td;
  const pct = Math.round(w.unit / UNITS.length * 100);
  const newBlock = p.consolidation
    ? `<section class="panel"><div class="panel-h"><h3>Vendredi : consolidation</h3></div><p class="empty">Pas de nouvelle portion aujourd'hui. Récite de mémoire les portions acquises cette semaine, et reprends celles qui accrochent.</p>
      ${p.week.length ? `<ul class="list">${p.week.map(u => `<li class="row"><span class="row-main"><span class="row-title">${esc(u.label)}</span><span class="row-meta">${esc(u.vs)} · ${esc(u.where)}</span></span>${readBtn(u)}</li>`).join('')}</ul>` : ''}
      <div><button class="btn${((w.log || {})[td] || {}).conso ? ' ghost' : ''}" data-action="wird-conso">${((w.log || {})[td] || {}).conso ? 'Consolidation faite' : 'Consolidation faite'}</button>${left ? ` <button class="btn ghost" data-action="wird-force-new">Avancer quand même : nouvelle portion</button>` : ''}</div></section>`
    : left ? `<section class="panel"><div class="panel-h"><h3>Nouvelle portion</h3><span class="n">${w.unit + 1}/${UNITS.length}</span></div>
      ${p.newDone ? `<p class="empty">${p.halfMode && p.half ? `1re moitié acquise aujourd'hui, bravo. Demain : la 2e moitié de <b>${esc(UNITS[w.unit]?.label || '')}</b>, puis la portion entière.` : `Acquise aujourd'hui, bravo. Elle fait maintenant partie de ta révision. La suivante : <b>${esc(UNITS[w.unit]?.label || '')}</b>.`}</p>${p.newExtra ? `<p class="hint">Aujourd'hui : ${plural(p.newExtra + 1, 'portion')} acquise${p.newExtra ? 's' : ''} en tout.</p>` : ''}
      <div class="acts">${UNITS[w.unit] ? `<button class="btn ghost" data-action="wird-new-more">${icon('plus', 14)} Avancer : faire aussi la suivante</button>` : ''}<button class="link" data-action="wird-undo">Annuler</button></div>`
        : `<p class="big-portion">${p.news.map(u => `${esc(u.label)}<br><span class="muted">${p.halfMode ? '' : esc(u.vs) + ' · '}${esc(u.where)}</span>`).join('<br>')}</p>
      <div class="acts">${p.news.map(u => readBtn(u, p.news.length > 1 ? `Lire ${u.label.split(' — ')[0]}` : 'Lire la portion')).join('')}</div>
      <ol class="steps">${p.halfMode && p.half ? '<li>Révise d’abord la 1re moitié d’hier, de mémoire.</li>' : ''}<li>Lis la portion <b>5 fois</b> en regardant, à voix basse, en soignant le tajwîd.</li><li>Récite-la <b>3 fois sans regarder</b>. Corrige chaque erreur sur le mushaf.</li>${p.halfMode && p.half ? '<li>Récite ensuite <b>toute la portion</b> d’une traite, 2 fois.</li>' : ''}${p.prev && !(p.halfMode && p.half) ? `<li>Relie-la à la portion précédente : récite <b>${esc(p.prev.label)}</b> puis la nouvelle, d'une traite.</li>` : ''}<li>Récite-la dans une prière de la journée (sunna, witr…).</li></ol>
      ${p.newMore ? `<p class="hint">Portion en plus pour avancer. Ne la valide que si elle est vraiment solide.</p>` : ''}
      <div class="acts"><button class="btn ok" data-action="wird-new" data-r="ok">Acquise</button>${p.newMore ? '<button class="btn ghost" data-action="wird-new" data-r="stop">Pas aujourd’hui finalement</button>' : '<button class="btn ghost" data-action="wird-new" data-r="again">À reprendre demain</button>'}</div>${p.forceNew ? '<div><button class="link" data-action="wird-force-new">Revenir à la consolidation</button></div>' : ''}`}</section>`
    : `<section class="panel"><p class="empty">Tu as tout réactivé jusqu'à Adh-Dhâriyât. Continue la rotation chaque jour pour garder tout solide.</p></section>`;
  return subnav(TODO_TABS, 'wird') + `
    <div class="stat-row"><div class="stat"><b class="mono">${wirdStreak(w).n}</b><span>jour${wirdStreak(w).n > 1 ? 's' : ''} d'affilée</span></div><div class="stat"><b class="mono">${w.unit}/${UNITS.length}</b><span>portions réactivées</span></div></div>
    <div class="avg-hero"><span class="eyebrow">Progression jusqu'à Adh-Dhâriyât</span><b class="mono">${pct} %</b><span class="muted">${plural(w.unit, 'portion')} réactivée${w.unit > 1 ? 's' : ''} sur ${UNITS.length} · ${left ? `fin estimée vers le ${esc(fmtShort(end))} à ce rythme` : 'terminé'}</span></div>
    <span class="meter big"><i class="good" style="width:${pct}%"></i></span>
    <section class="panel"><div class="panel-h"><h3>Révision du jour</h3><button class="link" data-action="wird-swap">Changer de partie</button></div>
      <p class="big-portion">${esc(groupLabel(p.rev))}</p>
      ${p.rev.units.length ? `<p class="hint">Inclut les portions réactivées : ${esc(p.rev.units.slice(-3).map(u => u.label).join(', '))}${p.rev.units.length > 3 ? '…' : ''}</p>` : ''}
      ${p.extras.length ? `<p class="hint">Aussi révisé${p.extras.length > 1 ? 'es' : 'e'} pour avancer : ${p.extras.map(x => `partie ${esc(x.key)}`).join(', ')}</p>` : ''}
      ${p.rev.rest ? `<p class="hint">Déjà fait : ${esc(runs(p.rev.doneList))}.</p>` : ''}
      <div class="acts"><button class="btn${p.revDone ? ' ghost' : ''}" data-action="wird-rev">${p.revDone ? 'Révision faite' : p.rev.rest ? 'J’ai fini la partie' : 'Révision faite'}</button>${!p.revDone ? `<button class="btn ghost" data-action="wird-part">J’en ai fait une partie</button>` : ''}${p.revDone && p.groups.length > 1 && p.extras.length < p.groups.length - 1 ? `<button class="btn ghost" data-action="wird-rev-more">${icon('plus', 14)} Avancer : partie ${esc(p.next.key)} aussi</button>` : ''}</div>
      ${(() => { const k = wirdStreak(w); return k.catchUp && p.groups.length > 1 ? `<p class="banner warn-soft">Tu as raté ${k.catchUp > 2 ? `${k.catchUp - 1} jours` : 'hier'} : révise <b>${k.catchUp} parties en tout</b> aujourd'hui (avec « Avancer ») pour rattraper et garder ta série à ${k.catchStreak} jours.</p>` : ''; })()}
      ${!p.revDone && p.groups.length > 1 ? `<p class="hint">Pas pu la faire hier ou tu préfères une autre partie ? « Changer de partie » passe à la suivante.</p>` : ''}</section>
    ${newBlock}
    ${fragilePanel(w, p)}
    ${hardPanel(w, p)}
    ${regularity(w)}
    <section class="panel"><div class="panel-h"><h3>Ta rotation</h3><span class="n">une partie par jour</span></div>
      <ul class="list">${p.groups.map((x, i) => { const isToday = i === p.todayIdx, isNext = (p.todayIdx + 1) % p.groups.length === i; return `<li class="row${isToday ? '' : ' off'}"><span class="jbadge">${x.key}</span><span class="row-main"><span class="row-title">${esc(x.from)} → ${esc(x.to)}</span><span class="row-meta">${fmtPages(x.pages)}${x.key !== 'A' && x === p.groups[p.groups.length - 1] ? ` · grossit d’une demi-page par jour jusqu’à ${MAX_PAGES}` : ''}${isToday ? " · aujourd'hui" : isNext ? ' · demain' : ''}</span></span></li>`; }).join('')}</ul>
      <p class="hint">Chaque portion apprise entre tout de suite dans ta révision. Quand la dernière partie atteint ${MAX_PAGES} pages (environ un juz'), une nouvelle partie démarre et ta rotation gagne un jour : jamais plus d'un juz' de révision par jour.</p></section>
    <section class="panel"><div class="panel-h"><h3>Prochaines portions, dans l’ordre</h3></div><ul class="list">${UNITS.slice(w.unit, w.unit + 7).map((u, i) => `<li class="row"><span class="jbadge">${i === 0 ? "Suivante" : w.unit + i + 1}</span><span class="row-main"><span class="row-title">${esc(u.label)}</span><span class="row-meta">${esc(u.vs)} · ${esc(u.where)}</span></span>${readBtn(u)}</li>`).join('')}</ul></section>
    <div class="toolbar"><button class="btn ghost sm" data-action="wird-settings">Réglages du programme</button><a class="btn ghost sm" href="#questions">${icon('book', 16)}Questions religieuses</a></div>
    <p class="hint">Une portion commence toujours au début d’une sourate, ou là où la précédente s’est arrêtée, et fait environ une page. Les pages sont celles du Mushaf de Médine (604 pages) ; avec un autre mushaf, fie-toi aux versets.</p>`;
}

/* ---------- nouvelles portions : relues 7 jours d'affilée ---------- */
// Une portion fraîchement acquise (ou qui a accroché) revient chaque jour, dès le lendemain, jusqu'à 7 jours relus.
// Un jour manqué ne remet pas à zéro : il se rajoute à la fin. Ensuite, elle ne compte plus que sur la rotation.
const DAYS7 = 7;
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
export function fragile(w = wird(), td = today()) {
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
export function fragileToday(w = wird(), td = today(), p = plan(td, w)) {
  const inRev = new Set(surahsOf(p.rev));
  const all = fragile(w, td), due = all.filter(x => x.due <= td);
  const done = Object.entries(w.frag || {}).filter(([i, f]) => f.last === td && UNITS[i] && !inRev.has(UNITS[i].s)).length;
  return { due: due.filter(x => !inRev.has(x.u.s)), inRev: due.filter(x => inRev.has(x.u.s)), soon: all.filter(x => x.due > td), done, all };
}
const fragStep = (w, i, ok) => {
  const st = { ...(w.frag || {}) }, td = today(), f = fragile(w, td).find(x => x.i === i);
  st[i] = ok ? { base: (w.frag || {})[i]?.base || addDays(td, -1), n: (f ? f.n : 0) + 1, last: td, hard: f?.hard } : { base: td, n: 0, last: null, hard: true };
  return { ...w, frag: st };
};
function fragilePanel(w, p) {
  const f = fragileToday(w, today(), p);
  if (!f.all.length) return '';
  const day = x => `<span class="wh-dots" aria-label="${x.n} jour${x.n > 1 ? 's' : ''} sur ${DAYS7}">${Array.from({ length: DAYS7 }, (_, i) => `<i class="${i < x.n ? 'on' : ''}"></i>`).join('')}</span>`;
  const row = x => `<li class="row"><span class="row-main"><span class="row-title">${esc(x.u.label)}</span><span class="row-meta"><span>${esc(x.u.vs)}, ${esc(x.u.where)}</span>${x.hard ? '<span class="tag warn">a accroché</span>' : ''}<span style="display:inline-flex;align-items:center;gap:8px;white-space:nowrap">jour ${x.n + 1} sur ${DAYS7}${day(x)}</span></span>
    <span class="fr-acts">${readBtn(x.u)}<button class="btn sm ghost" data-action="wird-frag" data-i="${x.i}" data-ok="0">Ça accroche</button><button class="btn sm" data-action="wird-frag" data-i="${x.i}" data-ok="1">${icon('check', 14)}Solide</button></span></span></li>`;
  return `<section class="panel"><div class="panel-h"><h3>Nouvelles portions, 7 jours d’affilée</h3>${f.due.length ? `<span class="n">${f.due.length} à relire</span>` : ''}</div>
    ${f.due.length ? `<ul class="list">${f.due.map(row).join('')}</ul>${f.due.length > 1 ? '<div class="acts"><button class="btn" data-action="wird-frag-all">Tout relu, c’est solide</button></div>' : ''}<p class="hint">Récite de mémoire, puis vérifie sur le mushaf. Chaque nouvelle portion revient tous les jours pendant 7 jours. « Ça accroche » : elle repart pour 7 jours. Un jour manqué se rajoute à la fin.</p>` : `<p class="hint">${f.done ? 'C’est fait pour aujourd’hui.' : 'Rien à relire en plus aujourd’hui.'}</p>`}
    ${f.inRev.length ? `<p class="hint">${esc(f.inRev.map(x => x.u.label).join(', '))} : ${p.revDone ? 'relu avec ta révision d’aujourd’hui' : 'déjà dans ta révision du jour, compté quand tu la coches'}.</p>` : ''}
    ${f.soon.length ? `<p class="muted small">Demain : ${f.soon.map(x => `${esc(x.u.label)} (jour ${x.n + 1} sur ${DAYS7})`).join(', ')}.</p>` : ''}</section>`;
}

/* ---------- passages où je bloque ---------- */
const MASTER = 3;
function hardPanel(w, p) {
  const all = w.hard || [], open = all.filter(x => (x.n || 0) < MASTER), done = all.filter(x => (x.n || 0) >= MASTER && (x.ok || '') >= addDays(today(), -30));
  const inRev = new Set(surahsOf(p.rev));
  const row = x => `<li class="row"><span class="mi-ic sm">${icon('book', 16)}</span><span class="row-main"><span class="row-title">${esc(surahName(x.s))}${inRev.has(x.s) ? ' <span class="tag ok">dans ta révision du jour</span>' : ''}</span><span class="row-meta">${x.ref ? esc(x.ref) + ' · ' : ''}marqué ${esc(ago(x.at))}</span></span>
    <span class="wh-dots" aria-label="${x.n || 0} sur ${MASTER}">${Array.from({ length: MASTER }, (_, i) => `<i class="${i < (x.n || 0) ? 'on' : ''}"></i>`).join('')}</span>
    <button class="btn sm ghost" data-action="wird-hard-ok" data-id="${esc(x.id)}" aria-label="Lu sans hésiter">${icon('check', 14)}</button></li>`;
  return `<section class="panel"><div class="panel-h"><h3>Passages à revoir</h3>${open.length ? `<span class="n">${open.length}</span>` : ''}<button class="link" data-action="wird-hard-add">${icon('plus', 14)}Je bloque</button></div>
    ${open.length ? `<ul class="list">${[...open].sort((a, b) => inRev.has(b.s) - inRev.has(a.s) || (a.at || '').localeCompare(b.at || '')).map(row).join('')}</ul><p class="hint">Coche quand tu l’as lu sans hésiter : au bout de ${MASTER} fois, le passage est maîtrisé.</p>` : '<p class="hint">Un verset qui accroche pendant la révision ? Note-le avec « Je bloque » : il reste ici jusqu’à ce que tu le lises trois fois sans hésiter.</p>'}
    ${done.length ? `<details><summary>Maîtrisés ce mois (${done.length})</summary><p class="muted small">${done.map(x => esc(surahName(x.s) + (x.ref ? ' ' + x.ref : ''))).join(' · ')}</p></details>` : ''}</section>`;
}
const ago = d => { const n = d ? diffDays(d.slice(0, 10), today()) : 0; return n <= 0 ? "aujourd'hui" : n === 1 ? 'hier' : `il y a ${n} j`; };

/* ---------- actions ---------- */
const markHabit = async () => {
  const h = S.all('habit').find(x => /wird/i.test(x.title || ''));
  if (h && !(h.log || {})[today()]) await S.save({ ...h, log: { ...(h.log || {}), [today()]: 1 } });
};
const setLog = (w, patch) => ({ ...w, log: Object.fromEntries(Object.entries({ ...(w.log || {}), [today()]: { ...((w.log || {})[today()] || {}), ...patch } }).sort().slice(-400)) });

const actionsRef = register({
  'wird-read': el => readSheet(+el.dataset.s, +el.dataset.a, +el.dataset.b),
  'wird-start': async el => { await saveWird({ ...DEFAULT, nextGroup: +el.dataset.g, createdAt: Date.now() }); toast('Programme lancé'); },
  'wird-rev': async () => {
    let w = wird(); const n = groups(w).length, done = !!((w.log || {})[today()] || {}).rev; haptic();
    const extra = done ? +((w.log || {})[today()] || {}).revExtra || 0 : 0;
    const l0 = (w.log || {})[today()] || {};
    if (!done) fragileToday(w).inRev.forEach(x => { w = fragStep(w, x.i, true); });
    w = setLog(w, { rev: !done, revExtra: 0, partBefore: done ? null : w.part || null });
    w.nextGroup = done ? (((w.nextGroup - 1 - extra) % n) + n) % n : (w.nextGroup + 1) % n;
    w.part = done ? l0.partBefore || null : null;
    await saveWird(w);
    if (!done) { await markHabit(); toast('Révision faite, qu\'Allah te la facilite'); }
  },
  'wird-part': () => {
    const w = wird(), p = plan(today(), w), list = p.rev.rest || surahsOf(p.rev);
    if (list.length < 2) return;
    const opts = list.map(x => [String(x), surahName(x)]);
    openForm({
      title: `Partie ${p.rev.key} : ce que tu as fait`,
      intro: '<p class="hint">Choisis la première et la dernière sourate récitées. Le reste de la partie t’attend demain (ou plus tard aujourd’hui).</p>',
      values: { a: String(list[0]), b: String(list[Math.min(list.length - 1, 9)]) },
      fields: [
        { k: 'a', label: 'De', type: 'select', options: opts, full: true },
        { k: 'b', label: 'Jusqu’à', type: 'select', options: opts, full: true },
      ],
      submitLabel: 'Enregistrer',
      onSubmit: async v => {
        const [a, b] = [+v.a, +v.b].sort((x, y) => x - y);
        let x = wird(); const prev = x.part && x.part.key === p.rev.key ? x.part.done || [] : [];
        const done = [...new Set([...prev, ...list.filter(s => s >= a && s <= b)])].sort((m, n) => m - n);
        const rest = surahsOf(p.rev).filter(s => !done.includes(s));
        if (!rest.length) { await saveWird({ ...x, part: null }); await actionsRef['wird-rev'](); return; }
        x = setLog({ ...x, part: { key: p.rev.key, done } }, { part: true });
        await saveWird(x); await markHabit();
        toast(`Noté. Il reste : ${runs(rest)}`);
      },
    });
  },
  'wird-rev-more': async () => {
    let w = wird(); const n = groups(w).length, l = (w.log || {})[today()] || {}; if (!l.rev) return; haptic();
    const key = groups(w)[w.nextGroup % n].key;
    w = setLog(w, { revExtra: (+l.revExtra || 0) + 1 }); w.nextGroup = (w.nextGroup + 1) % n;
    await saveWird(w); toast(`Partie ${key} révisée en plus, tu prends de l'avance`);
  },
  'wird-rev-less': async () => {
    let w = wird(); const n = groups(w).length, l = (w.log || {})[today()] || {}; if (!(+l.revExtra > 0)) return;
    w = setLog(w, { revExtra: +l.revExtra - 1 }); w.nextGroup = (w.nextGroup - 1 + n) % n; await saveWird(w);
  },
  'wird-new-more': async () => { let w = wird(); const l = (w.log || {})[today()] || {}; if (l.unit !== 'ok' || !UNITS[w.unit]) return; await saveWird(setLog(w, { unit: 'more' })); },
  'wird-force-new': async () => { let w = wird(); const l = (w.log || {})[today()] || {}; await saveWird(setLog(w, { forceNew: !l.forceNew })); },
  'wird-new': async el => {
    let w = wird(); haptic(); const l = (w.log || {})[today()] || {}, more = l.unit === 'more';
    if (el.dataset.r === 'stop') { await saveWird(setLog(w, { unit: 'ok' })); return; }
    if (el.dataset.r === 'ok') {
      w = setLog(w, { unit: 'ok', from: more ? l.from : w.unit, fromHalf: more ? l.fromHalf : +w.half || 0, newExtra: more ? (+l.newExtra || 0) + 1 : 0 });
      if (+w.pace === 0.5 && !w.half) { w.half = 1; toast('1re moitié acquise. Demain : la 2e moitié, puis la portion entière.'); }
      else { w.unit = Math.min(UNITS.length, w.unit + Math.max(1, +w.pace || 1)); w.half = 0; toast('Portion acquise, elle rejoint ta révision'); }
    }
    else { w = setLog(w, { unit: 'again' }); toast('On la reprend demain'); }
    await saveWird(w);
  },
  'wird-undo': async () => { let w = wird(); const l = (w.log || {})[today()] || {}; if (l.unit === 'ok' || l.unit === 'more') { w.unit = l.from ?? Math.max(0, w.unit - 1); w.half = l.fromHalf ?? 0; w = setLog(w, { unit: null, newExtra: 0 }); await saveWird(w); } },
  'wird-hard-add': () => {
    const w = wird(), p = plan(today(), w), list = [...new Set(groups(w).flatMap(g => surahsOf(g)))].sort((a, b) => b - a);
    openForm({
      title: 'Je bloque sur un passage',
      values: { s: String(surahsOf(p.rev)[0] ?? list[0]) },
      fields: [
        { k: 's', label: 'Sourate', type: 'select', options: list.map(x => [String(x), surahName(x)]), full: true },
        { k: 'ref', label: 'Versets', optional: true, full: true, placeholder: 'Ex. v. 17 à 20' },
      ],
      submitLabel: 'Ajouter',
      onSubmit: async v => {
        let x = wird(); x = { ...x, hard: [...(x.hard || []), { id: S.newId(), s: +v.s, ref: (v.ref || '').trim(), n: 0, at: today() }] };
        UNITS.forEach((u, i) => { if (u.s === +v.s && i < x.unit) x = fragStep(x, i, false); });
        await saveWird(x); toast('Noté, il reviendra ici');
      },
    });
  },
  'wird-hard-ok': async el => {
    const x = wird(); haptic(); let msg = '';
    const hard = (x.hard || []).map(h => { if (h.id !== el.dataset.id) return h; const n = (h.n || 0) + 1; msg = n >= MASTER ? 'Passage maîtrisé, ma shâ Allah' : `${n} sur ${MASTER}`; return { ...h, n, last: today(), ok: n >= MASTER ? today() : null }; })
      .filter(h => !(h.n >= MASTER && (h.ok || '') < addDays(today(), -60)));
    await saveWird({ ...x, hard }); toast(msg);
  },
  'wird-frag': async el => {
    const ok = el.dataset.ok === '1'; haptic();
    await saveWird(fragStep(wird(), +el.dataset.i, ok));
    const n = (wird().frag || {})[el.dataset.i]?.n || 0;
    toast(!ok ? 'Elle repart pour 7 jours, dès demain' : n >= DAYS7 ? '7 jours sur 7, ma shâ Allah' : `Jour ${n} sur ${DAYS7}`);
  },
  'wird-frag-all': async () => {
    let w = wird(); haptic(); const due = fragileToday(w).due;
    due.forEach(x => { w = fragStep(w, x.i, true); });
    await saveWird(w); toast(`${plural(due.length, 'portion relue', 'portions relues')}, qu’Allah te ${due.length > 1 ? 'les' : 'la'} facilite`);
  },
  'wird-conso': async () => { let w = wird(); const d = !!((w.log || {})[today()] || {}).conso; await saveWird(setLog(w, { conso: !d })); },
  'wird-swap': async () => { const w = wird(), n = groups(w).length; await saveWird({ ...w, part: null, nextGroup: (w.nextGroup + 1) % n }); },
  'wird-settings': () => {
    const w = wird();
    openForm({
      title: 'Réglages du wird',
      values: { pace: String(w.pace || 1), consolidationDay: String(w.consolidationDay), time: w.time, unit: String(w.unit) },
      fields: [
        { k: 'pace', label: 'Nouvelles portions par jour', type: 'select', options: [['0.5', 'Une demi-portion (recommandé pour reprendre)'], ['1', '1 portion, environ une page'], ['2', '2 portions (vacances)']], full: true },
        { k: 'consolidationDay', label: 'Jour de consolidation (sans nouvelle portion)', type: 'select', full: true, options: [['5', 'Vendredi'], ['6', 'Samedi'], ['0', 'Dimanche'], ['-1', 'Aucun']] },
        { k: 'time', label: 'Me le rappeler à', type: 'time', optional: true, hint: 'Notification si la révision du jour n’est pas cochée.' },
        { k: 'unit', label: 'Où j’en suis (prochaine portion à réactiver)', type: 'select', full: true, options: UNITS.map((u, i) => [String(i), `${u.label}, ${u.vs}`]).concat([[String(UNITS.length), 'Tout est réactivé']]) },
      ],
      onSubmit: async v => { await saveWird({ ...w, half: +v.pace === 0.5 && +v.unit === w.unit ? (w.half || 0) : 0, pace: +v.pace, consolidationDay: +v.consolidationDay, time: v.time || null, unit: +v.unit }); toast('Réglages enregistrés'); },
    });
  },
});
export { diffDays };

route('wird', { title: 'Wird', tab: 'taches', render: renderWird });
module('wird', { group: 'Foi', ic: 'moon', title: 'Wird', order: 40, value: () => plan(today()).revDone ? 'Fait' : `Partie ${plan(today()).rev.key}`, show: () => wirdStarted(), sub: () => { const s = wirdStreak(); return s.n ? `${plural(s.n, 'jour')} d’affilée` : 'commence ta série'; } });
