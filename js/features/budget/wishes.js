// Budget : envies, objectifs d'épargne et défi du mois.
import { WAIT_H, hourlyFrom, isDaily, monthReview, purchaseFacts, savedByDropping, wishState } from '../../domain/finance.js';
import { eur, fmtDM, fmtShort, monthKey, plural } from '../../domain/format.js';
import { addDays, addMonths } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, icon, toast } from '../../ui/dom.js';
import { gauge, hero, list, note, row, section } from '../../ui/kit.js';
import { closeSheet, openForm, openSheet } from '../../ui/sheet.js';
import { budgetTabs, catBadge } from './blocks.js';
import { budget, eurShort, hasFree } from './model.js';

/* ================= Envies, défis, objectifs ================= */
export const sgSaved = g => (+g.start || 0) + (g.log || []).reduce((a, x) => a + (+x.a || 0), 0);
export function sgMonthly(g) {
  if (!g.deadline) return 0;
  const left = (+g.target || 0) - sgSaved(g); if (left <= 0) return 0;
  const td = today(); return left / Math.max(1, (+g.deadline.slice(0, 4) - +td.slice(0, 4)) * 12 + (+g.deadline.slice(5, 7) - +td.slice(5, 7)));
}
const mainGoal = () => S.all('savegoal').filter(g => sgSaved(g) < +g.target).sort((a, b) => (a.deadline || '9').localeCompare(b.deadline || '9'))[0] || null;
const hoursTxt = h => h < 1 ? `${Math.round(h * 60)} min` : `${Math.floor(h)} h${Math.round((h % 1) * 60) ? ' ' + String(Math.round((h % 1) * 60)).padStart(2, '0') : ''}`;
const leftTxt = ms => { const h = Math.ceil(ms / 36e5); return h >= 24 ? `encore ${Math.ceil(h / 24)} j` : `encore ${h} h`; };

export function renderWishes() {
  const td = today(), ws = S.all('wish').sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)), y0 = td.slice(0, 4) + '-01-01';
  const saved = savedByDropping(ws, y0), nDrop = ws.filter(w => w.status === 'dropped' && (w.decidedOn || '') >= y0).length;
  let html = budgetTabs('budget/envies');
  html += hero({ eyebrow: 'Économisé en renonçant', value: eurShort(saved), unit: td.slice(0, 4), tone: saved ? 'good' : '',
    sub: saved ? `${plural(nDrop, 'envie abandonnée', 'envies abandonnées')} cette année. Cet argent est resté sur ton compte.` : 'Avant un achat, touche « J’ai envie d’acheter… ». Si tu y renonces, le montant s’ajoute ici.' });
  const open = ws.filter(w => ['wait', 'ready'].includes(wishState(w, Date.now()))), done = ws.filter(w => !open.includes(w)).slice(0, 12);
  html += section('En réflexion', open.length ? `<ul class="list k-list">${open.map(w => { const st = wishState(w, Date.now());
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
    if (hasFree()) out.push([f.overBudget ? 'alert' : 'wallet', f.overBudget ? `<b>Plus que ce qu’il te reste</b> ce mois-ci (${eurShort(Math.max(0, b.left))}). Ça se prendra sur ton épargne.` : `<b>${f.days >= 10 ? Math.round(f.days) : String(Math.round(f.days * 10) / 10).replace('.', ',')} jours de budget</b>. Jusqu’à la fin du mois, ton budget passerait de ${eurShort(b.today)} à <b>${eurShort(f.perDayAfter)} par jour</b>.`, f.overBudget ? 'bad' : f.days > 2 ? 'warn' : '']);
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

register({
  'budget-buy': () => buySheet(),
  'wish-drop': async el => { const w = S.get(el.dataset.id); if (!w) return; await S.save({ ...w, status: 'dropped', decidedOn: today() }); await toGoal(+w.amount || 0); toast(`${eur(w.amount)} gardés`); },
  'wish-buy': async el => { const w = S.get(el.dataset.id); if (w) await S.save({ ...w, status: 'bought', decidedOn: today() }); },
  'chal-new': () => challengeSheet(),
  'chal-set': async el => setChallenge(el.dataset.c, +el.dataset.v),
  'chal-stop': async () => { const st = S.settings(), ch = st.challenge; if (!ch) return; const caps = { ...(st.catBudgets || {}) }; if (caps[ch.cat] === ch.cap) delete caps[ch.cat]; await S.updateSettings({ challenge: null, catBudgets: caps }); },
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
