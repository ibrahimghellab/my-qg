import * as S from '../store.js';
import { esc, icon, today, fmtShort, fmtDM, fmtDMY, fmtMonth, monthKey, eur, plural, toast, ls } from '../util.js';
import { addDays, addMonths, diffDays, nextOccurrence, nextAfter, refunds, netAmount } from '../schedule.js';
import { EXP_OUT } from '../kinds.js';
import { emptyBox, newBtn, jLabel, exChip } from './common.js';
import { openForm, confirmSheet, openSheet, closeSheet } from '../ui.js';
import { register } from '../actions.js';
import { enablePush, pushState, sendTest, resetPush } from '../push.js';
import { loadExamples } from '../examples.js';
import { activeOffers, newOffers } from './offers.js';
import { programs, weekCount, liveSession } from './gym.js';
import { targets, dayTotals } from './health.js';
import { lockOn, enableLock, disableLock } from '../lock.js';
import { wirdStarted, plan } from './wird.js';

const SKINS = [
  ['papier', 'Papier', 'Crème, filets fins, vert sauge', ['#F7F5F0', '#1D1C1A', '#3D6B55']],
  ['brume', 'Brume', 'Cartes douces, indigo', ['#F3F4F7', '#FFFFFF', '#4C56C9']],
  ['nuit', 'Nuit calme', 'Sombre, chiffres à empattements, sable', ['#111315', '#1B1E21', '#D9BC8C']],
  ['classique', 'Classique', 'L’ancien style de l’appli', ['#F1F3F7', '#FFFFFF', '#3348D8']],
];

/* ---------- menu ---------- */
export function renderMore() {
  const mods = modules(), pins = ls.get('qg-pins', DEFAULT_PINS).filter(id => mods.some(m => m.id === id));
  const tile = m => `<a class="mod-tile" href="#${m.id}"><span class="mt-top"><span class="mt-ic">${icon(m.ic, 20)}</span>${m.badge ? `<span class="mt-badge">${esc(String(m.badge))}</span>` : ''}</span><span><b>${esc(m.title)}</b><br><span class="mt-sub">${esc(m.sub)}</span></span></a>`;
  const item = m => `<a class="menu-item" href="#${m.id}"><span class="mi-ic">${icon(m.ic, 20)}</span><span class="row-main"><span class="row-title">${esc(m.title)}${m.badge ? ` <span class="pill warn">${esc(String(m.badge))}</span>` : ''}</span><span class="row-meta">${esc(m.sub)}</span></span>${icon('chev-r', 18)}</a>`;
  const rest = mods.filter(m => !pins.includes(m.id));
  return `${pins.length ? `<div class="mod-label">Épinglés<button class="link" data-action="mod-pins">Personnaliser</button></div><div class="mod-pins">${pins.map(id => tile(mods.find(m => m.id === id))).join('')}</div>` : ''}
    <div class="mod-label">${pins.length ? 'Tous les modules' : 'Modules'}${pins.length ? '' : '<button class="link" data-action="mod-pins">Épingler</button>'}</div>
    <div class="menu">${rest.map(item).join('')}</div>
    <div class="menu">${item({ id: 'reglages', ic: 'settings', title: 'Réglages', sub: S.session ? `Thème, synchro · ${S.session.user.email}` : 'Thème, notifications, données' })}</div>`;
}
const DEFAULT_PINS = ['sante', 'salle', 'offres', 'etudes'];
/** Les modules de l'appli, avec un résumé du jour. */
function modules() {
  const td = today();
  const dl = S.all('deadline').filter(d => !d.done && d.date && diffDays(td, d.date) <= 30).length;
  const monthly = S.all('subscription').filter(s => s.active !== false).reduce((a, s) => a + perMonth(s), 0);
  const spent = S.all('expense').filter(e => e.type !== 'in' && monthKey(e.date || '') === monthKey(td)).reduce((a, e) => a + (+e.amount || 0), 0);
  const nOff = activeOffers().length, nNew = newOffers().length, nStu = S.all('cplstudent').filter(x => x.active !== false).length;
  const ht = targets(), hd = dayTotals(td);
  const exam = S.all('exam').filter(e => e.date >= td).sort((a, b) => a.date.localeCompare(b.date))[0];
  const hw = S.all('task').filter(t => !t.done && t.courseId).length;
  const out = [];
  if (S.get('completude-status') || nOff) out.push({ id: 'offres', ic: 'search', title: 'Complétude', badge: nNew || '', sub: [nNew ? `${nNew} nouvelle${nNew > 1 ? 's' : ''}` : nOff ? plural(nOff, 'offre') : 'aucune offre', nStu ? plural(nStu, 'élève') : ''].filter(Boolean).join(' · ') });
  out.push({ id: 'sante', ic: 'leaf', title: 'Santé', sub: ht ? `reste ${Math.round(ht.target + hd.sport - hd.kcal)} kcal` : hd.meals.length ? `${Math.round(hd.kcal)} kcal aujourd'hui` : 'Repas, médicaments, poids' });
  out.push({ id: 'salle', ic: 'flame', title: 'Salle', sub: liveSession() ? 'Séance en cours' : programs().length ? `${weekCount()} / ${+(S.get('goal-salle')?.target) || 3} cette semaine` : 'Programmes, séries, charges' });
  out.push({ id: 'etudes', ic: 'book', title: 'Études', sub: exam ? `examen ${diffDays(td, exam.date) === 0 ? "aujourd'hui" : 'J-' + diffDays(td, exam.date)}` : hw ? plural(hw, 'devoir') : S.all('course').length ? plural(S.all('course').length, 'matière') : 'Cours, notes, fiches' });
  if (wirdStarted()) { const p = plan(td); out.push({ id: 'wird', ic: 'book', title: 'Wird', sub: p.revDone ? 'révision faite' : `partie ${p.rev.key} à réciter` }); }
  out.push({ id: 'questions', ic: 'book', title: 'Questions religieuses', sub: S.all('qa').length ? plural(S.all('qa').length, 'question') : 'Question, réponse, source' });
  out.push({ id: 'papiers', ic: 'file', title: 'Papiers et échéances', sub: dl ? `${plural(dl, 'échéance')} dans les 30 jours` : 'Papiers à renouveler' });
  out.push({ id: 'abonnements', ic: 'repeat', title: 'Abonnements', sub: S.all('subscription').length ? `${eur(monthly)} par mois` : 'Ce que tu paies chaque mois' });
  out.push({ id: 'budget', ic: 'wallet', title: 'Budget', sub: `${eur(spent)} en ${fmtMonth(monthKey(td)).split(' ')[0]}` });
  out.push({ id: 'listes', ic: 'list', title: 'Listes', sub: S.all('list').length ? plural(S.all('list').length, 'liste') : 'Courses, idées, à lire…' });
  return out;
}
function pinsSheet() {
  const pins = ls.get('qg-pins', DEFAULT_PINS);
  openSheet(`<h2>Modules épinglés</h2><p class="muted">Ils s'affichent en grandes tuiles en haut de Modules, dans cet ordre.</p>
    <ul class="list">${modules().map(m => `<li class="row"><span class="row-main"><span class="row-title">${esc(m.title)}</span></span><button class="switch" role="switch" aria-checked="${pins.includes(m.id)}" aria-label="Épingler ${esc(m.title)}" data-action="mod-pin" data-id="${m.id}"></button></li>`).join('')}</ul>
    <div class="acts"><button class="btn" data-action="close-sheet">Terminé</button></div>`);
}

/* ---------- papiers ---------- */
function renderPapers() {
  const td = today();
  const ds = S.all('deadline').sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  let html = `<a class="back" href="#plus">${icon('chev-l', 16)}Modules</a><div class="toolbar">${newBtn('deadline', 'Nouvelle échéance')}</div>`;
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
/** Dernier prélèvement réellement passé à la banque pour un abonnement (nom sur le relevé + montant proche). */
export function lastDebit(sub, since = addDays(today(), -75)) {
  const keys = [sub.match, sub.title].map(merchant).filter(Boolean), amt = +sub.amount || 0;
  return S.all('expense').filter(e => e.source === 'bank' && e.type !== 'in' && e.date >= since && Math.abs((+e.amount || 0) - amt) <= Math.max(1, amt * 0.2))
    .filter(e => { const k = merchant(e.party || e.title); return k && keys.some(m => k.includes(m) || m.includes(k)); })
    .sort((a, b) => b.date.localeCompare(a.date))[0] || null;
}
/** Recale la date de chaque abonnement sur son dernier vrai prélèvement (les rappels de la veille suivent). */
let subSyncDay = '';
export async function syncSubsFromBank() {
  const td = today(); if (subSyncDay === td) return; subSyncDay = td;
  for (const s of S.all('subscription')) {
    if (s.active === false || !s.anchor) continue;
    const d = lastDebit(s); if (!d) continue;
    if (d.date !== s.anchor || s.lastPaid !== d.date) await S.save({ ...s, anchor: d.date, lastPaid: d.date });
  }
}
const perMonth = s => s.period === 'yearly' ? (+s.amount || 0) / 12 : s.period === 'weekly' ? (+s.amount || 0) * 52 / 12 : (+s.amount || 0);
/* ---------- objectifs d'épargne ---------- */
const sgSaved = g => (+g.start || 0) + (g.log || []).reduce((a, x) => a + (+x.a || 0), 0);
function sgMonthly(g) {
  if (!g.deadline) return 0;
  const left = (+g.target || 0) - sgSaved(g); if (left <= 0) return 0;
  const td = today(), months = Math.max(1, (+g.deadline.slice(0, 4) - +td.slice(0, 4)) * 12 + (+g.deadline.slice(5, 7) - +td.slice(5, 7)) + (g.deadline.slice(8) >= td.slice(8) ? 0 : 0));
  return left / months;
}
const SG_GRAD = ['#0f766e,#22d3ee', '#7c3aed,#f472b6', '#b45309,#facc15', '#1d4ed8,#60a5fa', '#be123c,#fb923c', '#15803d,#a3e635'];
function goalsPanel() {
  const gs = S.all('savegoal').sort((a, b) => (sgSaved(a) >= a.target) - (sgSaved(b) >= b.target) || (a.deadline || '9').localeCompare(b.deadline || '9'));
  const need = gs.reduce((a, g) => a + sgMonthly(g), 0);
  return `<section class="panel"><div class="panel-h"><h3>Objectifs</h3>${need ? `<span class="n">${eur(need)}/mois</span>` : ''}</div>
    ${gs.length ? `<div class="sg-list">${gs.map((g, i) => {
      const s = sgSaved(g), p = Math.min(100, Math.round(s / (+g.target || 1) * 100)), m = sgMonthly(g), done = s >= g.target;
      const bg = g.photo ? `background-image:linear-gradient(180deg,rgba(0,0,0,.35),rgba(0,0,0,.05) 45%,rgba(0,0,0,.55)),url(${g.photo})` : `background-image:linear-gradient(135deg,${SG_GRAD[(g.title || '').length % SG_GRAD.length]})`;
      return `<div class="sg-card" style="${bg}"><button class="sg-hit" data-action="edit" data-id="${esc(g.id)}" aria-label="Modifier ${esc(g.title)}"></button>
        <div class="sg-top"><b>${esc(g.title)}</b><span>Objectif de ${eur(g.target)}${g.deadline ? ` · ${esc(fmtShort(g.deadline))}` : ''}</span></div>
        <div class="sg-bot"><div><b class="mono">${eur(s)}</b><span>${done ? 'objectif atteint 🎉' : `déjà épargnés${m ? ` · ${eur(m)}/mois pour y arriver` : ''}`}</span></div><span class="sg-pct">${p} %</span></div>
        <span class="sg-bar"><i style="width:${p}%"></i></span>
        <div class="sg-acts"><button class="btn sm" data-action="sg-add" data-id="${esc(g.id)}">${icon('plus', 14)}Ajouter</button><label class="btn sm ghost">Photo<input type="file" accept="image/*" data-change="sg-photo" data-id="${esc(g.id)}" hidden></label></div></div>`;
    }).join('')}</div>` : '<p class="hint">Voyage, permis, ordinateur… Donne-toi un montant, une date et une photo : tu vois ta progression et combien mettre de côté chaque mois.</p>'}
    <div class="acts">${newBtn('savegoal', 'Ajouter un objectif')}</div></section>`;
}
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

/* ---------- plan du mois : salaire → enveloppes → ce qui reste = épargne ---------- */
const CAT_COL = { Logement: '#9a7b2f', Courses: '#2f9e8f', Transport: '#3a5bd9', Loisirs: '#d9822b', Santé: '#d94f70', Études: '#6b8e23', Restaurants: '#c8553d', Shopping: '#8e44ad', Abonnements: '#5c7cfa', Autre: '#8a8f98', Épargne: '#3f9a5a' };
const catCol = c => CAT_COL[c] || '#8a8f98';
const PLAN_CATS = EXP_OUT.filter(c => c !== 'Abonnements');
// Salaire : la plus grosse rentrée qui revient chaque mois depuis la même source.
export function detectSalary() {
  const td = today(), since = addMonths(td.slice(0, 7) + '-01', -4), g = {};
  S.all('expense').filter(e => e.type === 'in' && !e.internal && e.date >= since && +e.amount >= 300).forEach(e => { const k = merchant(e.party || e.title); if (k) (g[k] ||= []).push(e); });
  let best = null;
  Object.entries(g).forEach(([k, es]) => {
    const months = new Set(es.map(e => e.date.slice(0, 7)));
    if (months.size < 2) return;
    const amts = es.map(e => +e.amount).sort((a, b) => a - b), med = amts[Math.floor(amts.length / 2)];
    const last = es.sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!best || med > best.amount) best = { key: k, amount: Math.round(med), day: +last.date.slice(8), title: last.title };
  });
  return best;
}
const subsTotal = () => S.all('subscription').filter(s => s.active !== false).reduce((a, s) => a + perMonth(s), 0);
function planOf(st = S.settings()) {
  const p = st.budgetPlan; if (!p || !(+p.income > 0)) return null;
  const caps = st.catBudgets || {}, subs = subsTotal();
  const parts = [['Abonnements', subs], ...PLAN_CATS.filter(c => +caps[c] > 0).map(c => [c, +caps[c]])].filter(([, v]) => v > 0);
  const spent = parts.reduce((a, [, v]) => a + v, 0);
  return { income: +p.income, payDay: +p.payDay || 0, parts, spent, save: +p.income - spent };
}
// Anneau segmenté (SVG) : chaque part en couleur, le reste en gris clair.
function ring(parts, total, center, size = 132) {
  const r = 52, C = 2 * Math.PI * r; let off = 0;
  const segs = parts.filter(([, v]) => v > 0).map(([c, v]) => { const len = Math.min(v / total, 1 - off / C) * C; const s = `<circle r="${r}" cx="60" cy="60" style="fill:none;stroke:${catCol(c)};stroke-width:12;stroke-dasharray:${Math.max(0, len - 1.5)} ${C};stroke-dashoffset:${-off}"/>`; off += len; return s; }).join('');
  return `<div class="bring" style="width:${size}px;height:${size}px"><svg viewBox="0 0 120 120"><g transform="rotate(-90 60 60)"><circle r="${r}" cx="60" cy="60" style="fill:none;stroke:var(--surface-2);stroke-width:12"/>${segs}</g></svg><div class="bring-c">${center}</div></div>`;
}
function planPanel(sOut, sIn, byCat) {
  const p = planOf();
  if (!p) {
    const sal = detectSalary();
    return `<section class="panel plan-cta"><div class="panel-h"><h3>Planifie ton mois</h3></div><p class="hint">Pars de ton salaire${sal ? ` (≈ ${eur(sal.amount)} détectés)` : ''}, donne une enveloppe à chaque poste (abonnements, transport, courses…) : ce qui reste, c’est ton épargne prévue.</p><div class="acts"><button class="btn sm" data-action="plan-month">${icon('plus', 14)}Faire mon plan</button></div></section>`;
  }
  const rest = p.save, realSave = sIn - sOut, planned = new Map(p.parts);
  // Épargne en vue : revenu prévu − (pour chaque enveloppe, le plus grand entre l'enveloppe et ce qui est déjà dépensé) − les dépenses hors plan.
  const outside = Object.entries(byCat).filter(([c]) => !planned.has(c)).reduce((a, [, v]) => a + v, 0);
  const proj = p.income - [...planned].reduce((a, [c, v]) => a + Math.max(v, byCat[c] || 0), 0) - outside;
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const bar = sOut ? `<div class="stackbar">${cats.map(([c, v]) => `<i style="flex:${v};background:${catCol(c)}" title="${esc(c)}"></i>`).join('')}${realSave > 0 ? `<i style="flex:${realSave};background:${catCol('Épargne')}" title="Épargne"></i>` : ''}</div>
    <div class="legend">${cats.slice(0, 6).map(([c, v]) => `<span><i style="background:${catCol(c)}"></i>${esc(c)} ${eur(v)}</span>`).join('')}${realSave > 0 ? `<span><i style="background:${catCol('Épargne')}"></i>Épargne ${eur(realSave)}</span>` : ''}</div>` : '';
  return `<section class="panel"><div class="panel-h"><h3>Plan du mois</h3><button class="link" data-action="plan-month">Modifier</button></div>
    <div class="plan-top">${ring(p.parts, p.income, `<b class="mono ${rest < 0 ? 'low' : 'good'}">${eur(rest)}</b><span>${rest < 0 ? 'manquent' : 'épargne prévue'}</span>`)}
      <ul class="plan-list"><li><span>Revenu prévu</span><b class="mono">${eur(p.income)}</b></li>${p.parts.map(([c, v]) => `<li><span><i style="background:${catCol(c)}"></i>${esc(c)}</span><b class="mono">${eur(v)}</b></li>`).join('')}</ul></div>
    ${(() => { const need = S.all('savegoal').reduce((a, g) => a + sgMonthly(g), 0); return need ? `<p class="hint">Tes objectifs demandent ${eur(need)} par mois : ${need <= rest ? `ton épargne prévue suffit (il reste ${eur(rest - need)})` : `il manque ${eur(need - rest)}, réduis une enveloppe ou repousse une date`}.</p>` : ''; })()}
    <div class="split2"><div><span>Dépensé</span><b class="mono">${eur(sOut)}</b><small>${Math.round(sOut / (p.spent || 1) * 100)} % des ${eur(p.spent)} prévus</small></div><div><span>Épargne en vue</span><b class="mono ${proj < 0 ? 'low' : 'good'}">${eur(proj)}</b><small>si tu restes dans tes enveloppes · objectif ${eur(rest)}</small></div></div>
    ${bar}</section>`;
}
// Calendrier du mois : prélèvements prévus, salaire, et ce qui est vraiment passé.
function monthEvents(mk) {
  const start = mk + '-01', end = addMonths(start, 1), td = today(), ev = {};
  const push = (d, x) => (ev[d] ||= []).push(x);
  S.all('subscription').filter(s => s.active !== false && s.anchor).forEach(s => {
    let d = nextOccurrence(s.anchor, s.period || 'monthly', start);
    for (let i = 0; d && d < end && i < 6; i++) { push(d, { t: s.title, a: -(+s.amount || 0), c: 'Abonnements', sub: true }); d = nextOccurrence(s.anchor, s.period || 'monthly', addDays(d, 1)); }
  });
  const real = S.all('expense').filter(e => monthKey(e.date || '') === mk && !e.internal);
  real.filter(e => e.type === 'in' && +e.amount >= 50).forEach(e => push(e.date, { t: e.title, a: +e.amount, c: e.category || 'Autre', inc: true, done: true }));
  const p = planOf(), sal = detectSalary();
  if (p && p.payDay && !real.some(e => e.type === 'in' && +e.amount >= p.income * 0.6)) {
    const last = new Date(+mk.slice(0, 4), +mk.slice(5, 7), 0).getDate();
    push(`${mk}-${String(Math.min(p.payDay, last)).padStart(2, '0')}`, { t: sal?.title || 'Salaire', a: p.income, c: 'Salaire', inc: true });
  }
  return ev;
}
function monthCal(mk) {
  const ev = monthEvents(mk), td = today(), start = mk + '-01';
  const lead = (new Date(start + 'T12:00').getDay() + 6) % 7, days = new Date(+mk.slice(0, 4), +mk.slice(5, 7), 0).getDate();
  const spentDay = {}; S.all('expense').filter(e => monthKey(e.date || '') === mk && !e.internal && e.type !== 'in').forEach(e => { spentDay[e.date] = (spentDay[e.date] || 0) + (+e.amount || 0); });
  const toCome = Object.entries(ev).filter(([d]) => d >= td).flatMap(([, xs]) => xs).filter(x => x.sub).reduce((a, x) => a - x.a, 0);
  let cells = '<span class="bc-h">L</span><span class="bc-h">M</span><span class="bc-h">M</span><span class="bc-h">J</span><span class="bc-h">V</span><span class="bc-h">S</span><span class="bc-h">D</span>' + '<span></span>'.repeat(lead);
  for (let i = 1; i <= days; i++) {
    const d = `${mk}-${String(i).padStart(2, '0')}`, xs = ev[d] || [];
    const chip = xs.length ? xs.slice(0, 2).map(x => `<em class="${x.a > 0 ? 'in' : ''}" style="--c:${x.inc ? catCol('Épargne') : catCol(x.c)}">${x.a > 0 ? '+' : '−'}${Math.round(Math.abs(x.a))}</em>`).join('') : '';
    cells += `<button class="bc-d${d === td ? ' today' : ''}${d < td ? ' past' : ''}" data-action="budget-day" data-d0="${d}"><span>${i}</span>${chip}${spentDay[d] && !xs.length ? `<small>${Math.round(spentDay[d])}</small>` : ''}</button>`;
  }
  return `<section class="panel"><div class="panel-h"><h3>Calendrier du mois</h3>${mk === monthKey(td) && toCome ? `<span class="n">${eur(toCome)} à venir</span>` : ''}</div>
    <div class="bcal">${cells}</div><p class="hint">Pastilles : prélèvements prévus (abonnements) et rentrées. Petit chiffre gris : ce que tu as dépensé ce jour-là. Touche un jour pour le détail.</p></section>`;
}
function renderSubs() {
  const td = today(); setTimeout(syncSubsFromBank, 0);
  const subs = S.all('subscription').map(s => ({ ...s, next: nextOccurrence(s.anchor, s.period || 'monthly', td) })).sort((a, b) => (a.active === false) - (b.active === false) || (a.next || '').localeCompare(b.next || ''));
  let html = `<a class="back" href="#plus">${icon('chev-l', 16)}Modules</a>`;
  if (!subs.length) return html + detectedPanel() + `<div class="toolbar">${newBtn('subscription', 'Nouvel abonnement')}</div>` + emptyBox('Aucun abonnement', 'Forfait mobile, streaming, salle de sport, assurance… Vois combien tu dépenses vraiment chaque mois et sois prévenu la veille de chaque prélèvement.');
  const active = subs.filter(s => s.active !== false);
  const m = active.reduce((a, s) => a + perMonth(s), 0);
  html += `<div class="avg-hero"><span class="eyebrow">Total des abonnements actifs</span><b class="mono">${eur(m)}</b><span class="muted">par mois, soit ${eur(m * 12)} par an</span></div>
    ${detectedPanel()}<div class="toolbar">${newBtn('subscription', 'Nouvel abonnement')}</div>
    <section class="panel"><ul class="list">${subs.map(s => `<li class="row${s.active === false ? ' off' : ''}"><button class="row-main" data-action="edit" data-id="${esc(s.id)}"><span class="row-title">${esc(s.title)}</span>
      <span class="row-meta">${s.active === false ? 'En pause' : s.next ? `Prochain : ${esc(fmtShort(s.next))}` : ''}${s.active !== false && s.lastPaid ? ` · <span class="good-txt">passé le ${esc(fmtDM(s.lastPaid))} ✓</span>` : ''}${s.category ? ` · ${esc(s.category)}` : ''}${exChip(s)}</span></button>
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

function opAmount(e, R) {
  const r = R.get(e.id);
  if (e.internal) return `<span class="amount mono muted" title="Pas compté : virement entre tes comptes">↔ ${eur(e.amount)}</span>`;
  if (r?.of) return `<span class="amount mono muted" title="Pas compté : remboursement">↩ ${eur(e.amount)}</span>`;
  if (r) { const n = netAmount(e, R); return n < 0.01 ? `<span class="amount mono muted" title="Remboursée en entier"><s>${eur(e.amount)}</s></span>` : `<span class="amount mono"><s class="muted">${eur(e.amount)}</s> −${eur(n)}</span>`; }
  return `<span class="amount mono ${e.type === 'in' ? 'good' : ''}">${e.type === 'in' ? '+' : '−'}${eur(e.amount)}</span>`;
}
function refTag(e, R) {
  const r = R.get(e.id); if (!r) return '';
  if (r.of) { const o = S.get(r.of); return ` · <span class="pill ok">rembourse ${esc((o?.title || 'une dépense').slice(0, 24))}</span>`; }
  return ` · <span class="pill ok">${r.refunded >= +e.amount - 0.01 ? 'remboursé' : `remboursé ${eur(r.refunded)}`}</span>`;
}
function renderBudget() {
  const td = today(); setTimeout(syncSubsFromBank, 0);
  month = month || monthKey(td);
  const st = S.settings();
  const ex = S.all('expense').filter(e => monthKey(e.date || '') === month).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0));
  const R = refunds(S.all('expense')), net = e => netAmount(e, R);
  const real = ex.filter(e => !e.internal);
  const moved = ex.filter(e => e.internal && e.type !== 'in').reduce((a, e) => a + (+e.amount || 0), 0);
  const refunded = ex.filter(e => R.get(e.id)?.of).reduce((a, e) => a + R.get(e.id).amt, 0);
  const out = real.filter(e => e.type !== 'in'), inn = real.filter(e => e.type === 'in');
  const sOut = out.reduce((a, e) => a + net(e), 0), sIn = inn.reduce((a, e) => a + net(e), 0);
  const budget = +st.monthlyBudget || 0;
  const subsM = S.all('subscription').filter(s => s.active !== false).reduce((a, s) => a + perMonth(s), 0);
  const byCat = {};
  out.forEach(e => { const v = net(e); if (v) byCat[e.category || 'Autre'] = (byCat[e.category || 'Autre'] || 0) + v; });
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const max = cats.length ? cats[0][1] : 1;
  const pct = budget ? Math.min(100, sOut / budget * 100) : 0;
  let html = `<a class="back" href="#plus">${icon('chev-l', 16)}Modules</a>
    ${bankPanel()}
    <div data-swipe="month"><div class="weeknav"><button class="iconbtn sm" data-action="month" data-d="-1" aria-label="Mois précédent">${icon('chev-l', 18)}</button><span class="cap">${esc(fmtMonth(month))}</span><button class="iconbtn sm" data-action="month" data-d="1" aria-label="Mois suivant">${icon('chev-r', 18)}</button></div>
    <div class="stat-row">
      <div class="stat"><b class="mono">${eur(sOut)}</b><span>dépenses</span></div>
      <div class="stat"><b class="mono">${eur(sIn)}</b><span>rentrées</span></div>
      <div class="stat"><b class="mono ${sIn - sOut < 0 ? 'low' : 'good'}">${eur(sIn - sOut)}</b><span>solde du mois</span></div></div>
    ${planPanel(sOut, sIn, byCat)}
    ${goalsPanel()}
    ${monthCal(month)}
    <details class="explain"><summary>Comment lire ces chiffres ?</summary>
      <ul>
        <li><b>Dépenses</b> : tout l'argent sorti ce mois-ci, tous comptes confondus (courses, envois à des amis, abonnements…).</li>
        <li><b>Rentrées</b> : tout l'argent reçu ce mois-ci (salaire, virements de la famille, remboursements…).</li>
        <li><b>Solde du mois</b> = rentrées − dépenses. Positif : tu as mis de côté ce mois-ci. Négatif : tu as dépensé plus que tu n'as reçu. Ce n'est pas l'argent sur tes comptes : ça, c'est le total de « Mes comptes » plus haut.</li>
        <li><b>Virements entre tes comptes</b> (Caisse d'Épargne ↔ Revolut, rechargements Top-Up) : l'argent ne fait que changer de poche, il n'est compté ni en dépense ni en rentrée${moved ? ` (ce mois-ci : ${eur(moved)} déplacés)` : ''}.</li>
        <li><b>Remboursements</b> : quand quelqu'un te renvoie le même montant qu'une dépense dans les 45 jours (ex. 72 € chez le médecin puis 72 € de ton père), les deux s'annulent${refunded ? ` (ce mois-ci : ${eur(refunded)} remboursés)` : ''}. Pour corriger, touche la rentrée et choisis la dépense qu'elle rembourse, ou « Pas un remboursement ».</li>
        <li>Une opération mal classée ? Touche-la et coche ou décoche « Virement entre mes comptes ».</li>
      </ul></details>
    <section class="panel"><div class="panel-h"><h3>Budget mensuel</h3><button class="link" data-action="set-budget">${budget ? 'Modifier' : 'Définir'}</button><button class="link" data-action="set-caps">Par catégorie</button></div>
      ${budget ? `<span class="meter big"><i class="${pct >= 100 ? 'low' : pct >= 80 ? 'mid' : 'good'}" style="width:${pct}%"></i></span><p class="empty">${eur(sOut)} sur ${eur(budget)} · ${sOut <= budget ? `il reste ${eur(budget - sOut)}` : `dépassé de ${eur(sOut - budget)}`}</p>` : '<p class="empty">Fixe un plafond de dépenses pour le mois et suis où tu en es.</p>'}
      ${subsM ? `<p class="hint">Tes abonnements représentent ${eur(subsM)} par mois (non comptés ici s’ils ne sont pas saisis comme dépenses).</p>` : ''}</section>
    <div class="toolbar">${newBtn('expense', 'Ajouter une opération', { date: month === monthKey(td) ? td : month + '-01' })}</div>`;
  if (!ex.length) return html + emptyBox('Rien ce mois-ci', 'Ajoute tes dépenses et tes rentrées au fil de l’eau. Tu verras où part ton argent, catégorie par catégorie.') + '</div>';
  const caps = st.catBudgets || {};
  const capCats = Object.keys(caps).filter(c => +caps[c] > 0 && !byCat[c]).map(c => [c, 0]);
  const allCats = [...cats, ...capCats];
  if (allCats.length) html += `<section class="panel"><div class="panel-h"><h3>Par catégorie</h3><button class="link" data-action="set-caps">Plafonds</button></div><div class="bars">${allCats.map(([c, v]) => {
    const cap = +caps[c] || 0, p = cap ? v / cap * 100 : v / max * 100;
    return `<div class="barrow"><span>${esc(c)}</span><span class="meter"><i class="${cap ? (p >= 100 ? 'low' : p >= 80 ? 'mid' : 'good') : ''}" style="width:${Math.min(100, p)}%"></i></span><b class="mono">${eur(v)}${cap ? `<small> / ${eur(cap)}</small>` : ''}</b></div>`;
  }).join('')}</div>${Object.keys(caps).length ? '' : '<p class="hint">Fixe un plafond par catégorie (ex. Restaurants 120 €) : tu es prévenu à 80 % puis en cas de dépassement.</p>'}</section>`;
  html += `<section class="panel"><div class="panel-h"><h3>Opérations</h3><span class="n">${ex.length}</span></div><ul class="list">${ex.map(e => `<li class="row"><button class="row-main" data-action="edit" data-id="${esc(e.id)}"><span class="row-title">${esc(e.title)}</span><span class="row-meta">${esc(fmtDM(e.date))} · ${esc(e.internal ? 'Entre tes comptes' : e.category || 'Autre')}${e.bank ? ` · <span class="tag">${esc(e.bank)}</span>` : ''}${e.pending ? ' · <span class="pill">en attente</span>' : ''}${refTag(e, R)}${exChip(e)}</span></button>${opAmount(e, R)}</li>`).join('')}</ul></section></div>`;
  return html;
}

/* ---------- listes ---------- */
function renderLists() {
  const ls_ = S.all('list').sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  let html = `<a class="back" href="#plus">${icon('chev-l', 16)}Modules</a><div class="toolbar">${newBtn('list', 'Nouvelle liste')}</div>`;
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
  return `<a class="back" href="#plus">${icon('chev-l', 16)}Modules</a>
  <section class="panel"><div class="panel-h"><h3>Compte et synchronisation</h3></div>${acc}</section>
  <section class="panel"><div class="panel-h"><h3>Notifications</h3></div>
    ${!standalone && isIOS ? `<div class="banner">${icon('download', 20)}<div><b>Installe d’abord l’appli</b><span>Sur iPhone, les notifications ne marchent qu’une fois l’appli ajoutée à l’écran d’accueil (voir plus bas).</span></div></div>` : ''}
    <div class="row"><span class="row-main"><span class="row-title">Notifications sur cet appareil</span><span class="row-meta">${esc(ps.label)}</span></span>
      ${ps.canEnable ? '<button class="btn sm" data-action="push-enable">Activer</button>' : ''}${ps.enabled && S.session ? '<button class="btn sm ghost" data-action="push-test">Tester</button><button class="btn sm ghost" data-action="push-reset">Réparer</button>' : ''}</div>
    <div class="field"><label for="digestTime">Résumé du matin à</label><input id="digestTime" type="time" value="${esc(st.digestTime)}" data-change="digest-time"></div>
    <div class="toggles">${toggle('digest', 'Résumé de la journée')}${toggle('events', 'Rendez-vous')}${toggle('goals', 'Objectifs (rappel le dernier jour)')}${toggle('meds', 'Médicaments (à chaque prise)')}${toggle('budget', 'Budget (80 % et dépassement)')}${toggle('calories', 'Bilan calories du soir (21:00)')}${toggle('wird', 'Wird (à l’heure choisie)')}${toggle('reminders', 'Rappels')}${toggle('tasks', 'Tâches avec une heure')}${toggle('courses', 'Cours (15 min avant)')}${toggle('exams', 'Examens (J-7 et veille)')}${toggle('deadlines', 'Papiers et échéances')}${toggle('subs', 'Prélèvements (la veille)')}${toggle('habits', 'Habitudes')}${toggle('routines', 'Routines')}${toggle('review', 'Bilan du dimanche soir')}</div></section>
  <section class="panel"><div class="panel-h"><h3>Verrouillage</h3></div>
    <label class="toggle-row"><span>Demander Face ID à l'ouverture<br><small class="muted">Sur cet appareil. Pas de nouvelle demande si tu reviens en moins d'une minute.</small></span><button class="switch" role="switch" aria-checked="${lockOn()}" data-action="lock-toggle"></button></label></section>
  <section class="panel"><div class="panel-h"><h3>Thème</h3></div>
    <div class="skin-pick">${SKINS.map(([v, l, d, sw]) => `<button data-action="skin" data-v="${v}" aria-pressed="${ls.get('qg-skin', 'papier') === v}"><span class="sw">${sw.map(c => `<i style="background:${c}"></i>`).join('')}</span><b>${l}</b><span>${d}</span></button>`).join('')}</div>
    <div class="panel-h"><h3>Apparence</h3></div>
    <div class="seg" role="group" aria-label="Apparence">${[['auto', 'Automatique'], ['light', 'Clair'], ['dark', 'Sombre']].map(([v, l]) => `<button data-action="theme" data-v="${v}" aria-pressed="${(ls.get('qg-theme', 'auto')) === v}">${l}</button>`).join('')}</div></section>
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
    await S.save({ kind: 'subscription', title, amount: x.amount, period: 'monthly', anchor: x.anchor, category: x.cat, active: true, match: x.key });
    toast(`${title} ajouté aux abonnements`);
  },
  'sub-detect-ignore': async el => { const st = S.settings(); await S.updateSettings({ subIgnore: [...new Set([...(st.subIgnore || []), el.dataset.k])] }); },
  'plan-month': () => {
    const st = S.settings(), caps = st.catBudgets || {}, sal = detectSalary(), bp = st.budgetPlan || {}, subs = subsTotal();
    const m0 = monthKey(today()) + '-01', from = addMonths(m0, -3), avg = {};
    S.all('expense').filter(e => !e.internal && e.type !== 'in' && e.date >= from && e.date < m0).forEach(e => { const c = e.category || 'Autre'; avg[c] = (avg[c] || 0) + (+e.amount || 0) / 3; });
    const inc = bp.income || sal?.amount || '';
    const sheet = openSheet(`<h2>Plan du mois</h2><div id="planRing" class="plan-ring"></div>
      <div class="fields"><div class="field"><label for="plInc">Revenu mensuel (€)</label><input id="plInc" type="number" inputmode="decimal" step="10" min="0" value="${esc(inc)}"></div>
        <div class="field"><label for="plDay">Jour de paie</label><input id="plDay" type="number" inputmode="numeric" min="1" max="31" value="${esc(bp.payDay || sal?.day || '')}"></div></div>
      ${sal ? `<p class="hint">Salaire détecté sur tes comptes : ≈ ${eur(sal.amount)} vers le ${sal.day}.</p>` : ''}
      <ul class="plan-edit"><li><span><i style="background:${catCol('Abonnements')}"></i>Abonnements<small>calculé depuis tes abonnements</small></span><b class="mono">${eur(subs)}</b></li>
      ${PLAN_CATS.map(c => `<li><label for="pl-${esc(c)}"><i style="background:${catCol(c)}"></i>${esc(c)}${avg[c] >= 1 ? `<small>moy. 3 mois : ${eur(Math.round(avg[c]))}</small>` : ''}</label><input id="pl-${esc(c)}" data-c="${esc(c)}" type="number" inputmode="decimal" step="10" min="0" placeholder="—" value="${esc(caps[c] || '')}"></li>`).join('')}</ul>
      <p class="hint">Chaque enveloppe devient aussi le plafond de la catégorie : tu es prévenu à 80 % puis en cas de dépassement.</p>
      <div class="sheet-foot"><button class="btn ghost" data-c="close">Annuler</button><span class="spacer"></span><button class="btn" data-c="save">Enregistrer</button></div>`);
    const read = () => { const v = {}; sheet.querySelectorAll('input[data-c]').forEach(i => { if (+i.value > 0) v[i.dataset.c] = +i.value; }); return v; };
    const draw = () => {
      const income = +sheet.querySelector('#plInc').value || 0, v = read();
      const parts = [['Abonnements', subs], ...Object.entries(v)].filter(([, x]) => x > 0), used = parts.reduce((a, [, x]) => a + x, 0), rest = income - used;
      sheet.querySelector('#planRing').innerHTML = ring(parts, Math.max(income, used, 1), `<b class="mono ${rest < 0 ? 'low' : 'good'}">${eur(rest)}</b><span>${rest < 0 ? 'manquent' : 'restant → épargne'}</span>`, 150);
    };
    sheet.addEventListener('input', draw); draw();
    sheet.addEventListener('click', async e => {
      const b = e.target.closest('[data-c]'); if (!b || b.tagName === 'INPUT') return;
      if (b.dataset.c === 'close') return closeSheet();
      if (b.dataset.c !== 'save') return;
      const income = +sheet.querySelector('#plInc').value || 0, payDay = +sheet.querySelector('#plDay').value || 0, v = read();
      if (!income) return toast('Indique ton revenu mensuel');
      const keep = caps.Abonnements ? { Abonnements: caps.Abonnements } : {};
      await S.updateSettings({ budgetPlan: { income, payDay: Math.min(31, Math.max(0, payDay)) }, catBudgets: { ...keep, ...v }, monthlyBudget: Math.round(subs + Object.values(v).reduce((a, x) => a + x, 0)) });
      closeSheet(); toast('Plan enregistré');
    });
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
        const s = sgSaved({ ...g, log: [...(g.log || []), { a }] }); toast(s >= g.target ? 'Objectif atteint 🎉' : `${eur(s)} de côté`); } });
  },
  'budget-day': el => {
    const d = el.dataset.d0, mk = d.slice(0, 7), plan = (monthEvents(mk)[d] || []).filter(x => !x.done);
    const ops = S.all('expense').filter(e => e.date === d).sort((a, b) => (a.type === 'in') - (b.type === 'in'));
    const row = (t, a, meta, muted) => `<li class="row"><span class="row-main"><span class="row-title">${esc(t)}</span><span class="row-meta">${meta}</span></span><span class="amount mono ${muted ? 'muted' : a > 0 ? 'good' : ''}">${muted ? '↔ ' : a > 0 ? '+' : '−'}${eur(Math.abs(a))}</span></li>`;
    const sh = openSheet(`<h2>${esc(fmtDMY(d))}</h2>
      ${plan.length ? `<h3 class="sub">Prévu</h3><ul class="list">${plan.map(x => row(x.t, x.a, x.sub ? 'Abonnement' : 'Salaire prévu')).join('')}</ul>` : ''}
      <h3 class="sub">Opérations</h3>${ops.length ? `<ul class="list">${ops.map(e => row(e.title, e.type === 'in' ? +e.amount : -e.amount, esc(e.internal ? 'Entre tes comptes' : e.category || 'Autre'), e.internal)).join('')}</ul>` : '<p class="empty">Aucune opération ce jour-là.</p>'}
      <div class="sheet-foot"><span class="spacer"></span><button class="btn ghost" data-c="close">Fermer</button></div>`);
    sh.querySelector('[data-c=close]').addEventListener('click', closeSheet);
  },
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
  'push-reset': async () => { try { await resetPush(); toast('Notifications réinstallées. Touche « Tester ».'); } catch (e) { toast(e.message || String(e)); } },
  'push-test': async () => { try { await sendTest(); toast('Notification de test envoyée'); } catch (e) { toast(e.message || 'Le test a échoué'); } },
  'notif-toggle': async el => { const n = S.settings().notif; await S.updateSettings({ notif: { ...n, [el.dataset.k]: !n[el.dataset.k] } }); },
  'digest-time': async el => { if (el.value) await S.updateSettings({ digestTime: el.value }); },
  'theme': el => { ls.set('qg-theme', el.dataset.v); window.applyTheme(); },
  'mod-pins': () => pinsSheet(),
  'mod-pin': el => { const p = ls.get('qg-pins', DEFAULT_PINS), id = el.dataset.id; ls.set('qg-pins', p.includes(id) ? p.filter(x => x !== id) : [...p, id]); pinsSheet(); },
  'skin': el => { ls.set('qg-skin', el.dataset.v); window.applyTheme(); },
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
