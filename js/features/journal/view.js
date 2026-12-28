// Journal d'alternance : trois questions par semaine, puis le plan et un premier jet du rapport.
import { fmtDM, fmtShort, plural } from '../../domain/format.js';
import { QUESTIONS, forReport, weekId, weeksOf } from '../../domain/journal.js';
import { addDays, dow } from '../../domain/schedule.js';
import { ai } from '../../data/functions.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { alertSource } from '../../ui/alerts.js';
import { esc, haptic, icon, toast } from '../../ui/dom.js';
import { refresh } from '../../ui/hooks.js';
import { backLink, emptyBox, hero, note, section } from '../../ui/kit.js';
import { module, route } from '../../ui/router.js';
import { confirmSheet, openForm } from '../../ui/sheet.js';
import { REMINDER, REPORT, entries, entryOf, memory, nextReport, progress, report, thisWeek } from './model.js';

let more = 0, busy = '';
const span = w => `${fmtDM(w)} au ${fmtDM(addDays(w, 4))}`;
const answers = e => `<ul class="jr-qa">${QUESTIONS.filter(([k]) => e[k]).map(([k, l]) => `<li><b>${l}</b>${esc(e[k])}</li>`).join('')}</ul>`;

function render(arg) {
  if (arg === 'rapport') return renderReport();
  const now = thisWeek(), { n, total } = progress(), cur = entryOf(now), all = S.all('journal');
  let html = backLink() + hero({ value: n ? `${n} / ${total}` : '0', sub: n ? n > 1 ? 'semaines racontées' : 'semaine racontée' : 'semaine racontée pour l’instant' });
  html += section('Cette semaine', cur ? `${cur.school ? '<p>Semaine à l’école, rien à raconter.</p>' : answers(cur)}<div class="toolbar"><button class="btn ghost sm" data-action="jr-edit" data-w="${now}">Modifier</button></div>`
    : `<p>Trois questions, deux minutes. Tu peux dicter avec le micro du clavier.</p><button class="btn big" data-action="jr-edit" data-w="${now}">Raconter ma semaine</button>`);
  const rest = weeksOf(all, today(), { min: 6 + more }).slice(1);
  html += section('Les semaines d’avant', `<ul class="list k-list">${rest.map(({ week, entry: e }) => `<li><button class="row k-row" data-action="jr-edit" data-w="${week}"><span class="row-main"><span class="row-title">${esc(span(week))}</span><span class="row-meta">${e ? e.school ? 'À l’école' : esc((e.did || e.learned || e.stuck).slice(0, 90)) : 'À raconter'}</span></span>${e ? icon('check', 16) : icon('plus', 16)}</button></li>`).join('')}</ul>
    <div class="toolbar"><button class="btn ghost sm" data-action="jr-more">Remonter plus loin</button></div>`);
  const r = report(), nr = nextReport(), rem = S.get(REMINDER);
  html += `<a class="menu-item go" href="#journal/rapport"><span class="mi-ic">${icon('file', 20)}</span><span class="row-main"><span class="row-title">${r?.parts ? 'Mon rapport' : 'Préparer mon rapport'}</span><span class="row-meta">${r?.parts ? `${plural(r.parts.length, 'partie')}, ${plural(r.parts.filter(p => p.draft).length, 'brouillon')}` : nr ? `${esc(nr.title)}, ${nr.due < today() ? 'en retard' : `pour le ${esc(fmtShort(nr.due))}`}` : 'Un plan tiré de tes semaines'}</span></span>${icon('chev-r', 18)}</a>`;
  html += `<section class="panel"><label class="toggle-row"><span>Me le rappeler le vendredi à ${esc(rem?.time || '17:30')}</span><button class="switch" role="switch" aria-checked="${!!rem && rem.active !== false}" data-action="jr-remind"></button></label></section>`;
  return html;
}

/* ---------- rapport ---------- */
const PRIVACY = note('alert', 'Le plan et les brouillons sont écrits par Gemini (Google). Ne mets rien de confidentiel sur ton entreprise : ni client, ni chiffre interne, ni mot de passe.', 'warn');
function renderReport() {
  const r = report(), ws = forReport(entries()), back = backLink('#journal', 'Journal');
  if (!ws.length) return back + emptyBox('Rien à raconter pour l’instant', 'Écris au moins une semaine : le plan du rapport est tiré de tes notes.', '<a class="btn" href="#journal">Raconter une semaine</a>');
  const goal = r?.goal || nextReport()?.title || 'Rapport d’alternance';
  let html = back + hero({ value: String(ws.length), sub: ws.length > 1 ? 'semaines pour ton rapport' : 'semaine pour ton rapport' });
  if (!r?.parts) return html + section(goal, `<p>Je lis tes notes et je propose un plan. Ensuite, un premier jet pour chaque partie, à reprendre avec tes mots.</p><button class="btn big" data-action="jr-plan"${busy ? ' disabled' : ''}>${busy === 'plan' ? 'Je lis tes semaines…' : 'Proposer un plan'}</button>`) + PRIVACY;
  const fresh = ws.filter(w => !(r.used || []).includes(w.week)).length;
  html += r.parts.map((p, i) => section(`${i + 1}. ${p.title}`, `<ul class="jr-pts">${p.points.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
    ${p.draft ? `<details class="explain"><summary>Le brouillon</summary><p class="jr-draft">${esc(p.draft).replace(/\n+/g, '<br><br>').replace(/\[[^\]]*\]/g, m => `<mark>${m}</mark>`)}</p><div class="toolbar"><button class="btn sm" data-action="copy" data-v="${esc(p.draft)}">Copier</button><button class="btn ghost sm" data-action="jr-draft" data-i="${i}"${busy ? ' disabled' : ''}>${busy === 'd' + i ? 'J’écris…' : 'Refaire'}</button></div></details>`
      : `<button class="btn ghost sm jr-w" data-action="jr-draft" data-i="${i}"${busy ? ' disabled' : ''}>${busy === 'd' + i ? 'J’écris…' : 'Écrire un brouillon'}</button>`}`, { right: `<span class="n">${p.weeks.length ? plural(p.weeks.length, 'semaine') : 'à écrire'}</span>` })).join('');
  if (fresh) html += note('repeat', `${plural(fresh, 'semaine racontée', 'semaines racontées')} depuis ce plan. <button class="link" data-action="jr-plan">Refaire le plan</button>`);
  return html + `<div class="toolbar"><button class="btn ghost sm" data-action="copy" data-v="${esc(r.parts.map((p, i) => `${i + 1}. ${p.title}\n${p.draft || p.points.map(x => '- ' + x).join('\n')}`).join('\n\n'))}">Tout copier</button><button class="btn ghost sm" data-action="jr-plan"${busy ? ' disabled' : ''}>${busy === 'plan' ? 'Je lis tes semaines…' : 'Refaire le plan'}</button></div>`
    + note('alert', 'C’est un point de départ. Relis, corrige et réécris avec tes mots : ton école peut vérifier si un texte vient d’une IA.', 'warn');
}
async function working(what, fn) {
  if (busy) return; busy = what; refresh();
  try { await fn(); } catch (e) { toast(e.message); } finally { busy = ''; refresh(); }
}

register({
  'jr-edit': el => {
    const week = el.dataset.w, e = entryOf(week), help = memory(week);
    openForm({
      title: `Semaine du ${span(week)}`, values: e || {}, submitLabel: 'Enregistrer',
      intro: help.length ? `<p class="hint">Cette semaine-là dans ton QG : ${help.map(esc).join(', ')}.</p>` : '',
      fields: [{ k: 'school', label: 'J’étais à l’école cette semaine', type: 'checkbox', full: true }, ...QUESTIONS.map(([k, label], i) => ({ k, label, type: 'textarea', rows: 3, full: true, optional: i > 0, showIf: v => !v.school, placeholder: ['Ex. Corrigé l’export des factures', 'Ex. Lire un journal d’erreurs', 'Ex. Les droits d’accès, réglé avec mon tuteur'][i] }))],
      onSubmit: async v => {
        if (!v.school && !QUESTIONS.some(([k]) => v[k])) return 'Écris au moins une phrase, ou coche « J’étais à l’école ».';
        await S.save({ ...(e || {}), id: weekId(week), kind: 'journal', week, ...v }); haptic(); toast('Semaine enregistrée');
      },
      onDelete: e ? async () => { await S.remove(e.id); toast('Semaine effacée'); } : null,
    });
    return false;
  },
  'jr-more': () => { more += 8; },
  'jr-remind': async () => { const r = S.get(REMINDER); await S.save(r ? { ...r, active: r.active === false } : { id: REMINDER, kind: 'reminder', title: 'Raconter ma semaine d’alternance', time: '17:30', repeat: 'weekly', days: [5], note: 'Trois questions, deux minutes', active: true }); },
}, { noUndo: ['jr-edit', 'jr-more'] });
register({
  'jr-plan': async () => {
    const r = report();
    if (r?.parts?.some(p => p.draft) && !await confirmSheet('Refaire le plan ?', 'Les brouillons actuels seront effacés. Copie-les avant si tu veux les garder.', 'Refaire')) return;
    const list = forReport(entries()), goal = r?.goal || nextReport()?.title || 'Rapport d’alternance';
    await working('plan', async () => { const { parts } = await ai('plan', { goal, entries: list }); await S.save({ ...(r || {}), id: REPORT, kind: 'report', goal, parts, used: list.map(x => x.week) }); });
  },
  'jr-draft': async el => {
    const i = +el.dataset.i, p = report()?.parts?.[i]; if (!p) return;
    const list = forReport(entries()), own = list.filter(e => p.weeks.includes(e.week));
    await working('d' + i, async () => {
      const { text } = await ai('draft', { goal: report().goal, part: { title: p.title, points: p.points }, entries: own.length ? own : list });
      const r = report(); await S.save({ ...r, parts: r.parts.map((x, k) => k === i && x.title === p.title ? { ...x, draft: text } : x) });
    });
  },
}, { noUndo: true });

route('journal', { title: arg => arg === 'rapport' ? 'Mon rapport' : 'Journal d’alternance', render });
module('journal', { group: 'Travail et études', ic: 'book', title: 'Alternance', order: 38, value: () => { const { n, total } = progress(); return n ? `${n}/${total}` : ''; }, sub: () => progress().n ? entryOf(thisWeek()) ? 'cette semaine est racontée' : 'raconte ta semaine' : 'Journal de bord et rapport' });
// Du vendredi soir au dimanche, si la semaine n'est pas racontée (et que le journal sert déjà).
alertSource(70, (td, nm, out) => {
  const d = dow(td);
  if ((d === 5 && nm >= 17 * 60 || d === 6 || d === 0) && entries().length && !entryOf(thisWeek())) out.push({ key: `journal:${thisWeek()}`, lvl: 'info', title: 'Raconte ta semaine d’alternance', sub: 'Trois questions, deux minutes', href: '#journal' });
});
