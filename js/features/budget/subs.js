// Prélèvements : abonnements et frais fixes, avec les vraies dates de la banque.
import { activeSubs, perMonth, priceChanges } from '../../domain/finance.js';
import { DAYS_S, eur, fmtDM, fmtMonth, fmtShort, plural } from '../../domain/format.js';
import { addDays, addMonths, diffDays, nextOccurrence, parseD } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, icon, toast } from '../../ui/dom.js';
import { exChip, hero, list, newBtn, note, row, section } from '../../ui/kit.js';
import { route } from '../../ui/router.js';
import { budgetTabs } from './blocks.js';
import { detectSubs, eurShort, syncSubsFromBank } from './model.js';

const COLS = ['var(--accent)', '#d9822b', '#2f9e8f', '#8e44ad', '#c8553d', '#5c7cfa', '#b0577d', '#6b8e23'];
const per = s => s.period === 'yearly' ? 'an' : s.period === 'weekly' ? 'sem.' : 'mois';
const dateChip = d => `<span class="k-date"><small>${esc(DAYS_S[parseD(d).getUTCDay()].replace('.', ''))}</small><b>${+d.slice(8)}</b></span>`;
/** Le prélèvement de cette date est-il déjà passé à la banque ? */
const paid = (s, d) => s.lastPaid && Math.abs(diffDays(s.lastPaid, d)) <= 3;

function renderSubs() {
  const td = today(); setTimeout(syncSubsFromBank, 0);
  const all = S.all('subscription'), act = activeSubs(all), m = act.reduce((a, s) => a + perMonth(s), 0);
  let html = budgetTabs('abonnements');
  if (!all.length) return html + detectedPanel() + `<div class="toolbar">${newBtn('subscription', 'Nouvel abonnement')}</div>`
    + section('Aucun abonnement', '<p class="hint">Forfait mobile, streaming, salle de sport, assurance… Vois combien tu dépenses vraiment chaque mois et sois prévenu la veille de chaque prélèvement.</p>');

  // 1. Le total, et sa répartition
  const parts = [...act].sort((a, b) => perMonth(b) - perMonth(a));
  html += hero({ eyebrow: 'Tes frais fixes', value: eurShort(m), unit: 'par mois', sub: `soit ${eurShort(m * 12)} par an · ${plural(act.length, 'prélèvement')}`,
    extra: `<div class="k-stack">${parts.map((s, i) => `<i style="flex:${perMonth(s).toFixed(2)};background:${COLS[i % COLS.length]}"></i>`).join('')}</div>
      <div class="k-legend">${parts.map((s, i) => `<span><i style="background:${COLS[i % COLS.length]}"></i>${esc(s.title)} ${eurShort(perMonth(s))}</span>`).join('')}</div>` });

  // 2. Le mois en cours, dans l'ordre des dates
  const mk = td.slice(0, 7), start = mk + '-01', end = addMonths(start, 1), occ = [];
  act.filter(s => s.anchor).forEach(s => { let d = nextOccurrence(s.anchor, s.period || 'monthly', start); for (let i = 0; d && d < end && i < 6; i++) { occ.push({ s, d }); d = nextOccurrence(s.anchor, s.period || 'monthly', addDays(d, 1)); } });
  occ.sort((a, b) => a.d.localeCompare(b.d));
  if (occ.length) html += section(fmtMonth(mk), `<ul class="list k-list">${occ.map(({ s, d }) => {
    const ok = paid(s, d) || (d < td && s.lastPaid && s.lastPaid >= addDays(d, -3)), n = diffDays(td, d);
    const st = ok ? `<span class="good-txt">${icon('check', 12)} passé le ${esc(fmtDM(s.lastPaid))}</span>` : n < 0 ? '<span class="late">pas encore vu sur le compte</span>' : n === 0 ? "aujourd'hui" : n === 1 ? 'demain' : `dans ${n} j`;
    return `<li><button class="row k-row" data-action="edit" data-id="${esc(s.id)}">${dateChip(d)}<span class="row-main"><span class="row-title">${esc(s.title)}</span><span class="row-meta">${s.category ? esc(s.category) + ' · ' : ''}${st}</span></span><span class="k-right"><b class="mono">${eur(s.amount)}</b></span></button></li>`;
  }).join('')}</ul>`, { n: eurShort(occ.reduce((a, x) => a + (+x.s.amount || 0), 0)) });

  // 3. À surveiller : hausses de prix, annuels à provisionner, prélèvements trouvés sur les comptes
  const watch = [];
  priceChanges(act, S.all('expense'), td).forEach(p => watch.push(note(p.now > p.was ? 'trend-up' : 'trend-down', `<b>${esc(p.sub.title)}</b> : ${eur(p.now)} prélevés le ${esc(fmtDM(p.date))} au lieu de ${eur(p.was)}. <button class="link" data-action="sub-price" data-id="${esc(p.sub.id)}" data-v="${p.now}">Mettre à jour</button>`, p.now > p.was ? 'warn' : '')));
  act.filter(s => s.period === 'yearly').forEach(s => { const n = nextOccurrence(s.anchor, 'yearly', td); watch.push(note('clock', `<b>${esc(s.title)}</b> : ${eur(s.amount)} le ${esc(fmtShort(n))}. Mets ${eurShort(s.amount / 12)} de côté chaque mois pour ne pas le sentir passer.`)); });
  if (watch.length) html += section('À surveiller', watch.join(''));
  html += detectedPanel();

  // 4. La liste complète
  html += section('Tous les prélèvements', list(all.map(s => ({ s, next: nextOccurrence(s.anchor, s.period || 'monthly', td) }))
    .sort((a, b) => (a.s.active === false) - (b.s.active === false) || (a.next || '').localeCompare(b.next || ''))
    .map(({ s, next }) => row({ ic: s.active === false ? 'pause' : 'repeat', title: s.title, action: 'edit', data: { id: s.id },
      meta: `${s.active === false ? 'En pause' : next ? `prochain ${esc(fmtShort(next))}` : ''}${s.match ? '' : ' · <span class="late">nom sur le relevé à renseigner</span>'}${exChip(s)}`,
      right: eur(s.amount), rightSub: '/' + per(s) }))), { right: newBtn('subscription', 'Ajouter').replace('class="btn"', 'class="btn sm ghost"') });
  return html;
}

function detectedPanel() {
  const d = detectSubs(); if (!d.length) return '';
  return section('Trouvés sur tes comptes', `<p class="hint">Ces prélèvements reviennent chaque mois avec le même montant. Ajoute ceux qui sont de vrais abonnements.</p>
    <ul class="list k-list">${d.map(x => `<li class="row k-row"><span class="row-main"><span class="row-title">${esc(x.title)}</span><span class="row-meta">vers le ${x.day} du mois · vu ${x.months} mois · ${esc(x.cat)}</span></span><b class="mono">${eur(x.amount)}</b>
      <button class="btn sm" data-action="sub-detect-add" data-v="${esc(JSON.stringify(x))}">Ajouter</button><button class="iconbtn sm ghost" data-action="sub-detect-ignore" data-k="${esc(x.key)}" aria-label="Ignorer">${icon('x', 16)}</button></li>`).join('')}</ul>`, { n: d.length });
}

route('abonnements', { title: 'Budget', render: renderSubs, add: () => ({ kind: 'subscription', label: 'Nouvel abonnement' }) });

register({
  'sub-detect-add': async el => {
    const x = JSON.parse(el.dataset.v);
    const title = x.title.replace(/\b(PRLV SEPA|PRLV|CB|CARTE)\b/gi, '').replace(/\s+/g, ' ').trim();
    await S.save({ kind: 'subscription', title, amount: x.amount, period: 'monthly', anchor: x.anchor, category: x.cat, active: true, match: x.key });
    toast(`${title} ajouté aux prélèvements`);
  },
  'sub-detect-ignore': async el => { const st = S.settings(); await S.updateSettings({ subIgnore: [...new Set([...(st.subIgnore || []), el.dataset.k])] }); },
  'sub-price': async el => { const s = S.get(el.dataset.id); if (s) { await S.save({ ...s, amount: +el.dataset.v }); toast(`${s.title} : ${eur(+el.dataset.v)}`); } },
});
