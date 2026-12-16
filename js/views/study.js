import { route, module } from '../router.js';
import * as S from '../store.js';
import { esc, icon, today, fmtShort, fmtDM, fmtLong, fmtMonth, DAYS_S, WEEK_ORDER, num, plural, toast, ls, mondayOf, COURSE_COLOR } from '../util.js';
import { addDays, addMonths, diffDays, slotsOn, dow } from '../schedule.js';
import { taskRow, sortTasks, emptyBox, newBtn, jLabel, exChip } from './common.js';
import { courseSessions, courseOfEvent, sessionsByKey } from '../courses-sync.js';
import { eventOccursOn } from '../schedule.js';
import { isEvaluation, EVAL_COLOR } from '../util.js';
import { subnav, confirmSheet } from '../ui.js';
import { register } from '../actions.js';
import { editItem } from '../kinds.js';

const TABS = [['etudes', 'Emploi du temps'], ['etudes/notes', 'Notes'], ['etudes/examens', 'Examens'], ['etudes/fiches', 'Fiches'], ['etudes/focus', 'Focus']];
const courses = () => S.all('course').sort((a, b) => a.title.localeCompare(b.title, 'fr'));

/* ---------- moyennes ---------- */
/** Semestre universitaire d'une date : S1 = septembre → janvier, S2 = février → août. Ex. « S1 2026-2027 ». */
export function semesterOf(d) {
  if (!d) return null;
  const y = +d.slice(0, 4), m = +d.slice(5, 7);
  const start = m >= 9 ? y : y - 1;
  return { key: `${start}-${m >= 9 || m === 1 ? 1 : 2}`, label: `S${m >= 9 || m === 1 ? 1 : 2} ${start}-${start + 1}` };
}
let sem = null; // semestre affiché dans l'onglet Notes (null = semestre en cours)
const inSem = g => !sem || sem === 'all' || semesterOf(g.date)?.key === sem;
export function courseAvg(cid) {
  const g = S.all('grade').filter(x => x.courseId === cid && x.value != null && inSem(x));
  let w = 0, s = 0;
  g.forEach(x => { const c = x.coef ?? 1; s += (x.value / (x.outOf || 20)) * 20 * c; w += c; });
  return w ? s / w : null;
}
function overallAvg() {
  let w = 0, s = 0;
  courses().forEach(c => { const a = courseAvg(c.id); if (a != null) { const k = c.coef ?? 1; s += a * k; w += k; } });
  return w ? s / w : null;
}
const avgClass = a => a == null ? '' : a >= 14 ? 'good' : a >= 10 ? 'mid' : 'low';

/* ---------- emploi du temps ---------- */

/* ---------- emploi du temps : vues jour / semaine / mois ---------- */
const tt = Object.assign({ mode: 'semaine' }, ls.get('qg-tt', {}));
let ttSel = today();
/** Cours d'un jour : séances des calendriers d'emploi du temps, créneaux manuels et examens. */
function ttEntries(date) {
  const out = [];
  [...sessionsByKey().values()].flat().filter(e => eventOccursOn(e, date)).forEach(e => {
    const c = courseOfEvent(e), ev = isEvaluation(e);
    out.push({ start: e.start, end: e.end, title: e.title, place: e.place, teacher: c?.teacher, ev, color: ev ? EVAL_COLOR : c?.color || e.color || COURSE_COLOR, href: c ? '#cours/' + c.id : '#calendrier' });
  });
  slotsOn(courses(), date).forEach(({ c, s }) => out.push({ start: s.start, end: s.end, title: c.title, place: s.place || c.place, teacher: c.teacher, ev: false, color: c.color || COURSE_COLOR, href: '#cours/' + c.id }));
  S.all('exam').filter(e => e.date === date).forEach(e => { const c = e.courseId ? S.get(e.courseId) : null; out.push({ start: e.time, end: null, title: e.title, place: e.place, teacher: c?.title, ev: true, de: !e.big, color: EVAL_COLOR, href: '#etudes/examens' }); });
  return out.sort((a, b) => (a.start || '99').localeCompare(b.start || '99'));
}
const ttCard = x => `<a class="ttcard${x.ev ? ' eval' : ''}" style="--c:${esc(x.color)}" href="${esc(x.href)}">
  <div class="tt-time"><b class="mono">${esc(x.start || '—')}</b>${x.end ? `<span class="mono">${esc(x.end)}</span>` : ''}</div>
  <div class="tt-main"><b>${esc(x.title)}</b>${[x.place, x.teacher].filter(Boolean).length ? `<span>${esc([x.place, x.teacher].filter(Boolean).join(' · '))}</span>` : ''}${x.ev ? `<span class="tag eval">${x.de ? 'DE' : 'Examen'}</span>` : ''}</div></a>`;
function ttDay(date) {
  const list = ttEntries(date);
  return `<section class="tt-day"><h3 class="cap">${date === today() ? "Aujourd'hui · " : ''}${esc(fmtLong(date))}</h3>
    ${list.length ? `<div class="ttcards">${list.map(ttCard).join('')}</div>` : '<p class="empty">Pas de cours ce jour-là.</p>'}</section>`;
}
const dots = date => [...new Set(ttEntries(date).map(x => x.color))].slice(0, 3).map(c => `<i style="background:${esc(c)}"></i>`).join('');
function ttView(td) {
  const nav = (label, unit) => `<div class="weeknav"><button class="iconbtn sm" data-action="tt-shift" data-d="-1" aria-label="${unit} précédent${unit === 'Semaine' ? 'e' : ''}">${icon('chev-l', 18)}</button><span class="cap">${esc(label)}</span><button class="iconbtn sm" data-action="tt-shift" data-d="1" aria-label="${unit} suivant${unit === 'Semaine' ? 'e' : ''}">${icon('chev-r', 18)}</button>${ttSel !== td ? '<button class="link" data-action="tt-today">Aujourd\'hui</button>' : ''}</div>`;
  const wrap = h => `<div data-swipe="tt-shift">${h}</div>`;
  if (tt.mode === 'jour') return wrap(nav(fmtShort(ttSel), 'Jour') + ttDay(ttSel));
  if (tt.mode === 'mois') {
    const m = ttSel.slice(0, 7), start = mondayOf(m + '-01');
    const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
    const weeks = cells[35].slice(0, 7) === m ? 6 : 5;
    const grid = cells.slice(0, weeks * 7).map(d => `<button class="cday${d.slice(0, 7) !== m ? ' out' : ''}${d === td ? ' today' : ''}${d === ttSel ? ' sel' : ''}" data-action="tt-sel" data-date="${d}" aria-pressed="${d === ttSel}" aria-label="${esc(fmtLong(d))}"><span class="cnum">${+d.slice(8)}</span><span class="cdots">${dots(d)}</span></button>`).join('');
    return wrap(nav(fmtMonth(m), 'Mois') + `<div class="cal" data-swipe-v><div class="cal-dow">${WEEK_ORDER.map(d => `<span>${DAYS_S[d]}</span>`).join('')}</div><div class="cal-grid">${grid}</div></div>` + ttDay(ttSel));
  }
  const monday = mondayOf(ttSel);
  const strip = WEEK_ORDER.map((d, i) => {
    const date = addDays(monday, i), n = ttEntries(date).length;
    return `<button class="dchip${date === ttSel ? ' sel' : ''}${date === td ? ' today' : ''}" data-action="tt-sel" data-date="${date}" aria-pressed="${date === ttSel}" aria-label="${esc(fmtLong(date))}, ${n} cours"><small>${DAYS_S[d]}</small><b>${+date.slice(8)}</b><span class="cdots">${dots(date)}</span></button>`;
  }).join('');
  return wrap(nav(`Semaine du ${fmtDM(monday)}`, 'Semaine') + `<div class="daystrip" data-swipe-v>${strip}</div>` + ttDay(ttSel));
}

function renderTimetable() {
  const cs = courses();
  if (!cs.length) return emptyBox('Aucun cours', "Ajoute tes cours avec leurs créneaux de la semaine. Ils s'affichent dans ton emploi du temps et sur la page Aujourd'hui, et tu reçois une notification avant chaque cours.", newBtn('course', 'Ajouter un cours'));
  const td = today();
  let html = `<div class="toolbar"><div class="seg" role="group" aria-label="Affichage">${[['jour', 'Jour'], ['semaine', 'Semaine'], ['mois', 'Mois']].map(([m, l]) => `<button data-action="tt-mode" data-m="${m}" aria-pressed="${tt.mode === m}">${l}</button>`).join('')}</div></div>`;
  html += ttView(td);
  html += `<h3 class="section-h">Mes matières</h3>`;
  html += `<div class="cards">${cs.map(c => {
    const a = courseAvg(c.id);
    const hw = S.all('task').filter(t => t.courseId === c.id && !t.done).length;
    const next = S.all('exam').filter(e => e.courseId === c.id && e.date >= td).sort((x, y) => x.date.localeCompare(y.date))[0];
    const nextSess = courseSessions(c).find(e => e.date >= td);
    return `<a class="ccard" href="#cours/${esc(c.id)}" style="--c:${esc(c.color)}">
      <h3>${esc(c.title)} ${exChip(c)}</h3>
      <div class="meta">${c.teacher ? `<span>${esc(c.teacher)}</span>` : ''}${(c.slots || []).length ? `<span class="mono">${esc(c.slots.map(s => `${DAYS_S[s.day]} ${s.start}`).join(' · '))}</span>` : ''}</div>
      <div class="kpis"><span><b class="mono ${avgClass(a)}">${a == null ? '–' : num(a)}</b> moyenne</span><span><b class="mono">${hw}</b> devoir${hw > 1 ? 's' : ''}</span>${next ? `<span><b class="mono">${jLabel(diffDays(td, next.date))}</b> examen</span>` : ''}</div>
      ${nextSess ? `<div class="meta"><span>Prochaine séance : ${esc(fmtShort(nextSess.date))}${nextSess.start ? ' à ' + esc(nextSess.start) : ''}</span></div>` : ''}</a>`;
  }).join('')}</div>`;
  return html;
}

/* ---------- fiche d'un cours ---------- */
export function renderCourse(id) {
  const c = S.get(id);
  if (!c) return emptyBox('Cours introuvable', 'Il a peut-être été supprimé.', '<a class="btn" href="#etudes">Retour aux cours</a>');
  const td = today();
  const hw = S.all('task').filter(t => t.courseId === id).sort(sortTasks);
  const open = hw.filter(t => !t.done), done = hw.filter(t => t.done).slice(0, 5);
  const grades = S.all('grade').filter(g => g.courseId === id).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const exams = S.all('exam').filter(e => e.courseId === id).sort((a, b) => a.date.localeCompare(b.date));
  const notes = S.all('note').filter(n => n.courseId === id).sort((a, b) => (b._u || 0) - (a._u || 0));
  const cards = S.all('card').filter(k => k.courseId === id);
  const dueCards = cards.filter(k => !k.due || k.due <= td).length;
  const a = courseAvg(id);
  const focus = S.all('focus').filter(f => f.courseId === id).reduce((s, f) => s + (f.minutes || 0), 0);
  const sessions = courseSessions(c).filter(e => e.date >= td).slice(0, 6);
  return `<a class="back" href="#etudes">${icon('chev-l', 16)}Cours</a>
  <div class="course-head" style="--c:${esc(c.color)}"><div><h2>${esc(c.title)}</h2><p class="muted">${[c.teacher, c.place].filter(Boolean).map(esc).join(' · ')}</p>
    ${(c.slots || []).length ? `<p class="mono small">${esc(c.slots.map(s => `${DAYS_S[s.day]} ${s.start}–${s.end}`).join(' · '))}</p>` : ''}</div>
    <button class="btn ghost sm" data-action="edit" data-id="${esc(id)}">Modifier</button></div>
  <div class="stat-row">
    <div class="stat"><b class="mono ${avgClass(a)}">${a == null ? '–' : num(a)}</b><span>moyenne /20</span></div>
    <a class="stat" href="#reviser/${esc(id)}"><b class="mono">${dueCards}/${cards.length}</b><span>fiches à revoir</span></a>
    <div class="stat"><b class="mono">${Math.round(focus / 60 * 10) / 10}</b><span>h de travail</span></div>
  </div>
  <div class="grid">
    ${sessions.length ? `<section class="panel"><div class="panel-h"><h3>Prochaines séances</h3><a class="link" href="#calendrier">Calendrier</a></div><ul class="list">${sessions.map(e => `<li class="row"><span class="jbadge">${jLabel(diffDays(td, e.date))}</span><span class="row-main"><span class="row-title">${esc(fmtShort(e.date))}${e.start ? ' · ' + esc(e.start) + (e.end ? '–' + esc(e.end) : '') : ''}</span><span class="row-meta">${isEvaluation(e) ? '<span class="tag eval">Examen</span>' : ''}${esc(e.place || '')}</span></span></li>`).join('')}</ul></section>` : ''}
    <section class="panel"><div class="panel-h"><h3>Devoirs</h3><button class="link" data-action="new" data-kind="task" data-preset="${esc(JSON.stringify({ courseId: id, category: 'Études', due: addDays(td, 7) }))}">Ajouter</button></div>
      ${open.length ? `<ul class="list">${open.map(t => taskRow(t, { noCourse: true, noCat: true })).join('')}</ul>` : '<p class="empty">Aucun devoir en attente.</p>'}
      ${done.length ? `<details><summary>Terminés récemment</summary><ul class="list">${done.map(t => taskRow(t, { noCourse: true, noCat: true })).join('')}</ul></details>` : ''}</section>
    <section class="panel"><div class="panel-h"><h3>Notes</h3><button class="link" data-action="new" data-kind="grade" data-preset="${esc(JSON.stringify({ courseId: id }))}">Ajouter</button></div>
      ${grades.length ? `<ul class="list">${grades.map(gradeRow).join('')}</ul>` : '<p class="empty">Aucune note pour l’instant.</p>'}</section>
    <section class="panel"><div class="panel-h"><h3>Examens</h3><button class="link" data-action="new" data-kind="exam" data-preset="${esc(JSON.stringify({ courseId: id }))}">Ajouter</button></div>
      ${exams.length ? `<ul class="list">${exams.map(examRow).join('')}</ul>` : '<p class="empty">Aucun examen prévu.</p>'}</section>
    <section class="panel"><div class="panel-h"><h3>Notes de cours</h3><button class="link" data-action="new" data-kind="note" data-preset="${esc(JSON.stringify({ courseId: id }))}">Ajouter</button></div>
      ${notes.length ? `<ul class="list">${notes.map(n => `<li class="row"><button class="row-main" data-action="edit" data-id="${esc(n.id)}"><span class="row-title">${esc(n.title)}</span><span class="row-meta clamp">${esc((n.body || '').slice(0, 140))}</span></button></li>`).join('')}</ul>` : '<p class="empty">Résumés, liens, formules à retenir…</p>'}</section>
    <section class="panel"><div class="panel-h"><h3>Fiches de révision</h3><button class="link" data-action="new" data-kind="card" data-preset="${esc(JSON.stringify({ courseId: id }))}">Ajouter</button></div>
      ${cards.length ? `<p class="empty">${plural(cards.length, 'fiche')}, dont ${dueCards} à revoir aujourd'hui.</p><div><a class="btn sm" href="#reviser/${esc(id)}">Réviser maintenant</a> <a class="btn sm ghost" href="#etudes/fiches">Gérer</a></div>` : '<p class="empty">Crée des fiches question/réponse : l’appli te les remontre au bon moment pour bien les retenir.</p>'}</section>
    ${c.notes ? `<section class="panel"><div class="panel-h"><h3>Infos</h3></div><p class="pre">${esc(c.notes)}</p></section>` : ''}
  </div>`;
}

function gradeRow(g) {
  const v = (g.value / (g.outOf || 20)) * 20;
  return `<li class="row"><span class="grade mono ${avgClass(v)}">${num(g.value, 2)}<small>/${g.outOf || 20}</small></span>
    <button class="row-main" data-action="edit" data-id="${esc(g.id)}"><span class="row-title">${esc(g.title)}</span><span class="row-meta">${g.date ? esc(fmtShort(g.date)) : ''}${(g.coef ?? 1) !== 1 ? ` · coef. ${num(g.coef)}` : ''}${exChip(g)}</span></button></li>`;
}
/* ---------- planning de révision ---------- */
const toM = t => t ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : null;
const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
/** Créneaux occupés d'une journée (cours, rendez-vous, tâches avec heure), en minutes. */
function busyOn(d, extra = []) {
  const b = [];
  slotsOn(S.all('course'), d).forEach(({ s }) => b.push([toM(s.start), toM(s.end) || toM(s.start) + 60]));
  S.all('event').filter(e => !e.allDay && e.start && eventOccursOn(e, d)).forEach(e => b.push([toM(e.start), toM(e.end) || toM(e.start) + 60]));
  [...S.all('task'), ...extra].filter(t => t.due === d && t.time && !t.done).forEach(t => b.push([toM(t.time), toM(t.time) + 60]));
  return b;
}
const free = (busy, st, len = 60) => busy.every(([a, b]) => st + len + 15 <= a || st >= b + 15);
/** Une heure libre ce jour-là : le soir après les cours, le matin les jours sans cours. */
function freeSlot(d, extra) {
  const busy = busyOn(d, extra), hasClass = slotsOn(S.all('course'), d).length || S.all('event').some(e => e.sub && eventOccursOn(e, d));
  const order = (hasClass ? [18, 19, 20, 17, 21, 13, 12] : [10, 11, 14, 15, 16, 17, 18, 9, 19, 20]).map(h => h * 60);
  const nowM = d === today() ? new Date().getHours() * 60 + new Date().getMinutes() + 30 : 0;
  const m = order.find(x => x >= nowM && free(busy, x));
  return m == null ? null : hhmm(m);
}
const revKey = x => x.key;
const plannedFor = key => S.all('task').some(t => t.examKey === key);
/** Examens à venir + évaluations repérées dans le calendrier (60 jours). */
function upcomingTargets() {
  const td = today(), out = S.all('exam').filter(e => e.date > td).map(e => ({ key: e.id, title: e.title, date: e.date, courseId: e.courseId, notes: e.notes, big: !!e.big }));
  for (let i = 1; i <= 60; i++) {
    const d = addDays(td, i);
    S.all('event').filter(e => isEvaluation(e) && eventOccursOn(e, d)).forEach(e => {
      const c = courseOfEvent(e);
      if (!out.some(x => x.date === d && x.title === e.title)) out.push({ key: `${e.id}@${d}`, title: e.title, date: d, courseId: c?.id || null, ev: e.id, big: true });
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
function evalTarget(evId, d) { return upcomingTargets().find(x => x.key === `${evId}@${d}`) || null; }
/** Séances (tâches) à créer : départ une semaine avant (2 semaines pour un gros examen), J-7, J-4, J-2, J-1 ;
 *  une séance longue le week-end avant l'examen s'il tombe dans cette période ; dès aujourd'hui si l'examen est proche.
 *  Au plus 2 révisions par jour, dans une heure libre. */
function planRevisions(x, already = []) {
  const td = today(), n = diffDays(td, x.date);
  let offs = (x.big ? [14, 10, 7, 4, 2, 1] : [7, 4, 2, 1]).filter(o => o <= n && o >= 1);
  const start = x.big ? 14 : 7;
  if (n >= 2 && n < start && !offs.includes(n)) offs.unshift(n);
  // Week-end avant l'examen (dimanche de préférence, sinon samedi), entre J-7 et J-2 : séance longue.
  let wOff = null;
  for (let o = 2; o <= Math.min(7, n); o++) { const w = dow(addDays(x.date, -o)); if (w === 0 || w === 6) { wOff = o; break; } }
  if (wOff) offs = [...offs.filter(o => Math.abs(o - wOff) > 1 || o === 1 && wOff !== 1), wOff].filter((o, k, a) => a.indexOf(o) === k);
  offs.sort((a, b) => b - a);
  const out = [];
  offs.forEach((o, i) => {
    let d = addDays(x.date, -o);
    const pending = [...already, ...out];
    const load = dd => [...S.all('task'), ...pending].filter(t => t.due === dd && t.examKey && !t.done).length;
    while (d >= td && (load(d) >= 2 || !freeSlot(d, pending))) d = addDays(d, -1);
    if (d < td || out.some(p => p.due === d)) return;
    const last = i === offs.length - 1, long = o === wOff;
    out.push({ kind: 'task', title: `Réviser : ${x.title}${long ? ' (séance longue : tout le cours + annales)' : last ? ' (dernière relecture)' : ''}`, due: d, time: freeSlot(d, pending), priority: last || long ? 'haute' : 'normale', category: 'Études', courseId: x.courseId || null, examKey: revKey(x), notes: x.notes || null, done: false });
  });
  return out;
}

function examRow(e) {
  const td = today(), d = diffDays(td, e.date), c = e.courseId ? S.get(e.courseId) : null;
  return `<li class="row${d < 0 ? ' done' : ''}"><span class="jbadge${d >= 0 && d <= 3 ? ' hot' : ''}">${jLabel(d)}</span>
    <button class="row-main" data-action="edit" data-id="${esc(e.id)}"><span class="row-title">${esc(e.title)}</span><span class="row-meta">${esc(fmtShort(e.date))}${e.time ? ' · ' + esc(e.time) : ''}${c ? ` · ${esc(c.title)}` : ''}${e.place ? ' · ' + esc(e.place) : ''}${exChip(e)}</span></button>
    ${d > 0 ? (plannedFor(e.id) ? '<span class="pill ok">planifié</span>' : `<button class="btn sm ghost" data-action="plan-revisions" data-id="${esc(e.id)}">Planifier</button>`) : ''}</li>`;
}

/* ---------- onglets ---------- */
function renderGrades() {
  const cs = courses();
  if (!cs.length) return emptyBox('Ajoute d’abord tes cours', 'Les notes sont rangées par cours, avec un coefficient pour chacun.', newBtn('course', 'Ajouter un cours'));
  const sems = [...new Map(S.all('grade').map(g => semesterOf(g.date)).filter(Boolean).map(x => [x.key, x])).values()].sort((a, b) => b.key.localeCompare(a.key));
  const curKey = semesterOf(today()).key;
  if (sem == null) sem = sems.some(x => x.key === curKey) ? curKey : sems[0]?.key || 'all';
  const semAvgs = sems.map(x => { const keep = sem; sem = x.key; const a = overallAvg(); sem = keep; return { ...x, a }; });
  const o = overallAvg();
  const label = sem === 'all' ? 'Moyenne générale (tous semestres)' : `Moyenne du ${sems.find(x => x.key === sem)?.label || semesterOf(today()).label}`;
  const chips = sems.length > 1 || (sems.length === 1 && sems[0].key !== curKey) ? `<div class="seg" role="group" aria-label="Semestre">${semAvgs.map(x => `<button data-action="sem" data-v="${x.key}" aria-pressed="${sem === x.key}">${esc(x.label)}${x.a != null ? ` · ${num(x.a)}` : ''}</button>`).join('')}<button data-action="sem" data-v="all" aria-pressed="${sem === 'all'}">Tout</button></div>` : '';
  return `${chips}<div class="avg-hero"><span class="eyebrow">${esc(label)}</span><b class="mono ${avgClass(o)}">${o == null ? '–' : num(o, 2)}</b><span class="muted">/20, pondérée par les coefficients des cours</span></div>
  <div class="toolbar">${newBtn('grade', 'Ajouter une note')}</div>
  <section class="panel"><ul class="list">${cs.map(c => {
    const a = courseAvg(c.id), n = S.all('grade').filter(g => g.courseId === c.id && inSem(g)).length;
    return `<li class="row"><span class="bar" style="background:${esc(c.color)}"></span><a class="row-main" href="#cours/${esc(c.id)}"><span class="row-title">${esc(c.title)}</span><span class="row-meta">${plural(n, 'note')} · coef. ${num(c.coef ?? 1)}</span></a>
      <span class="meter wide"><i class="${avgClass(a)}" style="width:${a == null ? 0 : a / 20 * 100}%"></i></span><b class="mono avg ${avgClass(a)}">${a == null ? '–' : num(a)}</b></li>`;
  }).join('')}</ul></section>`;
}
function renderExams() {
  const td = today();
  const ex = S.all('exam').sort((a, b) => a.date.localeCompare(b.date));
  const up = ex.filter(e => e.date >= td), past = ex.filter(e => e.date < td).reverse();
  const todo = upcomingTargets().filter(x => !plannedFor(x.key)).length;
  let html = `<div class="toolbar">${newBtn('exam', 'Ajouter un DE')}${todo > 1 ? `<button class="btn ghost" data-action="plan-all">Tout planifier (${todo})</button>` : ''}</div>`;
  if (!ex.length && !upcomingTargets().length) return html + emptyBox('Aucun examen', 'Ajoute tes examens : tu vois le compte à rebours, tu es prévenu une semaine avant et la veille, et « Planifier » crée tes séances de révision.');
  const evs = upcomingTargets().filter(x => x.ev);
  if (evs.length) html += `<section class="panel"><div class="panel-h"><h3>Examens</h3><span class="pill">calendrier de l’école · révision dès 2 semaines</span></div><ul class="list">${evs.map(x => { const d = diffDays(td, x.date), c = x.courseId ? S.get(x.courseId) : null; return `<li class="row"><span class="jbadge${d <= 3 ? ' hot' : ''}">${jLabel(d)}</span><span class="row-main"><span class="row-title">${esc(x.title)}</span><span class="row-meta">${esc(fmtShort(x.date))}${c ? ' · ' + esc(c.title) : ''}</span></span>${plannedFor(x.key) ? '<span class="pill ok">planifié</span>' : `<button class="btn sm ghost" data-action="plan-revisions" data-ev="${esc(x.ev)}" data-date="${esc(x.date)}">Planifier</button>`}</li>`; }).join('')}</ul></section>`;
  html += `<section class="panel"><div class="panel-h"><h3>DE en classe</h3><span class="n">${up.length}</span></div>${up.length ? `<ul class="list">${up.map(examRow).join('')}</ul>` : '<p class="empty">Aucun DE à venir. Ajoute ceux annoncés en cours.</p>'}</section>`;
  if (past.length) html += `<section class="panel"><div class="panel-h"><h3>Passés</h3></div><ul class="list">${past.slice(0, 20).map(examRow).join('')}</ul></section>`;
  return html;
}
const INTERVALS = [0, 1, 2, 4, 8, 16, 30];
function renderCards() {
  const td = today();
  const cards = S.all('card');
  let html = `<div class="toolbar">${newBtn('card', 'Nouvelle fiche')}${cards.length ? `<a class="btn ghost" href="#reviser/all">${icon('play', 16)}Tout réviser</a>` : ''}</div>`;
  if (!cards.length) return html + emptyBox('Aucune fiche', 'Une fiche = une question au recto, la réponse au verso. Quand tu la connais, elle revient plus tard (1, 2, 4, 8, 16 puis 30 jours). Quand tu la rates, elle revient demain. C’est la répétition espacée.');
  const groups = [[null, 'Sans cours'], ...courses().map(c => [c.id, c.title, c.color])];
  html += groups.map(([cid, title, color]) => {
    const list = cards.filter(k => (k.courseId || null) === cid);
    if (!list.length) return '';
    const due = list.filter(k => !k.due || k.due <= td).length;
    const boxes = [1, 2, 3, 4, 5, 6].map(b => list.filter(k => (k.box || 1) === b).length);
    return `<section class="panel"><div class="panel-h">${color ? `<span class="bar" style="background:${esc(color)}"></span>` : ''}<h3>${esc(title)}</h3><span class="n">${due} à revoir</span>${due ? `<a class="link" href="#reviser/${cid || 'none'}">Réviser</a>` : ''}</div>
      <div class="boxes" aria-label="Répartition par niveau">${boxes.map((n, i) => `<span title="Niveau ${i + 1}"><i style="height:${list.length ? Math.max(4, n / list.length * 100) : 4}%"></i><small>${n}</small></span>`).join('')}</div>
      <details><summary>Voir les ${list.length} fiches</summary><ul class="list">${list.map(k => `<li class="row"><button class="row-main" data-action="edit" data-id="${esc(k.id)}"><span class="row-title">${esc(k.front)}</span><span class="row-meta">Niveau ${k.box || 1}${k.due ? ' · revient ' + (k.due <= td ? "aujourd'hui" : 'le ' + esc(fmtDM(k.due))) : ''}${exChip(k)}</span></button></li>`).join('')}</ul></details></section>`;
  }).join('');
  return html;
}

/* ---------- révision ---------- */
let rev = null; // { scope, queue: [ids], i, show, ok, ko }
export const resetReview = () => { rev = null; };
export function renderReview(scope) {
  const td = today();
  if (!rev || rev.scope !== scope) {
    const pool = S.all('card').filter(k => (scope === 'all' || (scope === 'none' ? !k.courseId : k.courseId === scope)) && (!k.due || k.due <= td));
    rev = { scope, queue: pool.sort(() => Math.random() - .5).map(k => k.id), i: 0, show: false, ok: 0, ko: 0 };
  }
  const c = scope !== 'all' && scope !== 'none' ? S.get(scope) : null;
  const back = `<a class="back" href="${c ? '#cours/' + esc(scope) : '#etudes/fiches'}">${icon('chev-l', 16)}${c ? esc(c.title) : 'Fiches'}</a>`;
  if (!rev.queue.length) return back + emptyBox('Rien à réviser', 'Toutes tes fiches sont à jour. Reviens demain.', '<a class="btn" href="#etudes/fiches">Mes fiches</a>');
  if (rev.i >= rev.queue.length) {
    const r = rev;
    return back + `<div class="review-end"><h2>Séance terminée</h2><p><b class="mono">${r.ok}</b> sues · <b class="mono">${r.ko}</b> à revoir demain</p><div class="acts"><a class="btn" href="#etudes/fiches">Terminer</a></div></div>`;
  }
  const k = S.get(rev.queue[rev.i]);
  if (!k) { rev.i++; return renderReview(scope); }
  return back + `<div class="review"><div class="review-progress"><span class="meter"><i style="width:${rev.i / rev.queue.length * 100}%"></i></span><span class="mono">${rev.i + 1}/${rev.queue.length}</span></div>
    <button class="flash${rev.show ? ' flipped' : ''}" data-action="rev-flip"><span class="eyebrow">${rev.show ? 'Réponse' : 'Question'}</span><span class="flash-q">${esc(k.front)}</span>${rev.show ? `<span class="flash-a">${esc(k.back)}</span>` : '<span class="muted small">Touche pour voir la réponse</span>'}</button>
    ${rev.show ? `<div class="rev-acts"><button class="btn big danger-soft" data-action="rev-answer" data-ok="0">À revoir</button><button class="btn big ok" data-action="rev-answer" data-ok="1">Je savais</button></div>` : ''}</div>`;
}

/* ---------- focus (Pomodoro) ---------- */
const T = () => ls.get('qg-timer', null);
const setT = v => ls.set('qg-timer', v);
function renderFocus() {
  const td = today(), t = T();
  const sel = ls.get('qg-focus-sel', { courseId: '', minutes: 25 });
  const left = t ? (t.running ? Math.max(0, Math.round((t.endAt - Date.now()) / 1000)) : t.left) : sel.minutes * 60;
  const total = t ? t.minutes * 60 : sel.minutes * 60;
  const R = 92, C = 2 * Math.PI * R;
  const week = mondayOf(td);
  const sessions = S.all('focus').filter(f => f.date >= week);
  const byCourse = {};
  sessions.forEach(f => { byCourse[f.courseId || ''] = (byCourse[f.courseId || ''] || 0) + (f.minutes || 0); });
  const todayMin = sessions.filter(f => f.date === td).reduce((a, f) => a + f.minutes, 0);
  return `<div class="focus">
    <div class="focus-ring"><svg viewBox="0 0 220 220" aria-hidden="true"><circle cx="110" cy="110" r="${R}" class="track"/><circle cx="110" cy="110" r="${R}" class="prog" id="ring" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - left / total)}"/></svg>
      <div class="focus-time"><b class="mono" id="clock">${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}</b><span class="muted">${t ? (t.running ? 'Concentration' : 'En pause') : 'Prêt'}</span></div></div>
    ${t ? `<div class="acts center">${t.running ? '<button class="btn big" data-action="focus-pause">Pause</button>' : '<button class="btn big" data-action="focus-resume">Reprendre</button>'}<button class="btn big ghost" data-action="focus-stop">Arrêter</button></div>
      <p class="muted center">${t.courseId && S.get(t.courseId) ? esc(S.get(t.courseId).title) : 'Sans cours'}</p>`
    : `<div class="focus-setup"><select id="focusCourse" data-change="focus-course" aria-label="Cours travaillé"><option value="">Sans cours</option>${courses().map(c => `<option value="${esc(c.id)}"${sel.courseId === c.id ? ' selected' : ''}>${esc(c.title)}</option>`).join('')}</select>
      <div class="seg" role="group" aria-label="Durée">${[15, 25, 45, 60].map(m => `<button data-action="focus-len" data-m="${m}" aria-pressed="${sel.minutes === m}">${m} min</button>`).join('')}</div>
      <button class="btn big" data-action="focus-start">${icon('play', 18)}Commencer</button></div>`}
    <section class="panel"><div class="panel-h"><h3>Cette semaine</h3><span class="n">${Math.round(Object.values(byCourse).reduce((a, b) => a + b, 0))} min · ${todayMin} aujourd'hui</span></div>
      ${sessions.length ? `<ul class="list">${Object.entries(byCourse).sort((a, b) => b[1] - a[1]).map(([cid, m]) => { const c = S.get(cid); return `<li class="row"><span class="bar" style="background:${esc(c?.color || 'var(--muted)')}"></span><span class="row-main"><span class="row-title">${esc(c?.title || 'Sans cours')}</span></span><b class="mono">${m} min</b></li>`; }).join('')}</ul>` : '<p class="empty">Aucune séance cette semaine. Lance un minuteur ci-dessus.</p>'}</section></div>`;
}
let tick = null;
export function mountFocus() {
  clearInterval(tick);
  tick = setInterval(() => {
    const t = T();
    if (!location.hash.startsWith('#etudes/focus')) { clearInterval(tick); return; }
    if (!t || !t.running) return;
    const left = Math.max(0, Math.round((t.endAt - Date.now()) / 1000));
    const clock = document.getElementById('clock'), ring = document.getElementById('ring');
    if (clock) clock.textContent = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
    if (ring) { const C = 2 * Math.PI * 92; ring.setAttribute('stroke-dashoffset', C * (1 - left / (t.minutes * 60))); }
    if (left <= 0) finishFocus(true);
  }, 1000);
}
/** Appelé au démarrage et au retour dans l'appli : clôt un minuteur terminé en arrière-plan. */
export function checkTimer() { const t = T(); if (t && t.running && t.endAt <= Date.now()) finishFocus(true); }
async function finishFocus(complete) {
  const t = T(); if (!t) return;
  setT(null);
  const elapsed = complete ? t.minutes : Math.round((t.minutes * 60 - (t.running ? Math.max(0, (t.endAt - Date.now()) / 1000) : t.left)) / 60);
  if (elapsed >= 1) await S.save({ kind: 'focus', courseId: t.courseId || null, minutes: elapsed, date: today() });
  if (complete) {
    toast(`Séance de ${t.minutes} min terminée. Fais une pause de 5 minutes.`);
    try { const reg = await navigator.serviceWorker?.ready; if (Notification.permission === 'granted' && document.visibilityState !== 'visible') reg?.showNotification('Séance terminée', { body: 'Fais une pause de 5 minutes.', tag: 'focus' }); } catch {}
  } else if (elapsed >= 1) toast(`${elapsed} min enregistrées`);
}

export function renderStudy(sub) {
  const key = sub ? 'etudes/' + sub : 'etudes';
  const body = sub === 'notes' ? renderGrades() : sub === 'examens' ? renderExams() : sub === 'fiches' ? renderCards() : sub === 'focus' ? renderFocus() : renderTimetable();
  return subnav(TABS, key) + body;
}

register({
  'sem': el => { sem = el.dataset.v; },
  'tt-mode': el => { tt.mode = el.dataset.m; ls.set('qg-tt', tt); },
  'tt-sel': el => { ttSel = el.dataset.date; },
  'tt-today': () => { ttSel = today(); },
  'tt-shift': el => { const d = +el.dataset.d; ttSel = tt.mode === 'jour' ? addDays(ttSel, d) : tt.mode === 'mois' ? addMonths(ttSel.slice(0, 7) + '-01', d) : addDays(ttSel, 7 * d); },
  'rev-flip': () => { if (rev) rev.show = !rev.show; },
  'rev-answer': async el => {
    if (!rev) return;
    const k = S.get(rev.queue[rev.i]);
    const ok = el.dataset.ok === '1';
    if (k) {
      const box = ok ? Math.min(6, (k.box || 1) + 1) : 1;
      if (ok) rev.ok++; else rev.ko++;
      rev.i++; rev.show = false;
      await S.save({ ...k, box, due: addDays(today(), ok ? INTERVALS[box] : 1), lastReview: today() });
    } else { rev.i++; rev.show = false; }
  },
  'plan-revisions': async el => {
    const x = el.dataset.id ? upcomingTargets().find(t => t.key === el.dataset.id) : evalTarget(el.dataset.ev, el.dataset.date);
    if (!x) return;
    const plan = planRevisions(x);
    if (!plan.length) { toast('L’examen est trop proche pour planifier des séances.'); return; }
    const ok = await confirmSheet('Planifier les révisions', `Je crée ${plural(plan.length, 'séance')} d'une heure, placées dans tes créneaux libres : ${plan.map(p => `${fmtShort(p.due)} à ${p.time}${/séance longue/.test(p.title) ? ' (séance longue, 2-3 h)' : ''}`).join(', ')}. Tu es prévenu à l'heure de chaque séance.`, 'Créer les séances', false);
    if (!ok) return;
    await S.saveMany(plan);
    toast(`${plural(plan.length, 'séance')} ajoutée${plan.length > 1 ? 's' : ''}`);
  },
  'plan-all': async () => {
    const all = [];
    upcomingTargets().filter(x => !plannedFor(x.key)).forEach(x => all.push(...planRevisions(x, all)));
    if (!all.length) { toast('Tout est déjà planifié.'); return; }
    const n = new Set(all.map(p => p.examKey)).size;
    const ok = await confirmSheet('Planifier toutes les révisions', `${plural(all.length, 'séance')} pour ${plural(n, 'examen')}, réparties dans tes créneaux libres (au plus 2 par jour).`, 'Créer les séances', false);
    if (!ok) return;
    await S.saveMany(all); toast(`${plural(all.length, 'séance')} ajoutée${all.length > 1 ? 's' : ''}`);
  },
  'focus-course': el => { const s = ls.get('qg-focus-sel', { courseId: '', minutes: 25 }); s.courseId = el.value; ls.set('qg-focus-sel', s); },
  'focus-len': el => { const s = ls.get('qg-focus-sel', { courseId: '', minutes: 25 }); s.minutes = +el.dataset.m; ls.set('qg-focus-sel', s); },
  'focus-start': () => { const s = ls.get('qg-focus-sel', { courseId: '', minutes: 25 }); setT({ courseId: s.courseId, minutes: s.minutes, endAt: Date.now() + s.minutes * 60000, running: true }); try { Notification.permission === 'default' && Notification.requestPermission(); } catch {} },
  'focus-pause': () => { const t = T(); if (t) setT({ ...t, running: false, left: Math.max(0, Math.round((t.endAt - Date.now()) / 1000)) }); },
  'focus-resume': () => { const t = T(); if (t) setT({ ...t, running: true, endAt: Date.now() + t.left * 1000 }); },
  'focus-stop': () => finishFocus(false),
});

const STUDY_ADD = { '': ['course', 'Nouveau cours'], notes: ['grade', 'Nouvelle note'], examens: ['exam', 'Nouvel examen'], fiches: ['card', 'Nouvelle fiche'] };
route('etudes', { title: 'Études', render: renderStudy, mount: arg => { if (arg === 'focus') mountFocus(); },
  add: arg => STUDY_ADD[arg] ? { kind: STUDY_ADD[arg][0], label: STUDY_ADD[arg][1] } : null });
route('cours', { title: id => S.get(id)?.title || 'Cours', render: renderCourse, add: id => ({ kind: 'task', label: 'Nouveau devoir', preset: { courseId: id, category: 'Études' } }) });
route('reviser', { title: 'Révision', render: arg => renderReview(arg || 'all') });
module('etudes', { group: 'Travail et études', ic: 'cap', title: 'Études', order: 35, sub: () => {
  const td = today(), exam = S.all('exam').filter(e => e.date >= td).sort((a, b) => a.date.localeCompare(b.date))[0], hw = S.all('task').filter(t => !t.done && t.courseId).length;
  return exam ? `examen ${diffDays(td, exam.date) === 0 ? "aujourd'hui" : 'J-' + diffDays(td, exam.date)}` : hw ? plural(hw, 'devoir') : S.all('course').length ? plural(S.all('course').length, 'matière') : 'Cours, notes, fiches'; } });
