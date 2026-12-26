// Budget : ce que tu peux dépenser par jour jusqu'à ta paie, un frein avant d'acheter, le tri en un geste, le bilan du mois.
// Les calculs sont dans finance.js ; ici, uniquement l'affichage et les actions.
import * as S from '../store.js';
import { esc, icon, today, fmtShort, fmtDM, fmtDMY, fmtMonth, monthKey, eur, plural, toast, DAYS_1 } from '../util.js';
import { addDays, addMonths, diffDays, refunds, netAmount, parseD } from '../schedule.js';
import { EXP_OUT, EXP_IN, KINDS, shopKey } from '../kinds.js';
import { openForm, openSheet, closeSheet } from '../ui.js';
import { register } from '../actions.js';
import { route, module } from '../router.js';
import { suggestFree, unsortedMonthly, purchaseFacts, hourlyFrom, toSort, monthReview, wishState, savedByDropping, WAIT_H, isDaily, forecast, monthsTrend, envelopes, payPlanId, perMonth, FIXED_CATS } from '../finance.js';
import { bankBalance } from './bank.js';
import { exChip } from './common.js';
import { hero, section, list, row, gauge, note, minibars } from './kit.js';
import { money, budget, hasFree, budgetTabs, catBadge, catCol, eurShort, syncSubsFromBank } from './money.js';
import { bankPanel } from './bank.js';

const dateChip = d => `<span class="k-date"><small>${esc(fmtShort(d).split(' ')[0].replace('.', ''))}</small><b>${+d.slice(8)}</b></span>`;
const pct = x => `${Math.round(x * 100)} %`;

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
      eyebrow: `Jusqu’à ta paie du ${fmtShort(b.next)}`, value: over ? '0 €' : eurShort(b.today), unit: over ? '' : 'par jour', tone,
      sub: over ? `Budget du quotidien dépassé de <b>${eurShort(-b.left)}</b>. Chaque euro en plus se prend sur ton épargne.`
        : `Aujourd’hui : <b>${eurShort(b.spentToday)}</b> dépensés${b.spentToday > b.today ? ` <span class="late">(${eurShort(b.spentToday - b.today)} de trop)</span>` : ''}. Il reste <b>${eurShort(b.left)}</b> sur ${eurShort(b.free)}, ${plural(b.daysLeft, 'jour')}.`,
      extra: `${gauge(b.pace, { mark: b.time, tone: b.pace > b.time + 0.08 ? 'warn' : '' })}
        <p class="k-cap">${pct(Math.min(1, b.pace))} du budget dépensé · ${pct(b.time)} du mois écoulé</p>
        ${!over && proj > 10 ? note('alert', `À ce rythme, il manquera environ <b>${eurShort(proj)}</b> avant la paie. Vise ${eurShort(b.tomorrow)} par jour à partir de demain.`, 'warn') : ''}`,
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
  const ns = toSort(S.all('expense'), td).length, ready = S.all('wish').filter(w => wishState(w) === 'ready').length;
  const todo = [];
  if (ns) todo.push(row({ ic: 'sort', title: `${plural(ns, 'opération')} à trier`, meta: 'Un geste par opération, l’appli retient le commerçant', href: '#budget/trier' }));
  if (ready) todo.push(row({ ic: 'clock', title: `${plural(ready, 'envie')} à décider`, meta: 'Les 48 h de réflexion sont passées', href: '#budget/envies' }));
  if (todo.length) html += `<section class="panel">${list(todo)}</section>`;

  html += `<button class="k-cta" data-action="budget-buy">${icon('cart', 20)}<span><b>J’ai envie d’acheter…</b><small>Vois ce que ça coûte vraiment avant de payer</small></span>${icon('chev-r', 18)}</button>`;
  html += bankPanel();
  if (hasFree()) html += `<div class="toolbar"><button class="btn sm ghost" data-action="budget-setup">${icon('settings', 14)}Régler le budget</button><button class="btn sm ghost" data-action="set-caps">Plafonds par catégorie</button></div>`;
  return html;
}

/* ================= Enveloppes : un rôle pour chaque euro dès la paie ================= */
const fixedMonthly = () => S.all('subscription').filter(x => x.active !== false).reduce((a, x) => a + perMonth(x), 0);
const openGoals = () => S.all('savegoal').filter(g => sgSaved(g) < +g.target);
const envState = b => envelopes({ expenses: S.all('expense'), settings: S.settings(), plans: S.all('payplan'), td: today(), cycleStart: b.start });
function payPanel(b, td) {
  if (!hasFree()) return '';
  const cur = S.get(payPlanId(b.start)), since = diffDays(b.start, td);
  if (!cur) return `<button class="k-cta" data-action="pay-plan">${icon('wallet', 20)}<span><b>${since <= 10 ? 'Ta paie est arrivée : donne un rôle à chaque euro' : 'Répartir ma paie'}</b><small>Prélèvements, quotidien, enveloppes, épargne : jusqu’à 0 € à répartir</small></span>${icon('chev-r', 18)}</button>`;
  const L = cur.lines || {}, envs = envState(b), goals = S.all('savegoal').filter(g => L['sg:' + g.id] > 0);
  const rest = (+cur.income || 0) - (+cur.fixed || 0) - Object.values(L).reduce((a, x) => a + (+x || 0), 0);
  const rows = [
    row({ ic: 'repeat', title: 'Prélèvements', meta: 'abonnements et logement, réservés', right: eurShort(cur.fixed) }),
    row({ ic: 'cart', title: 'Quotidien', meta: b.left < 0 ? `dépassé de ${eurShort(-b.left)}` : `reste ${eurShort(b.left)}`, right: eurShort(L.free), tone: b.left < 0 ? 'bad' : '' }),
    ...envs.map(v => `<li class="row k-row env-row"><span class="k-ic">${icon('gift', 18)}</span><button class="row-main" data-action="env-edit" data-id="${esc(v.id)}"><span class="row-title">${esc(v.name)}</span><span class="row-meta">${v.left < 0 ? `<span class="late">dépassée de ${eurShort(-v.left)}</span>` : `disponible ${eurShort(v.left)}`} · ${eurShort(v.spentCycle)} dépensés ce mois${v.got > v.thisCycle ? ' · le reste se reporte' : ''}</span>${gauge(v.got > 0 ? Math.min(1, v.spent / v.got) : 0, { tone: v.left < 0 ? 'bad' : v.spent > v.got * 0.8 ? 'warn' : '' })}</button><span class="k-right"><b class="mono">${eurShort(v.thisCycle)}</b></span></li>`),
    ...goals.map(g => row({ ic: 'piggy', title: g.title, meta: 'épargne, versée', right: eurShort(L['sg:' + g.id]), tone: 'good' })),
    ...(L.buffer > 0 ? [row({ ic: 'target', title: 'Coussin pour les imprévus', meta: 'reste sur le compte', right: eurShort(L.buffer) })] : []),
  ];
  return section('Ma paie', `<ul class="list k-list">${rows.join('')}</ul>
    ${Math.abs(rest) >= 1 ? note('alert', rest > 0 ? `<b>${eurShort(rest)}</b> sans rôle pour l’instant.` : `Tu as réparti <b>${eurShort(-rest)}</b> de plus que ta paie.`, 'warn') : note('check', 'Chaque euro de ta paie a un rôle.', 'good')}`,
    { n: eurShort(cur.income), right: '<button class="link" data-action="pay-plan">Modifier</button>' });
}
function paySheet() {
  const b = budget(), st = S.settings(), plan = st.budgetPlan || {}, cur = S.get(payPlanId(b.start)), L = cur?.lines || {};
  const envs = st.envelopes || [], goals = openGoals(), fixed = Math.round(fixedMonthly());
  const income = Math.round(cur?.income || plan.income || b.salary?.amount || b.income || 0);
  const line = (k, label, v, sub = '') => `<label class="pay-line"><span><b>${esc(label)}</b>${sub ? `<small>${sub}</small>` : ''}</span><input type="number" inputmode="decimal" min="0" step="1" data-k="${esc(k)}" value="${Math.round(+v || 0)}"><i>€</i></label>`;
  openSheet(`<form class="form pay-form" novalidate><h2>Répartir ma paie</h2>
    <p class="muted">Donne un rôle à chaque euro, jusqu’à ce qu’il reste 0 € à répartir. Une enveloppe qui n’est pas vidée se reporte le mois suivant.</p>
    ${line('income', 'Paie reçue', income, b.salary ? `salaire détecté ≈ ${eurShort(b.salary.amount)}` : '')}
    <div class="pay-fixed"><span><b>Prélèvements</b><small>abonnements et logement, réservés d’office</small></span><b class="mono">${eurShort(fixed)}</b></div>
    ${line('free', 'Quotidien', L.free ?? plan.free, 'courses, restos, transport, sorties')}
    ${envs.map(v => line(v.id, v.name, L[v.id] ?? v.monthly, esc((v.cats || []).join(', ')))).join('')}
    <button type="button" class="link" data-ui-env>${icon('plus', 14)}Nouvelle enveloppe</button>
    ${goals.map(g => line('sg:' + g.id, g.title, L['sg:' + g.id] ?? Math.round(sgMonthly(g)), `épargne · ${eurShort(sgSaved(g))} sur ${eurShort(g.target)}`)).join('')}
    ${line('buffer', 'Coussin pour les imprévus', L.buffer ?? 0, 'reste sur le compte, sans rôle précis')}
    <div class="pay-rest" aria-live="polite"></div>
    <div class="sheet-foot"><span class="spacer"></span><button type="button" class="btn ghost" data-ui-cancel>Annuler</button><button class="btn" type="submit">Enregistrer</button></div></form>`);
  const form = document.querySelector('#modal .pay-form'), val = k => +(form.querySelector(`[data-k="${CSS.escape(k)}"]`)?.value || 0);
  const upd = () => {
    const tot = [...form.querySelectorAll('input[data-k]')].filter(i => i.dataset.k !== 'income').reduce((a, i) => a + (+i.value || 0), 0) + fixed, r = val('income') - tot;
    form.querySelector('.pay-rest').innerHTML = Math.abs(r) < 1 ? `<span class="good">${icon('check', 16)} Chaque euro a un rôle</span>` : r > 0 ? `Reste à répartir : <b class="mono">${eurShort(r)}</b>` : `<span class="late">Tu répartis <b class="mono">${eurShort(-r)}</b> de trop</span>`;
  };
  upd(); form.addEventListener('input', upd);
  form.querySelector('[data-ui-cancel]').onclick = () => closeSheet();
  form.querySelector('[data-ui-env]').onclick = () => { closeSheet(); envSheet(null, true); };
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const lines = {}; form.querySelectorAll('input[data-k]').forEach(i => { if (i.dataset.k !== 'income') lines[i.dataset.k] = Math.max(0, Math.round(+i.value || 0)); });
    const inc = Math.round(val('income')), stNow = S.settings();
    await S.save({ id: payPlanId(b.start), kind: 'payplan', start: b.start, income: inc, fixed, lines, at: Date.now() });
    await S.updateSettings({ budgetPlan: { ...(stNow.budgetPlan || {}), free: lines.free || (stNow.budgetPlan || {}).free }, envelopes: (stNow.envelopes || []).map(v => ({ ...v, monthly: lines[v.id] ?? v.monthly })) });
    for (const g of S.all('savegoal')) {
      const a = lines['sg:' + g.id] || 0, log = (g.log || []).filter(x => x.pay !== b.start);
      if (a || log.length !== (g.log || []).length) await S.save({ ...g, log: a ? [...log, { d: today(), a, pay: b.start }] : log });
    }
    closeSheet();
    const r = inc - fixed - Object.values(lines).reduce((x, y) => x + y, 0);
    toast(Math.abs(r) < 1 ? 'Chaque euro a un rôle' : r > 0 ? `Enregistré · ${eurShort(r)} encore sans rôle` : 'Enregistré · tu as réparti plus que ta paie');
  });
}
function envSheet(id, back = false) {
  const st = S.settings(), envs = st.envelopes || [], v = envs.find(x => x.id === id) || null;
  const taken = new Set(envs.filter(x => x !== v).flatMap(x => x.cats || []));
  const cats = EXP_OUT.filter(c => !FIXED_CATS.includes(c) && c !== 'Autre');
  openForm({ title: v ? v.name : 'Nouvelle enveloppe', submitLabel: v ? 'Enregistrer' : 'Créer',
    intro: '<p class="muted">Une enveloppe a son propre argent, mis de côté à chaque paie. Les dépenses de ses catégories sortent du budget du quotidien et se prennent dedans. Ce qui n’est pas dépensé se reporte.</p>',
    values: { name: v?.name || '', monthly: v?.monthly || '', ...Object.fromEntries(cats.map(c => ['c_' + c, (v?.cats || []).includes(c)])) },
    fields: [
      { k: 'name', label: 'Nom', required: true, full: true, placeholder: 'Ex. Cadeaux, Vêtements, Sorties' },
      { k: 'monthly', label: 'Montant habituel par paie (€)', type: 'number', step: '5', min: 0, optional: true, full: true },
      ...cats.map(c => ({ k: 'c_' + c, label: c + (taken.has(c) ? ' (dans une autre enveloppe)' : ''), type: 'checkbox' })),
    ],
    onDelete: v ? async () => { await S.updateSettings({ envelopes: envs.filter(x => x.id !== v.id) }); toast('Enveloppe supprimée : ses catégories reviennent dans le quotidien'); } : null,
    onSubmit: async x => {
      const picked = cats.filter(c => x['c_' + c]);
      if (!picked.length) return 'Choisis au moins une catégorie de dépenses.';
      const nv = { id: v?.id || 'env-' + S.newId().slice(0, 8), name: x.name.trim(), monthly: +x.monthly || 0, cats: picked };
      const list = envs.filter(y => y.id !== nv.id).map(y => ({ ...y, cats: (y.cats || []).filter(c => !picked.includes(c)) }));
      await S.updateSettings({ envelopes: [...list, nv] });
      toast(v ? 'Enveloppe enregistrée' : `Enveloppe « ${nv.name} » créée`);
      if (back) setTimeout(paySheet, 250);
    } });
}

/* ================= Solde prévu sur 30 jours ================= */
const ALERT = 300;
function forecastPanel(td) {
  const f = forecast({ ...money(), balance: bankBalance() });
  if (!f) return '';
  const W = 340, H = 130, vs = f.pts.map(p => p.v), lo = Math.min(0, ...vs, ALERT), hi = Math.max(...vs) * 1.05 || 1;
  const x = i => 4 + i * (W - 8) / (f.pts.length - 1), y = v => 6 + (hi - v) / (hi - lo) * (H - 12);
  const line = f.pts.map((p, i) => `${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const iMin = f.pts.indexOf(f.min), danger = f.min.v < ALERT;
  const svg = `<svg class="fc-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Solde prévu : ${eurShort(f.end.v)} le ${esc(fmtShort(f.end.d))}, au plus bas ${eurShort(f.min.v)} le ${esc(fmtShort(f.min.d))}">
    <line class="fc-alert" x1="0" x2="${W}" y1="${y(ALERT).toFixed(1)}" y2="${y(ALERT).toFixed(1)}"/>${lo < 0 ? `<line class="fc-zero" x1="0" x2="${W}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}"/>` : ''}
    <polyline class="fc-line" points="${line}"/><circle class="fc-dot" cx="${x(0)}" cy="${y(f.pts[0].v).toFixed(1)}" r="4.5"/>
    ${iMin > 0 && iMin < f.pts.length - 1 ? `<circle class="fc-dot${danger ? ' bad' : ''}" cx="${x(iMin).toFixed(1)}" cy="${y(f.min.v).toFixed(1)}" r="4"/>` : ''}<circle class="fc-dot" cx="${x(f.pts.length - 1).toFixed(1)}" cy="${y(f.end.v).toFixed(1)}" r="4"/></svg>`;
  const ev = [...f.debits.map(d => ({ d: d.date, t: d.sub.title, m: 'prélèvement', a: -d.amount })), ...f.pays.map(p => ({ d: p.date, t: 'Paie', m: 'salaire attendu', a: p.amount }))].sort((a, b) => a.d.localeCompare(b.d));
  const rows = ev.slice(0, 8).map(e => `<li class="row k-row">${dateChip(e.d)}<span class="row-main"><span class="row-title">${esc(e.t)}</span><span class="row-meta">${e.m}</span></span><span class="k-right${e.a > 0 ? ' t-good' : ''}"><b class="mono">${e.a > 0 ? '+' : '−'}${eurShort(Math.abs(e.a))}</b></span></li>`).join('');
  return section('Les 30 prochains jours', `<div class="fc-top"><div class="k-big"><b class="k-num">${eurShort(f.end.v)}</b><span class="k-unit">le ${esc(fmtShort(f.end.d))}</span></div><span class="fc-chip${danger ? ' bad' : ''}">${danger ? `sous ${eurShort(ALERT)} le ${esc(fmtShort(f.min.d))}` : `jamais sous ${eurShort(Math.floor(f.min.v / 50) * 50)}`}</span></div>
    ${svg}<div class="fc-ax"><span>auj. ${eurShort(f.pts[0].v)}</span><span>${esc(fmtShort(f.end.d))}</span></div>
    <p class="k-cap"><i class="fc-lg"></i>seuil d’alerte ${eurShort(ALERT)} · entre deux, ${eurShort(f.perDay)} de dépense du quotidien par jour.</p>
    ${danger ? note('alert', `Au plus bas, <b>${eurShort(f.min.v)}</b> le ${esc(fmtShort(f.min.d))}. Garde de la marge avant ${f.pays[0] ? 'la paie' : 'cette date'}.`, 'warn') : ''}
    ${rows ? `<ul class="list k-list">${rows}</ul>` : ''}`);
}

/* ================= Opérations ================= */
let month = null;
function opAmount(e, R) {
  const r = R.get(e.id);
  if (e.internal) return `<span class="k-right t-muted"><b class="mono">↔ ${eur(e.amount)}</b></span>`;
  if (r?.of) return `<span class="k-right t-muted"><b class="mono">${eur(e.amount)}</b><small>remboursement</small></span>`;
  if (r) { const n = netAmount(e, R); return `<span class="k-right"><b class="mono">${n < 0.01 ? `<s>${eur(e.amount)}</s>` : `−${eur(n)}`}</b><small>${n < 0.01 ? 'remboursée' : `sur ${eur(e.amount)}`}</small></span>`; }
  return `<span class="k-right${e.type === 'in' ? ' t-good' : ''}"><b class="mono">${e.type === 'in' ? '+' : '−'}${eur(e.amount)}</b></span>`;
}
function renderOps() {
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
function renderSort() {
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

/* ================= Envies, défis, objectifs ================= */
const sgSaved = g => (+g.start || 0) + (g.log || []).reduce((a, x) => a + (+x.a || 0), 0);
function sgMonthly(g) {
  if (!g.deadline) return 0;
  const left = (+g.target || 0) - sgSaved(g); if (left <= 0) return 0;
  const td = today(); return left / Math.max(1, (+g.deadline.slice(0, 4) - +td.slice(0, 4)) * 12 + (+g.deadline.slice(5, 7) - +td.slice(5, 7)));
}
const mainGoal = () => S.all('savegoal').filter(g => sgSaved(g) < +g.target).sort((a, b) => (a.deadline || '9').localeCompare(b.deadline || '9'))[0] || null;
const hoursTxt = h => h < 1 ? `${Math.round(h * 60)} min` : `${Math.floor(h)} h${Math.round((h % 1) * 60) ? ' ' + String(Math.round((h % 1) * 60)).padStart(2, '0') : ''}`;
const leftTxt = ms => { const h = Math.ceil(ms / 36e5); return h >= 24 ? `encore ${Math.ceil(h / 24)} j` : `encore ${h} h`; };

function renderWishes() {
  const td = today(), ws = S.all('wish').sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)), y0 = td.slice(0, 4) + '-01-01';
  const saved = savedByDropping(ws, y0), nDrop = ws.filter(w => w.status === 'dropped' && (w.decidedOn || '') >= y0).length;
  let html = budgetTabs('budget/envies');
  html += hero({ eyebrow: 'Économisé en renonçant', value: eurShort(saved), unit: td.slice(0, 4), tone: saved ? 'good' : '',
    sub: saved ? `${plural(nDrop, 'envie abandonnée', 'envies abandonnées')} cette année. Cet argent est resté sur ton compte.` : 'Avant un achat, touche « J’ai envie d’acheter… ». Si tu y renonces, le montant s’ajoute ici.' });
  const open = ws.filter(w => ['wait', 'ready'].includes(wishState(w))), done = ws.filter(w => !open.includes(w)).slice(0, 12);
  html += section('En réflexion', open.length ? `<ul class="list k-list">${open.map(w => { const st = wishState(w);
    return `<li class="row k-row"><span class="k-ic">${icon(st === 'ready' ? 'alert' : 'clock', 18)}</span><span class="row-main"><span class="row-title">${esc(w.title)}</span><span class="row-meta">${st === 'ready' ? 'à décider maintenant' : leftTxt(w.until - Date.now())} · noté le ${esc(fmtDM(new Date(w.createdAt).toISOString().slice(0, 10)))}</span></span><b class="mono">${eur(w.amount)}</b>
      <span class="k-acts"><button class="btn sm ghost" data-action="wish-drop" data-id="${esc(w.id)}">Renoncer</button>${st === 'ready' ? `<button class="btn sm" data-action="wish-buy" data-id="${esc(w.id)}">Acheter</button>` : ''}</span></li>`; }).join('')}</ul>`
    : '<p class="empty">Rien en attente. Une envie ? Laisse-la reposer 48 h avant de décider.</p>', { n: open.length || '' });

  // Défis
  const b = budget(), ch = S.settings().challenge, chOn = ch && ch.month === monthKey(td);
  let defis = note('flame', b.streak.cur ? `<b>${plural(b.streak.cur, 'jour')} sans dépense</b> d’affilée · record ${Math.max(b.streak.best, b.streak.cur)}` : `Série sans dépense : <b>0 jour</b> · record ${b.streak.best}. Une journée sans rien acheter suffit pour la lancer.`, b.streak.cur ? 'good' : '');
  if (chOn) { const v = monthReview(S.all('expense'), monthKey(td)).byCat[ch.cat] || 0;
    defis += `<div class="k-chal">${catBadge(ch.cat)}<div><b>${esc(ch.cat)} : ${eurShort(ch.cap)} maximum ce mois-ci</b>${gauge(v / ch.cap, { tone: v > ch.cap ? 'bad' : v > ch.cap * 0.8 ? 'warn' : 'good' })}<small>${eurShort(v)} dépensés · ${v <= ch.cap ? `encore ${eurShort(ch.cap - v)}` : `dépassé de ${eurShort(v - ch.cap)}`}</small></div><button class="iconbtn sm ghost" data-action="chal-stop" aria-label="Arrêter le défi">${icon('x', 16)}</button></div>`; }
  html += section('Défis', defis + `<div class="acts"><button class="btn sm ghost" data-action="chal-new">${icon('target', 14)}${chOn ? 'Changer de défi' : 'Lancer un défi'}</button></div>`);

  // Objectifs d'épargne
  const gs = S.all('savegoal').sort((a, b) => (sgSaved(a) >= a.target) - (sgSaved(b) >= b.target) || (a.deadline || '9').localeCompare(b.deadline || '9'));
  const need = gs.reduce((a, g) => a + sgMonthly(g), 0);
  html += section('Objectifs d’épargne', (gs.length ? `<div class="sg-list">${gs.map((g, i) => {
    const s = sgSaved(g), p = Math.min(100, Math.round(s / (+g.target || 1) * 100)), m = sgMonthly(g), ok = s >= g.target;
    const bg = g.photo ? `background-image:linear-gradient(180deg,rgba(0,0,0,.35),rgba(0,0,0,.05) 45%,rgba(0,0,0,.55)),url(${g.photo})` : `background:${['#3D6B55', '#4C56C9', '#9a7b2f', '#0e8aa8', '#b0577d'][i % 5]}`;
    return `<div class="sg-card" style="${bg}"><button class="sg-hit" data-action="edit" data-id="${esc(g.id)}" aria-label="Modifier ${esc(g.title)}"></button>
      <div class="sg-top"><b>${esc(g.title)}</b><span>Objectif de ${eur(g.target)}${g.deadline ? ` · ${esc(fmtShort(g.deadline))}` : ''}</span></div>
      <div class="sg-bot"><div><b class="mono">${eur(s)}</b><span>${ok ? 'objectif atteint' : `déjà de côté${m ? ` · ${eur(m)}/mois pour y arriver` : ''}`}</span></div><span class="sg-pct">${p} %</span></div>
      <span class="sg-bar"><i style="width:${p}%"></i></span>
      <div class="sg-acts"><button class="btn sm" data-action="sg-add" data-id="${esc(g.id)}">${icon('plus', 14)}Ajouter</button><label class="btn sm ghost">Photo<input type="file" accept="image/*" data-change="sg-photo" data-id="${esc(g.id)}" hidden></label></div></div>`;
  }).join('')}</div>` : '<p class="hint">Voyage, permis, ordinateur… Donne-toi un montant et une date : tu vois combien mettre de côté chaque mois, et ce qu’un achat impulsif te fait perdre.</p>')
    + `<div class="acts"><button class="btn sm ghost" data-action="new" data-kind="savegoal">${icon('plus', 14)}Ajouter un objectif</button></div>`, { n: need ? `${eurShort(need)}/mois` : '' });
  html += `<button class="k-cta" data-action="budget-buy">${icon('cart', 20)}<span><b>J’ai envie d’acheter…</b><small>Vois ce que ça coûte vraiment avant de payer</small></span>${icon('chev-r', 18)}</button>`;
  if (done.length) html += `<section class="panel"><details><summary>Déjà décidées (${done.length})</summary>${list(done.map(w => row({ ic: w.status === 'dropped' ? 'piggy' : 'bag', title: w.title, meta: w.status === 'dropped' ? `abandonnée le ${esc(fmtDM(w.decidedOn || td))}` : `achetée le ${esc(fmtDM(w.decidedOn || td))}`, right: eur(w.amount), tone: w.status === 'dropped' ? 'good' : '' })))}</details></section>`;
  return html;
}

/* ================= Bilan du mois ================= */
let rvMonth = null;
function renderReview() {
  const td = today(); rvMonth = rvMonth || (+td.slice(8) <= 5 ? addMonths(td.slice(0, 7) + '-01', -1).slice(0, 7) : monthKey(td));
  const rv = monthReview(S.all('expense'), rvMonth, td), cur = rv.partial;
  let html = budgetTabs('budget/bilan') + `<div data-swipe="rvmonth"><div class="weeknav"><button class="iconbtn sm" data-action="rvmonth" data-d="-1" aria-label="Mois précédent">${icon('chev-l', 18)}</button><span class="cap">${esc(fmtMonth(rvMonth))}${cur ? ' (en cours)' : ''}</span><button class="iconbtn sm" data-action="rvmonth" data-d="1" aria-label="Mois suivant">${icon('chev-r', 18)}</button></div>`;
  if (!rv.out && !rv.in) return html + '<p class="empty">Aucune opération ce mois-là.</p></div>';
  const up = rv.cats.filter(x => x.avg > 0 && x.v > x.avg * 1.3 && x.v - x.avg > 20).slice(0, 2), down = cur ? [] : rv.cats.filter(x => x.avg > 30 && x.v < x.avg * 0.7 && !['Autre', 'Abonnements'].includes(x.c));
  const phrase = rv.net >= 0 ? `Tu as mis <b>${eurShort(rv.net)}</b> de côté${rv.in ? ` (${pct(rv.net / rv.in)} de ce qui est rentré)` : ''}.` : `Tu as dépensé <b>${eurShort(-rv.net)}</b> de plus que ce qui est rentré.`;
  html += `<section class="k-hero ${rv.net >= 0 ? 't-good' : 't-bad'}"><span class="k-eyebrow">Le mois en une phrase</span><p class="k-lead">${phrase}${up.length ? ` ${up.map(x => esc(x.c)).join(' et ')} ${up.length > 1 ? 'ont' : 'a'} pesé plus que d’habitude.` : ''}${down.length ? ` Bien joué sur ${down.map(x => esc(x.c)).join(', ')}.` : ''}</p></section>`;
  const d = (a, b, good) => { const x = a - b; if (Math.abs(x) < 5) return '<small class="muted">stable</small>'; const better = good ? x > 0 : x < 0; return `<small class="${better ? 'good' : 'low'}">${x > 0 ? '+' : '−'}${eurShort(Math.abs(x))}</small>`; };
  html += `<section class="panel"><div class="k-split three"><div><span>Rentré</span><b class="mono">${eurShort(rv.in)}</b>${d(rv.in, rv.prev.in, true)}</div><div><span>Dépensé</span><b class="mono">${eurShort(rv.out)}</b>${d(rv.out, rv.prev.out, false)}</div><div><span>Mis de côté</span><b class="mono ${rv.net < 0 ? 'low' : 'good'}">${rv.net < 0 ? '−' : ''}${eurShort(Math.abs(rv.net))}</b>${d(rv.net, rv.prev.in - rv.prev.out, true)}</div></div><p class="k-cap">${cur ? `Comparé au mois précédent à la même date (le ${+td.slice(8)}).` : 'Comparé au mois précédent.'}</p></section>`;
  html += trendPanel(td, rvMonth);
  const max = rv.cats[0]?.v || 1, pv = rv.prev.byCat || {};
  html += section('Où est parti l’argent', `<div class="k-cats">${rv.cats.map(({ c, v, avg }) => `<div class="k-cat">${catBadge(c, 16)}<span>${esc(c)}</span>${gauge(v / max).replace('class="k-gauge"', `class="k-gauge" style="--c:${catCol(c)}"`)}<b class="mono">${eurShort(v)}${(() => { const d = v - (pv[c] || 0); return Math.abs(d) >= 5 ? `<small class="${d > 0 ? 'low' : 'good'}"> ${d > 0 ? '+' : '−'}${eurShort(Math.abs(d))} vs ${['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'][+addMonths(rvMonth + '-01', -1).slice(5, 7) - 1]}</small>` : '<small> stable</small>'; })()}${avg ? `<small> ${cur ? 'd’hab.' : 'moy.'} ${eurShort(avg)}</small>` : ''}</b></div>`).join('')}</div>`);
  if (rv.top.length) html += section('Les plus grosses dépenses', list(rv.top.map(({ e, v }) => row({ ic: 'trend-up', title: e.title, meta: `${esc(fmtDM(e.date))} · ${esc(e.category || 'Autre')}${e.apart ? ' · à part' : ''}`, right: eur(v), action: 'edit', data: { id: e.id } }))));
  if (rv.challenge) html += section(cur ? 'Défi proposé pour ce mois' : 'Défi proposé pour le mois prochain', `<div class="k-chal">${catBadge(rv.challenge.cat)}<div><b>${esc(rv.challenge.cat)} à ${eurShort(rv.challenge.cap)} maximum</b><small>${eurShort(rv.challenge.was)} ce mois-là. Tu es prévenu à 80 % puis en cas de dépassement.</small></div></div>
    <div class="acts"><button class="btn sm" data-action="chal-set" data-c="${esc(rv.challenge.cat)}" data-v="${rv.challenge.cap}">${icon('target', 14)}Je relève le défi</button></div>`);
  return html + '</div>';
}

/** Rentré et dépensé sur 6 mois, le mois affiché mis en avant. */
function trendPanel(td, mk) {
  const pts = monthsTrend(S.all('expense'), td, 6); if (pts.filter(x => x.in || x.out).length < 2) return '';
  const W = 330, H = 140, B = 22, T = 14, max = Math.max(...pts.flatMap(x => [x.in, x.out]), 1), bw = 14, gw = W / pts.length;
  const y = v => H - B - (v / max) * (H - B - T);
  const bars = pts.map((x, i) => { const cx = gw * i + gw / 2, sel = x.mk === mk ? ' sel' : '', lab = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'][+x.mk.slice(5, 7) - 1];
    return `<g class="tr-g${sel}"><title>${esc(fmtMonth(x.mk))}${x.partial ? ' (en cours)' : ''} : rentré ${eurShort(x.in)}, dépensé ${eurShort(x.out)}</title>
      <rect class="tr-in" x="${(cx - bw - 1).toFixed(1)}" y="${y(x.in).toFixed(1)}" width="${bw}" height="${Math.max(0, H - B - y(x.in)).toFixed(1)}" rx="3"/>
      <rect class="tr-out${x.partial ? ' part' : ''}" x="${(cx + 1).toFixed(1)}" y="${y(x.out).toFixed(1)}" width="${bw}" height="${Math.max(0, H - B - y(x.out)).toFixed(1)}" rx="3"/>
      <text x="${cx.toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(lab)}</text></g>`; }).join('');
  const avgOut = pts.filter(x => !x.partial).reduce((a, x, _, arr) => a + x.out / arr.length, 0);
  return section('Sur 6 mois', `<svg class="tr-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Rentré et dépensé sur les 6 derniers mois"><line class="tr-base" x1="0" x2="${W}" y1="${H - B}" y2="${H - B}"/>${bars}</svg>
    <div class="tr-lg"><span><i class="tr-in"></i>Rentré</span><span><i class="tr-out"></i>Dépensé</span>${avgOut ? `<span class="muted">${eurShort(avgOut)} dépensés par mois en moyenne</span>` : ''}</div>`);
}

/* ================= Feuille « Avant d'acheter » ================= */
function buySheet() {
  const b = budget(), sal = b.salary, hourly = +(S.settings().budgetPlan || {}).hourly || hourlyFrom(sal?.amount || 0), g = mainGoal(), gm = g ? sgMonthly(g) || (+g.target - sgSaved(g)) / 6 : 0;
  const cats = ['Shopping', 'Restaurants', 'Loisirs', 'Courses', 'Transport', 'Autre'];
  const sh = openSheet(`<h2>Avant d’acheter</h2>
    <div class="fields"><div class="field"><label for="buyT">Quoi ?</label><input id="buyT" placeholder="Ex. Baskets, manette, veste" autocomplete="off"></div>
      <div class="field"><label for="buyA">Combien (€) ?</label><input id="buyA" type="number" inputmode="decimal" step="0.5" min="0"></div></div>
    <div class="k-chips" role="group" aria-label="Catégorie">${cats.map((c, i) => `<button type="button" data-cat="${esc(c)}" aria-pressed="${i === 0}">${esc(c)}</button>`).join('')}</div>
    <div id="buyFacts" class="k-facts"><p class="hint">Indique le montant : tu verras ce que cet achat représente vraiment.</p></div>
    <div class="k-buy-acts"><button class="btn" data-b="wait">${icon('clock', 16)}Attendre 48 h</button><button class="btn ghost good-btn" data-b="drop">${icon('piggy', 16)}J’y renonce</button><button class="link" data-b="buy">Acheter quand même</button></div>`);
  let cat = cats[0];
  const facts = () => {
    const a = +sh.querySelector('#buyA').value || 0, box = sh.querySelector('#buyFacts');
    if (!a) { box.innerHTML = '<p class="hint">Indique le montant : tu verras ce que cet achat représente vraiment.</p>'; return; }
    const f = purchaseFacts(a, b, { hourly, goalMonthly: gm });
    const from = addDays(today(), -30), same = S.all('expense').filter(e => isDaily(e) && e.category === cat && e.date >= from);
    const out = [];
    if (hasFree()) out.push([f.overBudget ? 'alert' : 'wallet', f.overBudget ? `<b>Plus que ce qu’il te reste</b> jusqu’à la paie (${eurShort(Math.max(0, b.left))}). Ça se prendra sur ton épargne.` : `<b>${f.days >= 10 ? Math.round(f.days) : String(Math.round(f.days * 10) / 10).replace('.', ',')} jours de budget</b>. Jusqu’à ta paie, ton budget passerait de ${eurShort(b.today)} à <b>${eurShort(f.perDayAfter)} par jour</b>.`, f.overBudget ? 'bad' : f.days > 2 ? 'warn' : '']);
    if (f.hours) out.push(['clock', `<b>≈ ${hoursTxt(f.hours)} de travail</b> à ton salaire actuel.`, '']);
    if (g && f.goalDays) out.push(['target', `Ton objectif <b>« ${esc(g.title)} »</b> serait repoussé d’environ <b>${plural(f.goalDays, 'jour')}</b>.`, '']);
    if (same.length) out.push(['bag', `Déjà <b>${plural(same.length, 'achat')} ${esc(cat)}</b> ces 30 derniers jours, pour ${eurShort(same.reduce((s, e) => s + (+e.amount || 0), 0))}.`, '']);
    box.innerHTML = out.map(([ic, h, t]) => note(ic, h, t)).join('') + `<p class="hint">Une envie qui tient encore dans 48 h est souvent un vrai besoin. Sinon, tu gardes l’argent.</p>`;
  };
  sh.addEventListener('input', facts);
  sh.addEventListener('click', async e => {
    const c = e.target.closest('[data-cat]'); if (c) { cat = c.dataset.cat; sh.querySelectorAll('[data-cat]').forEach(x => x.setAttribute('aria-pressed', x === c)); facts(); return; }
    const btn = e.target.closest('[data-b]'); if (!btn) return;
    const title = sh.querySelector('#buyT').value.trim() || 'Achat', amount = +sh.querySelector('#buyA').value || 0;
    if (!amount) return toast('Indique le montant');
    const now = Date.now(), td = today();
    if (btn.dataset.b === 'wait') { await S.save({ kind: 'wish', title, amount, category: cat, createdAt: now, until: now + WAIT_H * 36e5, status: 'wait' }); closeSheet(); toast(`« ${title} » en réflexion pendant 48 h`); location.hash = 'budget/envies'; }
    if (btn.dataset.b === 'drop') { await S.save({ kind: 'wish', title, amount, category: cat, createdAt: now, until: now, status: 'dropped', decidedOn: td }); await toGoal(amount); closeSheet(); toast(`${eur(amount)} gardés`); }
    if (btn.dataset.b === 'buy') { await S.save({ kind: 'wish', title, amount, category: cat, createdAt: now, until: now, status: 'bought', decidedOn: td }); closeSheet(); toast('Noté. Il apparaîtra dans tes opérations au passage de la carte.'); }
  });
  setTimeout(() => sh.querySelector('#buyT')?.focus(), 60);
}
/** Ce qu'on n'a pas dépensé va à l'objectif d'épargne principal (s'il y en a un). */
async function toGoal(amount) {
  const g = mainGoal(); if (!g) return;
  await S.save({ ...g, log: [...(g.log || []), { d: today(), a: amount, from: 'envie' }] });
}

/* ================= Réglage ================= */
function setupSheet() {
  const m = money(), plan = m.settings.budgetPlan || {}, b = budget(), sug = suggestFree(m.expenses, m.td);
  openForm({ title: 'Budget du quotidien', submitLabel: 'Enregistrer',
    intro: `<p class="muted">Ce que tu t’autorises chaque mois pour la vie de tous les jours. Les prélèvements (abonnements, logement) et les dépenses « à part » ne comptent pas dedans.</p>${b.salary ? `<p class="hint">Salaire détecté : ≈ ${eurShort(b.salary.amount)} vers le ${b.salary.day} du mois. Proposition : ${eurShort(sug)}.</p>` : ''}`,
    values: { free: plan.free || sug, payDay: plan.payDay || '', hourly: plan.hourly || '' },
    fields: [
      { k: 'free', label: 'Budget du quotidien par mois (€)', type: 'number', step: '10', min: 0, required: true, full: true },
      { k: 'payDay', label: 'Jour de paie', type: 'number', min: 1, max: 31, optional: true, hint: b.salary ? `Vide : détecté automatiquement (le ${b.salary.day}).` : '' },
      { k: 'hourly', label: 'Gain net par heure (€)', type: 'number', step: '0.1', min: 0, optional: true, hint: 'Vide : calculé depuis ton salaire.' },
    ],
    onSubmit: async v => { await S.updateSettings({ budgetPlan: { ...plan, free: +v.free || 0, payDay: +v.payDay || 0, hourly: +v.hourly || 0 } }); toast('Budget enregistré'); } });
}
function challengeSheet() {
  const rv = monthReview(S.all('expense'), addMonths(today().slice(0, 7) + '-01', -1).slice(0, 7));
  const cats = ['Restaurants', 'Shopping', 'Loisirs', 'Courses', 'Transport', 'Proches'];
  openForm({ title: 'Nouveau défi du mois', submitLabel: 'C’est parti',
    intro: '<p class="muted">Un plafond sur une catégorie jusqu’à la fin du mois. Tu es prévenu à 80 % puis en cas de dépassement.</p>',
    values: { cat: rv.challenge?.cat || 'Restaurants', cap: rv.challenge?.cap || '' },
    fields: [{ k: 'cat', label: 'Catégorie', type: 'select', options: cats.map(c => [c, `${c}${rv.byCat[c] ? ` (${eurShort(rv.byCat[c])} le mois dernier)` : ''}`]), full: true },
      { k: 'cap', label: 'Maximum ce mois-ci (€)', type: 'number', step: '5', min: 0, required: true, full: true }],
    onSubmit: async v => setChallenge(v.cat, +v.cap) });
}
async function setChallenge(cat, cap) {
  const st = S.settings();
  await S.updateSettings({ challenge: { cat, cap, month: monthKey(today()) }, catBudgets: { ...(st.catBudgets || {}), [cat]: cap } });
  toast(`Défi lancé : ${cat} à ${eurShort(cap)} maximum`);
}

/* ================= Routes ================= */
const VIEWS = { '': renderHome, operations: renderOps, trier: renderSort, envies: renderWishes, bilan: renderReview };
route('budget', { title: 'Budget', render: arg => (VIEWS[arg] || renderHome)(),
  add: arg => arg === 'envies' ? { kind: 'savegoal', label: 'Nouvel objectif' } : { kind: 'expense', label: 'Nouvelle opération' } });
module('budget', { group: 'Argent', ic: 'wallet', title: 'Budget', order: 50,
  value: () => { if (!hasFree()) return ''; const b = budget(); return b.left < 0 ? 'Dépassé' : eurShort(Math.max(0, b.today - (budgetLine()?.spentToday || 0))); },
  sub: () => { if (!hasFree()) return 'Fixe ton budget du quotidien'; const b = budget(); return b.left < 0 ? `dépassé de ${eurShort(-b.left)}` : `à dépenser aujourd’hui · paie le ${+b.next.slice(8)}`; } });
module('abonnements', { group: 'Argent', ic: 'repeat', title: 'Prélèvements', order: 55, value: () => { const u = budget().upcoming?.[0]; return u ? eurShort(u.amount ?? u.sub?.amount ?? 0) : ''; }, sub: () => { const n = S.all('subscription').filter(s => s.active !== false); return n.length ? `${plural(n.length, 'abonnement')} · prochain ${fmtShort(n.map(s => s.anchor && budget().upcoming.find(u => u.sub.id === s.id)?.date).filter(Boolean).sort()[0] || today())}` : 'Ce que tu paies chaque mois'; } });

/** Résumé pour Aujourd'hui (null si le budget n'est pas réglé). */
export function budgetLine() {
  if (!hasFree()) return null;
  const b = budget();
  return { left: b.left, today: b.today, spentToday: b.spentToday, next: b.next, streak: b.streak.cur, over: b.left < 0 };
}

register({
  'budget-buy': () => buySheet(),
  'budget-setup': () => setupSheet(),
  'pay-plan': () => paySheet(),
  'env-edit': el => envSheet(el.dataset.id || null),
  'budget-free': async el => { const plan = S.settings().budgetPlan || {}; await S.updateSettings({ budgetPlan: { ...plan, free: +el.dataset.v } }); toast(`Budget du quotidien : ${eurShort(+el.dataset.v)} par mois`); },
  'month': el => { month = addMonths((month || monthKey(today())) + '-01', +el.dataset.d).slice(0, 7); },
  'rvmonth': el => { rvMonth = addMonths((rvMonth || monthKey(today())) + '-01', +el.dataset.d).slice(0, 7); },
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
  'wish-drop': async el => { const w = S.get(el.dataset.id); if (!w) return; await S.save({ ...w, status: 'dropped', decidedOn: today() }); await toGoal(+w.amount || 0); toast(`${eur(w.amount)} gardés`); },
  'wish-buy': async el => { const w = S.get(el.dataset.id); if (w) await S.save({ ...w, status: 'bought', decidedOn: today() }); },
  'chal-new': () => challengeSheet(),
  'chal-set': async el => setChallenge(el.dataset.c, +el.dataset.v),
  'chal-stop': async () => { const st = S.settings(), ch = st.challenge; if (!ch) return; const caps = { ...(st.catBudgets || {}) }; if (caps[ch.cat] === ch.cap) delete caps[ch.cat]; await S.updateSettings({ challenge: null, catBudgets: caps }); },
  'set-caps': () => {
    const caps = S.settings().catBudgets || {};
    openForm({ title: 'Plafonds par catégorie', intro: '<p class="muted">Laisse vide pour ne pas fixer de plafond. Notification à 80 % puis en cas de dépassement (le soir, à 19 h).</p>',
      values: Object.fromEntries(EXP_OUT.map(c => [c, caps[c] || ''])),
      fields: EXP_OUT.map(c => ({ k: c, label: `${c} (€/mois)`, type: 'number', step: '10', min: 0, optional: true })),
      onSubmit: async v => { await S.updateSettings({ catBudgets: Object.fromEntries(Object.entries(v).filter(([, x]) => +x > 0).map(([k, x]) => [k, +x])) }); toast('Plafonds enregistrés'); } });
  },
  'sg-photo': async input => {
    const f = input.files && input.files[0], g = S.get(input.dataset.id); input.value = '';
    if (!f || !g) return;
    try { await S.save({ ...g, photo: await shrinkPhoto(f) }); toast('Photo ajoutée'); } catch (e) { toast(e.message); }
  },
  'sg-add': el => {
    const g = S.get(el.dataset.id); if (!g) return;
    openForm({ title: g.title, intro: `<p class="muted">${eur(sgSaved(g))} sur ${eur(g.target)}. Mets un montant négatif pour retirer.</p>`, submitLabel: 'Ajouter',
      fields: [{ k: 'a', label: 'Montant mis de côté (€)', type: 'number', step: '1', required: true, full: true }, { k: 'd', label: 'Date', type: 'date', default: today(), full: true }],
      values: { d: today() },
      onSubmit: async v => { const a = +v.a; if (!a) return 'Indique un montant'; await S.save({ ...g, log: [...(g.log || []), { d: v.d || today(), a }] });
        const s = sgSaved({ ...g, log: [...(g.log || []), { a }] }); toast(s >= g.target ? 'Objectif atteint, bravo' : `${eur(s)} de côté`); } });
  },
});

function shrinkPhoto(file, max = 900) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.72)); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Image illisible')); };
    img.src = url;
  });
}
