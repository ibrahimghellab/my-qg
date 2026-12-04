import * as S from '../store.js';
import { esc, icon, today, fmtLong, fmtShort, isoWeek, plural, eur } from '../util.js';
import { addDays, diffDays, reminderDueOn, habitDueOn, slotsOn, nextOccurrence } from '../schedule.js';
import { taskRow, remRow, slotRow, sortTasks, jLabel, streak, exChip } from './common.js';
import { register } from '../actions.js';
import { agendaList } from './calendar.js';
import { todayEntries, todayProgress, goalsPanel } from './tasks.js';
import { newOffers, cplTodo } from './offers.js';
import { liveSession } from './gym.js';
import { eventOccursOn } from '../schedule.js';
import { healthPanel, medPanel } from './health.js';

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
    <form class="quick" data-quick="today"><input id="quickToday" placeholder="Ajoute n'importe quoi : « dentiste jeudi 14h »…" enterkeyhint="done" autocomplete="off" aria-label="Ajout rapide : tâche, rendez-vous, rappel, repas, sport, dépense"><button class="btn" aria-label="Ajouter">${icon('plus', 18)}</button></form>`;

  if (S.supa && !S.session && !localStorage.getItem('qg-hide-login')) {
    html += `<div class="banner">${icon('cloud', 20)}<div><b>Connecte-toi pour activer la synchro et les notifications.</b><span>Tes données restent sur ce téléphone en attendant.</span></div><a class="btn sm" href="#reglages">Se connecter</a></div>`;
  }

  const nNew = newOffers().length;
  if (nNew) html += `<a class="banner offer-banner" href="#offres">${icon('search', 20)}<div><b>${nNew} nouvelle${nNew > 1 ? 's' : ''} offre${nNew > 1 ? 's' : ''} Complétude</b><span>${esc(newOffers().slice(0, 2).map(o => `${o.matiere} ${o.niveau} à ${o.ville}`).join(' · '))}</span></div>${icon('chev-r', 18)}</a>`;

  const gl = liveSession();
  if (gl) html += `<a class="banner offer-banner" href="#salle/seance">${icon('flame', 20)}<div><b>Séance en cours : ${esc(gl.title)}</b><span>Reprendre la séance</span></div>${icon('chev-r', 18)}</a>`;
  const cplT = cplTodo();
  if (cplT.length) html += `<a class="banner offer-banner" href="#offres/eleves">${icon('bell', 20)}<div><b>Complétude : ${esc(cplT.map(s => s.aFaire[0]).join(', '))}</b><span>${esc(cplT.map(s => `${s.eleve} (${s.matieres})`).join(' · '))}</span></div>${icon('chev-r', 18)}</a>`;

  if (!S.all().filter(i => i.kind !== 'settings').length) {
    return html + `<div class="welcome"><h3>Bienvenue dans ton QG</h3>
      <p>Tes tâches, tes rappels, tes cours, tes habitudes et tes papiers, au même endroit. Commence par ajouter une tâche, ou charge des exemples pour voir comment tout s'articule. Ils sont marqués « exemple » et se suppriment en un geste depuis les réglages.</p>
      <div class="acts"><button class="btn" data-action="new" data-kind="task">${icon('plus', 18)}Ajouter une tâche</button><button class="btn ghost" data-action="load-examples">Charger des exemples</button></div></div>`;
  }

  const panels = [];
  const todo = todayEntries({ withLate: true });
  const [dn, tn] = todayProgress(todo);
  panels.push(`<section class="panel today-panel"><div class="panel-h"><h3>À faire aujourd'hui</h3><span class="n">${dn}/${tn} fait${dn > 1 ? 's' : ''}</span><a class="link" href="#taches">Tout voir</a></div>
    <span class="meter"><i class="good" style="width:${tn ? dn / tn * 100 : 0}%"></i></span>
    ${todo.length ? `<ul class="list">${todo.map(e => e.html).join('')}</ul>` : '<p class="empty">Rien de prévu aujourd’hui.</p>'}</section>`);

  const mp = medPanel();
  if (mp) panels.push(mp);
  const gp = goalsPanel();
  if (gp) panels.push(gp);
  const hp = healthPanel();
  if (hp) panels.push(hp);

  const agenda = agendaList(td, { tasks: false });
  if (agenda) panels.push(`<section class="panel"><div class="panel-h"><h3>Agenda</h3><a class="link" href="#calendrier">Calendrier</a></div>${agenda}</section>`);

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
