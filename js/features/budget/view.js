// Budget : ce que tu peux dépenser par jour jusqu'à la fin du mois, un frein avant d'acheter, le tri en un geste, le bilan du mois.
// Les calculs sont dans finance.js ; ici, uniquement l'affichage et les actions.
import { suggestFree, toSort, unsortedMonthly, wishState } from '../../domain/finance.js';
import { DAYS_1, eur, fmtShort, plural } from '../../domain/format.js';
import { addDays, diffDays, parseD } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { esc, icon } from '../../ui/dom.js';
import { gauge, hero, list, minibars, note, row, section } from '../../ui/kit.js';
import { module, route } from '../../ui/router.js';
import { bankPanel } from './bank.js';
import { budgetLine, budgetTabs, dateChip, pct } from './blocks.js';
import { budget, eurShort, hasFree, syncSubsFromBank } from './model.js';
import { renderOps, renderSort } from './operations.js';
import { forecastPanel, payPanel } from './plan.js';
import { renderReview } from './review.js';
import { renderWishes } from './wishes.js';

/* ================= Aperçu ================= */
function renderHome() {
  setTimeout(syncSubsFromBank, 0);
  const b = budget(), td = today();
  let html = budgetTabs('budget');

  if (!hasFree()) {
    const sug = suggestFree(S.all('expense'), td);
    html += `<section class="k-hero"><span class="k-eyebrow">Ton budget du quotidien</span>
      <p class="k-lead">Combien veux-tu t’autoriser par mois pour la vie de tous les jours (courses, restos, sorties, transport, shopping) ? Les prélèvements sont comptés à part.</p>
      <p class="k-sub">Ces 3 derniers mois, courses, restos, transport, loisirs et shopping faisaient environ ${eurShort(sug / 1.25)} par mois : avec un peu de marge, <b>${eurShort(sug)}</b>.${(() => { const u = unsortedMonthly(S.all('expense'), td); return u > 50 ? ` S’y ajoutent ≈ ${eurShort(u)} par mois encore en « Autre » (virements, retraits) : <a href="#budget/trier">trie-les</a> pour savoir ce qui compte vraiment.` : ''; })()}</p>
      <div class="acts"><button class="btn" data-action="budget-free" data-v="${sug}">Partir sur ${eurShort(sug)}</button><button class="btn ghost" data-action="budget-setup">Choisir un autre montant</button></div></section>`;
  } else {
    const over = b.left < 0, avg = b.free / b.daysTotal;
    const tone = over ? 'bad' : b.today < avg * 0.6 ? 'warn' : 'good';
    const proj = b.time > 0.05 ? b.spent / Math.max(b.time, 0.05) - b.free : 0;
    html += hero({
      eyebrow: `Jusqu’au ${fmtShort(addDays(b.end, -1))}`, value: over ? '0 €' : eurShort(b.today), unit: over ? '' : 'par jour', tone,
      sub: over ? `Budget du quotidien dépassé de <b>${eurShort(-b.left)}</b>. Chaque euro en plus se prend sur ton épargne.`
        : `Aujourd’hui : <b>${eurShort(b.spentToday)}</b> dépensés${b.spentToday > b.today ? ` <span class="late">(${eurShort(b.spentToday - b.today)} de trop)</span>` : ''}. Il reste <b>${eurShort(b.left)}</b> sur ${eurShort(b.free)}, ${plural(b.daysLeft, 'jour')}.`,
      extra: `${gauge(b.pace, { mark: b.time, tone: b.pace > b.time + 0.08 ? 'warn' : '' })}
        <p class="k-cap">${pct(Math.min(1, b.pace))} du budget dépensé · ${pct(b.time)} du mois écoulé</p>
        ${!over && proj > 10 ? note('alert', `À ce rythme, il manquera environ <b>${eurShort(proj)}</b> avant la fin du mois. Vise ${eurShort(b.tomorrow)} par jour à partir de demain.`, 'warn') : ''}`,
    });
  }

  // Cette semaine + série sans dépense
  if (hasFree()) {
    const avg = b.free / b.daysTotal;
    html += section('Cette semaine', `${minibars(b.week.map(x => ({ label: DAYS_1[parseD(x.d).getUTCDay()], v: x.v, today: x.d === td })), avg)}
      <p class="k-cap">Trait : ${eurShort(avg)} par jour en moyenne pour tenir le mois.</p>
      ${b.streak.cur ? note('flame', `<b>${plural(b.streak.cur, 'jour')} sans dépense</b> d’affilée${b.streak.best > b.streak.cur ? ` · record ${b.streak.best}` : ' · c’est ton record'}${b.streak.today ? '. Rien aujourd’hui pour l’instant, continue.' : '.'}`, 'good') : b.streak.today ? note('flame', 'Aucune dépense aujourd’hui pour l’instant. Tiens jusqu’à ce soir pour lancer une série.') : ''}`);
  }

  html += payPanel(b, td);

  // Avant ta paie : prélèvements réservés et salaire attendu
  const rows = b.upcoming.map(x => `<li><a class="row k-row" href="#abonnements">${dateChip(x.date)}<span class="row-main"><span class="row-title">${esc(x.sub.title)}</span><span class="row-meta">${diffDays(td, x.date) === 0 ? 'aujourd’hui' : diffDays(td, x.date) === 1 ? 'demain' : `dans ${diffDays(td, x.date)} j`}</span></span><span class="k-right"><b class="mono">−${eur(x.amount)}</b></span></a></li>`);
  if (b.salary) rows.push(`<li class="row k-row">${dateChip(b.next)}<span class="row-main"><span class="row-title">Salaire</span><span class="row-meta">attendu vers le ${+b.next.slice(8)}</span></span><span class="k-right t-good"><b class="mono">≈ +${eurShort(b.salary.amount)}</b></span></li>`);
  html += section('Avant ta paie', `<ul class="list k-list">${rows.join('') || '<p class="empty">Aucun prélèvement prévu d’ici là.</p>'}</ul>
    ${b.balance != null ? `<div class="k-split"><div><span>Sur tes comptes</span><b class="mono">${eurShort(b.balance)}</b></div><div><span>Après les prélèvements</span><b class="mono ${b.afterDebits < 0 ? 'low' : ''}">${eurShort(b.afterDebits)}</b></div></div>` : ''}`,
    { n: b.reserved ? `${eurShort(b.reserved)} réservés` : '' });

  html += forecastPanel(td);

  // À faire
  const ns = toSort(S.all('expense'), td).length, ready = S.all('wish').filter(w => wishState(w, Date.now()) === 'ready').length;
  const todo = [];
  if (ns) todo.push(row({ ic: 'sort', title: `${plural(ns, 'opération')} à trier`, meta: 'Un geste par opération, l’appli retient le commerçant', href: '#budget/trier' }));
  if (ready) todo.push(row({ ic: 'clock', title: `${plural(ready, 'envie')} à décider`, meta: 'Les 48 h de réflexion sont passées', href: '#budget/envies' }));
  if (todo.length) html += `<section class="panel">${list(todo)}</section>`;

  html += `<button class="k-cta" data-action="budget-buy">${icon('cart', 20)}<span><b>J’ai envie d’acheter…</b><small>Vois ce que ça coûte vraiment avant de payer</small></span>${icon('chev-r', 18)}</button>`;
  html += bankPanel();
  if (hasFree()) html += `<div class="toolbar"><button class="btn sm ghost" data-action="budget-setup">${icon('settings', 14)}Régler le budget</button><button class="btn sm ghost" data-action="set-caps">Plafonds par catégorie</button></div>`;
  return html;
}

/* ================= Routes ================= */
const VIEWS = { '': renderHome, operations: renderOps, trier: renderSort, envies: renderWishes, bilan: renderReview };
route('budget', { title: 'Budget', render: arg => (VIEWS[arg] || renderHome)(),
  add: arg => arg === 'envies' ? { kind: 'savegoal', label: 'Nouvel objectif' } : { kind: 'expense', label: 'Nouvelle opération' } });
module('budget', { group: 'Argent', ic: 'wallet', title: 'Budget', order: 50,
  value: () => { if (!hasFree()) return ''; const b = budget(); return b.left < 0 ? 'Dépassé' : eurShort(Math.max(0, b.today - (budgetLine()?.spentToday || 0))); },
  sub: () => { if (!hasFree()) return 'Fixe ton budget du quotidien'; const b = budget(); return b.left < 0 ? `dépassé de ${eurShort(-b.left)}` : `à dépenser aujourd’hui · paie le ${+b.next.slice(8)}`; } });
module('abonnements', { group: 'Argent', ic: 'repeat', title: 'Prélèvements', order: 55, value: () => { const u = budget().upcoming?.[0]; return u ? eurShort(u.amount ?? u.sub?.amount ?? 0) : ''; }, sub: () => { const n = S.all('subscription').filter(s => s.active !== false); return n.length ? `${plural(n.length, 'abonnement')} · prochain ${fmtShort(n.map(s => s.anchor && budget().upcoming.find(u => u.sub.id === s.id)?.date).filter(Boolean).sort()[0] || today())}` : 'Ce que tu paies chaque mois'; } });
