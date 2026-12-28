// Études : page d'un cours.
import { DAYS_S, fmtShort, isEvaluation, jLabel, num, plural } from '../../domain/format.js';
import { addDays, diffDays } from '../../domain/schedule.js';
import { courseSessions } from '../../data/courses-sync.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { esc, icon } from '../../ui/dom.js';
import { emptyBox } from '../../ui/kit.js';
import { route } from '../../ui/router.js';
import { taskRow } from '../tasks/blocks.js';
import { sortTasks } from '../tasks/model.js';
import { evRow } from './blocks.js';
import { courseAvg, gradeRow } from './grades.js';
import * as D from './model.js';
import { avgClass } from './model.js';

/* ---------- fiche d'un cours ---------- */
function renderCourse(id) {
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
route('cours', { title: id => S.get(id)?.title || 'Cours', render: renderCourse, add: id => ({ kind: 'task', label: 'Nouveau devoir', preset: { courseId: id, category: 'Études' } }) });
