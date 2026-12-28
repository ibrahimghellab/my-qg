// Budget : plan de paie, enveloppes, plafonds et prévision.
import { FIXED_CATS, envelopes, forecast, payPlanId, perMonth, suggestFree } from '../../domain/finance.js';
import { fmtShort } from '../../domain/format.js';
import { diffDays } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, icon, toast } from '../../ui/dom.js';
import { gauge, note, row, section } from '../../ui/kit.js';
import { closeSheet, openForm, openSheet } from '../../ui/sheet.js';
import { dateChip } from './blocks.js';
import { EXP_OUT, bankBalance, budget, eurShort, hasFree, money } from './model.js';
import { sgMonthly, sgSaved } from './wishes.js';

/* ================= Enveloppes : un rôle pour chaque euro dès la paie ================= */
const fixedMonthly = () => S.all('subscription').filter(x => x.active !== false).reduce((a, x) => a + perMonth(x), 0);
const openGoals = () => S.all('savegoal').filter(g => sgSaved(g) < +g.target);
const envState = b => envelopes({ expenses: S.all('expense'), settings: S.settings(), plans: S.all('payplan'), td: today(), cycleStart: b.start });
export function payPanel(b, td) {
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
export function forecastPanel(td) {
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

register({
  'budget-setup': () => setupSheet(),
  'pay-plan': () => paySheet(),
  'env-edit': el => envSheet(el.dataset.id || null),
  'budget-free': async el => { const plan = S.settings().budgetPlan || {}; await S.updateSettings({ budgetPlan: { ...plan, free: +el.dataset.v } }); toast(`Budget du quotidien : ${eurShort(+el.dataset.v)} par mois`); },
  'set-caps': () => {
    const caps = S.settings().catBudgets || {};
    openForm({ title: 'Plafonds par catégorie', intro: '<p class="muted">Laisse vide pour ne pas fixer de plafond. Notification à 80 % puis en cas de dépassement (le soir, à 19 h).</p>',
      values: Object.fromEntries(EXP_OUT.map(c => [c, caps[c] || ''])),
      fields: EXP_OUT.map(c => ({ k: c, label: `${c} (€/mois)`, type: 'number', step: '10', min: 0, optional: true })),
      onSubmit: async v => { await S.updateSettings({ catBudgets: Object.fromEntries(Object.entries(v).filter(([, x]) => +x > 0).map(([k, x]) => [k, +x])) }); toast('Plafonds enregistrés'); } });
  },
});
