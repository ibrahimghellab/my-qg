import { route } from '../router.js';
import { fmtLong } from '../util.js';
import * as S from '../store.js';
import { esc, icon, today, fmtShort, plural, eur, num, nowMin } from '../util.js';
import { addDays, diffDays, nextOccurrence, toMin } from '../schedule.js';
import { taskRow, sortTasks, jLabel } from './common.js';
import { register } from '../actions.js';
import { openSheet } from '../ui.js';
import { agendaList, dayEntries } from './calendar.js';
import { todayEntries, todayProgress, goalsPanel } from './tasks.js';
import { newOffers, cplTodo, activeOffers, bestKm } from './offers.js';
import { liveSession, programs, weekCount, suggestion } from './gym.js';
import { medPanel, targets, dayTotals } from './health.js';
import { wirdStarted, plan } from './wird.js';
import { isDismissed } from '../alerts.js';
import { budgetLine } from './budget.js';

const C = 2 * Math.PI * 26;
const ring = ({ href, p, txt, label, aria, cls = '' }) => `<a class="ring-item" href="${href}"><svg width="64" height="64" viewBox="0 0 64 64" role="img" aria-label="${esc(aria)}"><circle class="rg-track" cx="32" cy="32" r="26" fill="none" stroke-width="6"/>${p > 0 ? `<circle class="rg-val ${cls}" cx="32" cy="32" r="26" fill="none" stroke-width="6" stroke-linecap="round" stroke-dasharray="${(C * Math.min(1, p)).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 32 32)"/>` : ''}<text class="rg-txt" x="32" y="37" text-anchor="middle">${esc(txt)}</text></svg><span>${esc(label)}</span></a>`;
/** Carte de la zone « À traiter » : hot = carte pleine (urgent), key = masquable jusqu'à demain. */
const prioCard = ({ hot, crit, ic, title, sub, href, key }) => key
  ? `<div class="prio-card${hot ? ' hot' : ''}${crit ? ' crit' : ''}"><span class="pc-ic">${icon(ic, 18)}</span><a class="pc-main" href="${href}"><b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</a><button class="pc-x" data-action="dismiss" data-key="${esc(key)}" aria-label="Masquer jusqu'à demain">${icon('x', 16)}</button></div>`
  : `<a class="prio-card${hot ? ' hot' : ''}${crit ? ' crit' : ''}" href="${href}"><span class="pc-ic">${icon(ic, 18)}</span><span class="pc-main"><b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</span><span class="pc-chev">${icon('chev-r', 18)}</span></a>`;
const evL = e => ({ rendu: 'Rendu', quiz: 'Quiz', de: 'DE', oral: 'Oral' }[e.type] || 'Examen');
const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const dur = m => m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''}` : `${m} min`;
const km = v => String(Math.round(v * 10) / 10).replace('.', ',');

/** Ce qui se passe maintenant et ce qui vient ensuite (rendez-vous, cours, examens). */
function nowPanel(td) {
  const nm = nowMin();
  const items = dayEntries(td, { tasks: false }).filter(x => x.t >= 0).map(x => {
    const it = x.it;
    if (x.kind === 'slot') return { st: toMin(x.s.start), en: toMin(x.s.end) ?? toMin(x.s.start) + 60, title: it.title, sub: x.s.place || it.place || 'Cours', href: `#cours/${it.id}` };
    if (x.kind === 'exam') return { st: toMin(it.time), en: toMin(it.time) + 120, title: it.title, sub: evL(it) + (it.place ? ' · ' + it.place : ''), href: '#etudes/evaluations' };
    const st = toMin(it.start); return { st, en: toMin(it.end) ?? st + 60, title: it.title, sub: it.place || '', href: '#calendrier' };
  }).filter(x => x.st != null);
  const now = items.find(x => x.st <= nm && nm < x.en), next = items.find(x => x.st > nm);
  if (!now && !next) return '';
  if (now) {
    const pct = Math.round((nm - now.st) / (now.en - now.st) * 100);
    return `<section class="panel now-panel"><span class="now-eyebrow">Maintenant · ${hm(nm)}</span>
      <a class="now-main" href="${now.href}"><div><b>${esc(now.title)}</b><span>jusqu'à ${hm(now.en)} · reste ${dur(now.en - nm)}${now.sub ? ' · ' + esc(now.sub) : ''}</span></div><span class="big-num">${pct} %</span></a>
      <span class="meter"><i style="width:${pct}%"></i></span>
      ${next ? `<a class="now-next" href="${next.href}"><span class="lab">Ensuite</span><span>${hm(next.st)} · ${esc(next.title)}</span></a>` : ''}</section>`;
  }
  return `<section class="panel now-panel"><span class="now-eyebrow">Ensuite · ${next.st - nm <= 90 ? `dans ${dur(next.st - nm)}` : 'à ' + hm(next.st)}</span>
    <a class="now-main" href="${next.href}"><div><b>${esc(next.title)}</b><span>${hm(next.st)} – ${hm(next.en)}${next.sub ? ' · ' + esc(next.sub) : ''}</span></div></a></section>`;
}

export function renderToday() {
  const td = today();
  const open = S.all('task').filter(t => !t.done);
  const late = open.filter(t => t.due && t.due < td).sort(sortTasks);

  // 1. À traiter : ce qui est urgent remonte tout en haut.
  const prio = [];
  if (S.supa && !S.session && !localStorage.getItem('qg-hide-login')) prio.push(prioCard({ ic: 'cloud', title: 'Connecte-toi pour activer la synchro', sub: 'Tes données restent sur ce téléphone en attendant.', href: '#reglages' }));
  const gl = liveSession();
  if (gl) prio.push(prioCard({ hot: true, ic: 'flame', title: `Séance en cours : ${gl.title}`, sub: 'Reprendre la séance', href: '#salle/seance' }));
  const nw = newOffers();
  if (nw.length) prio.push(prioCard({ hot: true, ic: 'search', title: `${nw.length} nouvelle${nw.length > 1 ? 's' : ''} offre${nw.length > 1 ? 's' : ''} Complétude`, sub: nw.slice(0, 2).map(o => { const b = bestKm(o); return `${o.matiere} ${o.niveau} à ${isFinite(b) ? km(b) + ' km' : o.ville}`; }).join(' · '), href: '#offres' }));
  const cplT = cplTodo();
  if (cplT.length && !isDismissed('today-cpl:' + td)) prio.push(prioCard({ ic: 'bell', title: `Complétude : ${cplT.map(s => s.aFaire[0]).join(', ')}`, sub: cplT.map(s => `${s.eleve} (${s.matieres})`).join(' · '), href: '#offres/eleves', key: 'today-cpl:' + td }));
  if (late.length && !isDismissed('today-late:' + td)) prio.push(prioCard({ crit: true, ic: 'tasks', title: `${plural(late.length, 'tâche')} en retard`, sub: late.slice(0, 2).map(t => t.title).join(' · '), href: '#taches', key: 'today-late:' + td }));
  S.all('exam').filter(e => e.date >= td && diffDays(td, e.date) <= 2).forEach(e => { const k = `today-exam:${e.id}:${td}`, n = diffDays(td, e.date); if (!isDismissed(k)) prio.push(prioCard({ ic: 'book', title: `${evL(e)} ${n === 0 ? "aujourd'hui" : n === 1 ? 'demain' : 'après-demain'} : ${e.title}`, sub: [e.time, e.place].filter(Boolean).join(' · '), href: '#etudes/evaluations', key: k })); });
  S.all('deadline').filter(d => !d.done && d.date && diffDays(td, d.date) <= 3).forEach(d => { const k = `today-dl:${d.id}:${td}`, n = diffDays(td, d.date); if (!isDismissed(k)) prio.push(prioCard({ crit: n < 0, ic: 'file', title: d.title, sub: n < 0 ? 'Échéance dépassée' : n === 0 ? "Échéance aujourd'hui" : `Échéance dans ${plural(n, 'jour')}`, href: '#papiers', key: k })); });
  let html = prio.length ? `<div class="prio-zone" aria-label="À traiter">${prio.join('')}</div>` : '';

  if (!S.all().filter(i => i.kind !== 'settings').length) {
    return html + `<div class="welcome"><h3>Bienvenue dans ton QG</h3>
      <p>Tes tâches, tes rappels, tes cours, tes habitudes et tes papiers, au même endroit. Commence par ajouter une tâche, ou charge des exemples pour voir comment tout s'articule. Ils sont marqués « exemple » et se suppriment en un geste depuis les réglages.</p>
      <div class="acts"><button class="btn" data-action="quick-add">${icon('plus', 18)}Ajouter</button><button class="btn ghost" data-action="load-examples">Charger des exemples</button></div></div>`;
  }

  // 2. Bilan du jour en anneaux.
  const t = targets(), d = dayTotals(td), rings = [];
  if (t || d.meals.length) { const b = t ? t.target + d.sport : 0; rings.push(ring({ href: '#sante', p: b ? d.kcal / b : 0, cls: b && d.kcal > b ? 'over' : '', txt: num(d.kcal, 0), label: b ? `sur ${num(b, 0)} kcal` : 'kcal mangées', aria: `Calories : ${num(d.kcal, 0)}${b ? ' sur ' + num(b, 0) : ''}` })); }
  if (wirdStarted()) { const p = plan(td); rings.push(ring({ href: '#wird', p: p.revDone ? 1 : 0, cls: 'ok', txt: p.revDone ? 'OK' : p.rev.key, label: p.revDone ? 'wird fait' : 'wird à faire', aria: p.revDone ? 'Wird : fait' : `Wird : partie ${p.rev.key} à faire` })); }
  if (programs().length) { const g = +(S.get('goal-salle')?.target) || 3, n = weekCount(); rings.push(ring({ href: '#salle', p: n / g, cls: 'ok', txt: `${n}/${g}`, label: 'salle semaine', aria: `Salle : ${n} séances sur ${g} cette semaine` })); }
  if (rings.length) html += `<section class="panel rings-panel" aria-label="Bilan du jour"><div class="rings" style="grid-template-columns:repeat(${rings.length},minmax(0,1fr))">${rings.join('')}</div></section>`;

  // 3. Maintenant / ensuite.
  html += nowPanel(td);

  // 4. Les sections, où l'on agit directement.
  const panels = [];
  const todo = todayEntries({ withLate: true });
  const [dn, tn] = todayProgress(todo);
  panels.push(`<section class="panel today-panel"><div class="panel-h"><h3>À faire</h3><span class="n">${dn}/${tn}</span><a class="link" href="#taches">Tout voir</a></div>
    ${todo.length ? `<ul class="list">${todo.map(e => e.html).join('')}</ul>` : '<p class="empty">Rien de prévu aujourd’hui.</p>'}</section>`);
  const mp = medPanel();
  if (mp) panels.push(mp);
  const bl = budgetLine();
  if (bl) { const e0 = v => `${Math.round(v)} €`, hot = bl.over || bl.spentToday > bl.today;
    panels.push(`<section class="panel"><a class="line-cta" href="#budget" style="text-decoration:none;color:inherit"><span class="k-ic">${icon('wallet', 18)}</span><div><span class="panel-h"><h3>${bl.over ? 'Budget du quotidien dépassé' : `${e0(bl.today)} pour aujourd’hui`}</h3></span><span class="sub">${bl.over ? `de ${e0(-bl.left)} jusqu’à la paie` : `<span class="${hot ? 'late' : ''}">${e0(bl.spentToday)} dépensés</span> · ${e0(bl.left)} jusqu’à la paie`}${bl.streak && !bl.spentToday ? ` · ${plural(bl.streak, 'jour')} sans dépense` : ''}</span></div>${icon('chev-r', 18)}</a></section>`); }

  if (t || d.meals.length) {
    const b = t ? t.target + d.sport : 0, left = b - d.kcal;
    const meals = [...d.meals].sort((a, c) => (a.createdAt || 0) - (c.createdAt || 0));
    panels.push(`<section class="panel"><div class="panel-h"><h3>Repas</h3><a class="link" href="#sante">Journal</a></div>
      ${meals.length ? meals.map(m => `<button class="meal-mini" data-action="h-meal" data-id="${esc(m.id)}"><span>${esc(m.title || 'Repas')}</span><span>${num(m.kcal, 0)} kcal</span></button>`).join('') : '<p class="empty">Aucun repas noté aujourd’hui.</p>'}
      <p class="hint">${t ? (left >= 0 ? `Reste ${num(left, 0)} kcal` : `<span class="late">${num(-left, 0)} kcal de trop</span>`) : `${num(d.kcal, 0)} kcal`} · protéines ${num(d.protein, 0)} g${t ? ` / ${t.protein}` : ''}</p>
      <div class="acts"><label class="btn sm">${icon('camera', 14)}Photo du repas<input type="file" accept="image/*" data-change="h-photo" hidden></label><button class="btn sm ghost" data-action="h-describe">Décrire</button></div></section>`);
  }

  if (programs().length && !gl) {
    const sg = suggestion();
    if (sg) panels.push(`<section class="panel"><div class="panel-h"><h3>Salle</h3><a class="link" href="#salle">Séances</a></div>
      <div class="line-cta"><div><span>Suggérée : <b>${esc(sg.p.title)}</b></span><span class="sub">${sg.last ? `dernière fois ${diffDays(sg.last.date, td) === 0 ? "aujourd'hui" : diffDays(sg.last.date, td) === 1 ? 'hier' : `il y a ${diffDays(sg.last.date, td)} jours`}` : 'jamais faite pour l’instant'}</span></div>
      <button class="btn sm" data-action="gym-start" data-id="${esc(sg.p.id)}">Commencer</button></div></section>`);
  }

  const agenda = agendaList(td, { tasks: false });
  if (agenda) panels.push(`<section class="panel"><div class="panel-h"><h3>Agenda</h3><a class="link" href="#calendrier">Semaine</a></div>${agenda}</section>`);

  // À venir : examens, échéances, prélèvements, tâches de la semaine
  const upcoming = [];
  S.all('exam').filter(e => e.date >= td && diffDays(td, e.date) <= 21).forEach(e => {
    const c = e.courseId ? S.get(e.courseId) : null;
    upcoming.push({ d: e.date, html: `<li class="row"><span class="jbadge${diffDays(td, e.date) <= 3 ? ' hot' : ''}">${jLabel(diffDays(td, e.date))}</span><a class="row-main" href="#eval/${esc(e.id)}"><span class="row-title">${esc(e.title)}</span><span class="row-meta">${evL(e)}${c ? ' · ' + esc(c.title) : ''} · ${esc(fmtShort(e.date))}</span></a></li>` });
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
  if (upcoming.length) panels.push(`<section class="panel"><div class="panel-h"><h3>À venir</h3></div><ul class="list">${upcoming.slice(0, 10).map(u => u.html).join('')}</ul></section>`);

  const offs = activeOffers();
  if (offs.length && !nw.length) {
    const near = Math.min(...offs.map(o => bestKm(o)).filter(isFinite));
    panels.push(`<section class="panel"><a class="line-cta" href="#offres" style="text-decoration:none;color:inherit"><div><span class="panel-h"><h3>Complétude</h3></span><span>${plural(offs.length, 'offre')}${isFinite(near) ? ` · la plus proche à ${km(near)} km` : ''}</span></div>${icon('chev-r', 18)}</a></section>`);
  }

  const gp = goalsPanel();
  if (gp) panels.push(gp);
  const dueCards = S.all('card').filter(c => !c.due || c.due <= td).length;
  const focusMin = S.all('focus').filter(f => f.date === td).reduce((a, f) => a + (f.minutes || 0), 0);
  if (S.all('card').length || S.all('course').length) {
    panels.push(`<section class="panel"><div class="panel-h"><h3>Travail perso</h3></div><div class="stat-row">
      <a class="stat" href="#reviser/all"><b class="mono">${dueCards}</b><span>fiche${dueCards > 1 ? 's' : ''} à réviser</span></a>
      <a class="stat" href="#etudes/focus"><b class="mono">${focusMin}</b><span>min de concentration</span></a></div></section>`);
  }
  return html + `<div class="grid">${panels.join('')}</div>`;
}

/** Bouton « + » : ajout rapide en langage naturel et raccourcis. */
function quickAddSheet() {
  const td = today();
  openSheet(`<h2>Ajouter</h2>
    <form class="quick" data-quick="today"><input id="quickToday" placeholder="« dentiste jeudi 14h », « 2 œufs et un café »…" enterkeyhint="done" autocomplete="off" aria-label="Ajout rapide : tâche, rendez-vous, rappel, repas, sport, dépense"><button class="btn" aria-label="Ajouter">${icon('plus', 18)}</button></form>
    <p class="hint">Écris-le comme tu le dirais : l’appli reconnaît une tâche, un rendez-vous, un rappel, un repas, du sport ou une pesée.</p>
    <div class="qa-grid">
      <button class="qa" data-action="new" data-kind="task" data-preset='${JSON.stringify({ due: td })}'>${icon('tasks', 22)}Tâche</button>
      <button class="qa" data-action="new" data-kind="event" data-preset='${JSON.stringify({ date: td })}'>${icon('calendar', 22)}Rendez-vous</button>
      <label class="qa">${icon('camera', 22)}Repas en photo<input type="file" accept="image/*" data-change="h-photo" hidden></label>
      <button class="qa" data-action="h-sport">${icon('flame', 22)}Sport</button>
      <button class="qa" data-action="new" data-kind="reminder">${icon('bell', 22)}Rappel</button>
      <button class="qa" data-action="new" data-kind="expense">${icon('wallet', 22)}Dépense</button>
    </div>`);
  setTimeout(() => document.getElementById('quickToday')?.focus(), 60);
}

register({
  'quick-add': () => quickAddSheet(),
  'quick-today': async title => {
    await S.save({ kind: 'task', title, due: today(), priority: 'normale', done: false });
  },
});

route('aujourdhui', { title: "Aujourd'hui", tab: 'aujourdhui', eyebrow: () => fmtLong(today()), render: renderToday,
  add: () => ({ action: 'quick-add', kind: 'task', label: 'Ajouter', preset: { due: today() } }) });
