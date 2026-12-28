// Études : fiches de révision.
import { fmtDM } from '../../domain/format.js';
import * as F from '../../domain/fsrs.js';
import { addDays, diffDays } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, icon } from '../../ui/dom.js';
import { on } from '../../ui/hooks.js';
import { emptyBox, exChip, newBtn } from '../../ui/kit.js';
import { route } from '../../ui/router.js';
import * as D from './model.js';
import { courses } from './model.js';
import { quizList } from './quiz.js';

export function renderCards() {
  const td = today();
  const cards = S.all('card');
  let html = `<a class="menu-item go" href="#fabriquer"><span class="mi-ic">${icon('file', 20)}</span><span class="row-main"><span class="row-title">Fiches depuis un cours</span><span class="row-meta">Un PDF ou un fichier Moodle devient des fiches et un examen blanc</span></span>${icon('chev-r', 18)}</a><div class="toolbar">${newBtn('card', 'Nouvelle fiche')}${cards.length ? `<a class="btn ghost" href="#reviser/all">${icon('play', 16)}Tout réviser</a>` : ''}</div>`;
  html += quizList();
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
function retention() {
  const from = addDays(today(), -30), rs = S.all('card').flatMap(k => (k.rv || []).filter(([d]) => d >= from));
  return rs.length >= 10 ? Math.round(rs.filter(([, g]) => g > 1).length / rs.length * 100) : null;
}
let rev = null; // { scope, queue: [ids], i, show, ok, ko }
export const resetReview = () => { rev = null; };
function renderReview(scope) {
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
    <button class="flash${rev.show ? ' flipped' : ''}" data-action="rev-flip"><span class="eyebrow">${rev.show ? 'Réponse' : 'Question'}</span><span class="flash-q">${esc(k.front)}</span>${rev.show ? `<span class="flash-a">${esc(k.back)}</span>${k.src ? `<span class="muted small">${esc(k.src)}${k.page ? `, page ${k.page}` : ''}</span>` : ''}` : '<span class="muted small">Touche pour voir la réponse</span>'}</button>
    ${rev.show ? `<div class="rev-grades">${[[1, 'À revoir', 'bad'], [2, 'Difficile', 'warn'], [3, 'Compris', 'good'], [4, 'Facile', 'acc']].map(([g, l, t]) => `<button class="rg t-${t}" data-action="rev-answer" data-g="${g}"><b>${l}</b><span>${F.ivLabel(F.next(k, g, td).iv)}</span></button>`).join('')}</div>
      <p class="hint">${k.courseId && rev.soon.includes(k.courseId) ? 'Évaluation bientôt : les fiches de ce cours passent en premier. ' : ''}Plus tu la réussis, plus elle s’espace.</p>` : ''}</div>`;
}

register({
  'rev-flip': () => { if (rev) rev.show = !rev.show; },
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
route('reviser', { title: 'Révision', render: arg => renderReview(arg || 'all') });

on('leave', resetReview);
