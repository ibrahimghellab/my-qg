// Calendrier : vue mois + agenda. Rassemble rendez-vous, cours, examens, tâches et échéances.
import { route } from '../router.js';
import * as S from '../store.js';
import { isEvaluation, EVAL_COLOR, COURSE_COLOR } from '../util.js';
import { esc, icon, today, fmtLong, fmtMonth, fmtShort, DAYS_S, WEEK_ORDER, ls, plural, mondayOf } from '../util.js';
import { addDays, addMonths, eventOccursOn, normRule, slotsOn, toMin, diffDays, dow } from '../schedule.js';
import { taskRow, ruleLabel, exChip } from './common.js';
import { EV_TYPES } from '../kinds.js';
import { register } from '../actions.js';
import { courseOfEvent } from '../courses-sync.js';
import * as D from '../study-data.js';
import { dateBlock } from './evals.js';
import { editItem } from '../kinds.js';
import { renderDay, mountDay } from './day.js';
import { isTable } from '../util.js';

const st = Object.assign({ mode: 'semaine' }, ls.get('qg-cal', {}));
let sel = today(), month = today().slice(0, 7), week = mondayOf(today());
export const calSelected = () => sel;
/* La vue « Jour » n'existe que dans la présentation Table ; les autres gardent leur dernier choix. */
const mode = () => isTable() ? st.table || 'jour' : st.mode;
const setMode = m => { if (isTable()) st.table = m; else st.mode = m; ls.set('qg-cal', st); };

export const evColor = e => isEvaluation(e) ? EVAL_COLOR : courseOfEvent(e)?.color || e.color || (EV_TYPES[e.type] || EV_TYPES.rdv)[1];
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

/* ---------- semaine : grille horaire et trous libres ---------- */
const H0 = 8, H1 = 22, PX = 30, MO = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
/** Trous d'au moins 2 h entre 9 h et 21 h (à partir de maintenant pour aujourd'hui). */
export function gapsOn(d) {
  const busy = D.busyOn(d);
  S.all('exam').filter(e => e.date === d && e.time).forEach(e => busy.push([toMin(e.time), toMin(e.time) + 120]));
  busy.sort((a, b) => a[0] - b[0]);
  let cur = 9 * 60; const out = [];
  if (d === today()) { const n = new Date(); cur = Math.max(cur, Math.ceil((n.getHours() * 60 + n.getMinutes()) / 30) * 30); }
  for (const [a, b] of [...busy, [21 * 60, 24 * 60]]) { const st = Math.ceil(cur / 30) * 30, end = Math.min(a, 21 * 60); if (end - st >= 120) out.push([st, end]); cur = Math.max(cur, b); }
  return out;
}
const hShort = m => `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
const hLabel = m => m % 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m / 60} h`;
/** Ce qu'on pourrait placer dans un trou : l'évaluation la plus proche après ce jour, pas encore prête. */
export function ideaFor(d) {
  const x = D.upcoming().find(x => x.date > d && diffDays(d, x.date) <= 14 && (D.prepOf(x) ?? 0) < 1);
  if (x) return { x, txt: `idéal pour : ${x.title} (${diffDays(d, x.date) === 1 ? 'le lendemain' : fmtShort(x.date)})` };
  const t = S.all('task').filter(t => !t.done && t.due && t.due > d && !t.time).sort((a, b) => a.due.localeCompare(b.due))[0];
  return t ? { t, txt: `idéal pour : ${t.title} (${fmtShort(t.due)})` } : { txt: 'rien de prévu' };
}
function renderWeek() {
  const td = today(), days = Array.from({ length: 7 }, (_, i) => addDays(week, i)), end = days[6];
  const lab = week.slice(5, 7) === end.slice(5, 7) ? `${+week.slice(8)} – ${+end.slice(8)} ${MO[+end.slice(5, 7) - 1]}` : `${+week.slice(8)} ${MO[+week.slice(5, 7) - 1]} – ${+end.slice(8)} ${MO[+end.slice(5, 7) - 1]}`;
  const y = m => (Math.max(H0 * 60, Math.min(H1 * 60, m)) - H0 * 60) / 60 * PX;
  let blocks = '';
  days.forEach((d, i) => {
    const pos = (a, b) => `left:calc(${i} * (100% / 7) + 2px);top:${y(a)}px;height:${Math.max(14, y(b) - y(a) - 2)}px`;
    dayEntries(d).filter(x => x.t >= 0 && x.t < 2000).forEach(x => {
      const it = x.it; let a = x.t, b, label = it.title, cls = '';
      if (x.kind === 'slot') b = toMin(x.s.end) ?? a + 60;
      else if (x.kind === 'event') b = toMin(it.end) ?? a + 60;
      else if (x.kind === 'exam') b = a + 120;
      else if (x.kind === 'task') { if (it.done) return; b = a + (it.long ? 90 : 60); cls = ' dash'; label = it.title.replace(/^Réviser : /, ''); }
      else return;
      const href = x.kind === 'slot' ? `#cours/${it.id}` : x.kind === 'exam' ? `#eval/${it.id}` : '';
      const tag = href ? 'a' : 'button';
      blocks += `<${tag} class="wk-b${cls}" style="${pos(a, b)};--c:${esc(x.color)}" ${href ? `href="${href}"` : `data-action="edit" data-id="${esc(it.id)}" data-date="${d}"`}>${esc(label)}</${tag}>`;
    });
    if (d >= td) gapsOn(d).forEach(([a, b]) => { blocks += `<button class="wk-b free" style="${pos(a, b)}" data-action="place-gap" data-date="${d}" data-time="${D.hhmm(a)}">libre<br>${hShort(b - a)}</button>`; });
  });
  // Journées entières : bandes au-dessus de la grille, une seule barre pour un événement sur plusieurs jours.
  const bands = [];
  days.forEach((d, i) => dayEntries(d).filter(x => x.t < 0).forEach(x => {
    const same = bands.find(b => b.x.it.id === x.it.id && b.to === i - 1);
    if (same) same.to = i; else bands.push({ x, d, from: i, to: i });
  }));
  const allDay = bands.map(({ x, d, from, to }) => { const st = `grid-column:${from + 1}/${to + 2};--c:${esc(x.color)}`; return x.kind === 'exam' ? `<a class="wk-a" style="${st}" href="#eval/${esc(x.it.id)}">${esc(x.it.title)}</a>` : `<button class="wk-a" style="${st}" data-action="edit" data-id="${esc(x.it.id)}" data-date="${d}">${esc(x.it.title)}</button>`; }).join('');
  const hours = Array.from({ length: (H1 - H0) / 2 + 1 }, (_, k) => H0 + 2 * k).map(h => `<div class="wk-h" style="top:${(h - H0) * PX}px"><span>${h}h</span></div>`).join('');
  const nm = new Date().getHours() * 60 + new Date().getMinutes(), ti = days.indexOf(td);
  const now = ti >= 0 && nm >= H0 * 60 && nm <= H1 * 60 ? `<div class="wk-now" style="left:calc(${ti} * (100% / 7));top:${y(nm)}px"></div>` : '';
  const head = days.map((d, i) => `<button class="wk-d${d === td ? ' today' : ''}" data-action="cal-sel" data-date="${d}" data-then="mois">${DAYS_S[WEEK_ORDER[i]].slice(0, 1)}<b>${+d.slice(8)}</b></button>`).join('');
  const gaps = days.filter(d => d >= td).flatMap(d => gapsOn(d).map(([a, b]) => ({ d, a, b })));
  const total = gaps.reduce((s, g) => s + g.b - g.a, 0);
  const rows = gaps.slice(0, 8).map(g => `<li class="row k-row">${dateBlock(g.d, 'var(--accent)')}<span class="row-main"><span class="row-title">${esc(DAYS_S[dow(g.d)])} ${D.hhmm(g.a)} – ${D.hhmm(g.b)}</span><span class="row-meta">${esc(ideaFor(g.d).txt)}</span></span><button class="chip-btn" data-action="place-gap" data-date="${g.d}" data-time="${D.hhmm(g.a)}">Placer</button></li>`).join('');
  return `<div data-swipe="cal-week"><div class="calhead"><button class="iconbtn sm" data-action="cal-week" data-d="-1" aria-label="Semaine précédente">${icon('chev-l', 18)}</button>
      <h2>${esc(lab)}</h2><button class="iconbtn sm" data-action="cal-week" data-d="1" aria-label="Semaine suivante">${icon('chev-r', 18)}</button>
      ${week !== mondayOf(td) ? `<button class="link" data-action="cal-week" data-d="0">Cette semaine</button>` : ''}</div>
    <section class="wk"><div class="wk-head">${head}</div>${allDay ? `<div class="wk-all">${allDay}</div>` : ''}<div class="wk-grid" style="height:${(H1 - H0) * PX}px">${hours}${blocks}${now}</div></section></div>
    <div class="wk-legend"><span><i class="lg-solid"></i>Cours et rendez-vous</span><span><i class="lg-dash"></i>Révision ou tâche</span><span><i class="lg-free"></i>Trou libre</span></div>
    ${gaps.length ? `<section class="panel"><div class="panel-h"><h3>Trous libres ${week === mondayOf(td) ? 'cette semaine' : 'de la semaine'}</h3><span class="n">${hLabel(total)}</span></div><ul class="list k-list">${rows}</ul></section>` : ''}`;
}

export function renderCalendar() {
  const empty = !S.all('event').length;
  const m = mode();
  return `<div class="toolbar"><div class="seg" role="group" aria-label="Affichage">${isTable() ? `<button data-action="cal-mode" data-m="jour" aria-pressed="${m === 'jour'}">Jour</button>` : ''}
      <button data-action="cal-mode" data-m="semaine" aria-pressed="${m === 'semaine'}">Semaine</button>
      <button data-action="cal-mode" data-m="mois" aria-pressed="${m === 'mois'}">Mois</button>
      <button data-action="cal-mode" data-m="agenda" aria-pressed="${m === 'agenda'}">${isTable() ? 'Liste' : 'Agenda'}</button></div>
      <a class="btn ghost sm" href="#calendriers">${icon('calendar', 16)}Mes calendriers${S.all('calsub').length + S.all('calimport').length ? ` (${S.all('calsub').length + S.all('calimport').length})` : ''}</a></div>
    ${empty ? `<div class="banner">${icon('calendar', 20)}<div><b>Ajoute tes rendez-vous ici.</b><span>Médecin, sorties, cours ponctuels… avec une notification avant, et une répétition si besoin. Tu peux aussi ajouter tes calendriers existants (Google, iPhone, Outlook, emploi du temps) dans « Mes calendriers ».</span></div></div>` : ''}
    ${m === 'jour' ? renderDay(sel) : m === 'agenda' ? renderAgenda() : m === 'semaine' ? renderWeek() : `<div data-swipe="cal-month">${renderMonth()}</div>`}`;
}

register({
  'cal-sel': el => { sel = el.dataset.date; if (sel.slice(0, 7) !== month) month = sel.slice(0, 7); if (el.dataset.then) setMode(isTable() ? 'jour' : el.dataset.then); },
  'cal-week': el => { const d = +el.dataset.d; week = d ? addDays(week, 7 * d) : mondayOf(today()); },
  'place-gap': el => {
    const d = el.dataset.date, time = el.dataset.time, i = ideaFor(d);
    if (i.x) return editItem('task', { title: `Réviser : ${i.x.title}`, due: d, time, examKey: i.x.key, courseId: i.x.courseId || undefined, category: 'Études' });
    if (i.t) return editItem('task', { ...i.t, due: d, time });
    return editItem('task', { due: d, time });
  },
  'cal-month': el => { month = addMonths(month + '-01', +el.dataset.d).slice(0, 7); sel = month === today().slice(0, 7) ? today() : month + '-01'; },
  'cal-day': el => { sel = el.dataset.date || addDays(sel, +el.dataset.step); month = sel.slice(0, 7); week = mondayOf(sel); },
  'cal-today': () => { sel = today(); month = sel.slice(0, 7); },
  'cal-mode': el => { setMode(el.dataset.m); },
});

route('calendrier', { title: 'Agenda', tab: 'calendrier', render: renderCalendar, mount: () => mountDay(), add: () => ({ kind: 'event', label: 'Nouveau rendez-vous', preset: { date: calSelected() } }) });
