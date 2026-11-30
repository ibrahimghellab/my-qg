import * as S from '../store.js';
import { esc, icon, today, fmtLong, fmtShort, isoWeek, plural, eur } from '../util.js';
import { addDays, diffDays, reminderDueOn, habitDueOn, slotsOn, nextOccurrence } from '../schedule.js';
import { taskRow, remRow, slotRow, sortTasks, jLabel, streak, exChip } from './common.js';
import { register } from '../actions.js';
import { agendaList } from './calendar.js';
import { eventOccursOn } from '../schedule.js';

export function renderToday() {
  const td = today(), h = new Date().getHours();
  const open = S.all('task').filter(t => !t.done);
  const late = open.filter(t => t.due && t.due < td).sort(sortTasks);
  const tdy = open.filter(t => t.due === td).sort(sortTasks);
  const doneToday = S.all('task').filter(t => (t.doneAt || '').slice(0, 10) === td || (t.doneLog || []).some(x => x.slice(0, 10) === td)).length;
  const rems = S.all('reminder').filter(r => reminderDueOn(r, td)).sort((a, b) => a.time.localeCompare(b.time));
  const remLeft = rems.filter(r => r.lastDone !== td).length;
  const slots = slotsOn(S.all('course'), td);
  const habits = S.all('habit').filter(x => habitDueOn(x, td));
  const routines = S.all('routine');
  const hello = h < 5 ? 'Bonne nuit' : h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir';

  const parts = [`<strong>${tdy.length}</strong> tâche${tdy.length > 1 ? 's' : ''} aujourd'hui`];
  if (late.length) parts.push(`<strong>${late.length}</strong> en retard`);
  if (rems.length) parts.push(`<strong>${remLeft}</strong> rappel${remLeft > 1 ? 's' : ''} à venir`);
  const evToday = S.all('event').filter(e => eventOccursOn(e, td)).length;
  if (evToday) parts.push(`<strong>${evToday}</strong> rendez-vous`);
  if (slots.length) parts.push(`<strong>${slots.length}</strong> cours`);

  let html = `<div class="hello"><span class="eyebrow">${esc(fmtLong(td))} · semaine ${isoWeek(td).week}</span><h2>${hello}.</h2><p>${parts.join(', ')}.</p></div>
    <form class="quick" data-quick="today"><input id="quickToday" placeholder="Ajouter une tâche pour aujourd'hui…" enterkeyhint="done" autocomplete="off" aria-label="Nouvelle tâche pour aujourd'hui"><button class="btn" aria-label="Ajouter">${icon('plus', 18)}</button></form>`;

  if (S.supa && !S.session && !localStorage.getItem('qg-hide-login')) {
    html += `<div class="banner">${icon('cloud', 20)}<div><b>Connecte-toi pour activer la synchro et les notifications.</b><span>Tes données restent sur ce téléphone en attendant.</span></div><a class="btn sm" href="#reglages">Se connecter</a></div>`;
  }

  if (!S.all().filter(i => i.kind !== 'settings').length) {
    return html + `<div class="welcome"><h3>Bienvenue dans ton QG</h3>
      <p>Tes tâches, tes rappels, tes cours, tes habitudes et tes papiers, au même endroit. Commence par ajouter une tâche, ou charge des exemples pour voir comment tout s'articule. Ils sont marqués « exemple » et se suppriment en un geste depuis les réglages.</p>
      <div class="acts"><button class="btn" data-action="new" data-kind="task">${icon('plus', 18)}Ajouter une tâche</button><button class="btn ghost" data-action="load-examples">Charger des exemples</button></div></div>`;
  }

  const panels = [];
  const taskList = [...late, ...tdy];
  panels.push(`<section class="panel"><div class="panel-h"><h3>À faire aujourd'hui</h3><span class="n">${doneToday} fait${doneToday > 1 ? 's' : ''}</span><a class="link" href="#taches">Tout voir</a></div>
    ${taskList.length ? `<ul class="list">${taskList.map(t => taskRow(t)).join('')}</ul>` : `<p class="empty">${doneToday ? 'Tout est fait pour aujourd’hui. Bien joué.' : 'Rien de prévu aujourd’hui.'}</p>`}</section>`);

  const agenda = agendaList(td, { tasks: false });
  if (agenda) panels.push(`<section class="panel"><div class="panel-h"><h3>Agenda</h3><a class="link" href="#calendrier">Calendrier</a></div>${agenda}</section>`);

  if (rems.length) panels.push(`<section class="panel"><div class="panel-h"><h3>Rappels</h3><span class="n">${rems.length - remLeft}/${rems.length}</span><a class="link" href="#quotidien/rappels">Gérer</a></div><ul class="list">${rems.map(r => remRow(r)).join('')}</ul></section>`);

  if (habits.length || routines.length) {
    const hb = habits.map(x => {
      const on = !!(x.log || {})[td], st = streak(x);
      return `<button class="habit-chip${on ? ' on' : ''}" style="--c:${esc(x.color || '#3348D8')}" data-action="toggle-habit" data-id="${esc(x.id)}" aria-pressed="${on}"><span class="hc-check">${icon('check', 12)}</span><span class="hc-t">${esc(x.title)}</span>${st ? `<span class="hc-s">${st} j</span>` : ''}</button>`;
    }).join('');
    const rt = routines.map(r => {
      const n = (r.steps || []).length, d = ((r.log || {})[td] || []).length;
      return `<a class="routine-mini" href="#quotidien/routines"><span>${esc(r.title)}</span><span class="meter"><i style="width:${n ? Math.round(d / n * 100) : 0}%"></i></span><span class="mono n">${d}/${n}</span></a>`;
    }).join('');
    panels.push(`<section class="panel"><div class="panel-h"><h3>Habitudes et routines</h3><a class="link" href="#quotidien">Voir</a></div>${hb ? `<div class="chips">${hb}</div>` : ''}${rt}</section>`);
  }

  // À venir : examens, échéances, prélèvements, tâches de la semaine
  const upcoming = [];
  S.all('exam').filter(e => e.date >= td && diffDays(td, e.date) <= 21).forEach(e => {
    const c = e.courseId ? S.get(e.courseId) : null;
    upcoming.push({ d: e.date, html: `<li class="row"><span class="jbadge${diffDays(td, e.date) <= 3 ? ' hot' : ''}">${jLabel(diffDays(td, e.date))}</span><a class="row-main" href="#etudes/examens"><span class="row-title">${esc(e.title)}</span><span class="row-meta">Examen${c ? ' · ' + esc(c.title) : ''} · ${esc(fmtShort(e.date))}</span></a></li>` });
  });
  S.all('deadline').filter(d => !d.done && d.date && d.date >= td && diffDays(td, d.date) <= Math.max(+d.remindDays || 7, 7)).forEach(d => {
    upcoming.push({ d: d.date, html: `<li class="row"><span class="jbadge${diffDays(td, d.date) <= 3 ? ' hot' : ''}">${jLabel(diffDays(td, d.date))}</span><a class="row-main" href="#papiers"><span class="row-title">${esc(d.title)}</span><span class="row-meta">Papiers${d.org ? ' · ' + esc(d.org) : ''}</span></a></li>` });
  });
  S.all('subscription').filter(s => s.active !== false).forEach(s => {
    const n = nextOccurrence(s.anchor, s.period, td);
    if (n && diffDays(td, n) <= 3) upcoming.push({ d: n, html: `<li class="row"><span class="jbadge">${jLabel(diffDays(td, n))}</span><a class="row-main" href="#abonnements"><span class="row-title">${esc(s.title)}</span><span class="row-meta">Prélèvement · ${eur(s.amount)}</span></a></li>` });
  });
  open.filter(t => t.due > td && t.due <= addDays(td, 7)).sort(sortTasks).slice(0, 6).forEach(t => upcoming.push({ d: t.due, html: taskRow(t) }));
  upcoming.sort((a, b) => a.d.localeCompare(b.d));
  panels.push(`<section class="panel"><div class="panel-h"><h3>À venir</h3></div>${upcoming.length ? `<ul class="list">${upcoming.slice(0, 10).map(u => u.html).join('')}</ul>` : '<p class="empty">Rien d’autre de prévu cette semaine.</p>'}</section>`);

  const dueCards = S.all('card').filter(c => !c.due || c.due <= td).length;
  const focusMin = S.all('focus').filter(f => f.date === td).reduce((a, f) => a + (f.minutes || 0), 0);
  if (S.all('card').length || S.all('course').length) {
    panels.push(`<section class="panel"><div class="panel-h"><h3>Travail perso</h3></div><div class="stat-row">
      <a class="stat" href="#reviser/all"><b class="mono">${dueCards}</b><span>fiche${dueCards > 1 ? 's' : ''} à réviser</span></a>
      <a class="stat" href="#etudes/focus"><b class="mono">${focusMin}</b><span>min de concentration</span></a></div></section>`);
  }
  return html + `<div class="grid">${panels.join('')}</div>`;
}

register({
  'quick-today': async title => {
    await S.save({ kind: 'task', title, due: today(), priority: 'normale', done: false });
  },
});
