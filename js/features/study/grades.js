// Études : notes et moyennes.
import { COURSE_COLOR, fmtShort, num, plural } from '../../domain/format.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, icon } from '../../ui/dom.js';
import { emptyBox, exChip, newBtn, section } from '../../ui/kit.js';
import { spark } from './blocks.js';
import * as D from './model.js';
import { avgClass, courses, semesterOf } from './model.js';
import { pasteSheet } from './paste-grades.js';

let sem = null; // semestre affiché dans l'onglet Notes (null = semestre en cours, 'all' = tous)
export const courseAvg = cid => D.courseAvg(cid, sem);

export function gradeRow(g) {
  const v = (g.value / (g.outOf || 20)) * 20;
  return `<li class="row"><span class="grade mono ${avgClass(v)}">${num(g.value, 2)}<small>/${g.outOf || 20}</small></span>
    <button class="row-main" data-action="edit" data-id="${esc(g.id)}"><span class="row-title">${esc(g.title)}</span><span class="row-meta">${g.date ? esc(fmtShort(g.date)) : ''}${(g.coef ?? 1) !== 1 ? ` · coef. ${num(g.coef)}` : ''}${exChip(g)}</span></button></li>`;
}

/* ---------- Notes : moyenne, UE, note à viser ---------- */
export function renderGrades() {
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
  'paste-grades': () => pasteSheet(),
});
