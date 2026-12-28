// Découper un rendu : de petites étapes, placées dans les trous libres avant la date.
import { fmtShort, plural } from '../../domain/format.js';
import { addDays, diffDays, dow } from '../../domain/schedule.js';
import { lastDay, placeSteps } from '../../domain/split.js';
import { ai } from '../../data/functions.js';
import { ls, today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, haptic, icon, toast } from '../../ui/dom.js';
import { busy, on, refresh } from '../../ui/hooks.js';
import { backLink, emptyBox, gauge, hero, note, section } from '../../ui/kit.js';
import { route } from '../../ui/router.js';
import { confirmSheet, openForm } from '../../ui/sheet.js';
import { dur, freeSlots, hm } from '../plan/model.js';
import * as D from './model.js';
import { dateBlock, jTxt } from './blocks.js';
import { clearSource, source, sourcePicker } from './source.js';

const KEY = 'qg-split', EVENING = 18 * 60, MORNING = 10 * 60, LEN = [15, 30, 45, 60, 90, 120];
const job = busy();
let asked = ''; // ce que l'utilisateur a collé
const draft = key => { const d = ls.get(KEY, null); return d?.key === key ? d : null; };
const setDraft = d => { ls.set(KEY, d); refresh(); };

/* ---------- données ---------- */
/** Le travail à découper : une évaluation (rendu Moodle…) ou une tâche. */
function workOf(key) {
  const x = D.findEval(key); if (x) return { key: x.key, title: x.title, due: x.date, courseId: x.courseId || null, category: 'Études', exam: true, url: x.url };
  const t = S.get(key); return t?.kind === 'task' ? { key: t.id, title: t.title, due: t.due || null, courseId: t.courseId || null, category: t.category || 'Études', exam: false, done: t.done } : null;
}
export const stepsOf = key => S.all('task').filter(t => t.split === key).sort((a, b) => a.n - b.n);
/** Trous libres pour travailler : la journée le week-end, à partir de 18 h en semaine. */
const slots = d => { const w = dow(d); return freeSlots(d, 15).map(([a, b]) => [Math.max(a, w && w < 6 ? EVENING : MORNING), b]).filter(([a, b]) => b - a >= 15); };
const place = (steps, x, start) => { const td = today(), from = start && start > td ? start : td, end = lastDay(x.due, td); return placeSteps(steps, { from, until: end < from ? from : end, slots }); };
const when = p => p.due ? `${fmtShort(p.due)} à ${hm(p.at)}` : 'ne rentre pas avant la date';
const bare = t => t.title.startsWith(t.of + ' : ') ? t.title.slice(t.of.length + 3) : t.title;

/** Tout ce qui ressemble à un rendu et qui n'est pas fini. */
export function works() {
  const td = today(), re = /rapport|rendu|projet|dossier|mémoire|soutenance|exposé|devoir|\btp\b|\bdm\b/i, seen = new Set();
  return [...D.upcoming().filter(x => x.type === 'rendu').map(x => workOf(x.key)), ...S.all('task').filter(t => !t.done && !t.split && !t.examKey && (t.category === 'Études' || re.test(t.title))).map(t => workOf(t.id))]
    .filter(x => { const k = `${x.title}|${x.due}`; return !seen.has(k) && seen.add(k); }).sort((a, b) => (a.due || '9').localeCompare(b.due || '9')).map(x => ({ ...x, late: !!x.due && x.due < td }));
}

/* ---------- écrans ---------- */
function renderList() {
  const l = works(), td = today();
  if (!l.length) return backLink('#etudes', 'Études') + emptyBox('Aucun rendu à préparer', 'Les rendus Moodle et les tâches « Études » apparaissent ici.', '<button class="btn" data-action="new" data-kind="task" data-preset="{&quot;category&quot;:&quot;Études&quot;}">Ajouter un travail</button>');
  return backLink('#etudes', 'Études') + hero({ value: String(l.length), sub: l.length > 1 ? 'travaux à rendre' : 'travail à rendre' })
    + section('Choisis-en un', `<ul class="list k-list">${l.map(x => { const st = stepsOf(x.key), n = x.due ? diffDays(td, x.due) : null; return `<li><a class="row k-row" href="#decouper/${esc(x.key)}">${x.due ? dateBlock(x.due, x.late ? 'var(--accent)' : 'var(--line)') : `<span class="k-ic">${icon('file', 18)}</span>`}<span class="row-main"><span class="row-title">${esc(x.title)}</span><span class="row-meta">${x.late ? '<span class="late">En retard</span>' : n == null ? 'Sans date' : jTxt(n)}${st.length ? ` · ${st.filter(t => t.done).length}/${st.length} étapes` : ''}</span></span>${icon('chev-r', 16)}</a></li>`; }).join('')}</ul>`)
    + '<div class="toolbar"><button class="btn ghost sm" data-action="new" data-kind="task" data-preset="{&quot;category&quot;:&quot;Études&quot;}">Un autre travail</button></div>';
}
const stepRow = (t, td) => { const late = !t.done && t.due && t.due < td; return `<li class="row k-row${t.done ? ' done' : ''}"><button class="check${t.done ? ' on' : ''}" data-action="toggle-task" data-id="${esc(t.id)}" aria-label="${t.done ? 'Pas encore fait' : 'Fait'}">${icon('check', 14)}</button><button class="row-main" data-action="edit" data-id="${esc(t.id)}"><span class="row-title">${esc(bare(t))}</span><span class="row-meta">${late ? '<span class="late">Raté</span>' : t.due ? esc(fmtShort(t.due)) + (t.time ? ` à ${esc(t.time)}` : '') : 'Sans date'}${t.est ? ` · ${dur(+t.est)}` : ''}</span></button></li>`; };
/** Étapes déjà créées, avec de quoi replacer celles qui sont en retard. Sert aussi sur la fiche du rendu. */
export function stepsBlock(key) {
  const st = stepsOf(key), td = today(), done = st.filter(t => t.done).length, late = st.filter(t => !t.done && t.due && t.due < td).length;
  if (!st.length) return section('Étapes', `<p>Quelques étapes courtes, placées dans tes trous libres avant la date.</p><a class="btn" href="#decouper/${esc(key)}">Découper ce rendu</a>`);
  return section('Étapes', `<ul class="list k-list">${st.map(t => stepRow(t, td)).join('')}</ul>${late ? note('repeat', `${plural(late, 'étape ratée', 'étapes ratées')}. <button class="link" data-action="split-redo" data-key="${esc(key)}">Replacer ce qui reste</button>`, 'warn') : ''}`, { right: `<span class="n">${done}/${st.length} faites</span>` });
}
function render(arg) {
  if (!arg) return renderList();
  const back = backLink('#decouper', 'Mes rendus'), x = workOf(arg), td = today();
  if (!x) return back + emptyBox('Ce travail n’existe plus', 'Il a peut-être été supprimé.', '<a class="btn" href="#decouper">Mes rendus</a>');
  const n = x.due ? diffDays(td, x.due) : null, st = stepsOf(x.key), d = draft(x.key), left = n == null ? 'sans date' : n < 0 ? 'en retard' : n === 0 ? 'à rendre aujourd’hui' : `à rendre dans ${plural(n, 'jour')}`;
  if (st.length) {
    const done = st.filter(t => t.done).length, next = st.find(t => !t.done);
    return back + hero({ value: `${done} / ${st.length}`, sub: 'étapes faites' }) + `<p class="k-lead">${esc(x.title)}</p><p class="k-cap">${left}</p>` + gauge(done / st.length)
      + (next ? `<button class="btn big" data-action="focus-go" data-task="${esc(next.id)}"${x.exam ? ` data-key="${esc(x.key)}"` : ''}>${icon('play', 18)}Faire l’étape suivante</button>`
        : note('check', x.exam || x.done ? 'Tout est fait. Vérifie que ton rendu est bien envoyé.' : `Tout est fait. <button class="link" data-action="toggle-task" data-id="${esc(x.key)}">Marquer « ${esc(x.title)} » comme rendu</button>`, 'good'))
      + stepsBlock(x.key) + `<div class="toolbar">${x.url ? `<a class="btn ghost sm" href="${esc(x.url)}" target="_blank" rel="noopener">Ouvrir sur Moodle</a>` : ''}<button class="btn ghost sm" data-action="split-clear" data-key="${esc(x.key)}">Tout redécouper</button></div>`;
  }
  if (!d) return back + hero({ value: n == null ? '?' : n < 0 ? `+${-n} j` : n === 0 ? 'Auj.' : `J-${n}`, sub: n < 0 ? 'de retard' : left }) + `<p class="k-lead">${esc(x.title)}</p>`
    + section('Qu’est-ce qu’on te demande ?', `<textarea id="splitText" rows="4" data-change="split-text" placeholder="Colle le sujet ou explique en une phrase" aria-label="Le sujet">${esc(asked)}</textarea>${sourcePicker(x.courseId)}
      <button class="btn big" data-action="split-ask" data-key="${esc(x.key)}"${job.off()}>${job.on('ask') ? 'Je lis le sujet…' : 'Découper en étapes'}</button><button class="link" data-action="split-own" data-key="${esc(x.key)}">Écrire les étapes moi-même</button>`)
    + '<p class="hint">Le sujet est lu par Gemini (Google). Sans sujet, les étapes restent générales.</p>';
  const pl = place(d.steps, x, d.start), out = pl.filter(p => !p.due).length;
  return back + hero({ value: dur(d.steps.reduce((a, s) => a + s.minutes, 0)), sub: `en ${plural(d.steps.length, 'étape')}` }) + `<p class="k-lead">${esc(x.title)}</p><p class="k-cap">${left}</p>`
    + (d.note ? note('alert', `<b>À ne pas oublier</b> · ${esc(d.note)}`, 'warn') : '')
    + section('Les étapes', (d.steps.length ? `<ul class="list k-list">${pl.map((p, i) => `<li><button class="row k-row" data-action="split-step" data-key="${esc(x.key)}" data-i="${i}"><span class="sp-n">${i + 1}</span><span class="row-main"><span class="row-title">${esc(p.title)}</span><span class="row-meta">${p.due ? esc(when(p)) : `<span class="late">${when(p)}</span>`}</span></span><b class="sp-d">${dur(p.minutes)}</b></button></li>`).join('')}</ul>` : '<p class="empty">Ajoute ta première étape.</p>')
      + `<div class="toolbar"><button class="btn ghost sm" data-action="split-step" data-key="${esc(x.key)}">${icon('plus', 14)}Ajouter</button><button class="btn ghost sm" data-action="split-start" data-key="${esc(x.key)}">${d.start ? `À partir du ${esc(fmtShort(d.start))}` : 'Commencer plus tard'}</button></div>`)
    + (out ? note('alert', `${plural(out, 'étape ne rentre pas', 'étapes ne rentrent pas')} dans tes trous libres. Raccourcis une étape, ou commence plus tôt.`, 'warn') : '')
    + (d.steps.length ? `<button class="btn big" data-action="split-save" data-key="${esc(x.key)}">Ajouter à mes tâches</button>` : '')
    + `<div class="toolbar"><button class="link" data-action="split-cancel">Recommencer</button></div><p class="hint">En semaine je cherche à partir de 18 h, le week-end dans la journée${n > 0 ? ', et je m’arrête la veille du rendu' : ''}.</p>`;
}

/* ---------- actions ---------- */
register({
  'split-text': el => { asked = el.value; return false; },
  'split-ask': async el => {
    const x = workOf(el.dataset.key), s = source(); if (!x) return;
    asked = document.getElementById('splitText')?.value ?? asked;
    await job.run('ask', async () => {
      const { steps, note: tip } = await ai('split', { title: x.title, course: S.get(x.courseId)?.title || '', due: x.due || 'pas de date', today: today(), text: [asked, s?.text].filter(Boolean).join('\n\n'), file: s?.file });
      setDraft({ key: x.key, steps, note: tip }); asked = ''; clearSource();
    });
  },
  'split-own': el => { setDraft({ key: el.dataset.key, steps: [], note: '' }); },
  'split-cancel': () => { setDraft(null); clearSource(); },
  'split-step': el => {
    const key = el.dataset.key, i = el.dataset.i == null ? -1 : +el.dataset.i, d = draft(key), cur = d?.steps[i]; if (!d) return false;
    const put = steps => setDraft({ ...draft(key), steps });
    openForm({
      title: cur ? 'Modifier l’étape' : 'Nouvelle étape', values: cur ? { ...cur, minutes: String(cur.minutes), pos: String(i + 1) } : { minutes: '60', pos: String(d.steps.length + 1) },
      fields: [{ k: 'title', label: 'Quoi', required: true, full: true, placeholder: 'Ex. Écrire l’introduction' }, { k: 'minutes', label: 'Durée', type: 'select', options: [...new Set([...LEN, ...(cur ? [cur.minutes] : [])])].sort((a, b) => a - b).map(m => [String(m), dur(m)]) },
        { k: 'pos', label: 'Place', type: 'select', options: Array.from({ length: d.steps.length + (cur ? 0 : 1) }, (_, k) => [String(k + 1), `Étape ${k + 1}`]) }],
      onSubmit: async v => { const l = d.steps.filter((_, k) => k !== i); l.splice(+v.pos - 1, 0, { title: v.title, minutes: +v.minutes }); put(l); },
      onDelete: cur ? async () => put(d.steps.filter((_, k) => k !== i)) : null,
    });
    return false;
  },
  'split-start': el => {
    const key = el.dataset.key, d = draft(key), x = workOf(key), td = today(), max = x?.due && x.due > td ? addDays(x.due, -1) : undefined; if (!d) return false;
    openForm({ title: 'Commencer quand ?', values: { start: d.start || td }, fields: [{ k: 'start', label: 'Premier jour', type: 'date', required: true, full: true }], submitLabel: 'Valider',
      onSubmit: async v => { if (v.start < td) return 'Choisis aujourd’hui ou un jour à venir.'; if (max && v.start > max) return `Il faut commencer avant le ${fmtShort(x.due)}.`; setDraft({ ...draft(key), start: v.start > td ? v.start : null }); } });
    return false;
  },
}, { noUndo: true });
register({
  'split-save': async el => {
    const x = workOf(el.dataset.key), d = x && draft(x.key); if (!d) return;
    const pl = place(d.steps, x, d.start), until = lastDay(x.due, today());
    if (x.exam && !S.get(x.key)) { const e = await D.ensureEval(x.key); if (e) x.key = e.id; }
    await S.saveMany(pl.map((p, n) => ({ kind: 'task', title: `${x.title} : ${p.title}`, of: x.title, split: x.key, n, est: p.minutes, due: p.due || until, time: p.due ? hm(p.at) : null, category: x.category, courseId: x.courseId, examKey: x.exam ? x.key : null, priority: 'normale', done: false })));
    setDraft(null); haptic(); toast(`${plural(pl.length, 'étape ajoutée', 'étapes ajoutées')} à tes tâches`);
  },
  'split-redo': async el => {
    const key = el.dataset.key, x = workOf(key), rest = stepsOf(key).filter(t => !t.done); if (!x || !rest.length) return;
    const pl = placeSteps(rest.map(t => ({ t, title: bare(t), minutes: +t.est || 60 })), { from: today(), until: lastDay(x.due, today()), slots: d => slotsWithout(d, rest) });
    const ok = await confirmSheet('Replacer ce qui reste', pl.map(p => `${p.title} : ${when(p)}`).join('. ') + '.', 'Replacer', false);
    if (!ok) return;
    await S.saveMany(pl.map(p => ({ ...p.t, due: p.due || lastDay(x.due, today()), time: p.due ? hm(p.at) : null }))); toast('Étapes replacées');
  },
  'split-clear': async el => {
    const st = stepsOf(el.dataset.key);
    if (!await confirmSheet('Tout redécouper ?', `${plural(st.length, 'étape sera supprimée', 'étapes seront supprimées')} de tes tâches, faites ou non.`, 'Supprimer les étapes')) return;
    for (const t of st) await S.remove(t.id);
  },
});
/** Trous libres si les étapes à replacer n'occupaient plus leur ancien créneau. */
function slotsWithout(d, moved) {
  const back = moved.filter(t => t.due === d && t.time).map(t => [D.toM(t.time), D.toM(t.time) + (+t.est || 60)]);
  const all = [...slots(d), ...back].sort((a, b) => a[0] - b[0]), out = [];
  for (const [a, b] of all) { const p = out.at(-1); if (p && a <= p[1] + 15) p[1] = Math.max(p[1], b); else out.push([a, b]); }
  if (d !== today()) return out;
  const n = new Date(), now = Math.ceil((n.getHours() * 60 + n.getMinutes()) / 15) * 15;
  return out.map(([a, b]) => [Math.max(a, now), b]).filter(([a, b]) => b - a >= 15);
}
on('leave', () => { if (!job.on('ask')) { asked = ''; clearSource(); } });
route('decouper', { title: arg => arg ? 'Découper un rendu' : 'Mes rendus', render });
