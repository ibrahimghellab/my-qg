// Fabriquer des fiches et un examen blanc à partir d'un cours (Moodle ou téléphone).
import { plural } from '../../domain/format.js';
import { ai } from '../../data/functions.js';
import { ls, today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, haptic, icon, toast } from '../../ui/dom.js';
import { busy, on, refresh } from '../../ui/hooks.js';
import { backLink, emptyBox, hero, section } from '../../ui/kit.js';
import { route } from '../../ui/router.js';
import { openForm } from '../../ui/sheet.js';
import { courses } from './model.js';
import { clearSource, source, sourcePicker } from './source.js';

const KEY = 'qg-cards', job = busy();
let picked = null; // cours choisi
const draft = () => ls.get(KEY, null), setDraft = d => { ls.set(KEY, d); refresh(); };
const courseOf = arg => picked ?? (S.get(arg)?.kind === 'course' ? arg : '');

function render(arg) {
  const back = backLink('#etudes/fiches', 'Fiches'), d = draft(), cid = courseOf(arg);
  if (d) {
    const keep = d.cards.filter(c => !c.off).length;
    return back + hero({ value: String(d.cards.length), sub: `fiches tirées de « ${d.src} »` })
      + section('Garde les bonnes', `<p class="hint">Touche une fiche pour l’écarter. Vérifie avec la page indiquée : l’IA peut se tromper.</p>
        <ul class="mk">${d.cards.map((c, i) => `<li><button data-action="mk-card" data-i="${i}" aria-pressed="${!c.off}"><span class="check${c.off ? '' : ' on'}">${icon('check', 14)}</span><span><b>${esc(c.q)}</b><span>${esc(c.a)}</span>${c.page ? `<small>Page ${c.page}</small>` : ''}</span></button><button class="iconbtn sm" data-action="mk-edit" data-i="${i}" aria-label="Corriger cette fiche">${icon('edit', 16)}</button></li>`).join('')}</ul>`)
      + `<button class="btn big" data-action="mk-save"${keep || d.quiz.length ? '' : ' disabled'}>${keep ? `Garder ${plural(keep, 'fiche')}` : 'Garder seulement l’examen'}</button>${d.quiz.length ? `<p class="hint">Avec un examen blanc de ${plural(d.quiz.length, 'question')}, rangé dans l’onglet Fiches.</p>` : ''}
        <div class="toolbar"><button class="link" data-action="mk-cancel">Tout jeter</button></div>`;
  }
  if (!courses().length) return back + emptyBox('Aucun cours', 'Ajoute un cours, ou connecte Moodle pour retrouver tes supports.', '<a class="btn" href="#ecole">Comptes école</a>');
  return back + section('Quel cours ?', `<select data-change="mk-course" aria-label="Cours"><option value="">Choisir…</option>${courses().map(c => `<option value="${esc(c.id)}"${c.id === cid ? ' selected' : ''}>${esc(c.title)}</option>`).join('')}</select>`)
    + section('Quel document ?', `${sourcePicker(cid)}<button class="btn big" data-action="mk-go"${source() ? job.off() : ' disabled'}>${job.on('go') ? 'Je lis ton cours…' : 'Créer les fiches'}</button>${job.on('go') ? '<p class="hint">Environ 30 secondes. Reste sur cet écran.</p>' : ''}`)
    + '<p class="hint">Le document est lu par Gemini (Google). Tu choisis ensuite les fiches à garder.</p>';
}
register({
  'mk-course': el => { picked = el.value; },
  'mk-go': async () => {
    const s = source(), cid = courseOf(location.hash.split('/')[1]); if (!s) return;
    await job.run('go', async () => { const { cards, quiz } = await ai('cards', { title: s.name, text: s.text, file: s.file, n: 12 }); setDraft({ courseId: cid || null, src: s.name, cards, quiz }); clearSource(); });
  },
  'mk-card': el => { const d = draft(), c = d.cards[+el.dataset.i]; c.off = !c.off; setDraft(d); haptic(); },
  'mk-edit': el => {
    const i = +el.dataset.i, c = draft()?.cards[i]; if (!c) return false;
    openForm({ title: 'Corriger la fiche', values: c, fields: [{ k: 'q', label: 'Question', type: 'textarea', rows: 2, required: true, full: true }, { k: 'a', label: 'Réponse', type: 'textarea', rows: 4, required: true, full: true }],
      onSubmit: async v => { const d = draft(); d.cards[i] = { ...d.cards[i], q: v.q, a: v.a, off: false }; setDraft(d); } });
    return false;
  },
  'mk-cancel': () => { setDraft(null); },
}, { noUndo: true });
register({
  'mk-save': async () => {
    const d = draft(); if (!d) return;
    const base = { courseId: d.courseId, src: d.src }, keep = d.cards.filter(c => !c.off);
    await S.saveMany([...keep.map(c => ({ kind: 'card', front: c.q, back: c.a, page: c.page, box: 1, ...base })), ...(d.quiz.length ? [{ kind: 'quiz', title: d.src.replace(/\.\w+$/, ''), date: today(), questions: d.quiz, runs: [], ...base }] : [])]);
    setDraft(null); picked = null; haptic(); toast(keep.length ? `${plural(keep.length, 'fiche ajoutée', 'fiches ajoutées')}` : 'Examen blanc ajouté'); location.hash = '#etudes/fiches';
  },
});
on('leave', () => { if (!job.on('go')) { picked = null; clearSource(); } });
route('fabriquer', { title: 'Fiches depuis un cours', render });
