import * as S from '../store.js';
import { esc, icon, today, fmtShort, fmtDM, fmtDMY, fmtMonth, monthKey, eur, plural, toast, ls } from '../util.js';
import { addDays, addMonths, diffDays, nextOccurrence, nextAfter } from '../schedule.js';
import { EXP_OUT } from '../kinds.js';
import { emptyBox, newBtn, jLabel, exChip } from './common.js';
import { openForm, confirmSheet, openSheet, closeSheet } from '../ui.js';
import { register } from '../actions.js';
import { enablePush, pushState, sendTest } from '../push.js';
import { loadExamples } from '../examples.js';
import { activeOffers, newOffers } from './offers.js';
import { programs, weekCount, liveSession } from './gym.js';
import { targets, dayTotals } from './health.js';
import { lockOn, enableLock, disableLock } from '../lock.js';

/* ---------- menu ---------- */
export function renderMore() {
  const td = today();
  const dl = S.all('deadline').filter(d => !d.done && d.date && diffDays(td, d.date) <= 30).length;
  const monthly = S.all('subscription').filter(s => s.active !== false).reduce((a, s) => a + perMonth(s), 0);
  const spent = S.all('expense').filter(e => e.type !== 'in' && monthKey(e.date || '') === monthKey(td)).reduce((a, e) => a + (+e.amount || 0), 0);
  const item = (href, ic, title, sub) => `<a class="menu-item" href="#${href}"><span class="mi-ic">${icon(ic, 20)}</span><span class="row-main"><span class="row-title">${title}</span><span class="row-meta">${sub}</span></span>${icon('chev-r', 18)}</a>`;
  const nOff = activeOffers().length, nNew = newOffers().length;
  const ht = targets(), hd = dayTotals(td);
  return `<div class="menu">
    ${S.get('completude-status') || nOff ? item('offres', 'search', `Complétude${nNew ? ` <span class="pill warn">${nNew} nouvelle${nNew > 1 ? 's' : ''}</span>` : ''}`, [nOff ? plural(nOff, 'offre') : 'aucune offre', S.all('cplstudent').filter(x => x.active !== false).length ? plural(S.all('cplstudent').filter(x => x.active !== false).length, 'élève') : ''].filter(Boolean).join(' · ')) : ''}
    ${item('sante', 'flame', 'Santé et calories', hd.meals.length || ht ? `${Math.round(hd.kcal)} kcal aujourd'hui${ht ? ` sur ${ht.target + hd.sport}` : ''}` : 'Repas en photo, médicaments, sport, poids')}
    ${item('salle', 'flame', 'Salle', liveSession() ? 'Séance en cours' : programs().length ? `${weekCount()} / ${+(S.get('goal-salle')?.target) || 3} séances cette semaine` : 'Programmes, séries, charges')}
    ${item('questions', 'book', 'Questions religieuses', S.all('qa').length ? [plural(S.all('qa').length, 'question'), S.all('qa').filter(q => !q.answer).length ? `${S.all('qa').filter(q => !q.answer).length} à chercher` : ''].filter(Boolean).join(' · ') : 'Tes recherches : question, réponse, source')}
    ${item('papiers', 'file', 'Papiers et échéances', dl ? `${plural(dl, 'échéance')} dans les 30 jours` : 'Impôts, CAF, papiers à renouveler')}
    ${item('abonnements', 'repeat', 'Abonnements', S.all('subscription').length ? `${eur(monthly)} par mois` : 'Ce que tu paies chaque mois')}
    ${item('budget', 'wallet', 'Budget', `${eur(spent)} dépensés en ${fmtMonth(monthKey(td)).split(' ')[0]}`)}
    ${item('listes', 'list', 'Listes', S.all('list').length ? plural(S.all('list').length, 'liste') : 'Courses, idées, à lire…')}
  </div>
  <div class="menu">${item('reglages', 'settings', 'Réglages', S.session ? `Synchronisé · ${esc(S.session.user.email)}` : S.supa ? 'Compte, notifications, données' : 'Notifications, apparence, données')}</div>`;
}

/* ---------- papiers ---------- */
function renderPapers() {
  const td = today();
  const ds = S.all('deadline').sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  let html = `<a class="back" href="#plus">${icon('chev-l', 16)}Plus</a><div class="toolbar">${newBtn('deadline', 'Nouvelle échéance')}</div>`;
  if (!ds.length) return html + emptyBox('Aucune échéance', 'Note ici tout ce qui a une date limite : déclaration d’impôts, dossier CAF, renouvellement du passeport ou de la carte Vitale, fin de bail, contrôle technique… Tu es prévenu à l’avance, et les échéances annuelles se reprogramment toutes seules.');
  const open = ds.filter(d => !d.done), done = ds.filter(d => d.done).slice(-15).reverse();
  const groups = [
    ['Dépassées', open.filter(d => d.date < td), 'crit'],
    ['Dans les 30 jours', open.filter(d => d.date >= td && diffDays(td, d.date) <= 30)],
    ['Plus tard', open.filter(d => diffDays(td, d.date) > 30)],
  ].filter(g => g[1].length);
  const row = d => {
    const n = diffDays(td, d.date);
    return `<li class="row${d.done ? ' done' : ''}"><button class="check${d.done ? ' on' : ''}" data-action="toggle-deadline" data-id="${esc(d.id)}" aria-label="${d.done ? 'Rouvrir' : 'Marquer comme faite'}">${icon('check', 14)}</button>
      <button class="row-main" data-action="edit" data-id="${esc(d.id)}"><span class="row-title">${esc(d.title)}</span><span class="row-meta">${esc(fmtDMY(d.date))}${d.org ? ' · ' + esc(d.org) : ''}${d.recur ? ` · <span class="tag">${d.recur === 'yearly' ? 'chaque année' : 'chaque mois'}</span>` : ''}${exChip(d)}</span></button>
      ${d.done ? '' : `<span class="jbadge${n <= 7 ? ' hot' : ''}">${n < 0 ? 'Dépassée' : jLabel(n)}</span>`}</li>`;
  };
  html += `<section class="panel">${groups.length ? groups.map(([t, arr, cls]) => `<h4 class="group-h ${cls || ''}">${t}<span class="mono">${arr.length}</span></h4><ul class="list">${arr.map(row).join('')}</ul>`).join('') : '<p class="empty">Rien en attente.</p>'}</section>`;
  if (done.length) html += `<section class="panel"><details><summary>Faites (${done.length})</summary><ul class="list">${done.map(row).join('')}</ul></details></section>`;
  return html;
}

/* ---------- détection des abonnements dans les opérations bancaires ---------- */
const merchant = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/\b(prlv|sepa|prelevement|carte|cb|paiement|achat|vir|virement|inst|facture|x\d+|du|le|de)\b/g, ' ')
  .replace(/\d{2}[\/.]\d{2}([\/.]\d{2,4})?/g, ' ').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(w => w.length > 1).slice(0, 3).join(' ');
const SUB_GUESS = [[/netflix|spotify|deezer|disney|canal|prime|youtube|crunchyroll|apple ?tv/, 'Streaming'], [/free|sfr|orange|bouygues|sosh|red|b ?and ?you/, 'Téléphone et internet'], [/basic|fitness|neoness|on air|keepcool/, 'Sport'], [/icloud|apple|google|microsoft|adobe|chatgpt|openai|notion|claude|anthropic/, 'Logiciels'], [/assur|maif|macif|axa|alan|mutuelle/, 'Assurance']];
export function detectSubs() {
  const td = today(), since = addMonths(td.slice(0, 7) + '-01', -5);
  const ign = new Set(S.settings().subIgnore || []);
  const have = S.all('subscription').map(s => merchant(s.title)).filter(Boolean);
  const groups = {};
  S.all('expense').filter(e => e.source === 'bank' && e.type !== 'in' && !e.internal && e.date >= since && +e.amount > 0 && !/^\s*VIR\b/i.test(e.title || '')).forEach(e => {
    const k = merchant(e.party || e.title); if (!k) return;
    (groups[k] ||= []).push(e);
  });
  const out = [];
  Object.entries(groups).forEach(([k, es]) => {
    if (ign.has(k) || have.some(h => h.includes(k) || k.includes(h))) return;
    const months = [...new Set(es.map(e => e.date.slice(0, 7)))].sort();
    if (months.length < 2 || es.length > months.length * 1.5) return; // au plus ~1 fois par mois
    const amts = es.map(e => +e.amount).sort((a, b) => a - b), med = amts[Math.floor(amts.length / 2)];
    if (amts.filter(a => Math.abs(a - med) <= Math.max(1, med * 0.15)).length < Math.max(2, es.length * 0.7)) return; // montant stable
    const last = es.sort((a, b) => b.date.localeCompare(a.date))[0];
    if (diffDays(last.date, td) > 45) return; // plus prélevé récemment
    const recent = months.filter(m => m >= addMonths(td.slice(0, 7) + '-01', -3).slice(0, 7)).length;
    if (recent < 2) return;
    if (months.length < 3 && !/PRLV|PRELEVEMENT/i.test(last.title || '')) return; // 2 mois seulement : il faut un vrai prélèvement
    out.push({ key: k, title: last.title, amount: Math.round(med * 100) / 100, day: +last.date.slice(8), anchor: last.date, months: months.length, cat: (SUB_GUESS.find(([r]) => r.test(k)) || [0, 'Autre'])[1] });
  });
  return out.sort((a, b) => b.amount - a.amount);
}
function detectedPanel() {
  const d = detectSubs(); if (!d.length) return '';
  return `<section class="panel"><div class="panel-h"><h3>Détectés sur tes comptes</h3><span class="n">${d.length}</span></div><p class="hint">Ces prélèvements reviennent chaque mois avec le même montant. Ajoute ceux qui sont de vrais abonnements.</p>
    <ul class="list">${d.map(x => `<li class="row"><span class="row-main"><span class="row-title">${esc(x.title)}</span><span class="row-meta"><span>vers le ${x.day} du mois</span><span>vu ${x.months} mois</span><span>${esc(x.cat)}</span></span></span><span class="amount mono">${eur(x.amount)}</span>
      <button class="btn sm" data-action="sub-detect-add" data-v="${esc(JSON.stringify(x))}">Ajouter</button><button class="iconbtn sm ghost" data-action="sub-detect-ignore" data-k="${esc(x.key)}" aria-label="Ignorer">${icon('x', 16)}</button></li>`).join('')}</ul></section>`;
}

/* ---------- abonnements ---------- */
const perMonth = s => s.period === 'yearly' ? (+s.amount || 0) / 12 : s.period === 'weekly' ? (+s.amount || 0) * 52 / 12 : (+s.amount || 0);
function renderSubs() {
  const td = today();
  const subs = S.all('subscription').map(s => ({ ...s, next: nextOccurrence(s.anchor, s.period || 'monthly', td) })).sort((a, b) => (a.active === false) - (b.active === false) || (a.next || '').localeCompare(b.next || ''));
  let html = `<a class="back" href="#plus">${icon('chev-l', 16)}Plus</a>`;
  if (!subs.length) return html + detectedPanel() + `<div class="toolbar">${newBtn('subscription', 'Nouvel abonnement')}</div>` + emptyBox('Aucun abonnement', 'Forfait mobile, streaming, salle de sport, assurance… Vois combien tu dépenses vraiment chaque mois et sois prévenu la veille de chaque prélèvement.');
  const active = subs.filter(s => s.active !== false);
  const m = active.reduce((a, s) => a + perMonth(s), 0);
  html += `<div class="avg-hero"><span class="eyebrow">Total des abonnements actifs</span><b class="mono">${eur(m)}</b><span class="muted">par mois, soit ${eur(m * 12)} par an</span></div>
    ${detectedPanel()}<div class="toolbar">${newBtn('subscription', 'Nouvel abonnement')}</div>
    <section class="panel"><ul class="list">${subs.map(s => `<li class="row${s.active === false ? ' off' : ''}"><button class="row-main" data-action="edit" data-id="${esc(s.id)}"><span class="row-title">${esc(s.title)}</span>
      <span class="row-meta">${s.active === false ? 'En pause' : s.next ? `Prochain prélèvement : ${esc(fmtShort(s.next))}` : ''}${s.category ? ` · ${esc(s.category)}` : ''}${exChip(s)}</span></button>
      <span class="amount mono">${eur(s.amount)}<small>/${s.period === 'yearly' ? 'an' : s.period === 'weekly' ? 'sem.' : 'mois'}</small></span></li>`).join('')}</ul></section>`;
  return html;
}

/* ---------- budget ---------- */
let month = null;
/* ---------- banques (Enable Banking) ---------- */
function bankPanel() {
  const conns = S.all('bankconn'), st = S.get('bank-status');
  const total = conns.flatMap(c => c.accounts || []).filter(a => a.balance && a.balance.currency === 'EUR').reduce((s, a) => s + a.balance.amount, 0);
  const days = c => Math.ceil((new Date(c.validUntil) - Date.now()) / 864e5);
  const ago = iso => { if (!iso) return 'jamais'; const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : `il y a ${Math.round(m / 1440)} j`; };
  return `<section class="panel"><div class="panel-h"><h3>Mes comptes</h3>${conns.length ? `<span class="n">${eur(total)}</span>` : ''}</div>
    ${st && st.error && Date.now() - new Date(st.at) < 864e5 ? `<p class="err">${esc(st.error)}</p>` : ''}
    ${conns.length ? `<ul class="list">${conns.flatMap(c => (c.accounts || []).map(a => `<li class="row"><span class="mi-ic sm">${icon('wallet', 16)}</span><span class="row-main"><span class="row-title">${esc(c.aspsp?.name || 'Banque')} · ${esc(a.label)}</span>
      <span class="row-meta">${a.error ? `<span class="late">${esc(a.error)}</span>` : `<span>mis à jour ${esc(ago(c.lastSync))}</span>`}${days(c) <= 14 ? `<span class="late">accord à renouveler ${days(c) <= 0 ? 'maintenant' : `dans ${days(c)} j`}</span>` : ''}</span></span>
      <b class="mono amount">${a.balance ? eur(a.balance.amount) : '—'}</b></li>`)).join('')}</ul>` : '<p class="empty">Connecte ta Caisse d’Épargne et ton Revolut : tes opérations arrivent ici toutes seules, rangées par catégorie. Lecture seule, aucun virement possible.</p>'}
    <div class="acts"><button class="btn sm" data-action="bank-connect">${icon('plus', 14)}${conns.length ? 'Ajouter / renouveler une banque' : 'Connecter une banque'}</button>${conns.length ? `<button class="btn sm ghost" data-action="bank-sync">Synchroniser</button><button class="btn sm ghost" data-action="bank-manage">Gérer</button>` : ''}</div></section>`;
}
async function bankCall(body) {
  if (!S.supa || !S.session) throw new Error('Connecte-toi (Plus > Réglages) pour utiliser la connexion bancaire.');
  const { data, error } = await S.supa.functions.invoke('bank', { body });
  if (error) { let m = 'La connexion bancaire ne répond pas.'; try { const j = await error.context?.json(); if (j?.error) m = j.error; } catch {} throw new Error(m); }
  return data;
}

function renderBudget() {
  const td = today();
  month = month || monthKey(td);
  const st = S.settings();
  const ex = S.all('expense').filter(e => monthKey(e.date || '') === month).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0));
  const real = ex.filter(e => !e.internal);
  const moved = ex.filter(e => e.internal && e.type !== 'in').reduce((a, e) => a + (+e.amount || 0), 0);
  const out = real.filter(e => e.type !== 'in'), inn = real.filter(e => e.type === 'in');
  const sOut = out.reduce((a, e) => a + (+e.amount || 0), 0), sIn = inn.reduce((a, e) => a + (+e.amount || 0), 0);
  const budget = +st.monthlyBudget || 0;
  const subsM = S.all('subscription').filter(s => s.active !== false).reduce((a, s) => a + perMonth(s), 0);
  const byCat = {};
  out.forEach(e => { byCat[e.category || 'Autre'] = (byCat[e.category || 'Autre'] || 0) + (+e.amount || 0); });
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const max = cats.length ? cats[0][1] : 1;
  const pct = budget ? Math.min(100, sOut / budget * 100) : 0;
  let html = `<a class="back" href="#plus">${icon('chev-l', 16)}Plus</a>
    ${bankPanel()}
    <div class="weeknav"><button class="iconbtn sm" data-action="month" data-d="-1" aria-label="Mois précédent">${icon('chev-l', 18)}</button><span class="cap">${esc(fmtMonth(month))}</span><button class="iconbtn sm" data-action="month" data-d="1" aria-label="Mois suivant">${icon('chev-r', 18)}</button></div>
    <div class="stat-row">
      <div class="stat"><b class="mono">${eur(sOut)}</b><span>dépenses</span></div>
      <div class="stat"><b class="mono">${eur(sIn)}</b><span>rentrées</span></div>
      <div class="stat"><b class="mono ${sIn - sOut < 0 ? 'low' : 'good'}">${eur(sIn - sOut)}</b><span>solde du mois</span></div></div>
    <details class="explain"><summary>Comment lire ces chiffres ?</summary>
      <ul>
        <li><b>Dépenses</b> : tout l'argent sorti ce mois-ci, tous comptes confondus (courses, envois à des amis, abonnements…).</li>
        <li><b>Rentrées</b> : tout l'argent reçu ce mois-ci (salaire, virements de la famille, remboursements…).</li>
        <li><b>Solde du mois</b> = rentrées − dépenses. Positif : tu as mis de côté ce mois-ci. Négatif : tu as dépensé plus que tu n'as reçu. Ce n'est pas l'argent sur tes comptes : ça, c'est le total de « Mes comptes » plus haut.</li>
        <li><b>Virements entre tes comptes</b> (Caisse d'Épargne ↔ Revolut, rechargements Top-Up) : l'argent ne fait que changer de poche, il n'est compté ni en dépense ni en rentrée${moved ? ` (ce mois-ci : ${eur(moved)} déplacés)` : ''}.</li>
        <li>Une opération mal classée ? Touche-la et coche ou décoche « Virement entre mes comptes ».</li>
      </ul></details>
    <section class="panel"><div class="panel-h"><h3>Budget mensuel</h3><button class="link" data-action="set-budget">${budget ? 'Modifier' : 'Définir'}</button><button class="link" data-action="set-caps">Par catégorie</button></div>
      ${budget ? `<span class="meter big"><i class="${pct >= 100 ? 'low' : pct >= 80 ? 'mid' : 'good'}" style="width:${pct}%"></i></span><p class="empty">${eur(sOut)} sur ${eur(budget)} · ${sOut <= budget ? `il reste ${eur(budget - sOut)}` : `dépassé de ${eur(sOut - budget)}`}</p>` : '<p class="empty">Fixe un plafond de dépenses pour le mois et suis où tu en es.</p>'}
      ${subsM ? `<p class="hint">Tes abonnements représentent ${eur(subsM)} par mois (non comptés ici s’ils ne sont pas saisis comme dépenses).</p>` : ''}</section>
    <div class="toolbar">${newBtn('expense', 'Ajouter une opération', { date: month === monthKey(td) ? td : month + '-01' })}</div>`;
  if (!ex.length) return html + emptyBox('Rien ce mois-ci', 'Ajoute tes dépenses et tes rentrées au fil de l’eau. Tu verras où part ton argent, catégorie par catégorie.');
  const caps = st.catBudgets || {};
  const capCats = Object.keys(caps).filter(c => +caps[c] > 0 && !byCat[c]).map(c => [c, 0]);
  const allCats = [...cats, ...capCats];
  if (allCats.length) html += `<section class="panel"><div class="panel-h"><h3>Par catégorie</h3><button class="link" data-action="set-caps">Plafonds</button></div><div class="bars">${allCats.map(([c, v]) => {
    const cap = +caps[c] || 0, p = cap ? v / cap * 100 : v / max * 100;
    return `<div class="barrow"><span>${esc(c)}</span><span class="meter"><i class="${cap ? (p >= 100 ? 'low' : p >= 80 ? 'mid' : 'good') : ''}" style="width:${Math.min(100, p)}%"></i></span><b class="mono">${eur(v)}${cap ? `<small> / ${eur(cap)}</small>` : ''}</b></div>`;
  }).join('')}</div>${Object.keys(caps).length ? '' : '<p class="hint">Fixe un plafond par catégorie (ex. Restaurants 120 €) : tu es prévenu à 80 % puis en cas de dépassement.</p>'}</section>`;
  html += `<section class="panel"><div class="panel-h"><h3>Opérations</h3><span class="n">${ex.length}</span></div><ul class="list">${ex.map(e => `<li class="row"><button class="row-main" data-action="edit" data-id="${esc(e.id)}"><span class="row-title">${esc(e.title)}</span><span class="row-meta">${esc(fmtDM(e.date))} · ${esc(e.internal ? 'Entre tes comptes' : e.category || 'Autre')}${e.bank ? ` · <span class="tag">${esc(e.bank)}</span>` : ''}${e.pending ? ' · <span class="pill">en attente</span>' : ''}${exChip(e)}</span></button>${e.internal ? `<span class="amount mono muted" title="Pas compté : virement entre tes comptes">↔ ${eur(e.amount)}</span>` : `<span class="amount mono ${e.type === 'in' ? 'good' : ''}">${e.type === 'in' ? '+' : '−'}${eur(e.amount)}</span>`}</li>`).join('')}</ul></section>`;
  return html;
}

/* ---------- listes ---------- */
function renderLists() {
  const ls_ = S.all('list').sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  let html = `<a class="back" href="#plus">${icon('chev-l', 16)}Plus</a><div class="toolbar">${newBtn('list', 'Nouvelle liste')}</div>`;
  if (!ls_.length) return html + emptyBox('Aucune liste', 'Liste de courses, idées de cadeaux, livres à lire, films à voir, choses à acheter pour l’appart…');
  return html + `<div class="menu">${ls_.map(l => { const e = l.entries || [], left = e.filter(x => !x.d).length; return `<a class="menu-item" href="#liste/${esc(l.id)}"><span class="mi-ic">${icon('list', 20)}</span><span class="row-main"><span class="row-title">${esc(l.title)} ${exChip(l)}</span><span class="row-meta">${left ? plural(left, 'élément') + ' à faire' : e.length ? 'Tout est coché' : 'Vide'}</span></span>${icon('chev-r', 18)}</a>`; }).join('')}</div>`;
}
export function renderList(id) {
  const l = S.get(id);
  if (!l) return emptyBox('Liste introuvable', 'Elle a peut-être été supprimée.', '<a class="btn" href="#listes">Mes listes</a>');
  const e = l.entries || [];
  const order = e.map((x, i) => ({ ...x, i })).sort((a, b) => (a.d ? 1 : 0) - (b.d ? 1 : 0));
  return `<a class="back" href="#listes">${icon('chev-l', 16)}Listes</a>
    <div class="course-head"><h2>${esc(l.title)}</h2><button class="btn ghost sm" data-action="edit" data-id="${esc(id)}">Renommer</button></div>
    <form class="quick" data-quick="list" data-id="${esc(id)}"><input id="quickList" placeholder="Ajouter…" enterkeyhint="done" autocomplete="off" aria-label="Ajouter un élément"><button class="btn" aria-label="Ajouter">${icon('plus', 18)}</button></form>
    <section class="panel">${e.length ? `<ul class="list">${order.map(x => `<li class="row${x.d ? ' done' : ''}"><button class="check${x.d ? ' on' : ''}" data-action="list-toggle" data-id="${esc(id)}" data-i="${x.i}" aria-label="${esc(x.t)}">${icon('check', 14)}</button><span class="row-main"><span class="row-title">${esc(x.t)}</span></span><button class="iconbtn sm ghost" data-action="list-rm" data-id="${esc(id)}" data-i="${x.i}" aria-label="Retirer">${icon('x', 14)}</button></li>`).join('')}</ul>` : '<p class="empty">Liste vide. Ajoute un élément ci-dessus.</p>'}</section>
    ${e.some(x => x.d) ? `<div class="toolbar"><button class="btn ghost sm" data-action="list-clear" data-id="${esc(id)}">Retirer les éléments cochés</button></div>` : ''}`;
}

/* ---------- réglages ---------- */
function renderSettings() {
  const st = S.settings();
  const n = st.notif;
  const ps = pushState();
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
  let acc = '';
  if (!S.supa) acc = `<p class="empty">L’appli fonctionne pour l’instant uniquement sur cet appareil. Pour activer le compte, la synchronisation et les notifications appli fermée, suis le guide « Mise en route » du fichier README.</p>`;
  else if (!S.session) acc = `<form class="auth" id="authForm" novalidate>
      <div class="field"><label for="authEmail">E-mail</label><input id="authEmail" type="email" autocomplete="email" inputmode="email" required></div>
      <div class="field"><label for="authPass">Mot de passe</label><input id="authPass" type="password" autocomplete="current-password" minlength="6" required></div>
      <p class="err" id="authErr" hidden></p>
      <div class="acts"><button class="btn" data-auth="in">Se connecter</button><button class="btn ghost" type="button" data-action="auth-up">Créer mon compte</button><button class="link" type="button" data-action="auth-reset">Mot de passe oublié</button></div></form>`;
  else acc = `<div class="row"><span class="row-main"><span class="row-title">${esc(S.session.user.email)}</span><span class="row-meta">${syncLabel()}</span></span><button class="btn sm ghost" data-action="sync-now">Synchroniser</button></div>
      <div class="acts"><button class="btn sm ghost" data-action="auth-password">Changer mon mot de passe</button><button class="btn sm danger" data-action="auth-out">Se déconnecter</button></div>`;
  const toggle = (k, label) => `<label class="toggle-row"><span>${label}</span><button class="switch" role="switch" aria-checked="${!!n[k]}" data-action="notif-toggle" data-k="${k}"></button></label>`;
  return `<a class="back" href="#plus">${icon('chev-l', 16)}Plus</a>
  <section class="panel"><div class="panel-h"><h3>Compte et synchronisation</h3></div>${acc}</section>
  <section class="panel"><div class="panel-h"><h3>Notifications</h3></div>
    ${!standalone && isIOS ? `<div class="banner">${icon('download', 20)}<div><b>Installe d’abord l’appli</b><span>Sur iPhone, les notifications ne marchent qu’une fois l’appli ajoutée à l’écran d’accueil (voir plus bas).</span></div></div>` : ''}
    <div class="row"><span class="row-main"><span class="row-title">Notifications sur cet appareil</span><span class="row-meta">${esc(ps.label)}</span></span>
      ${ps.canEnable ? '<button class="btn sm" data-action="push-enable">Activer</button>' : ''}${ps.enabled && S.session ? '<button class="btn sm ghost" data-action="push-test">Tester</button>' : ''}</div>
    <div class="field"><label for="digestTime">Résumé du matin à</label><input id="digestTime" type="time" value="${esc(st.digestTime)}" data-change="digest-time"></div>
    <div class="toggles">${toggle('digest', 'Résumé de la journée')}${toggle('events', 'Rendez-vous')}${toggle('goals', 'Objectifs (rappel le dernier jour)')}${toggle('meds', 'Médicaments (à chaque prise)')}${toggle('budget', 'Budget (80 % et dépassement)')}${toggle('calories', 'Bilan calories du soir (21:00)')}${toggle('wird', 'Wird (à l’heure choisie)')}${toggle('reminders', 'Rappels')}${toggle('tasks', 'Tâches avec une heure')}${toggle('courses', 'Cours (15 min avant)')}${toggle('exams', 'Examens (J-7 et veille)')}${toggle('deadlines', 'Papiers et échéances')}${toggle('subs', 'Prélèvements (la veille)')}${toggle('habits', 'Habitudes')}${toggle('routines', 'Routines')}${toggle('review', 'Bilan du dimanche soir')}</div></section>
  <section class="panel"><div class="panel-h"><h3>Verrouillage</h3></div>
    <label class="toggle-row"><span>Demander Face ID à l'ouverture<br><small class="muted">Sur cet appareil. Pas de nouvelle demande si tu reviens en moins d'une minute.</small></span><button class="switch" role="switch" aria-checked="${lockOn()}" data-action="lock-toggle"></button></label></section>
  <section class="panel"><div class="panel-h"><h3>Apparence</h3></div>
    <div class="seg" role="group" aria-label="Thème">${[['auto', 'Automatique'], ['light', 'Clair'], ['dark', 'Sombre']].map(([v, l]) => `<button data-action="theme" data-v="${v}" aria-pressed="${(ls.get('qg-theme', 'auto')) === v}">${l}</button>`).join('')}</div></section>
  <section class="panel"><div class="panel-h"><h3>Installer sur iPhone</h3></div>
    ${standalone ? '<p class="empty">L’appli est installée. Tu peux l’ouvrir depuis ton écran d’accueil.</p>' : `<ol class="steps"><li>Ouvre cette page dans <b>Safari</b>.</li><li>Touche le bouton <b>Partager</b> ${icon('share', 16)} en bas de l’écran.</li><li>Choisis <b>Sur l’écran d’accueil</b>, puis <b>Ajouter</b>.</li><li>Ouvre Mon QG depuis l’icône, connecte-toi, puis active les notifications ici.</li></ol>`}</section>
  <section class="panel"><div class="panel-h"><h3>Mes données</h3></div>
    <div class="acts"><button class="btn sm ghost" data-action="export">${icon('download', 16)}Exporter (JSON)</button><label class="btn sm ghost" for="importFile">${icon('upload', 16)}Importer</label><input type="file" id="importFile" accept="application/json,.json" hidden data-change="import"></div>
    <div class="acts">${S.all().some(i => i.example) ? '<button class="btn sm danger" data-action="clear-examples">Supprimer les exemples</button>' : '<button class="btn sm ghost" data-action="load-examples">Charger des exemples</button>'}</div></section>
  <p class="muted small center">Mon QG · version ${window.QG_VERSION || ''}</p>`;
}
function syncLabel() {
  const s = S.status;
  if (s.state === 'syncing') return 'Synchronisation…';
  if (s.state === 'error') return 'Erreur de synchro : ' + esc(s.error || '');
  if (s.state === 'offline') return 'Hors connexion, les changements partiront au retour du réseau';
  if (s.lastSync) return 'Synchronisé à ' + new Date(s.lastSync).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return 'Connecté';
}

export function renderMoreRoute(route, arg) {
  switch (route) {
    case 'papiers': return renderPapers();
    case 'abonnements': return renderSubs();
    case 'budget': return renderBudget();
    case 'listes': return renderLists();
    case 'liste': return renderList(arg);
    case 'reglages': return renderSettings();
    default: return renderMore();
  }
}

register({
  'bank-connect': async el => {
    el.disabled = true; el.textContent = 'Chargement des banques…';
    let list;
    try { list = (await bankCall({ action: 'aspsps' })).aspsps; } catch (e) { toast(e.message); return; }
    const top = list.filter(a => /caisse d.?[ée]pargne|revolut/i.test(a.name));
    const sheet = openSheet(`<h2>Connecter une banque</h2><p class="muted">Tu vas être redirigé vers ta banque pour donner ton accord (lecture seule). Ensuite, reviens dans Mon QG.</p>
      <div class="field"><label for="bankSearch">Rechercher</label><input id="bankSearch" placeholder="Caisse d'Épargne, Revolut…" autocomplete="off"></div>
      <ul class="list bank-list" id="bankList"></ul><div class="sheet-foot"><span class="spacer"></span><button class="btn ghost" data-c="close">Fermer</button></div>`);
    const draw = q => { const f = (q ? list.filter(a => a.name.toLowerCase().includes(q.toLowerCase())) : [...top, ...list.filter(a => !top.includes(a))]).slice(0, 40);
      sheet.querySelector('#bankList').innerHTML = f.map(a => `<li class="row"><button class="row-main bank-pick" data-name="${esc(a.name)}"><span class="row-title">${esc(a.name)}</span><span class="row-meta">accord valable ${Math.min(180, a.days)} jours${a.beta ? ' · bêta' : ''}</span></button></li>`).join('') || '<p class="empty">Aucune banque trouvée.</p>'; };
    draw('');
    sheet.querySelector('#bankSearch').addEventListener('input', e => draw(e.target.value.trim()));
    sheet.addEventListener('click', async e => {
      if (e.target.closest('[data-c]')) return closeSheet();
      const b = e.target.closest('.bank-pick'); if (!b) return;
      b.disabled = true; b.querySelector('.row-meta').textContent = 'Ouverture de ta banque…';
      try { const { url } = await bankCall({ action: 'start', aspsp: b.dataset.name }); location.href = url; }
      catch (err) { toast(err.message); b.disabled = false; }
    });
  },
  'bank-sync': async el => {
    el.disabled = true; el.textContent = 'Synchronisation…';
    try { const r = await bankCall({ action: 'sync' }); toast(r.added ? `${plural(r.added, 'nouvelle opération')}` : 'Tout est à jour'); await S.sync(); }
    catch (e) { toast(e.message); }
  },
  'bank-manage': () => {
    const conns = S.all('bankconn');
    const sheet = openSheet(`<h2>Mes banques connectées</h2><ul class="list">${conns.map(c => `<li class="row"><span class="row-main"><span class="row-title">${esc(c.aspsp?.name || 'Banque')}</span><span class="row-meta">${plural((c.accounts || []).length, 'compte')} · accord jusqu’au ${esc(new Date(c.validUntil).toLocaleDateString('fr-FR'))}</span></span><button class="btn sm danger" data-disc="${esc(c.id)}">Déconnecter</button></li>`).join('')}</ul>
      <div><button class="btn sm ghost" data-hist="1">Récupérer l’historique le plus ancien possible</button></div>
      <p class="hint">Déconnecter révoque l’accès chez Enable Banking. Les opérations déjà importées restent dans ton budget. L’historique disponible dépend de ta banque (souvent plus long juste après avoir donné ton accord).</p><div class="sheet-foot"><span class="spacer"></span><button class="btn ghost" data-c="close">Fermer</button></div>`);
    sheet.addEventListener('click', async e => {
      if (e.target.closest('[data-c]')) return closeSheet();
      const h = e.target.closest('[data-hist]');
      if (h) {
        h.disabled = true; h.textContent = 'Récupération… (jusqu’à une minute)';
        try { const r = await bankCall({ action: 'history' }); const parts = Object.entries(r).map(([n, x]) => `${n} : +${x.added}${x.oldest ? `, depuis le ${new Date(x.oldest + 'T12:00').toLocaleDateString('fr-FR')}` : ''}`); toast(parts.join(' · ') || 'Rien de plus'); await S.sync(); }
        catch (err) { toast(err.message); }
        h.disabled = false; h.textContent = 'Récupérer l’historique le plus ancien possible'; return;
      }
      const b = e.target.closest('[data-disc]'); if (!b) return;
      if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = 'Confirmer'; return; }
      try { await bankCall({ action: 'disconnect', id: b.dataset.disc }); closeSheet(); toast('Banque déconnectée'); await S.sync(); } catch (err) { toast(err.message); }
    });
  },
  'toggle-deadline': async el => {
    const d = S.get(el.dataset.id); if (!d) return;
    if (!d.done && d.recur) {
      const next = nextAfter(d.date, d.recur);
      await S.save({ ...d, date: next, lastDone: today() });
      toast(`Fait. Prochaine échéance : ${fmtDMY(next)}`);
    } else await S.save({ ...d, done: !d.done, doneAt: d.done ? null : new Date().toISOString() });
  },
  'month': el => { const d = +el.dataset.d; month = addMonths((month || monthKey(today())) + '-01', d).slice(0, 7); },
  'sub-detect-add': async el => {
    const x = JSON.parse(el.dataset.v);
    const title = x.title.replace(/\b(PRLV SEPA|PRLV|CB|CARTE)\b/gi, '').replace(/\s+/g, ' ').trim();
    await S.save({ kind: 'subscription', title, amount: x.amount, period: 'monthly', anchor: x.anchor, category: x.cat, active: true });
    toast(`${title} ajouté aux abonnements`);
  },
  'sub-detect-ignore': async el => { const st = S.settings(); await S.updateSettings({ subIgnore: [...new Set([...(st.subIgnore || []), el.dataset.k])] }); },
  'set-caps': () => {
    const caps = S.settings().catBudgets || {};
    openForm({ title: 'Plafonds par catégorie', intro: '<p class="muted">Laisse vide pour ne pas fixer de plafond. Notification à 80 % puis en cas de dépassement (le soir, à 19 h).</p>',
      values: Object.fromEntries(EXP_OUT.map(c => [c, caps[c] || ''])),
      fields: EXP_OUT.map(c => ({ k: c, label: `${c} (€/mois)`, type: 'number', step: '10', min: 0, optional: true })),
      onSubmit: async v => { await S.updateSettings({ catBudgets: Object.fromEntries(Object.entries(v).filter(([, x]) => +x > 0).map(([k, x]) => [k, +x])) }); toast('Plafonds enregistrés'); } });
  },
  'set-budget': () => openForm({ title: 'Budget mensuel', values: { monthlyBudget: S.settings().monthlyBudget || '' }, fields: [{ k: 'monthlyBudget', label: 'Plafond de dépenses par mois (€)', type: 'number', step: '10', min: 0, full: true }], onSubmit: async v => { await S.updateSettings({ monthlyBudget: v.monthlyBudget || 0 }); } }),
  'list-toggle': async el => { const l = S.get(el.dataset.id); if (!l) return; const e = (l.entries || []).slice(); const i = +el.dataset.i; e[i] = { ...e[i], d: !e[i].d }; await S.save({ ...l, entries: e }); },
  'list-rm': async el => { const l = S.get(el.dataset.id); if (!l) return; const e = (l.entries || []).filter((_, i) => i !== +el.dataset.i); await S.save({ ...l, entries: e }); },
  'list-clear': async el => { const l = S.get(el.dataset.id); if (l) await S.save({ ...l, entries: (l.entries || []).filter(x => !x.d) }); },
  'auth-up': async () => authDo('up'),
  'auth-reset': async () => {
    const email = document.getElementById('authEmail')?.value.trim();
    if (!email) return authErr('Saisis ton e-mail, puis touche « Mot de passe oublié ».');
    try { await S.resetPassword(email); toast('E-mail de réinitialisation envoyé'); } catch (e) { authErr(e.message); }
  },
  'auth-password': () => openPasswordForm(),
  'lock-toggle': async () => { if (lockOn()) await disableLock(); else await enableLock(); },
  'auth-out': async () => { if (await confirmSheet('Se déconnecter ?', 'Les données de ce téléphone seront effacées. Elles restent sur ton compte et reviendront à la prochaine connexion.', 'Se déconnecter')) { await S.signOut(); toast('Déconnecté'); } },
  'sync-now': () => S.sync(),
  'push-enable': async () => { try { await enablePush(); toast('Notifications activées sur cet appareil'); } catch (e) { toast(e.message || String(e)); } },
  'push-test': async () => { try { await sendTest(); toast('Notification de test envoyée'); } catch (e) { toast(e.message || 'Le test a échoué'); } },
  'notif-toggle': async el => { const n = S.settings().notif; await S.updateSettings({ notif: { ...n, [el.dataset.k]: !n[el.dataset.k] } }); },
  'digest-time': async el => { if (el.value) await S.updateSettings({ digestTime: el.value }); },
  'theme': el => { ls.set('qg-theme', el.dataset.v); window.applyTheme(); },
  'export': () => {
    const data = JSON.stringify({ app: 'mon-qg', exportedAt: new Date().toISOString(), items: S.all().map(({ _u, _s, ...i }) => i) }, null, 2);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    a.download = `mon-qg-${today()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
  'import': async el => {
    const f = el.files && el.files[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      const items = (j.items || []).filter(i => i && i.id && i.kind);
      if (!items.length) throw new Error('Aucun élément trouvé dans ce fichier.');
      if (!(await confirmSheet('Importer ces données ?', `${plural(items.length, 'élément')} seront ajoutés ou remplacés.`, 'Importer', false))) return;
      await S.saveMany(items);
      toast(`${plural(items.length, 'élément')} importé${items.length > 1 ? 's' : ''}`);
    } catch (e) { toast('Import impossible : ' + (e.message || 'fichier illisible')); }
    el.value = '';
  },
  'load-examples': async el => { if (el) el.disabled = true; await loadExamples(); toast('Exemples chargés. Tu peux les supprimer dans Réglages.'); },
  'clear-examples': async () => {
    if (!(await confirmSheet('Supprimer les exemples ?', 'Seuls les éléments marqués « exemple » seront supprimés.', 'Supprimer'))) return;
    await S.removeMany(S.all().filter(i => i.example).map(i => i.id)); toast('Exemples supprimés');
  },
});

const PW_ERR = {
  'New password should be different from the old password.': 'Le nouveau mot de passe doit être différent de l’ancien.',
  'Auth session missing!': 'Ta session a expiré : reconnecte-toi, puis recommence.',
};
export function openPasswordForm(recovery = false) {
  openForm({
    title: recovery ? 'Choisis un nouveau mot de passe' : 'Changer mon mot de passe',
    intro: '<p class="hint">Au moins 10 caractères. Idéalement une phrase facile à retenir pour toi, que tu n’utilises nulle part ailleurs.</p>',
    fields: [
      { k: 'pw', label: 'Nouveau mot de passe', type: 'password', required: true, full: true },
      { k: 'pw2', label: 'Confirme le nouveau mot de passe', type: 'password', required: true, full: true },
    ],
    submitLabel: 'Enregistrer',
    onSubmit: async v => {
      if ((v.pw || '').length < 10) return 'Le mot de passe doit faire au moins 10 caractères.';
      if (v.pw !== v.pw2) return 'Les deux mots de passe ne sont pas identiques.';
      try { await S.changePassword(v.pw); } catch (e) { const m = String(e.message || e); return PW_ERR[m] || (/at least (\d+)/.test(m) ? `Le mot de passe doit faire au moins ${m.match(/at least (\d+)/)[1]} caractères.` : m); }
      toast('Mot de passe modifié');
    },
  });
}

function authErr(m) { const e = document.getElementById('authErr'); if (e) { e.textContent = m; e.hidden = false; } else toast(m); }
const FR_ERR = { 'Invalid login credentials': 'E-mail ou mot de passe incorrect.', 'Email not confirmed': 'Confirme d’abord ton adresse grâce à l’e-mail reçu, puis reviens te connecter.', 'User already registered': 'Un compte existe déjà avec cet e-mail. Connecte-toi.', 'Signups not allowed for this instance': 'Les inscriptions sont fermées : Mon QG est réservé à son propriétaire. Connecte-toi avec ton compte.' };
export async function authDo(mode) {
  const email = document.getElementById('authEmail')?.value.trim(), pass = document.getElementById('authPass')?.value;
  if (!email || !pass) return authErr('Saisis ton e-mail et ton mot de passe.');
  if (pass.length < 6) return authErr('Le mot de passe doit faire au moins 6 caractères.');
  try {
    if (mode === 'up') {
      const r = await S.signUp(email, pass);
      if (!r.session) toast('Compte créé. Confirme ton adresse avec l’e-mail reçu, puis connecte-toi.');
      else toast('Compte créé, bienvenue');
    } else { await S.signIn(email, pass); toast('Connecté'); }
  } catch (e) { authErr(FR_ERR[e.message] || e.message); }
}
