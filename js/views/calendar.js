// Calendrier : vue mois + agenda. Rassemble rendez-vous, cours, examens, tâches et échéances.
import { route } from '../router.js';
import * as S from '../store.js';
import { isEvaluation, EVAL_COLOR, COURSE_COLOR } from '../util.js';
import { esc, icon, today, fmtLong, fmtMonth, fmtShort, DAYS_S, WEEK_ORDER, ls, plural, mondayOf } from '../util.js';
import { addDays, addMonths, eventOccursOn, normRule, slotsOn, toMin } from '../schedule.js';
import { taskRow, ruleLabel, exChip } from './common.js';
import { EV_TYPES } from '../kinds.js';
import { register } from '../actions.js';
import { courseOfEvent } from '../courses-sync.js';

const st = Object.assign({ mode: 'mois' }, ls.get('qg-cal', {}));
let sel = today(), month = today().slice(0, 7);
export const calSelected = () => sel;

const evColor = e => isEvaluation(e) ? EVAL_COLOR : courseOfEvent(e)?.color || e.color || (EV_TYPES[e.type] || EV_TYPES.rdv)[1];
const evType = e => e.sub ? (S.get(e.sub)?.title || 'Abonnement') : e.importId ? (S.get(e.importId)?.title || 'Importé') : (EV_TYPES[e.type] || EV_TYPES.rdv)[0];

/** Tout ce qui tombe un jour donné, trié par heure. */
export function dayEntries(date, { tasks = true } = {}) {
  const out = [];
  S.all('event').filter(e => eventOccursOn(e, date)).forEach(e => out.push({ kind: 'event', t: e.allDay ? -1 : toMin(e.start) ?? -1, color: evColor(e), it: e }));
  slotsOn(S.all('course'), date).forEach(({ c, s }) => out.push({ kind: 'slot', t: toMin(s.start), color: c.color, it: c, s }));
  S.all('exam').filter(e => e.date === date).forEach(e => out.push({ kind: 'exam', t: toMin(e.time) ?? -1, color: EVAL_COLOR, it: e }));
  S.all('deadline').filter(d => !d.done && d.date === date).forEach(d => out.push({ kind: 'deadline', t: -1, color: 'var(--amber)', it: d }));
  if (tasks) S.all('task').filter(t => t.due === date).forEach(t => out.push({ kind: 'task', t: toMin(t.time) ?? 2000, color: 'var(--muted)', it: t }));
  return out.sort((a, b) => a.t - b.t);
}

function entryRow(x, date) {
  const it = x.it;
  if (x.kind === 'task') return taskRow(it);
  const bar = `<span class="bar" style="background:${esc(x.color)}"></span>`;
  if (x.kind === 'event') {
    const r = normRule(it);
    const time = it.allDay ? (it.endDate ? 'Période' : 'Journée') : `${esc(it.start || '')}${it.end ? '–' + esc(it.end) : ''}`;
    return `<li class="row">${bar}<span class="time ev">${time}</span><button class="row-main" data-action="edit" data-id="${esc(it.id)}" data-date="${date}"><span class="row-title">${esc(it.title)}</span>
      <span class="row-meta">${isEvaluation(it) ? '<span class="tag eval">Examen</span>' : ''}<span class="tag">${esc(evType(it))}</span>${it.endDate ? `<span>jusqu’au ${esc(fmtShort(it.endDate))}</span>` : ''}${it.place ? `<span>${esc(it.place)}</span>` : ''}${r ? `<span>${icon('repeat', 12)} ${esc(ruleLabel(r, it.date))}</span>` : ''}${exChip(it)}</span></button></li>`;
  }
  if (x.kind === 'slot') return `<li class="row">${bar}<span class="time ev">${esc(x.s.start)}</span><a class="row-main" href="#cours/${esc(it.id)}"><span class="row-title">${esc(it.title)}</span><span class="row-meta"><span class="tag">Cours</span><span class="mono">${esc(x.s.start)}–${esc(x.s.end)}</span>${(x.s.place || it.place) ? `<span>${esc(x.s.place || it.place)}</span>` : ''}</span></a></li>`;
  if (x.kind === 'exam') return `<li class="row">${bar}<span class="time ev">${esc(it.time || 'Journée')}</span><button class="row-main" data-action="edit" data-id="${esc(it.id)}"><span class="row-title">${esc(it.title)}</span><span class="row-meta"><span class="tag eval">Examen</span>${it.place ? `<span>${esc(it.place)}</span>` : ''}</span></button></li>`;
  return `<li class="row">${bar}<span class="time ev">Limite</span><button class="row-main" data-action="edit" data-id="${esc(it.id)}"><span class="row-title">${esc(it.title)}</span><span class="row-meta"><span class="tag">Papiers</span>${it.org ? `<span>${esc(it.org)}</span>` : ''}</span></button></li>`;
}
export const agendaList = (date, opts) => { const e = dayEntries(date, opts); return e.length ? `<ul class="list">${e.map(x => entryRow(x, date)).join('')}</ul>` : ''; };

function renderMonth() {
  const td = today();
  const first = month + '-01';
  const start = mondayOf(first);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const weeks = cells[35].slice(0, 7) === month ? 6 : 5;
  const grid = cells.slice(0, weeks * 7).map(d => {
    const ents = dayEntries(d);
    const dots = [...new Set(ents.filter(x => !(x.kind === 'task' && x.it.done)).map(x => x.color))].slice(0, 4);
    const out = d.slice(0, 7) !== month;
    return `<button class="cday${out ? ' out' : ''}${d === td ? ' today' : ''}${d === sel ? ' sel' : ''}" data-action="cal-sel" data-date="${d}" aria-label="${esc(fmtLong(d))}${ents.length ? ', ' + plural(ents.length, 'élément') : ''}" aria-pressed="${d === sel}">
      <span class="cnum">${+d.slice(8)}</span><span class="cdots">${dots.map(c => `<i style="background:${esc(c)}"></i>`).join('')}</span></button>`;
  }).join('');
  const list = agendaList(sel);
  return `<div class="calhead"><button class="iconbtn sm" data-action="cal-month" data-d="-1" aria-label="Mois précédent">${icon('chev-l', 18)}</button>
      <h2 class="cap">${esc(fmtMonth(month))}</h2><button class="iconbtn sm" data-action="cal-month" data-d="1" aria-label="Mois suivant">${icon('chev-r', 18)}</button>
      ${month !== td.slice(0, 7) || sel !== td ? `<button class="link" data-action="cal-today">Aujourd'hui</button>` : ''}</div>
    <div class="cal" data-swipe-v><div class="cal-dow">${WEEK_ORDER.map(d => `<span>${DAYS_S[d]}</span>`).join('')}</div><div class="cal-grid">${grid}</div></div>
    <section class="panel"><div class="panel-h"><h3 class="cap">${esc(fmtLong(sel))}</h3><button class="link" data-action="new" data-kind="event" data-preset="${esc(JSON.stringify({ date: sel }))}">Ajouter</button></div>
      ${list || `<p class="empty">Rien de prévu ce jour-là.</p>`}</section>`;
}

function renderAgenda() {
  const td = today();
  let html = '', n = 0;
  for (let i = 0; i < 60 && n < 40; i++) {
    const d = addDays(td, i);
    const ents = dayEntries(d).filter(x => !(x.kind === 'task' && x.it.done));
    if (!ents.length) continue;
    n += ents.length;
    html += `<section class="panel"><div class="panel-h"><h3 class="cap">${i === 0 ? "Aujourd'hui" : i === 1 ? 'Demain' : esc(fmtLong(d))}</h3>${i < 2 ? `<span class="n">${esc(fmtShort(d))}</span>` : ''}</div><ul class="list">${ents.map(x => entryRow(x, d)).join('')}</ul></section>`;
  }
  return html || `<div class="welcome"><h3>Rien dans les 60 prochains jours</h3><p>Ajoute un rendez-vous avec le bouton +.</p></div>`;
}

export function renderCalendar() {
  const empty = !S.all('event').length;
  return `<div class="toolbar"><div class="seg" role="group" aria-label="Affichage">
      <button data-action="cal-mode" data-m="mois" aria-pressed="${st.mode === 'mois'}">Mois</button>
      <button data-action="cal-mode" data-m="agenda" aria-pressed="${st.mode === 'agenda'}">Agenda</button></div>
      <a class="btn ghost sm" href="#calendriers">${icon('calendar', 16)}Mes calendriers${S.all('calsub').length + S.all('calimport').length ? ` (${S.all('calsub').length + S.all('calimport').length})` : ''}</a></div>
    ${empty ? `<div class="banner">${icon('calendar', 20)}<div><b>Ajoute tes rendez-vous ici.</b><span>Médecin, sorties, cours ponctuels… avec une notification avant, et une répétition si besoin. Tu peux aussi ajouter tes calendriers existants (Google, iPhone, Outlook, emploi du temps) dans « Mes calendriers ».</span></div></div>` : ''}
    ${st.mode === 'agenda' ? renderAgenda() : `<div data-swipe="cal-month">${renderMonth()}</div>`}`;
}

register({
  'cal-sel': el => { sel = el.dataset.date; if (sel.slice(0, 7) !== month) month = sel.slice(0, 7); },
  'cal-month': el => { month = addMonths(month + '-01', +el.dataset.d).slice(0, 7); sel = month === today().slice(0, 7) ? today() : month + '-01'; },
  'cal-today': () => { sel = today(); month = sel.slice(0, 7); },
  'cal-mode': el => { st.mode = el.dataset.m; ls.set('qg-cal', st); },
});

route('calendrier', { title: 'Agenda', tab: 'calendrier', render: renderCalendar, add: () => ({ kind: 'event', label: 'Nouveau rendez-vous', preset: { date: calSelected() } }) });
