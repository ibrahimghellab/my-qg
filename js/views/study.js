import { route, module } from '../router.js';
import * as S from '../store.js';
import { esc, icon, today, fmtShort, fmtDM, fmtLong, fmtMonth, DAYS_S, WEEK_ORDER, num, plural, toast, ls, mondayOf, COURSE_COLOR } from '../util.js';
import { addDays, addMonths, diffDays, slotsOn, dow } from '../schedule.js';
import { taskRow, sortTasks, emptyBox, newBtn, jLabel, exChip } from './common.js';
import * as D from '../study-data.js';
import * as F from '../fsrs.js';
import { pasteSheet } from './paste-grades.js';
import { STUDY_TABS, evRow, renderOverview, renderEvals, spark } from './evals.js';
import { renderFocus, mountFocus, checkTimer } from './focus.js';
import { tabs, section, note } from './kit.js';
export { checkTimer };
import { courseSessions, courseOfEvent, sessionsByKey } from '../courses-sync.js';
import { eventOccursOn } from '../schedule.js';
import { isEvaluation, EVAL_COLOR } from '../util.js';
import { subnav, confirmSheet } from '../ui.js';
import { register } from '../actions.js';
import { editItem } from '../kinds.js';

let sem = null; // semestre affiché dans l'onglet Notes (null = semestre en cours, 'all' = tous)
const { courses, semesterOf, avgClass } = D;
export const courseAvg = cid => D.courseAvg(cid, sem);
export { semesterOf };

/* ---------- emploi du temps ---------- */

/* ---------- emploi du temps : vues jour / semaine / mois ---------- */
const tt = Object.assign({ mode: 'semaine' }, ls.get('qg-tt', {}));
let ttSel = today();
const ttCard = x => `<a class="ttcard${x.ev ? ' eval' : ''}" style="--c:${esc(x.color)}" href="${esc(x.href)}">
  <div class="tt-time"><b class="mono">${esc(x.start || '—')}</b>${x.end ? `<span class="mono">${esc(x.end)}</span>` : ''}</div>
  <div class="tt-main"><b>${esc(x.title)}</b>${[x.place, x.teacher].filter(Boolean).length ? `<span>${esc([x.place, x.teacher].filter(Boolean).join(' · '))}</span>` : ''}${x.ev ? `<span class="tag eval">${x.de ? 'DE' : 'Examen'}</span>` : ''}</div></a>`;
function ttDay(date) {
  const list = D.ttEntries(date);
  return `<section class="tt-day"><h3 class="cap">${date === today() ? "Aujourd'hui · " : ''}${esc(fmtLong(date))}</h3>
    ${list.length ? `<div class="ttcards">${list.map(ttCard).join('')}</div>` : '<p class="empty">Pas de cours ce jour-là.</p>'}</section>`;
}
const dots = date => [...new Set(D.ttEntries(date).map(x => x.color))].slice(0, 3).map(c => `<i style="background:${esc(c)}"></i>`).join('');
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
    const date = addDays(monday, i), n = D.ttEntries(date).length;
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
  const exams = D.evaluations({ from: addDays(td, -60) }).filter(x => x.courseId === id);
  const notes = S.all('note').filter(n => n.courseId === id).sort((a, b) => (b._u || 0) - (a._u || 0));
  const cards = S.all('card').filter(k => k.courseId === id);
  const dueCards = cards.filter(k => !k.due || k.due <= td).length;
  const a = courseAvg(id);
  const focus = S.all('focus').filter(f => f.courseId === id).reduce((s, f) => s + (f.minutes || 0), 0);
  const sessions = courseSessions(c).filter(e => e.date >= td).slice(0, 6);
  return `<a class="back" href="#etudes/cours">${icon('chev-l', 16)}Cours</a>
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
    <section class="panel"><div class="panel-h"><h3>Évaluations</h3><button class="link" data-action="new" data-kind="exam" data-preset="${esc(JSON.stringify({ courseId: id }))}">Ajouter</button></div>
      ${exams.length ? `<ul class="list k-list">${exams.map(x => evRow(x, { past: x.date < td })).join('')}</ul>` : '<p class="empty">Aucune évaluation prévue.</p>'}</section>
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
function renderCards() {
  const td = today();
  const cards = S.all('card');
  let html = `<div class="toolbar">${newBtn('card', 'Nouvelle fiche')}${cards.length ? `<a class="btn ghost" href="#reviser/all">${icon('play', 16)}Tout réviser</a>` : ''}</div>`;
  if (!cards.length) return html + emptyBox('Aucune fiche', 'Une fiche = une question au recto, la réponse au verso. Après chaque réponse (À revoir, Difficile, Compris, Facile), l’appli calcule quand la revoir : juste avant que tu l’oublies. Plus tu la réussis, plus elle s’espace. C’est la répétition espacée.');
  const groups = [[null, 'Sans cours'], ...courses().map(c => [c.id, c.title, c.color])];
  html += groups.map(([cid, title, color]) => {
    const list = cards.filter(k => (k.courseId || null) === cid);
    if (!list.length) return '';
    const due = list.filter(k => !k.due || k.due <= td).length;
    const boxes = [1, 2, 3, 4, 5, 6].map(b => list.filter(k => (k.box || 1) === b).length);
    return `<section class="panel"><div class="panel-h">${color ? `<span class="bar" style="background:${esc(color)}"></span>` : ''}<h3>${esc(title)}</h3><span class="n">${due} à revoir</span>${due ? `<a class="link" href="#reviser/${cid || 'none'}">Réviser</a>` : ''}</div>
      <div class="boxes" aria-label="Répartition par niveau">${boxes.map((n, i) => `<span title="Niveau ${i + 1}"><i style="height:${list.length ? Math.max(4, n / list.length * 100) : 4}%"></i><small>${n}</small></span>`).join('')}</div>
      <details><summary>${list.length > 1 ? `Voir les ${list.length} fiches` : 'Voir la fiche'}</summary><ul class="list">${list.map(k => `<li class="row"><button class="row-main" data-action="edit" data-id="${esc(k.id)}"><span class="row-title">${esc(k.front)}</span><span class="row-meta">Niveau ${k.box || 1}${k.due ? ' · revient ' + (k.due <= td ? "aujourd'hui" : 'le ' + esc(fmtDM(k.due))) : ''}${exChip(k)}</span></button></li>`).join('')}</ul></details></section>`;
  }).join('');
  return html;
}

/* ---------- révision ---------- */
/** Part des fiches réussies (Difficile, Compris, Facile) sur les 30 derniers jours, null si trop peu de réponses. */
export function retention() {
  const from = addDays(today(), -30), rs = S.all('card').flatMap(k => (k.rv || []).filter(([d]) => d >= from));
  return rs.length >= 10 ? Math.round(rs.filter(([, g]) => g > 1).length / rs.length * 100) : null;
}
let rev = null; // { scope, queue: [ids], i, show, ok, ko }
export const resetReview = () => { rev = null; };
export function renderReview(scope) {
  const td = today();
  if (!rev || rev.scope !== scope) {
    // Avant une évaluation (3 jours ou moins), les fiches du cours passent devant, même un peu en avance.
    const soon = new Map(D.upcoming().filter(x => x.courseId && diffDays(td, x.date) <= 3).map(x => [x.courseId, diffDays(td, x.date)]));
    const inScope = k => scope === 'all' || (scope === 'none' ? !k.courseId : k.courseId === scope);
    const pool = S.all('card').filter(k => inScope(k) && (!k.due || k.due <= td || (soon.has(k.courseId) && k.due <= addDays(td, 3))));
    const r = k => { const st = F.stateOf(k); return st ? F.recall(st.stab, st.last ? diffDays(st.last, td) : 0) : 0; };
    pool.sort((a, b) => (soon.get(a.courseId) ?? 99) - (soon.get(b.courseId) ?? 99) || r(a) - r(b) || Math.random() - .5);
    rev = { scope, queue: pool.map(k => k.id), i: 0, show: false, ok: 0, ko: 0, again: new Set(), soon: [...soon.keys()] };
  }
  const c = scope !== 'all' && scope !== 'none' ? S.get(scope) : null;
  const back = `<a class="back" href="${c ? '#cours/' + esc(scope) : '#etudes/fiches'}">${icon('chev-l', 16)}${c ? esc(c.title) : 'Fiches'}</a>`;
  if (!rev.queue.length) return back + emptyBox('Rien à réviser', 'Toutes tes fiches sont à jour. Reviens demain.', '<a class="btn" href="#etudes/fiches">Mes fiches</a>');
  if (rev.i >= rev.queue.length) {
    const r = rev;
    const ret = retention();
    return back + `<div class="review-end"><h2>Séance terminée</h2><p><b class="mono">${r.ok}</b> sues · <b class="mono">${r.ko}</b> ratées puis revues</p>${ret != null ? `<p class="muted">Tu retiens ${ret} % de tes fiches (30 derniers jours).</p>` : ''}<div class="acts"><a class="btn" href="#etudes/fiches">Terminer</a></div></div>`;
  }
  const k = S.get(rev.queue[rev.i]);
  if (!k) { rev.i++; return renderReview(scope); }
  return back + `<div class="review"><div class="review-progress"><span class="meter"><i style="width:${rev.i / rev.queue.length * 100}%"></i></span><span class="mono">${rev.i + 1}/${rev.queue.length}</span></div>
    <button class="flash${rev.show ? ' flipped' : ''}" data-action="rev-flip"><span class="eyebrow">${rev.show ? 'Réponse' : 'Question'}</span><span class="flash-q">${esc(k.front)}</span>${rev.show ? `<span class="flash-a">${esc(k.back)}</span>` : '<span class="muted small">Touche pour voir la réponse</span>'}</button>
    ${rev.show ? `<div class="rev-grades">${[[1, 'À revoir', 'bad'], [2, 'Difficile', 'warn'], [3, 'Compris', 'good'], [4, 'Facile', 'acc']].map(([g, l, t]) => `<button class="rg t-${t}" data-action="rev-answer" data-g="${g}"><b>${l}</b><span>${F.ivLabel(F.next(k, g, td).iv)}</span></button>`).join('')}</div>
      <p class="hint">${k.courseId && rev.soon.includes(k.courseId) ? 'Évaluation bientôt : les fiches de ce cours passent en premier. ' : ''}Plus tu la réussis, plus elle s’espace.</p>` : ''}</div>`;
}

export function renderStudy(sub) {
  if (sub === 'evaluations' || sub === 'examens') return renderEvals();
  if (sub === 'focus') return renderFocus();
  const body = sub === 'notes' ? renderGrades() : sub === 'fiches' ? renderCards() : sub === 'cours' ? renderTimetable() : null;
  return body == null ? renderOverview() : tabs(STUDY_TABS, 'etudes/' + sub) + body;
}

/* ---------- Notes : moyenne, UE, note à viser ---------- */
function renderGrades() {
  const cs = courses(), td = today();
  if (!cs.length) return emptyBox('Ajoute d’abord tes cours', 'Les notes sont rangées par cours, avec un coefficient pour chacun.', newBtn('course', 'Ajouter un cours'));
  const sems = [...new Map(S.all('grade').map(g => semesterOf(g.date)).filter(Boolean).map(x => [x.key, x])).values()].sort((a, b) => b.key.localeCompare(a.key));
  const curKey = semesterOf(td).key;
  if (sem == null) sem = sems.some(x => x.key === curKey) || !sems.length ? curKey : sems[0].key;
  const o = D.overallAvg(sem), h = D.avgHistory(sem);
  const label = sem === 'all' ? 'Moyenne, tous semestres' : `Moyenne du ${sems.find(x => x.key === sem)?.label || semesterOf(td).label}`;
  const chips = sems.length > 1 || (sems.length === 1 && sems[0].key !== curKey) ? `<div class="k-chips" role="group" aria-label="Semestre">${[...sems, { key: 'all', label: 'Tous' }].map(x => `<button data-action="sem" data-v="${x.key}" aria-pressed="${sem === x.key}">${esc(x.label)}</button>`).join('')}</div>` : '';
  const official = S.all('grade').some(g => g.source === 'myefrei');
  let html = chips + `<section class="k-hero"><div class="e-hero-top"><span class="k-eyebrow">${esc(label)}</span>${official ? '<span class="e-src">MyEfrei</span>' : ''}</div>
    <div class="k-big"><b class="k-num ${avgClass(o)}">${o == null ? '–' : num(o, 2)}</b><span class="k-unit">/20${o != null ? ', pondérée par les coefficients' : ''}</span></div>${h.length > 1 ? spark(h.map(p => p.v), 320, 70).replace('class="e-spark"', 'class="e-spark wide"') : ''}</section>`;
  // Regroupement par UE (champ « UE » du cours), sinon une seule liste.
  const groups = {};
  cs.forEach(c => { (groups[c.ue || ''] ||= []).push(c); });
  const keys = Object.keys(groups).sort((a, b) => (a === '') - (b === '') || a.localeCompare(b, 'fr'));
  const courseRow = c => {
    const a = D.courseAvg(c.id, sem), n = D.grades(sem).filter(g => g.courseId === c.id).length;
    const hasExam = D.upcoming().some(x => x.courseId === c.id && x.type === 'examen');
    const need = hasExam ? D.neededGrade(c, sem) : null;
    const needTxt = need == null ? '' : need <= 0 ? ' · <b>validé quoi qu’il arrive</b>' : need > 20 ? ' · <b class="late">10 hors de portée à l’examen</b>' : ` · <b>il te faut ${num(need, 1)} à l’examen</b>`;
    return `<li><a class="row e-course" href="#cours/${esc(c.id)}" style="--c:${esc(c.color || COURSE_COLOR)}"><span class="e-c-top"><i></i><span class="row-title">${esc(c.title)}</span><b class="mono ${avgClass(a)}">${a == null ? '–' : num(a)}</b></span>
      <span class="e-c-bar"><span class="k-gauge"><i style="width:${a == null ? 0 : a / 20 * 100}%"></i><em style="left:50%"></em></span><span class="row-meta">${n ? plural(n, 'note') : 'aucune note'} · coef. ${num(c.coef ?? 1)}${needTxt}</span></span></a></li>`;
  };
  keys.forEach(k => {
    const list = groups[k], ga = D.groupAvg(list, sem), ects = list.reduce((s2, c) => s2 + (+c.ects || 0), 0);
    html += section(k || (keys.length > 1 ? 'Autres cours' : 'Mes cours'), `<ul class="list k-list">${list.map(courseRow).join('')}</ul>`, { right: ga != null ? `<span class="n"><b class="mono">${num(ga, 1)}</b>${ects ? ` · ${ects} ECTS` : ''}</span>` : '' });
  });
  html += `<div class="toolbar">${newBtn('grade', 'Ajouter une note')}<button class="btn ghost" data-action="paste-grades">${icon('note', 16)}Coller mes notes MyEfrei</button></div>`;
  if (!cs.some(c => c.ue)) html += `<p class="hint">Astuce : renseigne l’UE et le poids de l’examen dans chaque cours (Modifier) pour voir tes moyennes par UE et la note à viser.</p>`;
  return html;
}

register({
  'sem': el => { sem = el.dataset.v; },
  'tt-mode': el => { tt.mode = el.dataset.m; ls.set('qg-tt', tt); },
  'tt-sel': el => { ttSel = el.dataset.date; },
  'tt-today': () => { ttSel = today(); },
  'tt-shift': el => { const d = +el.dataset.d; ttSel = tt.mode === 'jour' ? addDays(ttSel, d) : tt.mode === 'mois' ? addMonths(ttSel.slice(0, 7) + '-01', d) : addDays(ttSel, 7 * d); },
  'rev-flip': () => { if (rev) rev.show = !rev.show; },
  'paste-grades': () => pasteSheet(),
  'rev-answer': async el => {
    if (!rev) return;
    const k = S.get(rev.queue[rev.i]);
    const g = +el.dataset.g || (el.dataset.ok === '1' ? 3 : 1);
    if (k) {
      const n = F.next(k, g, today()), { iv, ...st } = n;
      if (g > 1) rev.ok++; else { rev.ko++; if (!rev.again.has(k.id)) { rev.again.add(k.id); rev.queue.push(k.id); } }
      rev.i++; rev.show = false;
      await S.save({ ...k, ...st, box: Math.min(6, g === 1 ? 1 : (k.box || 1) + 1), rv: [...(k.rv || []).slice(-19), [today(), g]] });
    } else { rev.i++; rev.show = false; }
  },
});

const STUDY_ADD = { cours: ['course', 'Nouveau cours'], notes: ['grade', 'Nouvelle note'], evaluations: ['exam', 'Nouveau DE'], fiches: ['card', 'Nouvelle fiche'] };
route('etudes', { title: 'Études', render: renderStudy, mount: arg => { if (arg === 'focus') mountFocus(); },
  add: arg => STUDY_ADD[arg] ? { kind: STUDY_ADD[arg][0], label: STUDY_ADD[arg][1] } : null });
route('cours', { title: id => S.get(id)?.title || 'Cours', render: renderCourse, add: id => ({ kind: 'task', label: 'Nouveau devoir', preset: { courseId: id, category: 'Études' } }) });
route('reviser', { title: 'Révision', render: arg => renderReview(arg || 'all') });
module('etudes', { group: 'Travail et études', ic: 'cap', title: 'Études', order: 35, value: () => { const x = D.upcoming()[0]; return x ? (diffDays(today(), x.date) ? 'J-' + diffDays(today(), x.date) : 'Auj.') : ''; },
  alert: () => { const x = D.upcoming()[0]; return !!x && diffDays(today(), x.date) <= 3; }, sub: () => {
  const td = today(), x = D.upcoming()[0];
  return x ? `${(D.TYPE_LABEL[x.type] || 'Éval.')} : ${x.title}` : S.all('course').length ? plural(S.all('course').length, 'matière') : 'Cours, notes, fiches'; } });
