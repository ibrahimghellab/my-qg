// Études : emploi du temps.
import { DAYS_S, WEEK_ORDER, fmtDM, fmtLong, fmtMonth, fmtShort, jLabel, mondayOf, num } from '../../domain/format.js';
import { addDays, addMonths, diffDays } from '../../domain/schedule.js';
import { courseSessions } from '../../data/courses-sync.js';
import { ls, today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, icon } from '../../ui/dom.js';
import { emptyBox, exChip, newBtn } from '../../ui/kit.js';
import { courseAvg } from './grades.js';
import * as D from './model.js';
import { avgClass, courses } from './model.js';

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

export function renderTimetable() {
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

register({
  'tt-mode': el => { tt.mode = el.dataset.m; ls.set('qg-tt', tt); },
  'tt-sel': el => { ttSel = el.dataset.date; },
  'tt-today': () => { ttSel = today(); },
  'tt-shift': el => { const d = +el.dataset.d; ttSel = tt.mode === 'jour' ? addDays(ttSel, d) : tt.mode === 'mois' ? addMonths(ttSel.slice(0, 7) + '-01', d) : addDays(ttSel, 7 * d); },
});
