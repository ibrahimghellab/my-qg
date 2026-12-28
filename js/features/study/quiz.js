// Examen blanc : des questions à choix, une par écran, la réponse expliquée tout de suite, puis la note.
import { fmtDM, plural } from '../../domain/format.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, haptic, icon, toast } from '../../ui/dom.js';
import { on } from '../../ui/hooks.js';
import { backLink, emptyBox, hero, section } from '../../ui/kit.js';
import { route } from '../../ui/router.js';
import { confirmSheet } from '../../ui/sheet.js';

let run = null; // { id, qs: [{ ...question, order }], i, pick, ok, ko: [question], done }
const shuffle = a => { const l = [...a]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
const start = z => { run = { id: z.id, qs: shuffle(z.questions).map(q => ({ ...q, order: shuffle(q.choices.map((_, k) => k)) })), i: 0, pick: null, ok: 0, ko: [], done: false }; };
const pageOf = (z, q) => `${esc(z.src)}${q.page ? `, page ${q.page}` : ''}`;
const cardOf = (z, q) => ({ kind: 'card', front: q.q, back: `${q.choices[q.good]}${q.why ? `. ${q.why}` : ''}`, page: q.page, src: z.src, courseId: z.courseId, box: 1 });

/** Liste des examens blancs, dans l'onglet Fiches. */
export function quizList() {
  const l = S.all('quiz').sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return l.length ? section('Examens blancs', `<ul class="list k-list">${l.map(z => { const r = (z.runs || []).at(-1), c = S.get(z.courseId); return `<li><a class="row k-row" href="#examen/${esc(z.id)}"><span class="k-ic">${icon('target', 18)}</span><span class="row-main"><span class="row-title">${esc(z.title)}</span><span class="row-meta">${c ? esc(c.title) + ' · ' : ''}${r ? `${r[1]}/${r[2]} le ${esc(fmtDM(r[0]))}` : `${plural(z.questions.length, 'question')}, pas encore fait`}</span></span>${icon('chev-r', 16)}</a></li>`; }).join('')}</ul>`) : '';
}
function render(id) {
  const z = S.get(id), back = backLink('#etudes/fiches', 'Fiches');
  if (!z) return back + emptyBox('Cet examen n’existe plus', 'Tu peux en créer un autre à partir d’un cours.', '<a class="btn" href="#fabriquer">Choisir un cours</a>');
  if (run?.id !== id) start(z);
  const r = run, n = r.qs.length;
  if (r.done) {
    const prev = (z.runs || []).at(-2);
    return back + hero({ value: `${r.ok} / ${n}`, sub: prev ? `la dernière fois : ${prev[1]}/${prev[2]}` : r.ok === n ? 'sans faute' : 'bonnes réponses' })
      + (r.ko.length ? section('À revoir', `<ul class="qz-ko">${r.ko.map(q => `<li><b>${esc(q.q)}</b><span>${esc(q.choices[q.good])}</span><small>${pageOf(z, q)}</small></li>`).join('')}</ul><button class="btn big" data-action="qz-cards"${r.saved ? ' disabled' : ''}>${r.saved ? 'Fiches ajoutées' : r.ko.length > 1 ? `En faire ${r.ko.length} fiches` : 'En faire une fiche'}</button>`) : '<p class="k-lead">Tout est juste. Refais-le dans quelques jours pour vérifier que ça tient.</p>')
      + `<div class="toolbar"><button class="btn ghost sm" data-action="qz-again">Recommencer</button><button class="btn ghost sm" data-action="qz-del">Supprimer cet examen</button></div>`;
  }
  const q = r.qs[r.i], shown = r.pick != null, good = shown && r.pick === q.good;
  return back + `<div class="review-progress"><span class="meter"><i style="width:${(r.i + (shown ? 1 : 0)) / n * 100}%"></i></span><span class="mono">${r.i + 1}/${n}</span></div>
    <section class="panel qz"><h2>${esc(q.q)}</h2><div class="qz-c">${q.order.map(k => `<button data-action="qz-pick" data-k="${k}"${shown ? ' disabled' : ''} class="${!shown ? '' : k === q.good ? 'ok' : k === r.pick ? 'ko' : 'off'}"><span>${esc(q.choices[k])}</span>${shown && k === q.good ? icon('check', 18) : shown && k === r.pick ? icon('x', 18) : ''}</button>`).join('')}</div>
    ${shown ? `<p class="qz-why" role="status"><b>${good ? 'Juste.' : 'Raté.'}</b> ${esc(q.why)}<small>${pageOf(z, q)}</small></p><button class="btn big" data-action="qz-next">${r.i + 1 < n ? 'Question suivante' : 'Voir ma note'}</button>` : ''}</section>`;
}
register({
  'qz-pick': el => { if (run.pick != null) return false; const q = run.qs[run.i]; run.pick = +el.dataset.k; if (run.pick === q.good) run.ok++; else run.ko.push(q); haptic(); },
  'qz-next': async () => {
    run.pick = null; if (++run.i < run.qs.length) return;
    run.done = true; const z = S.get(run.id); await S.save({ ...z, runs: [...(z.runs || []), [today(), run.ok, run.qs.length]].slice(-10) });
  },
  'qz-again': () => { start(S.get(run.id)); },
}, { noUndo: true });
register({
  'qz-cards': async () => {
    const z = S.get(run.id), has = new Set(S.all('card').map(c => c.front)), add = run.ko.filter(q => !has.has(q.q)).map(q => cardOf(z, q));
    await S.saveMany(add); run.saved = true; toast(add.length ? plural(add.length, 'fiche ajoutée', 'fiches ajoutées') : 'Tu avais déjà ces fiches');
  },
  'qz-del': async () => { if (await confirmSheet('Supprimer cet examen ?', 'Tes fiches restent.', 'Supprimer')) { await S.remove(run.id); location.hash = '#etudes/fiches'; } },
});
on('leave', () => { run = null; });
route('examen', { title: 'Examen blanc', render });
