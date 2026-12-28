// Bilans : jour, semaine et mois en mosaïque de couleurs, puis le formulaire qui existait déjà.
import { isDaily, monthReview } from '../../domain/finance.js';
import { cap, eur, fmtDM, fmtLong, fmtMonth, mondayOf, num, plural } from '../../domain/format.js';
import { addDays, addMonths, diffDays, habitDueOn, medDueOn, medTaken, netAmount, parseD, refunds } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, icon } from '../../ui/dom.js';
import { tabs } from '../../ui/kit.js';
import { module, route } from '../../ui/router.js';
import { budget, eurShort, hasFree } from '../budget/model.js';
import { programs, weekCount } from '../gym/model.js';
import { dayTotals, targets, trendAt } from '../health/model.js';
import { todayEntries, todayProgress } from '../tasks/blocks.js';
import { wirdStarted, wirdStreak } from '../wird/model.js';
import { renderReview, weekStats } from './blocks.js';
import { renderEvening } from './evening.js';

const R = (n, f) => Array.from({ length: Math.max(0, n) }, (_, i) => f(i)).join('');
const q = (c, k, t, n, u, art = '', cls = '') => `<section class="q ${cls}" style="--c:${c};--k:${k}">${art ? `<svg viewBox="0 0 195 190" preserveAspectRatio="none" aria-hidden="true">${art}</svg>` : ''}<h2>${esc(t)}</h2><b class="big-n">${esc(n)}</b><span class="u">${esc(u)}</span></section>`;
const lead = (p, h) => `<section class="q l lead" style="--c:#ffc400;--k:#1c1500"><p>${esc(p)}</p><h1>${esc(h)}</h1></section>`;
const mosaic = xs => { const l = xs.filter(Boolean); if (l.slice(1).filter(x => !x.includes('class="q l')).length % 2) l[l.length - 1] = l[l.length - 1].replace('class="q ', 'class="q l '); return `<div class="m">${l.join('')}</div>`; };
const squares = (n, ok, on, off, w = 20) => `<g>${R(n, i => `<rect x="${16 + (i % 7) * (w + 4)}" y="${104 + Math.floor(i / 7) * (w + 4)}" width="${w}" height="${w}" fill="${ok(i) ? on : off}"/>`)}</g>`;
const GREEN = ['#005c43', '#fff'], RED = ['#c93212', '#fff'], BLUE = ['#1d3fd1', '#fff'], PINK = ['#ff9ec7', '#3a0019'], BLACK = ['#14141a', '#fff'];
const wirdOn = d => !!((S.get('wird')?.log || {})[d] || {}).rev;
const kcalOk = d => { const t = targets(), x = dayTotals(d); return !!t && x.meals.length > 0 && x.kcal - x.sport <= t.target; };
const gymOn = d => S.all('gymsession').some(s => s.status === 'done' && s.date === d) || S.all('workout').some(w => w.date === d);
/** Dépenses du quotidien, jour par jour. */
function spend(days) { const ex = S.all('expense'), R = refunds(ex); return days.map(d => ex.filter(e => e.date === d && isDaily(e)).reduce((a, e) => a + netAmount(e, R), 0)); }

function jour() {
  const td = today(), [dn, tn] = todayProgress(todayEntries({ withLate: true })), left = tn - dn, b = budget(), t = targets(), d = dayTotals(td), goal = t ? t.target + d.sport : 0;
  const over = hasFree() && b.spentToday > b.today, eat = goal && d.kcal > goal, w = wirdStarted(), s = w ? wirdStreak() : null;
  const head = over ? 'Budget du jour dépassé' : eat ? 'Un peu trop mangé' : dn ? 'Journée bien tenue' : 'La journée est encore longue';
  return `${mosaic([lead(cap(fmtLong(td)), left ? `${head}, il reste ${plural(left, 'chose')}.` : 'Tout est fait, bravo.'),
    q(...GREEN, 'Dépensé', eurShort(b.spentToday), hasFree() ? `sur ${eurShort(b.today)} prévus` : 'aujourd’hui', `<rect y="${190 - Math.min(1, b.today ? b.spentToday / b.today : 0) * 100}" width="195" height="100" fill="#00855f"/>`),
    (t || d.meals.length) && q(...RED, 'Mangé', num(d.kcal, 0), goal ? `kcal, objectif ${num(goal, 0)}` : 'kcal', goal ? `<rect y="${190 - Math.min(1, d.kcal / goal) * 100}" width="195" height="100" fill="#e4532f"/>` : ''),
    w && q(...BLUE, 'Wird', wirdOn(td) ? 'Fait' : 'À faire', s.n ? `${plural(s.n, 'jour')} d’affilée` : 'commence ta série', squares(14, i => wirdOn(addDays(td, i - 13)), '#9db4ff', '#3355e0')),
    programs().length && q(...PINK, 'Sport', gymOn(td) ? 'Fait' : 'Repos', `${plural(weekCount(), 'séance')} cette semaine`)])}
    ${renderEvening(false)}`;
}

function semaine() {
  const td = today(), mon = mondayOf(td), st = weekStats(mon), prev = weekStats(addDays(mon, -7)), days = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
  const W = spend(days), sum = W.reduce((a, x) => a + x, 0), n = diffDays(mon, td), before = spend(days.slice(0, n + 1).map(d => addDays(d, -7))).reduce((a, x) => a + x, 0), diff = Math.round(before - sum), mx = Math.max(1, ...W);
  const g = +(S.get('goal-salle')?.target) || 3, wk = weekCount(), ok = days.filter(d => d <= td && kcalOk(d)).length;
  const bits = [before || sum ? (diff > 0 ? 'Moins dépensé' : diff < 0 ? 'Plus dépensé' : 'Autant dépensé') : '', st.wird ? (st.wird.done === st.wird.of ? 'wird parfait' : `wird ${st.wird.done} jour${st.wird.done > 1 ? 's' : ''} sur ${st.wird.of}`) : '', programs().length ? (wk >= g ? 'objectif salle tenu' : `encore ${plural(g - wk, 'séance')} de salle`) : ''].filter(Boolean);
  return `${mosaic([lead(`Du ${fmtDM(mon)} au ${fmtDM(addDays(mon, 6))}`, cap(bits.join(', ') || 'Ta semaine commence') + '.'),
    q(...GREEN, 'Dépensé', eurShort(sum), diff ? `${eurShort(Math.abs(diff))} de ${diff > 0 ? 'moins' : 'plus'} qu’à ce jour la semaine passée` : 'comme la semaine passée', R(7, i => `<rect x="${i * 28}" y="${190 - W[i] / mx * 84}" width="26" height="110" fill="#00855f"/>`)),
    targets() && q(...RED, 'Calories', `${ok} / ${n + 1}`, 'jours dans l’objectif', squares(7, i => kcalOk(days[i]), '#ffd3c9', '#a82a10')),
    st.wird && q(...BLUE, 'Wird', `${st.wird.done} / ${st.wird.of}`, `${plural(wirdStreak().n, 'jour')} à la suite`, squares(7, i => wirdOn(days[i]), '#9db4ff', '#3355e0')),
    programs().length && q(...PINK, 'Salle', `${wk} / ${g}`, wk >= g ? 'objectif tenu' : `${plural(g - wk, 'séance')} à faire`, R(g, i => `<rect x="${16 + i * 27}" y="98" width="22" height="50" fill="${i < wk ? '#e0116b' : '#ffc3dc'}"/>`)),
    q(...BLACK, 'Tâches', String(st.tasksDone), `faite${st.tasksDone > 1 ? 's' : ''}, contre ${prev.tasksDone} la semaine passée`)])}
    ${renderReview(false)}`;
}

/* ---------- mois ---------- */
let back = 0;
const SHADE = ['#dfe5fb', '#b9c7f8', '#7f97ee', '#4a67de', '#1d3fd1'];
/** Part des objectifs tenus un jour donné (0 à 1), null si rien n'était prévu. */
function score(d) {
  const l = [];
  if (wirdStarted() && d >= (Object.keys(S.get('wird')?.log || {}).sort()[0] || '9')) l.push(wirdOn(d));
  if (targets() && dayTotals(d).meals.length) l.push(kcalOk(d));
  const md = S.all('med').filter(m => medDueOn(m, d)); if (md.length) l.push(md.every(m => m.times.every(t => medTaken(m, d, t))));
  const hb = S.all('habit').filter(h => habitDueOn(h, d) && (!h.createdAt || d >= new Date(h.createdAt).toISOString().slice(0, 10))); if (hb.length) l.push(hb.every(h => (h.log || {})[d]));
  return l.length ? l.filter(Boolean).length / l.length : null;
}
function mois() {
  const td = today(), mk = addMonths(td.slice(0, 7) + '-01', -back).slice(0, 7), first = mk + '-01', len = +addDays(addMonths(first, 1), -1).slice(8), days = Array.from({ length: len }, (_, i) => addDays(first, i)).filter(d => d <= td);
  const sc = days.map(score), known = sc.filter(x => x != null).length, good = sc.filter(x => x != null && x >= .75).length, rv = monthReview(S.all('expense'), mk, td);
  const last = days[days.length - 1], w0 = trendAt(addDays(first, -1)), w1 = trendAt(last), kg = w0 != null && w1 != null ? Math.round((w1 - w0) * 10) / 10 : null, wd = days.filter(wirdOn).length, gm = days.filter(gymOn).length, pad = (parseD(first).getUTCDay() + 6) % 7;
  const diff = Math.round(rv.prev.out - rv.out);
  return `<div class="dnav"><button class="iconbtn" data-action="bil-month" data-d="1" aria-label="Mois précédent">${icon('chev-l', 18)}</button><b>${esc(cap(fmtMonth(mk)))}</b><button class="iconbtn" data-action="bil-month" data-d="-1" aria-label="Mois suivant"${back ? '' : ' disabled'}>${icon('chev-r', 18)}</button></div>
    ${mosaic([lead(cap(fmtMonth(mk)), known ? `${plural(good, 'bonne journée', 'bonnes journées')} sur ${known}.` : 'Rien de noté ce mois-là.'),
      `<section class="q l cal-q" style="--c:#eef1ff;--k:#0f1d5c"><h2>Objectifs tenus chaque jour</h2><div class="calm">${R(pad, () => '<i></i>')}${days.map((d, i) => `<i style="background:${sc[i] == null ? 'transparent' : SHADE[Math.round(sc[i] * 4)]};color:${sc[i] != null && sc[i] > .6 ? '#fff' : '#0f1d5c'}">${+d.slice(8)}</i>`).join('')}</div><p class="calm-k">Clair : peu d’objectifs tenus. Foncé : tous.</p></section>`,
      q(...GREEN, 'Dépensé', eurShort(rv.out), diff ? `${eurShort(Math.abs(diff))} de ${diff > 0 ? 'moins' : 'plus'} que le mois d’avant` : 'comme le mois d’avant'),
      kg != null && q(...RED, 'Poids', `${kg > 0 ? '+' : kg < 0 ? '−' : ''}${num(Math.abs(kg), 1)} kg`, `${num(w1, 1)} kg en fin de période`),
      wirdStarted() && q(...BLUE, 'Wird', `${wd} / ${days.length}`, 'jours récités'),
      q(...PINK, 'Sport', String(gm), gm > 1 ? 'jours avec du sport' : 'jour avec du sport')])}
    <section class="panel"><div class="panel-h"><h3>Où est parti l’argent</h3><a class="link" href="#budget/bilan">Rapport complet</a></div>${rv.cats.length ? rv.cats.slice(0, 4).map(c => `<div class="ln"><span>${esc(c.c)}</span><b>${eur(c.v)}</b></div>`).join('') : '<p class="empty">Aucune dépense ce mois-là.</p>'}<div class="ln"><span>Rentré</span><b>${eur(rv.in)}</b></div></section>`;
}
const TABS = [['bilans', 'Jour'], ['bilans/semaine', 'Semaine'], ['bilans/mois', 'Mois']];
register({ 'bil-month': el => { back = Math.max(0, back + +el.dataset.d); },
});
route('bilans', { title: 'Bilans', tab: 'aujourdhui', render: a => tabs(TABS, a ? 'bilans/' + a : 'bilans') + (a === 'semaine' ? semaine() : a === 'mois' ? mois() : jour()) });
module('bilans', { group: 'Organisation', ic: 'chart', title: 'Bilans', order: 65, sub: () => 'Ton jour, ta semaine, ton mois' });
