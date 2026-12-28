// Budget : opérations et tri des dépenses.
import { isDaily, monthReview, saidTwins, toSort } from '../../domain/finance.js';
import { eur, fmtDM, fmtMonth, fmtShort, monthKey, plural } from '../../domain/format.js';
import { addMonths, netAmount, refunds } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, icon, toast } from '../../ui/dom.js';
import { KINDS } from '../../ui/kinds.js';
import { exChip, gauge, section } from '../../ui/kit.js';
import { budgetTabs, catBadge, catCol } from './blocks.js';
import { EXP_IN, EXP_OUT, eurShort, shopKey } from './model.js';

/* ================= Opérations ================= */
let month = null;
function opAmount(e, R) {
  const r = R.get(e.id);
  if (e.internal) return `<span class="k-right t-muted"><b class="mono">↔ ${eur(e.amount)}</b></span>`;
  if (r?.of) return `<span class="k-right t-muted"><b class="mono">${eur(e.amount)}</b><small>remboursement</small></span>`;
  if (r) { const n = netAmount(e, R); return `<span class="k-right"><b class="mono">${n < 0.01 ? `<s>${eur(e.amount)}</s>` : `−${eur(n)}`}</b><small>${n < 0.01 ? 'remboursée' : `sur ${eur(e.amount)}`}</small></span>`; }
  return `<span class="k-right${e.type === 'in' ? ' t-good' : ''}"><b class="mono">${e.type === 'in' ? '+' : '−'}${eur(e.amount)}</b></span>`;
}
export function renderOps() {
  const td = today(); month = month || monthKey(td);
  const rv = monthReview(S.all('expense'), month), st = S.settings(), caps = st.catBudgets || {};
  const ex = S.all('expense').filter(e => monthKey(e.date || '') === month).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0));
  const R = refunds(S.all('expense'));
  let html = budgetTabs('budget/operations') + `<div data-swipe="month"><div class="weeknav"><button class="iconbtn sm" data-action="month" data-d="-1" aria-label="Mois précédent">${icon('chev-l', 18)}</button><span class="cap">${esc(fmtMonth(month))}</span><button class="iconbtn sm" data-action="month" data-d="1" aria-label="Mois suivant">${icon('chev-r', 18)}</button></div>
    <div class="stat-row"><div class="stat"><b class="mono">${eurShort(rv.out)}</b><span>dépensé</span></div><div class="stat"><b class="mono">${eurShort(rv.in)}</b><span>rentré</span></div><div class="stat"><b class="mono ${rv.net < 0 ? 'low' : 'good'}">${rv.net < 0 ? '−' : '+'}${eurShort(Math.abs(rv.net))}</b><span>mis de côté</span></div></div>`;
  const ns = toSort(S.all('expense'), td).length;
  if (ns) html += `<a class="k-cta slim" href="#budget/trier">${icon('sort', 18)}<span><b>${plural(ns, 'opération')} à trier</b></span>${icon('chev-r', 18)}</a>`;
  if (rv.cats.length) {
    const max = rv.cats[0].v;
    html += section('Par catégorie', `<div class="k-cats">${rv.cats.map(({ c, v }) => { const cap = +caps[c] || 0, p = cap ? v / cap : v / max;
      return `<div class="k-cat">${catBadge(c, 16)}<span>${esc(c)}</span>${gauge(p, { tone: cap ? (p >= 1 ? 'bad' : p >= 0.8 ? 'warn' : 'good') : '' }).replace('class="k-gauge"', `class="k-gauge" style="--c:${catCol(c)}"`)}<b class="mono">${eurShort(v)}${cap ? `<small> / ${eurShort(cap)}</small>` : ''}</b></div>`; }).join('')}</div>`,
      { right: '<button class="link" data-action="set-caps">Plafonds</button>' });
  }
  html += `<div class="toolbar"><button class="btn sm" data-action="new" data-kind="expense" data-preset="${esc(JSON.stringify({ date: month === monthKey(td) ? td : month + '-01' }))}">${icon('plus', 14)}Ajouter une opération</button></div>`;
  if (!ex.length) return html + '<p class="empty">Rien ce mois-ci.</p></div>';
  const days = {}; ex.forEach(e => (days[e.date] ||= []).push(e));
  html += Object.entries(days).map(([d, es]) => `<section class="panel k-day"><div class="panel-h"><h3>${esc(fmtShort(d))}</h3><span class="n">${eurShort(es.filter(isDaily).reduce((a, e) => a + netAmount(e, R), 0)) }</span></div><ul class="list k-list">${es.map(e => `<li><button class="row k-row" data-action="edit" data-id="${esc(e.id)}">${e.internal ? `<span class="k-ic">${icon('swap', 18)}</span>` : catBadge(e.category || 'Autre')}<span class="row-main"><span class="row-title">${esc(e.title)}</span><span class="row-meta">${esc(e.internal ? 'Entre tes comptes' : e.category || 'Autre')}${e.apart ? ' · à part' : ''}${e.bank ? ` · ${esc(e.bank.replace(/ Ile De France/i, ''))}` : ''}${typeof e.said === 'string' && e.said !== e.title ? ` · « ${esc(e.said)} »` : ''}${e.cash ? ' · espèces' : ''}${e.pending ? ' · <span class="pill">en attente</span>' : ''}${exChip(e)}</span></span>${opAmount(e, R)}</button></li>`).join('')}</ul></section>`).join('');
  html += `<details class="explain"><summary>Comment lire ces chiffres ?</summary><ul>
    <li><b>Dépensé</b> : tout l’argent sorti ce mois-ci, prélèvements compris. <b>Rentré</b> : salaire, virements reçus, remboursements.</li>
    <li><b>Virements entre tes comptes</b> (↔) : l’argent change de poche, il n’est compté nulle part.</li>
    <li><b>Remboursements</b> : quand on te renvoie le montant d’une dépense dans les 45 jours, les deux s’annulent. Touche la rentrée pour corriger.</li>
    <li><b>À part</b> : dépense payée avec ton épargne (voyage, permis) : elle n’entame pas ton budget du quotidien.</li></ul></details></div>`;
  return html;
}

/* ================= Trier ================= */
let sortSkip = new Set(), sortAll = true;
export function renderSort() {
  const td = today(), q = toSort(S.all('expense'), td).filter(e => !sortSkip.has(e.id));
  let html = budgetTabs('budget/operations');
  if (!q.length) return html + section('Tout est trié', `<p class="hint">Plus aucune opération en « Autre » ces 60 derniers jours.${sortSkip.size ? ` ${plural(sortSkip.size, 'opération passée', 'opérations passées')} pour cette fois.` : ''}</p><div class="acts"><a class="btn" href="#budget">Retour au budget</a>${sortSkip.size ? '<button class="btn ghost" data-action="sort-reset">Revoir les opérations passées</button>' : ''}</div>`);
  const e = q[0], key = shopKey(e.party || e.title), seen = key ? S.all('expense').filter(x => x.id !== e.id && shopKey(x.party || x.title) === key) : [];
  const cats = e.type === 'in' ? EXP_IN : EXP_OUT;
  html += `<section class="k-sort"><span class="k-eyebrow">${esc(fmtShort(e.date))}${e.bank ? ' · ' + esc(e.bank.replace(/ Ile De France/i, '')) : ''} · ${q.length} restante${q.length > 1 ? 's' : ''}</span>
    <b class="k-sort-t">${esc(e.title)}</b><span class="k-num ${e.type === 'in' ? 'good' : ''}">${e.type === 'in' ? '+' : '−'}${eur(e.amount)}</span>
    <span class="k-sub">${seen.length ? `Déjà vu ${plural(seen.length, 'fois', 'fois')} (dernière : ${eur(seen.sort((a, b) => b.date.localeCompare(a.date))[0].amount)} le ${esc(fmtDM(seen[0].date))})` : 'Première fois'}</span></section>
    <div class="k-catgrid">${cats.map(c => `<button data-action="sort-cat" data-id="${esc(e.id)}" data-c="${esc(c)}">${catBadge(c, 20)}<span>${esc(c === 'Autre' ? 'Laisser en Autre' : c)}</span></button>`).join('')}
      <button data-action="sort-internal" data-id="${esc(e.id)}"><span class="k-ic">${icon('swap', 20)}</span><span>Entre mes comptes</span></button></div>
    ${key ? `<label class="toggle-row"><span>Toujours ranger « ${esc(key)} » pareil<br><small class="muted">${seen.length ? `ses ${plural(seen.length, 'autre opération')} et les prochaines` : 'les prochaines opérations de ce commerçant'}</small></span><button class="switch" role="switch" aria-checked="${sortAll}" data-action="sort-all"></button></label>` : ''}
    <div class="toolbar"><button class="btn ghost" data-action="sort-skip" data-id="${esc(e.id)}">Passer</button><button class="btn ghost" data-action="edit" data-id="${esc(e.id)}">Ouvrir le détail</button></div>`;
  return html;
}

register({
  'month': el => { month = addMonths((month || monthKey(today())) + '-01', +el.dataset.d).slice(0, 7); },
  'sort-all': () => { sortAll = !sortAll; },
  'sort-skip': el => { sortSkip.add(el.dataset.id); },
  'sort-reset': () => { sortSkip = new Set(); },
  'sort-cat': async el => {
    const e = S.get(el.dataset.id); if (!e) return;
    const c = el.dataset.c, saved = await S.save({ ...e, category: c, catOk: c === 'Autre' ? true : undefined, catAll: c !== 'Autre' && sortAll ? true : undefined });
    if (c !== 'Autre' && sortAll) await KINDS.expense.afterSave(saved || { ...e, category: c, catAll: true }, e);
    navigator.vibrate?.(8);
  },
  'sort-internal': async el => { const e = S.get(el.dataset.id); if (e) { await S.save({ ...e, internal: true, internalManual: true }); toast('Rangée en virement entre tes comptes'); } },
});

// Dépense dictée puis reçue aussi de la banque : on garde la ligne de la banque, avec ta catégorie et tes mots.
S.subscribe(() => {
  if (S.status.state !== 'synced') return;
  const pairs = saidTwins(S.all('expense'));
  if (pairs.length) S.saveMany(pairs.flatMap(([s, b]) => [{ ...s, deleted: true }, { ...b, said: s.title, ...((b.category || 'Autre') === 'Autre' && s.category !== 'Autre' ? { category: s.category } : {}) }]));
});
