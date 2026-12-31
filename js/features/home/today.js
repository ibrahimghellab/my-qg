// Accueil : la journée (priorités, tuiles, panneaux).
import { payPlanId } from '../../domain/finance.js';
import { cap, eur, fmtLong, fmtMonth, fmtShort, jLabel, num, plural } from '../../domain/format.js';
import { addDays, diffDays, nextOccurrence, toMin } from '../../domain/schedule.js';
import { plan } from '../../domain/wird.js';
import { nowMin, today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { isDismissed } from '../../ui/alerts.js';
import { esc, icon, isTable } from '../../ui/dom.js';
import { tiles } from '../../ui/kit.js';
import { route } from '../../ui/router.js';
import { dayEntries } from '../agenda/model.js';
import { eveningId } from '../bilans/model.js';
import { budgetLine } from '../budget/blocks.js';
import { budget, hasFree } from '../budget/model.js';
import { liveSession, programs, suggestion, weekCount } from '../gym/model.js';
import { medPanel } from '../health/blocks.js';
import { dayTotals, medsLow, targets } from '../health/model.js';
import { activeOffers, bestKm, cplTodo, newOffers } from '../offers/model.js';
import { omraNow } from '../omra/model.js';
import { planPanel } from '../plan/blocks.js';
import { dayPlan } from '../plan/model.js';
import { goalsPanel, taskRow, todayEntries, todayProgress } from '../tasks/blocks.js';
import { sortTasks } from '../tasks/model.js';
import { wird, wirdStarted, wirdStreak } from '../wird/model.js';
import { renderTable } from './table.js';

/** Carte de la zone « À traiter » : hot = carte pleine (urgent), key = masquable jusqu'à demain. */
const prioCard = ({ hot, crit, ic, title, sub, href, key }) => key
  ? `<div class="prio-card${hot ? ' hot' : ''}${crit ? ' crit' : ''}"><span class="pc-ic">${icon(ic, 18)}</span><a class="pc-main" href="${href}"><b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</a><button class="pc-x" data-action="dismiss" data-key="${esc(key)}" aria-label="Masquer jusqu'à demain">${icon('x', 16)}</button></div>`
  : `<a class="prio-card${hot ? ' hot' : ''}${crit ? ' crit' : ''}" href="${href}"><span class="pc-ic">${icon(ic, 18)}</span><span class="pc-main"><b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</span><span class="pc-chev">${icon('chev-r', 18)}</span></a>`;
const evL = e => ({ rendu: 'Rendu', quiz: 'Quiz', de: 'DE', oral: 'Oral' }[e.type] || 'Examen');
const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const dur = m => m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''}` : `${m} min`;
const km = v => String(Math.round(v * 10) / 10).replace('.', ',');

/** Ma journée : seulement ce qui a une vraie heure (cours, rendez-vous, évaluations), avec un repère « maintenant ».
 *  Les tâches et habitudes restent dans « À faire », faisables quand tu veux dans la journée. */
function dayLine(td) {
  const nm = nowMin();
  const items = dayEntries(td, { tasks: false }).filter(x => x.t >= 0).map(x => {
    const it = x.it;
    if (x.kind === 'slot') return { st: toMin(x.s.start), en: toMin(x.s.end) ?? toMin(x.s.start) + 60, title: it.title, sub: x.s.place || it.place || 'Cours', href: `#cours/${it.id}`, c: x.color };
    if (x.kind === 'exam') return { st: toMin(it.time), en: toMin(it.time) + 120, title: it.title, sub: evL(it) + (it.place ? ' · ' + it.place : ''), href: `#eval/${it.id}`, c: x.color };
    if (x.kind === 'deadline') return null;
    const st = toMin(it.start); return { st, en: toMin(it.end) ?? st + 60, title: it.title, sub: [it.start && it.end ? `${it.start} – ${it.end}` : '', it.place].filter(Boolean).join(' · '), href: '#calendrier', c: x.color };
  }).filter(x => x && x.st != null);
  if (!items.length) return '';
  let nowDone = false, out = '';
  const nowMark = `<li class="dl-now"><span class="dl-t">${hm(nm)}</span><i></i><em></em><small>maintenant</small></li>`;
  for (const x of items) {
    const past = x.en <= nm, cur = x.st <= nm && nm < x.en;
    if (!nowDone && !past && !cur) { out += nowMark; nowDone = true; }
    const pct = cur ? Math.round((nm - x.st) / (x.en - x.st) * 100) : 0;
    out += `<li><a class="dl-it${past ? ' past' : ''}${cur ? ' cur' : ''}" href="${x.href}" style="--c:${esc(x.c || 'var(--accent)')}"><span class="dl-t">${hm(x.st)}</span><span class="dl-m"></span><span class="dl-b"><b>${esc(x.title)}</b><span>${cur ? `jusqu'à ${hm(x.en)} · reste ${dur(x.en - nm)}` : esc(x.sub || '')}</span>${cur ? `<span class="dl-bar"><i style="width:${pct}%"></i></span>` : ''}</span></a></li>`;
    if (cur) nowDone = true;
  }
  if (!nowDone) out += nowMark;
  return `<section class="panel"><div class="panel-h"><h3>Ma journée</h3><span class="n">${plural(items.length, 'rendez-vous', 'rendez-vous')}</span><a class="link" href="#calendrier">Agenda</a></div><ul class="day-line">${out}</ul></section>`;
}

/** Tout ce que l'accueil peut montrer ; l'ancien accueil et la table y piochent. */
function todayParts() {
  const td = today();
  const open = S.all('task').filter(t => !t.done);
  const late = open.filter(t => t.due && t.due < td).sort(sortTasks);

  // 1. À traiter : ce qui est urgent remonte tout en haut.
  const prio = [];
  if (S.supa && !S.session && !localStorage.getItem('qg-hide-login')) prio.push(prioCard({ ic: 'cloud', title: 'Connecte-toi pour activer la synchro', sub: 'Tes données restent sur ce téléphone en attendant.', href: '#reglages' }));
  const gl = liveSession();
  const om = omraNow(); if (om) prio.push(prioCard({ hot: true, ic: 'moon', ...om }));
  if (gl) prio.push(prioCard({ hot: true, ic: 'flame', title: `Séance en cours : ${gl.title}`, sub: 'Reprendre la séance', href: '#salle/seance' }));
  const nw = newOffers();
  if (nw.length) prio.push(prioCard({ hot: true, ic: 'search', title: `${nw.length} nouvelle${nw.length > 1 ? 's' : ''} offre${nw.length > 1 ? 's' : ''} Complétude`, sub: nw.slice(0, 2).map(o => { const b = bestKm(o); return `${o.matiere} ${o.niveau} à ${isFinite(b) ? km(b) + ' km' : o.ville}`; }).join(' · '), href: '#offres' }));
  const cplT = cplTodo();
  if (cplT.length && !isDismissed('today-cpl:' + td)) prio.push(prioCard({ ic: 'bell', title: `Complétude : ${cplT.map(s => s.aFaire[0]).join(', ')}`, sub: cplT.map(s => `${s.eleve} (${s.matieres})`).join(' · '), href: '#offres/eleves', key: 'today-cpl:' + td }));
  if (late.length && !isDismissed('today-late:' + td)) prio.push(prioCard({ crit: true, ic: 'tasks', title: `${plural(late.length, 'tâche')} en retard`, sub: late.slice(0, 2).map(t => t.title).join(' · '), href: '#taches', key: 'today-late:' + td }));
  S.all('exam').filter(e => !e.handedIn && e.date >= td && diffDays(td, e.date) <= 2).forEach(e => { const k = `today-exam:${e.id}:${td}`, n = diffDays(td, e.date); if (!isDismissed(k)) prio.push(prioCard({ ic: 'book', title: `${evL(e)} ${n === 0 ? "aujourd'hui" : n === 1 ? 'demain' : 'après-demain'} : ${e.title}`, sub: [e.time, e.place].filter(Boolean).join(' · '), href: '#etudes/evaluations', key: k })); });
  S.all('deadline').filter(d => !d.done && d.date && diffDays(td, d.date) <= 3).forEach(d => { const k = `today-dl:${d.id}:${td}`, n = diffDays(td, d.date); if (!isDismissed(k)) prio.push(prioCard({ crit: n < 0, ic: 'file', title: d.title, sub: n < 0 ? 'Échéance dépassée' : n === 0 ? "Échéance aujourd'hui" : `Échéance dans ${plural(n, 'jour')}`, href: '#papiers', key: k })); });
  medsLow(td).forEach(({ m, s }) => { const k = `today-med:${m.id}:${td}`; if (!isDismissed(k)) prio.push(prioCard({ crit: s.days <= 2, ic: 'heart', title: `${m.title} : ${s.days <= 0 ? 'plus de doses' : `plus que ${plural(s.days, 'jour')}`}`, sub: s.rxLeft != null && s.rxLeft < 0 ? 'Ordonnance expirée : prends rendez-vous chez le médecin.' : 'Passe à la pharmacie, puis « Boîte » dans Santé › Médicaments.', href: '#sante/medicaments', key: k })); });
  const hNow = new Date().getHours();
  if (hasFree()) { const b = budget(), k = 'today-paie:' + b.start; if (b.start <= td && diffDays(b.start, td) <= 5 && !S.get(payPlanId(b.start)) && !isDismissed(k)) prio.push(prioCard({ ic: 'wallet', title: 'Ta paie est arrivée', sub: 'Donne un rôle à chaque euro : quotidien, enveloppes, épargne.', href: '#budget', key: k })); }
  if (+td.slice(8) <= 5) { const pm = addDays(td.slice(0, 8) + '01', -1).slice(0, 7), k = 'today-rapport:' + pm; if (!isDismissed(k) && S.all('expense').some(e => !e.deleted && (e.date || '').startsWith(pm))) prio.push(prioCard({ ic: 'chart', title: `Ton rapport de ${fmtMonth(pm).split(' ')[0]} est prêt`, sub: 'Où est parti l’argent, comparé au mois d’avant.', href: '#budget/bilan', key: k })); }
  if (hNow >= 20 && !S.get(eveningId(td)) && !isDismissed('today-soir:' + td)) prio.push(prioCard({ ic: 'moon', title: 'Bilan du soir', sub: '2 minutes : ta journée, ton ressenti, et ce qui passe à demain.', href: '#soir', key: 'today-soir:' + td }));
  const zone = prio.length ? `<div class="prio-zone" aria-label="À traiter">${prio.join('')}</div>` : '';

  if (!S.all().filter(i => i.kind !== 'settings').length) {
    return { zone, welcome: `<div class="welcome"><h3>Bienvenue dans ton QG</h3>
      <p>Tes tâches, tes rappels, tes cours, tes habitudes et tes papiers, au même endroit. Commence par ajouter une tâche, ou charge des exemples pour voir comment tout s'articule. Ils sont marqués « exemple » et se suppriment en un geste depuis les réglages.</p>
      <div class="acts"><button class="btn" data-action="quick-add">${icon('plus', 18)}Ajouter</button><button class="btn ghost" data-action="load-examples">Charger des exemples</button></div></div>` };
  }

  // 2. L'essentiel du jour en tuiles.
  const t = targets(), d = dayTotals(td), tl = [];
  const bl = budgetLine();
  if (bl) tl.push({ href: '#budget', ic: 'wallet', label: 'Budget', value: bl.over ? 'Dépassé' : `${Math.max(0, Math.round(bl.today - bl.spentToday))} €`, tone: bl.over || bl.spentToday > bl.today ? 'bad' : '', sub: bl.over ? `de ${Math.round(-bl.left)} € jusqu’à la paie` : bl.spentToday ? `restants sur ${Math.round(bl.today)} € aujourd’hui` : 'à dépenser aujourd’hui' });
  if (t || d.meals.length) { const b = t ? t.target + d.sport : 0, left = b - d.kcal; tl.push({ href: '#sante', ic: 'flame', color: 'var(--amber)', label: 'Calories', value: b ? num(Math.abs(left), 0) : num(d.kcal, 0), tone: b && left < 0 ? 'bad' : '', sub: !b ? 'mangées aujourd’hui' : left >= 0 ? `restantes${d.sport ? ', sport compris' : ''}` : 'de trop aujourd’hui' }); }
  if (wirdStarted()) { const p = plan(td, wird()), s = wirdStreak(); tl.push({ href: '#wird', ic: 'moon', label: 'Wird', value: p.revDone ? 'Fait' : `Partie ${p.rev.key}`, tone: p.revDone ? 'good' : '', sub: s.n ? plural(s.n, 'jour') + ' d’affilée' : 'commence ta série' }); }
  if (programs().length) { const g = +(S.get('goal-salle')?.target) || 3, n = weekCount(), sg = !gl && suggestion(); tl.push({ href: '#salle', ic: 'dumbbell', color: 'var(--ok)', label: 'Salle', value: `${n} / ${g}`, tone: n >= g ? 'good' : '', sub: gl ? 'séance en cours' : n >= g ? 'objectif tenu cette semaine' : sg ? `suggérée : ${sg.p.title}` : 'cette semaine' }); }
  const tilesHtml = tl.length ? `<div class="today-tiles">${tiles(tl)}</div>` : '';

  // 3. Ma journée : ce qui a une heure fixe.
  const line = dayLine(td);

  // 4. Les sections, où l'on agit directement.
  const panels = [];
  const todo = todayEntries({ withLate: true });
  const [dn, tn] = todayProgress(todo);
  const pp = planPanel(td);
  if (pp) panels.push(pp);
  const planCta = !dayPlan(td) && hNow < 15 && S.all('task').some(t => !t.done) ? `<a class="line-cta pl-cta" href="#planifier"><span>${icon('target', 18)}<b>Planifier ma journée</b><small>3 priorités, placées dans tes trous libres</small></span>${icon('chev-r', 18)}</a>` : '';
  panels.push(`<section class="panel today-panel"><div class="panel-h"><h3>À faire dans la journée</h3><span class="n">${dn}/${tn}</span><a class="link" href="#taches">Tout voir</a></div>${planCta}
    ${todo.length ? `<ul class="list">${todo.map(e => e.html).join('')}</ul>` : '<p class="empty">Rien de prévu aujourd’hui.</p>'}</section>`);
  const mp = medPanel();
  if (mp) panels.push(mp);
  // À venir : examens, échéances, prélèvements, tâches de la semaine
  const upcoming = [];
  S.all('exam').filter(e => !e.handedIn && e.date >= td && diffDays(td, e.date) <= 21).forEach(e => {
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
  return { zone, tiles: tilesHtml, line, panels, left: tn - dn };
}
function renderToday() {
  const p = todayParts();
  if (isTable()) return renderTable(p);
  return p.zone + (p.welcome || `${p.tiles}${p.line}<div class="grid">${p.panels.join('')}</div>`);
}

route('aujourdhui', { title: () => isTable() ? cap(fmtLong(today())) : "Aujourd'hui", tab: 'aujourdhui', eyebrow: () => isTable() ? '' : fmtLong(today()), render: renderToday,
  add: () => ({ action: 'quick-add', kind: 'task', label: 'Ajouter', preset: { due: today() } }) });
