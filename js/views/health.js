// Santé : calories des repas (photo analysée par Gemini, description ou saisie), sport, poids et objectif.
import { route, module } from '../router.js';
import * as S from '../store.js';
import { esc, icon, today, fmtLong, fmtShort, fmtDM, num, plural, toast, haptic } from '../util.js';
import { addDays, diffDays, medDueOn, medTaken, VERB, toMin, weightTrend, calTargets, calDay, calReview, SPORTS, INTENS, sportKcal } from '../schedule.js';
import { register } from '../actions.js';
import { SUPABASE_URL } from '../config.js';
import { openForm, openSheet, closeSheet, subnav } from '../ui.js';

/* ---------- constantes ---------- */
export const MEALS = [['petitdej', 'Petit-déjeuner'], ['dejeuner', 'Déjeuner'], ['collation', 'Collation'], ['diner', 'Dîner']];
const MEAL_L = Object.fromEntries(MEALS);
const mealNow = () => { const h = new Date().getHours() + new Date().getMinutes() / 60; return h < 10.5 ? 'petitdej' : h < 15 ? 'dejeuner' : h < 18 ? 'collation' : 'diner'; };
// Dépense en METs (Compendium of Physical Activities), pour une intensité « normale ».
export { SPORTS };
const ACTIVITY = [['1.2', 'Assis la plupart du temps (cours, bureau)'], ['1.35', 'Je marche pas mal dans la journée'], ['1.55', 'Debout / travail physique']];
const RATES = [['0', 'Garder mon poids'], ['0.25', 'Perdre doucement (−0,25 kg/sem.)'], ['0.5', 'Perdre (−0,5 kg/sem.)'], ['0.75', 'Perdre vite (−0,75 kg/sem.)'], ['-0.25', 'Prendre du poids (+0,25 kg/sem.)']];

/* ---------- calculs ---------- */
export const profile = () => S.get('health-profile');
const weights = () => S.all('weight').filter(w => w.date && +w.kg > 0).sort((a, b) => a.date.localeCompare(b.date));
const trend = (ws = weights()) => weightTrend(ws);
export const trendAt = d => { const tr = trend().filter(x => x.date <= d); return tr.length ? tr[tr.length - 1].t : null; };
export const currentKg = () => { const tr = trend(); return tr.length ? tr[tr.length - 1].t : +(profile()?.startKg) || 0; };
const age = p => p?.birthYear ? new Date().getFullYear() - +p.birthYear : 25;
export const targets = (p = profile()) => calTargets(p, currentKg(), new Date().getFullYear());
/** Calories du sport en plus de la dépense de repos (déjà comptée) : (MET − 1) × kg × heures. */
export const workoutKcal = (w, kg = currentKg() || 70) => sportKcal(w, kg);
const sum = (arr, k) => arr.reduce((a, x) => a + (+x[k] || 0), 0);
const calItems = () => ['healthprofile', 'weight', 'meal', 'workout', 'healthday', 'event'].flatMap(k => S.all(k).map(x => ({ ...x, kind: k })));
export const dayTotals = d => calDay(calItems(), d, targets());

/* ---------- vues ---------- */
const TABS = [['sante', 'Journal'], ['sante/medicaments', 'Médicaments'], ['sante/poids', 'Poids'], ['sante/profil', 'Objectif']];
let day = null;

export function renderHealth(arg) {
  const tab = arg ? `sante/${arg}` : 'sante';
  const head = `<a class="back" href="#plus">${icon('chev-l', 16)}Modules</a>${subnav(TABS, tab)}`;
  if (arg === 'poids') return head + renderWeight();
  if (arg === 'medicaments') return head + renderMeds();
  if (arg === 'profil') return head + renderProfile();
  return head + renderJournal();
}

function renderJournal() {
  const td = today();
  day = day || td;
  const t = targets(), d = dayTotals(day);
  const budget = t ? t.target + d.sport : 0, left = budget - d.kcal;
  const pct = budget ? Math.min(100, d.kcal / budget * 100) : 0;
  let html = `<div class="dnav"><button class="iconbtn" data-action="h-day" data-d="-1" aria-label="Jour précédent">${icon('chev-l', 18)}</button>
    <b>${day === td ? "Aujourd'hui" : day === addDays(td, -1) ? 'Hier' : esc(fmtLong(day))}</b>
    <button class="iconbtn" data-action="h-day" data-d="1" aria-label="Jour suivant"${day >= td ? ' disabled' : ''}>${icon('chev-r', 18)}</button></div>`;

  if (!t) html += `<div class="banner">${icon('flame', 20)}<div><b>Règle ton objectif pour savoir combien manger.</b><span>Taille, âge, poids : 30 secondes.</span></div><a class="btn sm" href="#sante/profil">Régler</a></div>`;

  // Anneau : ce qui reste, avec le calcul détaillé (objectif + sport − mangé) et les macros en barres.
  const R = 46, C = 2 * Math.PI * R, arc = budget ? Math.min(1, d.kcal / budget) : 0;
  const fatG = budget ? Math.round(budget * 0.3 / 9) : 0, carbG = budget ? Math.max(0, Math.round((budget - (t?.protein || 0) * 4 - fatG * 9) / 4)) : 0;
  const macro = (name, v, goal, c) => `<div class="hm"><div class="hm-h"><span>${name}</span><span class="mono"><b>${num(v, 0)}</b>${goal ? ` / ${goal}` : ''} g</span></div>${goal ? `<span class="k-gauge"><i style="width:${Math.min(100, v / goal * 100).toFixed(1)}%;--c:${c}"></i></span>` : ''}</div>`;
  html += `<section class="panel kcal-hero2">
      <div class="kh2">
        <svg class="kh-ring" width="150" height="150" viewBox="0 0 120 120" role="img" aria-label="${t ? `${num(Math.abs(left), 0)} kcal ${left >= 0 ? 'restantes' : 'de trop'}` : `${num(d.kcal, 0)} kcal mangées`}"><circle cx="60" cy="60" r="${R}" fill="none" stroke="var(--surface-2)" stroke-width="10"/>${arc ? `<circle cx="60" cy="60" r="${R}" fill="none" stroke="${left < 0 ? 'var(--crit)' : 'var(--accent)'}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${(C * arc).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 60 60)"/>` : ''}
          <text x="60" y="60" text-anchor="middle" class="kh-v">${num(t ? Math.abs(left) : d.kcal, 0)}</text><text x="60" y="76" text-anchor="middle" class="kh-l">${t ? (left >= 0 ? 'kcal restantes' : 'kcal de trop') : 'kcal mangées'}</text></svg>
        ${t ? `<div class="kh-calc">
          <div><span>Objectif</span><b class="mono">${num(t.target, 0)}</b></div>
          <div><span>${icon('flame', 14)}${d.appleExtra ? 'Sport + pas' : 'Sport'}</span><b class="mono good">+ ${num(d.sport, 0)}</b></div>
          <div><span>Mangé</span><b class="mono">− ${num(d.kcal, 0)}</b></div>
          <hr><div class="kh-tot"><span>${left >= 0 ? 'Reste' : 'Dépassé'}</span><b class="mono${left < 0 ? ' late' : ''}">${num(Math.abs(left), 0)}</b></div></div>` : ''}
      </div>
      ${d.apple ? `<p class="macros">${d.apple.steps != null ? `<span><b>${num(d.apple.steps, 0)}</b> pas</span>` : ''}${d.apple.activeKcal != null ? `<span><b>${num(d.apple.activeKcal, 0)}</b> kcal actives</span>` : ''}${d.apple.sleepHours != null ? `<span><b>${num(d.apple.sleepHours)}</b> h de sommeil</span>` : ''}<span class="muted">Apple Santé</span></p>` : ''}
      ${macro('Protéines', d.protein, t?.protein, '#3D8B5F')}${macro('Glucides', d.carbs, carbG, '#C79A3B')}${macro('Lipides', d.fat, fatG, '#C7643B')}
    </section>
    <div class="h-acts">
      <label class="btn">${icon('camera', 18)}Photo du repas<input type="file" accept="image/*" data-change="h-photo" hidden></label>
      <button class="btn ghost" data-action="h-scan">Code-barres</button>
      <button class="btn ghost" data-action="h-describe">Décrire</button>
      <button class="btn ghost" data-action="h-manual">Saisir</button>
      <button class="btn ghost" data-action="h-sport">${icon('flame', 16)}Sport</button>
    </div>`;
  html += reviewPanel(day, td) + adaptNote() + waterPanel(day, d) + recentPanel(day) + dishPanel();

  const byType = MEALS.map(([k, l]) => [l, d.meals.filter(m => (m.mealType || 'collation') === k).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))]).filter(g => g[1].length);
  html += `<section class="panel"><div class="panel-h"><h3>Repas</h3><span class="n">${num(d.kcal, 0)} kcal</span></div>
    ${byType.length ? byType.map(([l, arr]) => `<h4 class="group-h">${esc(l)}<span class="mono">${num(sum(arr, 'kcal'), 0)}</span></h4><ul class="list">${arr.map(m => `<li class="row"><button class="row-main" data-action="h-meal" data-id="${esc(m.id)}"><span class="row-title">${esc(m.title)}</span>
      <span class="row-meta">${(m.items || []).map(i => esc(i.name)).slice(0, 4).join(', ')}${m.source === 'photo' ? ' · <span class="tag">photo</span>' : m.source === 'code-barres' ? ' · <span class="tag">code-barres</span>' : m.dishId ? ' · <span class="tag">mes plats</span>' : ''}</span></button><span class="amount mono">${num(m.kcal, 0)}<small> kcal</small></span></li>`).join('')}</ul>`).join('')
      : '<p class="empty">Aucun repas noté. Prends ton plat en photo : Gemini estime les calories, tu corriges si besoin.</p>'}</section>`;

  if (d.wos.length || d.planned.length) html += `<section class="panel"><div class="panel-h"><h3>Sport</h3><span class="n">${num(d.sport, 0)} kcal</span></div><ul class="list">${d.planned.map(p => `<li class="row"><a class="row-main" href="#calendrier"><span class="row-title">${esc(p.title)}</span><span class="row-meta">${p.minutes} min · <span class="tag">agenda</span> · compté automatiquement</span></a><span class="amount mono good">−${num(p.kcal, 0)}<small> kcal</small></span></li>`).join('')}${d.wos.map(w => `<li class="row"><button class="row-main" data-action="h-sport" data-id="${esc(w.id)}"><span class="row-title">${esc((SPORTS[w.sport] || SPORTS.autre)[0])}${w.note ? ' · ' + esc(w.note) : ''}</span><span class="row-meta">${w.minutes} min · ${esc((INTENS[w.intensity] || INTENS.normal)[0].toLowerCase())}</span></button><span class="amount mono good">−${num(w.kcal, 0)}<small> kcal</small></span></li>`).join('')}</ul></section>`;

  html += weekPanel(t);
  return html;
}

/** La semaine en barres (objectif sport compris en pointillé) et le poids en une ligne. */
function weekPanel(t) {
  const td = today(), days = Array.from({ length: 7 }, (_, i) => addDays(td, i - 6));
  const vals = days.map(x => { const k = dayTotals(x); return { x, v: k.kcal, goal: t ? t.target + k.sport : 0 }; });
  const known = vals.filter(v => v.v > 0 && v.x !== td), avg = known.length ? Math.round(known.reduce((a, v) => a + v.v, 0) / known.length) : 0;
  const goal = t ? Math.round(vals.reduce((a, v) => a + v.goal, 0) / 7) : 0, max = Math.max(goal * 1.25, ...vals.map(v => v.v), 1);
  const bars = vals.map(v => `<div class="hw-b${v.x === td ? ' today' : ''}${t && v.v > v.goal + 150 ? ' over' : ''}"><span class="hw-t"><i style="height:${v.v ? Math.max(3, v.v / max * 100) : 1}%"></i>${t ? `<em style="bottom:${(v.goal / max * 100).toFixed(1)}%"></em>` : ''}</span><span class="hw-l">${'DLMMJVS'[new Date(v.x + 'T12:00').getDay()]}</span></div>`).join('');
  const ws = weights(), last = ws[ws.length - 1], kgNow = currentKg(), kg30 = trendAt(addDays(td, -30));
  const wl = last ? `<a class="hw-w" href="#sante/poids"><span><b class="mono">${num(kgNow)}</b> kg</span><span class="muted">${kg30 ? `${kgNow - kg30 <= 0 ? '−' : '+'}${num(Math.abs(kgNow - kg30))} kg en 30 jours` : `pesé le ${esc(fmtDM(last.date))}`}</span>${icon('chev-r', 16)}</a>` : '';
  return `<section class="panel"><div class="panel-h"><h3>Cette semaine</h3>${avg ? `<span class="n">moy. ${num(avg, 0)}</span>` : ''}</div><div class="hw">${bars}</div>${t ? '<p class="hint">Le pointillé, c’est ton objectif du jour, sport compris.</p>' : ''}${wl}</section>`;
}

/** Bilan du jour : verdict + conseils concrets (même logique que la notification du soir). */
function reviewPanel(d, td) {
  const live = d === td && new Date().getHours() < 20;
  const r = calReview(calItems(), d, { live });
  if (!r) return '';
  const lines = [...r.tips, r.weekLine, r.weightLine].filter(Boolean);
  return `<section class="panel review-panel ${r.level}"><div class="panel-h"><h3>${live ? 'Où tu en es' : 'Bilan du jour'}</h3></div>
    <p class="rv-verdict">${esc(r.verdict)}</p>${lines.length ? `<ul class="rv-tips">${lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}</section>`;
}

function chart(tr) {
  const pts = tr.filter(p => diffDays(p.date, today()) <= 90);
  if (pts.length < 2) return '';
  const W = 320, H = 140, P = 8;
  const t0 = pts[0].date, span = Math.max(1, diffDays(t0, pts[pts.length - 1].date));
  const vals = pts.flatMap(p => [p.kg, p.t]), goal = +(profile()?.goalKg) || null;
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (goal && goal >= lo - 3 && goal <= hi + 3) { lo = Math.min(lo, goal); hi = Math.max(hi, goal); }
  lo -= 0.5; hi += 0.5;
  const X = d => P + diffDays(t0, d) / span * (W - 2 * P), Y = v => P + (hi - v) / (hi - lo) * (H - 2 * P);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.date).toFixed(1)} ${Y(p.t).toFixed(1)}`).join('');
  return `<figure class="wchart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Évolution du poids sur 90 jours">
      ${goal && goal >= lo && goal <= hi ? `<line x1="${P}" x2="${W - P}" y1="${Y(goal)}" y2="${Y(goal)}" class="wc-goal"/>` : ''}
      ${pts.map(p => `<circle cx="${X(p.date).toFixed(1)}" cy="${Y(p.kg).toFixed(1)}" r="3" class="wc-dot"><title>${esc(fmtDM(p.date))} : ${num(p.kg)} kg</title></circle>`).join('')}
      <path d="${line}" class="wc-trend"/></svg>
    <figcaption><span class="lg"><i class="lg-dot"></i>Pesées</span><span class="lg"><i class="lg-line"></i>Tendance</span>${goal ? `<span class="lg"><i class="lg-goal"></i>Objectif ${num(goal)} kg</span>` : ''}<span class="spacer"></span><span class="mono muted">${num(hi - 0.5)}–${num(lo + 0.5)} kg</span></figcaption></figure>`;
}

function renderWeight() {
  const tr = trend(), p = profile();
  let html = `<form class="quick" data-quick="weight"><input id="quickWeight" type="text" inputmode="decimal" placeholder="Ton poids ce matin (kg)…" enterkeyhint="done" autocomplete="off" aria-label="Poids du jour en kg"><button class="btn" aria-label="Enregistrer">${icon('plus', 18)}</button></form>`;
  if (!tr.length) return html + `<section class="panel"><p class="empty">Pèse-toi le matin, à jeun, après être passé aux toilettes, idéalement chaque jour ou presque. Le poids varie de ±1 kg d'un jour à l'autre (eau, sel) : l'appli calcule une tendance lissée, c'est elle qui compte.</p></section>`;
  const last = tr[tr.length - 1];
  const at = days => { const ref = [...tr].reverse().find(x => diffDays(x.date, last.date) >= days); return ref ? last.t - ref.t : null; };
  const d7 = at(7), d30 = at(30);
  const ref21 = [...tr].reverse().find(x => diffDays(x.date, last.date) >= 14);
  const perWeek = ref21 ? (last.t - ref21.t) / diffDays(ref21.date, last.date) * 7 : null;
  const goal = +(p?.goalKg) || null;
  let eta = '';
  if (goal && perWeek && Math.sign(goal - last.t) === Math.sign(perWeek) && Math.abs(goal - last.t) > 0.2) {
    const weeks = (goal - last.t) / perWeek;
    if (weeks < 260) eta = `À ce rythme, ${num(goal)} kg vers le ${fmtShort(addDays(today(), Math.round(weeks * 7)))}.`;
  } else if (goal && Math.abs(goal - last.t) <= 0.2) eta = 'Objectif atteint';
  const sgn = v => v == null ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${num(Math.abs(v))} kg`;
  html += `<section class="panel"><div class="stat-row">
      <div class="stat"><b class="mono">${num(last.t)}</b><span>kg (tendance)</span></div>
      <div class="stat"><b class="mono">${sgn(d7)}</b><span>en 7 jours</span></div>
      <div class="stat"><b class="mono">${sgn(d30)}</b><span>en 30 jours</span></div>
      ${goal ? `<div class="stat"><b class="mono">${sgn(goal - last.t)}</b><span>jusqu'à l'objectif</span></div>` : ''}
    </div>${eta ? `<p class="muted">${esc(eta)}</p>` : ''}${chart(tr)}
    <details class="explain"><summary>Pourquoi une tendance ?</summary><ul><li>Ton poids sur la balance bouge de ±1 kg d'un jour à l'autre à cause de l'eau, du sel et de la digestion, pas de la graisse.</li><li>La <b>tendance</b> lisse ces variations : c'est elle qui montre si tu perds vraiment. Ne t'inquiète pas d'une pesée isolée.</li><li>1 kg de graisse ≈ 7 700 kcal : perdre 0,5 kg par semaine demande environ 550 kcal de moins par jour.</li></ul></details></section>`;
  html += `<section class="panel"><div class="panel-h"><h3>Pesées</h3><span class="n">${tr.length}</span></div><ul class="list">${[...tr].reverse().slice(0, 30).map(x => `<li class="row"><button class="row-main" data-action="h-weight" data-id="${esc(x.id)}"><span class="row-title">${esc(fmtLong(x.date))}</span><span class="row-meta">tendance ${num(x.t)} kg</span></button><span class="amount mono">${num(x.kg)}<small> kg</small></span></li>`).join('')}</ul></section>`;
  return html;
}

function renderProfile() {
  const p = profile(), t = targets();
  let html = `<section class="panel"><div class="panel-h"><h3>Mon objectif</h3></div>`;
  if (!p) return html + `<p class="muted">Indique ta taille, ton âge, ton poids et ce que tu veux (perdre, garder, prendre) : l'appli calcule combien manger par jour.</p><div class="acts"><button class="btn" data-action="h-profile">Régler mon objectif</button></div></section>` + applePanel();
  const rate = RATES.find(r => +r[0] === +p.rate)?.[1] || '';
  html += `<p>${esc(rate)}${p.goalKg ? ` · objectif ${num(p.goalKg)} kg` : ''}</p>`;
  if (t) html += `<div class="stat-row"><div class="stat"><b class="mono">${num(t.target, 0)}</b><span>kcal par jour</span></div><div class="stat"><b class="mono">${t.protein}</b><span>g de protéines</span></div></div>
    <details class="explain" open><summary>D'où vient ce chiffre ?</summary><ul>
      ${t.adaptive ? `<li><b>Objectif adaptatif appliqué</b> : ${num(t.target, 0)} kcal au lieu de ${num(t.calc, 0)} (calculé d'après tes repas et ta tendance de poids, voir plus bas).</li>` : ''}
      <li><b>Métabolisme de base</b> : ${num(t.bmr, 0)} kcal. Ce que ton corps brûle au repos (formule de Mifflin-St Jeor, avec ${num(t.kg)} kg, ${esc(p.heightCm)} cm, ${age(p)} ans).</li>
      <li><b>Dépense d'une journée sans sport</b> : ${num(t.tdee, 0)} kcal (× ${String(p.activity).replace('.', ',')} selon ton activité).</li>
      ${t.deficit ? `<li><b>${t.deficit > 0 ? 'Déficit' : 'Surplus'}</b> : ${num(Math.abs(t.deficit), 0)} kcal par jour pour ${t.deficit > 0 ? 'perdre' : 'prendre'} ${num(Math.abs(+p.rate), 2)} kg par semaine (1 kg ≈ 7 700 kcal).</li>` : ''}
      ${t.floored ? '<li>L\'objectif est relevé au minimum conseillé : descendre plus bas est difficile à tenir et fait perdre du muscle.</li>' : ''}
      <li><b>Sport</b> : les calories brûlées s'ajoutent à ce que tu peux manger ce jour-là.</li>
      <li><b>Protéines</b> : 1,6 g par kg pour garder ton muscle pendant que tu perds du gras.</li>
      <li>Ce sont des estimations (±10 %) : si au bout de 3 semaines la tendance ne bouge pas comme prévu, baisse ou monte l'objectif de 100–200 kcal.</li></ul></details>`;
  else html += `<p class="muted">Ajoute une pesée (onglet Poids) pour calculer ton objectif.</p>`;
  return html + `<div class="acts"><button class="btn ghost" data-action="h-profile">Modifier</button></div></section>` + adaptPanel() + applePanel();
}

/* ---------- objectif adaptatif ---------- */
/** Dépense réelle estimée sur 3 semaines : ce que tu as mangé + ce que tu as perdu (1 kg ≈ 7 700 kcal). */
export function adaptive(td = today()) {
  const p = profile(), t = targets(); if (!p || !t) return null;
  const from = addDays(td, -21), to = addDays(td, -1);
  const ws = weights().filter(w => w.date >= from && w.date <= to);
  if (ws.length < 3) return { need: 'weights' };
  const a = ws[0].date, b = trendAt(to) != null ? to : ws[ws.length - 1].date, span = diffDays(a, b);
  if (span < 10) return { need: 'weights' };
  const days = []; for (let d = a; d <= to; d = addDays(d, 1)) days.push(dayTotals(d));
  const logged = days.filter(x => x.kcal >= 800);
  if (logged.length < 10) return { need: 'meals', n: logged.length };
  const eat = logged.reduce((s, x) => s + x.kcal, 0) / logged.length;
  const sport = days.reduce((s, x) => s + x.sport, 0) / days.length;
  const k0 = trendAt(a), k1 = trendAt(b), perDay = (k0 - k1) / span;
  const spend = eat + perDay * 7700, base = spend - sport;
  const floor = p.sex === 'f' ? 1200 : 1500, goal = Math.round((base - (+p.rate || 0) * 7700 / 7) / 10) * 10;
  const cur = t.target, prop = Math.max(floor, Math.min(cur + 300, Math.max(cur - 300, goal)));
  return { eat: Math.round(eat), sport: Math.round(sport), spend: Math.round(spend), perWeek: Math.round(perDay * 7 * 100) / 100, logged: logged.length, days: days.length, prop, cur, diff: prop - cur };
}
const wk = () => { const d = new Date(); return `${d.getFullYear()}-${Math.ceil((((d - new Date(d.getFullYear(), 0, 1)) / 864e5) + 1) / 7)}`; };
function adaptNote() {
  const a = adaptive(); if (!a || a.need || Math.abs(a.diff) < 80) return '';
  if (localStorage.getItem('qg-adapt-skip') === wk()) return '';
  return `<section class="panel"><div class="panel-h"><h3>Objectif à ajuster</h3></div><p class="muted">D'après tes repas et ta tendance de poids, ${a.diff > 0 ? `tu peux manger <b>${a.diff} kcal de plus</b>` : `il faudrait manger <b>${-a.diff} kcal de moins</b>`} par jour : ${num(a.prop, 0)} au lieu de ${num(a.cur, 0)}.</p>
    <div class="acts"><button class="btn sm ghost" data-action="h-adapt-skip">Plus tard</button><a class="btn sm" href="#sante/profil">Voir le calcul</a></div></section>`;
}
function adaptPanel() {
  const a = adaptive(), t = targets(), p = profile();
  if (!a || !t) return '';
  const head = '<div class="panel-h"><h3>Objectif adaptatif</h3></div>';
  if (a.need) return `<section class="panel">${head}<p class="muted">${a.need === 'weights' ? 'Il faut au moins 3 pesées sur 10 jours ou plus (dans les 3 dernières semaines) pour mesurer ta vraie dépense.' : `Il faut 10 journées de repas notés en entier sur les 3 dernières semaines (tu en as ${a.n}).`} Ensuite l'appli recalcule ton objectif à partir de ce que tu manges vraiment et de ta tendance de poids.</p>${t.adaptive ? `<div class="acts"><button class="btn sm ghost" data-action="h-adapt" data-v="0">Revenir au calcul de base (${num(t.calc, 0)})</button></div>` : ''}</section>`;
  const sg = v => `${v > 0 ? '−' : v < 0 ? '+' : ''}${num(Math.abs(v), 2)} kg / sem.`;
  return `<section class="panel">${head}<ul class="list k-list">
      <li class="row k-row"><span class="row-main"><span class="row-title">Mangé en moyenne</span><span class="row-meta">${a.logged} jours notés sur ${a.days}</span></span><span class="k-right"><b class="mono">${num(a.eat, 0)} kcal</b></span></li>
      <li class="row k-row"><span class="row-main"><span class="row-title">Évolution réelle</span><span class="row-meta">d'après la tendance de poids</span></span><span class="k-right"><b class="mono">${sg(a.perWeek)}</b></span></li>
      <li class="row k-row"><span class="row-main"><span class="row-title">Dépense estimée</span><span class="row-meta">mangé + ce que tu as perdu, dont ${num(a.sport, 0)} de sport par jour</span></span><span class="k-right t-good"><b class="mono">${num(a.spend, 0)} kcal</b></span></li></ul>
    <div class="pl-free"><b class="k-num">${num(a.prop, 0)} kcal</b><span>proposés${a.diff ? ` (actuel ${num(a.cur, 0)})` : ', comme maintenant'}</span></div>
    <p class="hint">Pour ${+p.rate > 0 ? `perdre ${num(+p.rate, 2)} kg` : +p.rate < 0 ? `prendre ${num(-p.rate, 2)} kg` : 'garder ton poids'} par semaine, sport compté à part. Le changement est limité à 300 kcal à la fois.</p>
    <div class="acts">${t.adaptive ? `<button class="btn sm ghost" data-action="h-adapt" data-v="0">Revenir au calcul (${num(t.calc, 0)})</button>` : ''}${a.diff ? `<button class="btn sm" data-action="h-adapt" data-v="${a.prop}">${icon('check', 14)}Appliquer ${num(a.prop, 0)}</button>` : ''}</div></section>`;
}

/* ---------- eau et fibres ---------- */
const waterId = d => `water-${d}`;
const FIBER_GOAL = 30;
export const waterGoal = d => (dayTotals(d).sport > 150 ? 2500 : 2000);
function waterPanel(d, tot) {
  const ml = +(S.get(waterId(d))?.ml) || 0, goal = waterGoal(d), cups = goal / 250;
  const withF = tot.meals.filter(m => m.fiber != null || (m.items || []).some(i => i.fiber != null));
  const fib = tot.meals.reduce((a, m) => a + (m.fiber != null ? +m.fiber : (m.items || []).reduce((b, i) => b + (+i.fiber || 0), 0)), 0);
  const top = tot.meals.map(m => ({ t: m.title, f: m.fiber != null ? +m.fiber : (m.items || []).reduce((b, i) => b + (+i.fiber || 0), 0) })).filter(x => x.f >= 1).sort((a, b) => b.f - a.f).slice(0, 3);
  return `<section class="panel"><div class="panel-h"><h3>Eau</h3><span class="n">${num(ml / 1000, 2)} L sur ${num(goal / 1000, 1)} L</span></div>
    <div class="cups">${Array.from({ length: cups }, (_, i) => `<button class="cup${(i + 1) * 250 <= ml ? ' on' : ''}" data-action="h-water" data-v="${(i + 1) * 250}" aria-label="${num((i + 1) / 4, 2)} L"></button>`).join('')}</div>
    <p class="hint">Un verre = 25 cl. Les jours de sport, l'objectif passe à 2,5 L.</p>
    <div class="panel-h"><h3>Fibres</h3><span class="n">${withF.length ? `${num(fib, 0)} g sur ${FIBER_GOAL} g` : '–'}</span></div>
    ${withF.length ? `<span class="k-gauge"><i class="t-good" style="width:${Math.min(100, fib / FIBER_GOAL * 100).toFixed(1)}%"></i></span>${top.length ? `<p class="muted small">${top.map(x => `${esc(x.t)} ${num(x.f, 0)} g`).join(' · ')}</p>` : ''}${fib < FIBER_GOAL && d === today() ? `<p class="hint">Pour monter : une poignée de lentilles, pois chiches ou haricots ajoute environ 8 g, une pomme 4 g.</p>` : ''}` : '<p class="hint">Les fibres sont comptées pour les repas analysés (photo, texte, code-barres) à partir de maintenant.</p>'}</section>`;
}

/* ---------- repas récents : « même chose qu'hier » et les habituels ---------- */
function recentPanel(d) {
  const type = d === today() ? mealNow() : 'diner', y = addDays(d, -1);
  const same = S.all('meal').filter(m => m.date === y && (m.mealType || 'collation') === type);
  const already = S.all('meal').filter(m => m.date === d);
  const from = addDays(d, -30), seen = new Map();
  S.all('meal').filter(m => m.date >= from && m.date < d && m.title).sort((a, b) => b.date.localeCompare(a.date)).forEach(m => {
    const k = norm(m.title), x = seen.get(k);
    if (x) { x.n++; x.types[m.mealType] = (x.types[m.mealType] || 0) + 1; } else seen.set(k, { m, n: 1, types: { [m.mealType]: 1 } });
  });
  const dishT = new Set(S.all('dish').map(x => norm(x.title)));
  const freq = [...seen.values()].filter(x => x.n >= 2 && !dishT.has(norm(x.m.title)) && !already.some(a => norm(a.title) === norm(x.m.title)))
    .sort((a, b) => (b.types[type] || 0) - (a.types[type] || 0) || b.n - a.n).slice(0, 5);
  if (!same.length && !freq.length) return '';
  const rows = [];
  if (same.length && !already.some(a => same.some(s => norm(s.title) === norm(a.title)))) rows.push(`<li class="row"><span class="mi-ic sm">${icon('repeat', 16)}</span><span class="row-main"><span class="row-title">Même chose qu'hier (${esc(MEAL_L[type].toLowerCase())})</span><span class="row-meta">${same.map(m => esc(m.title)).join(', ')}</span></span><span class="amount mono">${num(sum(same, 'kcal'), 0)}</span><button class="iconbtn sm plus" data-action="meal-same" data-date="${y}" data-type="${type}" aria-label="Ajouter">${icon('plus', 16)}</button></li>`);
  freq.forEach(x => rows.push(`<li class="row"><span class="mi-ic sm">${icon('fork', 16)}</span><span class="row-main"><span class="row-title">${esc(x.m.title)}</span><span class="row-meta">${x.n} fois ce mois</span></span><span class="amount mono">${num(x.m.kcal, 0)}</span><button class="iconbtn sm plus" data-action="meal-copy" data-id="${esc(x.m.id)}" aria-label="Ajouter ${esc(x.m.title)}">${icon('plus', 16)}</button></li>`));
  return `<section class="panel"><div class="panel-h"><h3>Récents</h3></div><ul class="list">${rows.join('')}</ul></section>`;
}
const copyMeal = (m, d, type) => { const { id, _u, _s, createdAt, ...rest } = m; return { ...rest, kind: 'meal', date: d, mealType: type, source: m.source === 'photo' ? 'récent' : m.source }; };

/* ---------- Apple Santé (via un Raccourci iOS) ---------- */
const IMPORT_URL = () => `${SUPABASE_URL.replace(/\/$/, '')}/functions/v1/health-import`;
const sha256 = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
function applePanel() {
  const link = S.get('health-link'), tok = (() => { try { return localStorage.getItem('qg-health-token'); } catch { return null; } })();
  const last = S.all('healthday').sort((a, b) => b.date.localeCompare(a.date))[0];
  let h = `<section class="panel"><div class="panel-h"><h3>Apple Santé</h3>${link ? `<span class="pill${last ? ' ok' : ''}">${last ? 'reçu le ' + esc(fmtDM(last.date)) : 'en attente'}</span>` : ''}</div>`;
  if (!link) return h + `<p class="muted">Une web app ne peut pas lire Apple Santé. Un Raccourci iOS automatique peut en revanche envoyer chaque soir tes pas, ton énergie active, ton sommeil et ton poids à Mon QG.</p><div class="acts"><button class="btn" data-action="apple-link">Configurer</button></div></section>`;
  h += `<details class="explain"${last ? '' : ' open'}><summary>Comment créer le Raccourci</summary><ol class="steps">
    <li>Ouvre l'app <b>Raccourcis</b> › onglet <b>Automatisation</b> › <b>+</b> › <b>Heure de la journée</b> : 23:30, chaque jour, <b>Exécuter immédiatement</b>.</li>
    <li>Ajoute l'action <b>Rechercher des échantillons de santé</b> : type <b>Pas</b>, date <b>aujourd'hui</b>, regroupés par <b>jour</b>. Puis <b>Calculer les statistiques</b> › <b>Somme</b>.</li>
    <li>Refais pareil pour <b>Énergie active</b> (somme), et si tu veux <b>Analyse du sommeil</b> (durée, en heures) et <b>Poids</b> (dernier).</li>
    <li>Ajoute <b>Obtenir le contenu de l'URL</b> : l'adresse ci-dessous, méthode <b>POST</b>, corps <b>JSON</b> avec les champs <code>token</code> (texte ci-dessous), <code>steps</code>, <code>activeKcal</code>, <code>sleepHours</code>, <code>weightKg</code> (chacun = le résultat de l'étape correspondante).</li>
    <li>Lance-le une fois à la main : « Apple Santé » ci-dessus doit passer à « reçu ».</li></ol>
    <div class="field"><label>Adresse</label><div class="quick-in"><input readonly value="${esc(IMPORT_URL())}"><button class="btn sm" data-action="copy" data-v="${esc(IMPORT_URL())}">Copier</button></div></div>
    ${tok ? `<div class="field"><label>Jeton (secret)</label><div class="quick-in"><input readonly value="${esc(tok)}"><button class="btn sm" data-action="copy" data-v="${esc(tok)}">Copier</button></div><p class="hint">Ne le partage pas : il permet d'écrire dans ton Mon QG. Tu peux en générer un nouveau à tout moment (l'ancien ne marche plus).</p></div>` : '<p class="hint">Le jeton n\'est affiché que sur l\'appareil qui l\'a créé. Génère-en un nouveau si besoin.</p>'}
    <p class="hint">Astuce : ajoute aussi une automatisation à 13:30 et 19:30 pour que le compteur se mette à jour dans la journée. Sans montre, l'iPhone ne compte que ce que tu fais avec lui en poche : note toujours tes séances de sport.</p></details>
    <div class="acts"><button class="btn ghost sm" data-action="apple-link">Nouveau jeton</button><button class="btn ghost sm" data-action="apple-unlink">Déconnecter</button></div></section>`;
  return h;
}

/* ---------- médicaments ---------- */
const ACTIONS = [['prendre', 'À avaler (comprimé, gélule…)'], ['inhaler', 'À inhaler'], ['appliquer', 'À appliquer sur la peau'], ['autre', 'Autre']];
const PER_DAY = [['1', '1 fois par jour'], ['2', '2 fois par jour'], ['3', '3 fois par jour'], ['4', '4 fois par jour']];
const DEF_TIMES = { 1: ['08:00'], 2: ['08:00', '20:00'], 3: ['08:00', '13:00', '20:00'], 4: ['08:00', '12:00', '16:00', '20:00'] };
const medsSorted = () => S.all('med').sort((a, b) => (a.active === false) - (b.active === false) || (a.title || '').localeCompare(b.title || '', 'fr'));
const medEnded = (m, td) => m.until && m.until < td;
const medLeft = (m, td) => m.until ? diffDays(td, m.until) : null;

/* Stock : doses restantes = stock saisi − prises cochées depuis (× doses par prise). */
const takes = m => Object.values(m.log || {}).reduce((a, x) => a + (x || []).length, 0);
const perTakeOf = m => +m.perTake || parseInt(m.dose, 10) || 1;
export function medStock(m, td = today()) {
  if (m.stock == null || m.stock === '') return null;
  const left = Math.max(0, +m.stock - perTakeOf(m) * (takes(m) - (+m.stockBase || 0)));
  const perDay = perTakeOf(m) * (m.times || []).length || 1, days = Math.floor(left / perDay);
  const rxLeft = m.rxUntil ? diffDays(td, m.rxUntil) : null;
  return { left, days, emptyOn: addDays(td, days), remind: addDays(td, Math.max(0, days - 5)), rxLeft, rxBoxes: m.rxBoxes != null && m.rxBoxes !== '' ? +m.rxBoxes : null };
}
/** Médicaments à racheter bientôt (7 jours ou moins). */
export const medsLow = (td = today()) => S.all('med').filter(m => m.active !== false && !medEnded(m, td)).map(m => ({ m, s: medStock(m, td) })).filter(x => x.s && x.s.days <= 7);

/** Lignes « à cocher » pour la liste du jour (Aujourd'hui / À faire). */
export function medRows(td = today()) {
  const out = [];
  S.all('med').filter(m => medDueOn(m, td)).forEach(m => m.times.forEach(t => {
    const done = medTaken(m, td, t);
    out.push({ done, t: toMin(t), html: `<li class="row${done ? ' done' : ''}"><span class="time">${esc(t)}</span><button class="check${done ? ' on' : ''}" data-action="med-take" data-id="${esc(m.id)}" data-t="${esc(t)}" aria-label="${done ? 'Annuler la prise' : 'Pris'}">${icon('check', 14)}</button>
      <a class="row-main" href="#sante/medicaments"><span class="row-title">${esc(VERB[m.action] || 'Prendre')} : ${esc(m.title)}</span><span class="row-meta"><span class="tag">Médicament</span>${m.dose ? `<span>${esc(m.dose)}</span>` : ''}${m.until ? `<span>${medLeft(m, td) === 0 ? 'dernier jour' : `encore ${plural(medLeft(m, td) + 1, 'jour')}`}</span>` : ''}</span></a></li>` });
  }));
  return out;
}

/** Encadré compact pour « Aujourd'hui » : une ligne par heure de prise encore à faire. */
export function medPanel(td = today()) {
  const byTime = {};
  S.all('med').filter(m => medDueOn(m, td)).forEach(m => m.times.forEach(t => (byTime[t] ||= []).push(m)));
  const all = Object.entries(byTime).sort(([a], [b]) => a.localeCompare(b));
  if (!all.length) return '';
  const pending = all.map(([t, ms]) => [t, ms.filter(m => !medTaken(m, td, t))]).filter(([, ms]) => ms.length);
  if (!pending.length) return '';
  const now = new Date().getHours() * 60 + new Date().getMinutes();
  const total = all.reduce((a, [, ms]) => a + ms.length, 0), done = total - pending.reduce((a, [, ms]) => a + ms.length, 0);
  return `<section class="panel"><div class="panel-h"><h3>Médicaments</h3><span class="n">${done}/${total}</span><a class="link" href="#sante/medicaments">Détails</a></div><ul class="list">${pending.map(([t, ms]) => `<li class="row"><span class="time${toMin(t) <= now ? ' late' : ''}">${esc(t)}</span>
    <span class="row-main"><span class="row-title">${ms.map(m => esc(m.title)).join(', ')}</span>${ms.some(m => m.dose) ? `<span class="row-meta">${ms.filter(m => m.dose).map(m => `${esc(m.title)} : ${esc(m.dose)}`).join(' · ')}</span>` : ''}</span>
    <button class="btn sm${toMin(t) <= now ? '' : ' ghost'}" data-action="med-take-all" data-t="${esc(t)}" data-ids="${esc(ms.map(m => m.id).join(','))}">${icon('check', 14)}Pris</button></li>`).join('')}</ul></section>`;
}

function renderMeds() {
  const td = today(), ms = medsSorted();
  const cur = ms.filter(m => !medEnded(m, td)), old = ms.filter(m => medEnded(m, td));
  let html = `<div class="toolbar"><button class="btn" data-action="med-edit">${icon('plus', 16)}Ajouter un médicament</button></div>`;
  if (!ms.length) return html + `<section class="panel"><p class="empty">Ajoute tes traitements avec leurs heures de prise : tu reçois une notification à l'heure de chaque prise, et la prise apparaît dans « Aujourd'hui ».</p></section>`;
  const card = m => {
    const due = medDueOn(m, td), taken = due ? m.times.filter(t => medTaken(m, td, t)).length : 0;
    const days = m.start ? Object.keys(m.log || {}).filter(d => d >= m.start && d < td) : [];
    const span = m.start ? Math.max(0, diffDays(m.start, td)) : 0;
    const full = days.filter(d => (m.log[d] || []).length >= m.times.length).length;
    const left = medLeft(m, td), sk = medStock(m, td);
    const stock = sk ? `<span class="${sk.days <= 7 ? 'late' : ''}">${plural(sk.left, 'dose')} · ${sk.days <= 0 ? 'vide' : `vide vers le ${esc(fmtShort(sk.emptyOn))}`}</span>${sk.rxLeft != null ? `<span${sk.rxLeft < 30 ? ' class="late"' : ''}>ordonnance ${sk.rxLeft < 0 ? 'expirée' : `jusqu'au ${esc(fmtShort(m.rxUntil))}`}${sk.rxBoxes != null ? ` · ${plural(sk.rxBoxes, 'boîte')}` : ''}</span>` : ''}` : '';
    return `<li class="row${m.active === false || medEnded(m, td) ? ' off' : ''}"><button class="row-main" data-action="med-edit" data-id="${esc(m.id)}"><span class="row-title">${esc(m.title)}${m.dose ? ` <span class="muted">· ${esc(m.dose)}</span>` : ''}</span>
      <span class="row-meta"><span>${esc(m.times.join(' · '))}</span>${m.until ? `<span${left != null && left <= 1 && left >= 0 ? ' class="late"' : ''}>${medEnded(m, td) ? `terminé le ${esc(fmtShort(m.until))}` : left === 0 ? "dernier jour aujourd'hui" : `jusqu'au ${esc(fmtShort(m.until))} (encore ${plural(left + 1, 'jour')})`}</span>` : '<span>traitement de fond</span>'}${span ? `<span>${full}/${span} jour${span > 1 ? 's' : ''} complet${full > 1 ? 's' : ''}</span>` : ''}${stock}${m.note ? `<span>${esc(m.note)}</span>` : ''}</span></button>
      ${sk && +m.boxSize ? `<button class="btn sm ghost" data-action="med-box" data-id="${esc(m.id)}">${icon('plus', 14)}Boîte</button>` : ''}
      ${due ? `<span class="pill${taken === m.times.length ? ' ok' : ''}">${taken}/${m.times.length}</span>` : ''}</li>`;
  };
  const today_ = medRows(td).sort((a, b) => a.t - b.t);
  if (today_.length) html += `<section class="panel"><div class="panel-h"><h3>Aujourd'hui</h3><span class="n">${today_.filter(x => x.done).length}/${today_.length}</span></div><ul class="list">${today_.map(x => x.html).join('')}</ul></section>`;
  if (cur.length) html += `<section class="panel"><div class="panel-h"><h3>Mes traitements</h3></div><ul class="list">${cur.map(card).join('')}</ul></section>`;
  if (old.length) html += `<section class="panel"><details><summary>Terminés (${old.length})</summary><ul class="list">${old.map(card).join('')}</ul></details></section>`;
  return html + `<p class="hint">Mon QG te rappelle les prises : il ne remplace pas l'ordonnance ni l'avis de ton médecin ou pharmacien.</p>`;
}

function editMed(m = null) {
  const n = m ? String(Math.min(4, m.times.length)) : '1';
  const tf = [1, 2, 3, 4].map(i => ({ k: `t${i}`, label: `${i === 1 ? '1re' : i + 'e'} prise`, type: 'time', default: DEF_TIMES[+n][i - 1] || '', showIf: v => +v.perDay >= i }));
  const vals = m ? { ...m, perDay: n, ...Object.fromEntries(m.times.map((t, i) => [`t${i + 1}`, t])) } : { start: today() };
  openForm({ title: m ? 'Modifier le médicament' : 'Nouveau médicament', submitLabel: m ? 'Enregistrer' : 'Ajouter',
    fields: [
      { k: 'title', label: 'Nom', required: true, full: true, placeholder: 'Ex. Symbicort' },
      { k: 'action', label: 'Comment', type: 'select', options: ACTIONS, default: 'prendre' },
      { k: 'dose', label: 'Dose', optional: true, placeholder: 'Ex. 2 bouffées, 1 comprimé' },
      { k: 'perDay', label: 'Combien de fois', type: 'select', options: PER_DAY, default: n },
      ...tf,
      { k: 'start', label: 'À partir du', type: 'date', default: today() },
      { k: 'until', label: "Jusqu'au (inclus)", type: 'date', optional: true, hint: 'Laisse vide pour un traitement de fond.' },
      { k: 'note', label: 'Note', optional: true, full: true, placeholder: 'Ex. pendant le repas' },
      { k: 'perTake', label: 'Doses par prise', type: 'number', step: '1', min: 1, optional: true, hint: 'Ex. 2 pour 2 bouffées. Sert à compter le stock.' },
      { k: 'stockNow', label: 'Doses restantes maintenant', type: 'number', step: '1', min: 0, optional: true, hint: 'Le compteur de l’inhalateur ou les comprimés restants. Chaque prise cochée en retire.' },
      { k: 'boxSize', label: 'Doses par boîte', type: 'number', step: '1', min: 1, optional: true, placeholder: 'Ex. 120' },
      { k: 'rxUntil', label: 'Ordonnance valable jusqu’au', type: 'date', optional: true },
      { k: 'rxBoxes', label: 'Boîtes restantes sur l’ordonnance', type: 'number', step: '1', min: 0, optional: true },
    ],
    values: { ...vals, stockNow: m && medStock(m) ? medStock(m).left : '', perTake: m?.perTake || (m ? perTakeOf(m) : '') },
    onDelete: m ? async () => { await S.remove(m.id); toast('Médicament supprimé'); } : null,
    onSubmit: async v => {
      const times = [...new Set([1, 2, 3, 4].slice(0, +v.perDay).map(i => v[`t${i}`]).filter(Boolean))].sort();
      if (!times.length) return 'Indique au moins une heure de prise.';
      if (v.until && v.start && v.until < v.start) return 'La date de fin est avant la date de début.';
      const it = { ...(m || {}), kind: 'med', title: v.title, action: v.action, dose: v.dose, times, start: v.start || today(), until: v.until, note: v.note, log: m?.log || {},
        perTake: v.perTake ? +v.perTake : null, boxSize: v.boxSize ? +v.boxSize : null, rxUntil: v.rxUntil || null, rxBoxes: v.rxBoxes !== '' && v.rxBoxes != null ? +v.rxBoxes : null };
      const cur = m ? medStock(m) : null;
      if (v.stockNow === '' || v.stockNow == null) { it.stock = null; it.stockBase = null; }
      else if (!cur || +v.stockNow !== cur.left || it.perTake !== m.perTake) { it.stock = +v.stockNow; it.stockBase = takes(it); }
      await S.save(it);
    } });
  // Quand on change le nombre de prises, propose des heures par défaut pour les nouvelles cases vides.
  const form = document.querySelector('#modal form');
  const sel = form?.querySelector('[data-k=perDay] select');
  sel?.addEventListener('change', () => { const d = DEF_TIMES[+sel.value]; [1, 2, 3, 4].forEach(i => { const inp = form.querySelector(`[data-k=t${i}] input`); if (inp && d[i - 1] && (!m || !inp.value || i > m.times.length)) inp.value = d[i - 1]; }); });
}

/* ---------- photo -> JPEG réduit ---------- */
function shrink(file, max = 1024) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve({ data: c.toDataURL('image/jpeg', 0.8), url });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Image illisible')); };
    img.src = url;
  });
}
async function analyze(body) {
  if (!S.supa || !S.session) throw new Error('Connecte-toi (Plus > Réglages) pour analyser les photos.');
  const { data, error } = await S.supa.functions.invoke('food', { body });
  if (error) { let m = 'L’analyse ne répond pas, réessaie.'; try { const j = await error.context?.json(); if (j?.error) m = j.error; } catch {} throw new Error(m); }
  return data;
}

/* ---------- éditeur de repas (après analyse, saisie, modification) ---------- */
const CONF = { haute: 'Estimation fiable', moyenne: 'Estimation moyenne', basse: 'Estimation incertaine' };
function mealEditor({ meal = null, result = null, photo = null, text = '', source = null, dish = null, dishId = null } = {}) {
  const m = dish ? { title: dish.title, items: dish.items, source: 'plat' } : meal || { date: day || today(), mealType: mealNow(), title: result?.title || '', items: result?.items?.length ? result.items : [{ name: '', grams: 0, kcal: 0, protein: 0, carbs: 0, fat: 0 }], source: source || (photo ? 'photo' : result ? 'texte' : 'manuel') };
  let items = m.items.map(i => ({ ...i, base: { ...i } }));
  const row = (i, k) => `<div class="mi-row" data-i="${k}"><input class="mi-name" value="${esc(i.name)}" placeholder="Aliment" aria-label="Aliment"><label class="mi-num"><input class="mi-g" inputmode="decimal" value="${i.grams || ''}" aria-label="Grammes"><span>g</span></label><label class="mi-num"><input class="mi-k" inputmode="decimal" value="${i.kcal || ''}" aria-label="Calories"><span>kcal</span></label><button type="button" class="iconbtn sm" data-m="rm" aria-label="Retirer">${icon('x', 14)}</button></div>`;
  const sheet = openSheet(`<form class="form meal-form" novalidate><h2>${dish ? 'Modifier le plat' : meal ? 'Modifier le repas' : 'Ajouter le repas'}</h2>
    ${photo ? `<img class="meal-photo" src="${photo}" alt="">` : ''}
    ${result && (CONF[result.confidence] || result.note) ? `<p class="muted">${[CONF[result.confidence], result.note].filter(Boolean).map(esc).join(' · ')}</p>` : ''}
    <div class="fields">
      <div class="field full"><label for="mTitle">Nom</label><input id="mTitle" value="${esc(m.title)}" placeholder="Ex. Poulet curry et riz"></div>
      ${dish ? '' : `<div class="field"><label for="mType">Repas</label><select id="mType">${MEALS.map(([k, l]) => `<option value="${k}"${k === m.mealType ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field"><label for="mDate">Date</label><input id="mDate" type="date" value="${esc(m.date)}"></div>`}
    </div>
    <div class="mi-list"></div>
    <div class="mi-foot"><button type="button" class="btn sm ghost" data-m="add">${icon('plus', 14)}Ajouter un aliment</button><span class="spacer"></span><b class="mono" id="mTotal"></b></div>
    ${(photo || result) && source !== 'code-barres' && source !== 'plat' ? `<div class="field full"><label for="mHint">Corriger l'estimation <span class="opt">(optionnel)</span></label><div class="quick-in"><input id="mHint" value="${esc(text)}" placeholder="Ex. 300 g de riz, sans sauce"><button type="button" class="btn sm" data-m="redo">Recalculer</button></div></div>` : ''}
    <p class="hint">Changer les grammes recalcule les calories de l'aliment.</p>
    ${dish || meal?.dishId || dishId ? '' : `<label class="checkline"><input type="checkbox" id="mSave"><span>Enregistrer dans « Mes plats » pour le rajouter en un geste la prochaine fois</span></label>`}
    <p class="err" hidden></p>
    <div class="sheet-foot">${meal || dish ? '<button type="button" class="btn danger" data-m="del">Supprimer</button>' : ''}<span class="spacer"></span><button type="button" class="btn ghost" data-m="cancel">Annuler</button><button class="btn" type="submit">Enregistrer</button></div></form>`, { onClose: () => { if (photo) URL.revokeObjectURL(photo); } });
  const form = sheet.querySelector('form'), list = form.querySelector('.mi-list');
  const draw = () => { list.innerHTML = items.map(row).join(''); total(); };
  const total = () => { form.querySelector('#mTotal').textContent = `${num(items.reduce((a, i) => a + (+i.kcal || 0), 0), 0)} kcal`; };
  draw();
  list.addEventListener('input', e => {
    const r = e.target.closest('[data-i]'); if (!r) return;
    const it = items[+r.dataset.i], v = +String(e.target.value).replace(',', '.') || 0;
    if (e.target.classList.contains('mi-name')) it.name = e.target.value;
    if (e.target.classList.contains('mi-k')) { it.kcal = v; it.base = { ...it }; }
    if (e.target.classList.contains('mi-g')) {
      const b = it.base; it.grams = v;
      if (b && b.grams > 0) { const k = v / b.grams; ['kcal', 'protein', 'carbs', 'fat', 'fiber'].forEach(x => { it[x] = Math.round((+b[x] || 0) * k); }); r.querySelector('.mi-k').value = it.kcal || ''; }
    }
    total();
  });
  form.addEventListener('click', async e => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    const a = b.dataset.m;
    if (a === 'cancel') closeSheet();
    if (a === 'add') { items.push({ name: '', grams: 0, kcal: 0, protein: 0, carbs: 0, fat: 0, base: null }); draw(); list.querySelector('.mi-row:last-child .mi-name').focus(); }
    if (a === 'rm') { items.splice(+b.closest('[data-i]').dataset.i, 1); draw(); }
    if (a === 'del') { if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = 'Confirmer'; return; } await S.remove((dish || meal).id); closeSheet(); toast(dish ? 'Plat retiré de « Mes plats »' : 'Repas supprimé'); }
    if (a === 'redo') {
      const hint = form.querySelector('#mHint').value.trim();
      b.disabled = true; b.textContent = 'Analyse…';
      try {
        const r = await analyze({ image: sheet._img || undefined, text: hint || (!sheet._img ? form.querySelector('#mTitle').value : '') });
        items = r.items.map(i => ({ ...i, base: { ...i } }));
        if (!form.querySelector('#mTitle').value || result) form.querySelector('#mTitle').value = r.title;
        draw();
      } catch (err) { toast(err.message); }
      b.disabled = false; b.textContent = 'Recalculer';
    }
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const clean = items.filter(i => i.name.trim() || +i.kcal).map(({ base, ...i }) => ({ ...i, name: i.name.trim() || 'Aliment' }));
    if (!clean.length) { const er = form.querySelector('.err'); er.textContent = 'Ajoute au moins un aliment.'; er.hidden = false; return; }
    const title = form.querySelector('#mTitle').value.trim() || clean.map(i => i.name).slice(0, 2).join(', ');
    const tot = { items: clean, kcal: sum(clean, 'kcal'), protein: sum(clean, 'protein'), carbs: sum(clean, 'carbs'), fat: sum(clean, 'fat'), ...(clean.some(i => i.fiber != null) ? { fiber: sum(clean, 'fiber') } : {}) };
    if (dish) { await S.save({ ...dish, title, ...tot }); haptic(); closeSheet(); toast('Plat mis à jour'); return; }
    let link = meal?.dishId || dishId || null;
    if (form.querySelector('#mSave')?.checked) {
      const same = S.all('dish').find(d => norm(d.title) === norm(title));
      const d = await S.save({ ...(same || { kind: 'dish', uses: 0 }), title, ...tot, uses: (same?.uses || 0) + 1, lastUsed: Date.now() });
      link = d.id;
    } else if (dishId && !meal) { const d = S.get(dishId); if (d) await S.save({ ...d, uses: (d.uses || 0) + 1, lastUsed: Date.now() }); }
    await S.save({ ...(meal || {}), kind: 'meal', source: m.source, dishId: link, title, mealType: form.querySelector('#mType').value, date: form.querySelector('#mDate').value || today(), ...tot });
    haptic(); closeSheet(); toast(form.querySelector('#mSave')?.checked ? 'Repas enregistré et ajouté à « Mes plats »' : 'Repas enregistré');
  });
  return sheet;
}

/* ---------- mes plats ---------- */
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const dishesSorted = () => S.all('dish').sort((a, b) => (b.uses || 0) - (a.uses || 0) || (b.lastUsed || 0) - (a.lastUsed || 0));
const dishRow = d => `<li class="row"><button class="row-main" data-action="dish-open" data-id="${esc(d.id)}"><span class="row-title">${esc(d.title)}</span><span class="row-meta"><span>${num(d.kcal, 0)} kcal</span>${(d.items || []).length > 1 ? `<span>${(d.items || []).map(i => esc(i.name)).slice(0, 3).join(', ')}</span>` : ''}</span></button>
  <button class="btn sm" data-action="dish-add" data-id="${esc(d.id)}" aria-label="Ajouter ${esc(d.title)} au journal">${icon('plus', 14)}Ajouter</button></li>`;
function dishPanel() {
  const ds = dishesSorted();
  if (!ds.length) return `<section class="panel"><div class="panel-h"><h3>Mes plats</h3></div><p class="empty">Quand tu ajoutes un repas, coche « Enregistrer dans Mes plats » : la prochaine fois, il s'ajoute en un geste, sans photo.</p></section>`;
  return `<section class="panel"><div class="panel-h"><h3>Mes plats</h3><span class="n">${ds.length}</span>${ds.length > 5 ? '<button class="link" data-action="dish-all">Tout voir</button>' : ''}</div><ul class="list">${ds.slice(0, 5).map(dishRow).join('')}</ul></section>`;
}
async function addDish(d) {
  await S.save({ kind: 'meal', source: 'plat', dishId: d.id, title: d.title, mealType: mealNow(), date: day || today(), items: d.items, kcal: d.kcal, protein: d.protein, carbs: d.carbs, fat: d.fat, ...(d.fiber != null ? { fiber: d.fiber } : {}) });
  await S.save({ ...d, uses: (d.uses || 0) + 1, lastUsed: Date.now() });
  haptic(); toast(`${d.title} ajouté (${num(d.kcal, 0)} kcal)`);
}

function loadingSheet(msg, photo) {
  return openSheet(`<h2>${esc(msg)}</h2>${photo ? `<img class="meal-photo" src="${photo}" alt="">` : ''}<p class="muted">Quelques secondes…</p><span class="meter"><i class="loading-bar"></i></span>`);
}

/* ---------- code-barres : lecture (ZXing, local) + Open Food Facts ---------- */
let zx = null;
const loadZX = () => zx ??= import('../../vendor/zxing/reader/index.js').then(m => {
  m.prepareZXingModule({ overrides: { locateFile: (p, prefix) => p.endsWith('.wasm') ? new URL('vendor/zxing/zxing_reader.wasm', location.href).href : prefix + p } });
  return m;
});
const RETAIL = { formats: ['EAN-13', 'EAN-8', 'UPC-A', 'UPC-E'], tryHarder: true, maxNumberOfSymbols: 1 };
const validCode = s => /^\d{8,14}$/.test(s);

async function lookup(code) {
  const pick = p => {
    const n = p.nutriments || {};
    const kcal = n['energy-kcal_100g'] ?? (n.energy_100g != null ? n.energy_100g / 4.184 : null);
    return { name: [p.product_name_fr || p.product_name, p.brands?.split(',')[0]].filter(Boolean).join(' · ') || `Produit ${code}`,
      kcal100: kcal, p100: n.proteins_100g, c100: n.carbohydrates_100g, f100: n.fat_100g, fi100: n.fiber_100g,
      serving: +p.serving_quantity || null, servingLabel: p.serving_size || '', pack: +p.product_quantity || null };
  };
  const fields = 'product_name,product_name_fr,brands,nutriments,serving_size,serving_quantity,product_quantity';
  try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${fields}`);
    if (r.ok || r.status === 404) { const j = await r.json(); return j.product ? pick(j.product) : null; }
    throw new Error('off ' + r.status);
  } catch (e) {
    if (!S.supa || !S.session) throw new Error('Open Food Facts ne répond pas. Réessaie plus tard.');
    const { data, error } = await S.supa.functions.invoke('food', { body: { barcode: code } });
    if (error) throw new Error('Open Food Facts ne répond pas. Réessaie plus tard.');
    return data.product ? pick(data.product) : null;
  }
}

async function onCode(code) {
  closeSheet();
  toast('Recherche du produit…');
  let p;
  try { p = await lookup(code); } catch (e) { toast(e.message); return; }
  if (!p || p.kcal100 == null) {
    toast(p ? 'Calories absentes pour ce produit : saisis-les.' : 'Produit inconnu d’Open Food Facts : saisis-le à la main.');
    mealEditor({ result: { title: p?.name || '', items: [{ name: p?.name || '', grams: 0, kcal: 0, protein: 0, carbs: 0, fat: 0 }] }, source: 'code-barres' });
    return;
  }
  const g = p.serving || 100, k = g / 100, r0 = x => Math.round((+x || 0) * k);
  const note = `${Math.round(p.kcal100)} kcal pour 100 g${p.serving ? ` · portion conseillée : ${p.servingLabel || p.serving + ' g'}` : ''}${p.pack ? ` · paquet : ${p.pack} g` : ''}. Mets les grammes que tu as mangés.`;
  mealEditor({ result: { title: p.name, note, items: [{ name: p.name, grams: g, kcal: r0(p.kcal100), protein: r0(p.p100), carbs: r0(p.c100), fat: r0(p.f100), ...(p.fi100 != null ? { fiber: r0(p.fi100) } : {}) }] }, source: 'code-barres' });
}

function openScanner() {
  let stream = null, stop = false, busy = false;
  const sheet = openSheet(`<h2>Scanner un code-barres</h2>
    <div class="scan-box"><video playsinline muted autoplay></video><span class="scan-line"></span></div>
    <p class="muted scan-msg">Vise le code-barres du paquet, bien à plat et éclairé.</p>
    <form class="quick-in scan-manual"><input inputmode="numeric" pattern="[0-9]*" placeholder="Ou tape les chiffres sous le code" aria-label="Chiffres du code-barres"><button class="btn sm">OK</button></form>
    <label class="link scan-file">Ou prendre une photo du code<input type="file" accept="image/*" hidden></label>
    <div class="sheet-foot"><span class="spacer"></span><button class="btn ghost" data-s="close">Fermer</button></div>`,
    { onClose: () => { stop = true; stream?.getTracks().forEach(t => t.stop()); } });
  const video = sheet.querySelector('video'), msg = sheet.querySelector('.scan-msg');
  const found = code => { if (stop) return; stop = true; haptic(); stream?.getTracks().forEach(t => t.stop()); onCode(code); };
  sheet.querySelector('[data-s=close]').addEventListener('click', closeSheet);
  sheet.querySelector('.scan-manual').addEventListener('submit', e => {
    e.preventDefault(); const v = e.target.querySelector('input').value.replace(/\D/g, '');
    if (validCode(v)) found(v); else toast('Un code-barres fait 8 à 13 chiffres.');
  });
  sheet.querySelector('.scan-file input').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    msg.textContent = 'Lecture de la photo…';
    try { const m = await loadZX(); const r = (await m.readBarcodesFromImageFile(f, RETAIL)).find(x => x.isValid); if (r) found(r.text); else msg.textContent = 'Aucun code-barres lisible sur la photo. Réessaie de plus près.'; }
    catch (err) { msg.textContent = 'Lecture impossible : ' + err.message; }
  });
  (async () => {
    const native = 'BarcodeDetector' in window ? await BarcodeDetector.getSupportedFormats?.().then(f => f.includes('ean_13') ? new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] }) : null).catch(() => null) : null;
    const m = native ? null : loadZX();
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); }
    catch (err) { sheet.querySelector('.scan-box').hidden = true; msg.textContent = 'Caméra inaccessible : autorise-la dans les réglages, ou tape les chiffres / prends une photo du code.'; return; }
    if (stop) { stream.getTracks().forEach(t => t.stop()); return; }
    video.srcObject = stream; await video.play().catch(() => {});
    const zxm = m && await m;
    const c = document.createElement('canvas'), ctx = c.getContext('2d', { willReadFrequently: true });
    const tick = async () => {
      if (stop) return;
      if (!busy && video.readyState >= 2 && video.videoWidth) {
        busy = true;
        try {
          if (native) { const r = await native.detect(video); if (r[0]?.rawValue) return found(r[0].rawValue); }
          else {
            const vw = video.videoWidth, vh = video.videoHeight, w = Math.round(vw * 0.9), h = Math.round(vh * 0.5);
            c.width = w; c.height = h; ctx.drawImage(video, (vw - w) / 2, (vh - h) / 2, w, h, 0, 0, w, h);
            const r = (await zxm.readBarcodesFromImageData(ctx.getImageData(0, 0, w, h), RETAIL)).find(x => x.isValid);
            if (r) return found(r.text);
          }
        } catch (e) { console.warn(e); }
        busy = false;
      }
      setTimeout(tick, 120);
    };
    tick();
  })();
}

/** Formulaire de séance (existante, ou nouvelle avec des valeurs proposées). */
export function openWorkout(w = null, preset = {}) {
  openForm({ title: w ? 'Modifier la séance' : 'Séance de sport',
    fields: [
      { k: 'sport', label: 'Sport', type: 'select', options: Object.entries(SPORTS).map(([k, [l]]) => [k, l]), default: 'foot' },
      { k: 'minutes', label: 'Durée (minutes)', type: 'number', min: 1, step: '1', required: true, default: 60 },
      { k: 'intensity', label: 'Intensité', type: 'select', options: Object.entries(INTENS).map(([k, [l]]) => [k, l]), default: 'normal' },
      { k: 'date', label: 'Date', type: 'date', default: day || today() },
      { k: 'note', label: 'Note', optional: true, full: true, placeholder: 'Ex. Five avec les potes' },
    ],
    values: w || preset, submitLabel: w ? 'Enregistrer' : 'Ajouter',
    onDelete: w ? async () => { await S.remove(w.id); toast('Séance supprimée'); } : null,
    onSubmit: async v => {
      const it = { ...(w || {}), kind: 'workout', ...v, date: v.date || today() };
      it.kcal = workoutKcal(it);
      await S.save(it); toast(`≈ ${it.kcal} kcal brûlées`);
    } });
}
/** Estime un repas décrit en texte puis ouvre la fiche à valider. */
export async function describeMeal(text) {
  loadingSheet('Estimation du repas');
  try { const r = await analyze({ text }); mealEditor({ result: r }); } catch (e) { closeSheet(); toast(e.message); }
}
export async function saveWeight(kg) {
  const td = today(), ex = S.all('weight').find(w => w.date === td);
  await S.save({ ...(ex || {}), kind: 'weight', kg, date: td });
  haptic(); toast(ex ? 'Pesée du jour mise à jour' : `Pesée enregistrée : ${num(kg)} kg`);
}

/* ---------- actions ---------- */
register({
  'h-adapt': async el => { const p = profile(); if (!p) return; const v = +el.dataset.v; await S.save({ ...p, kcalOverride: v || null, adaptiveAt: v ? today() : null }); toast(v ? `Nouvel objectif : ${num(v, 0)} kcal` : 'Retour au calcul de base'); },
  'h-adapt-skip': () => { try { localStorage.setItem('qg-adapt-skip', wk()); } catch {} },
  'h-water': async el => { const d = day || today(), cur = S.get(waterId(d)), v = +el.dataset.v, ml = +(cur?.ml) || 0; haptic(); await S.save({ ...(cur || {}), id: waterId(d), kind: 'water', date: d, ml: ml === v ? v - 250 : v }); },
  'meal-same': async el => { const d = day || today(), ms = S.all('meal').filter(m => m.date === el.dataset.date && (m.mealType || 'collation') === el.dataset.type); await S.saveMany(ms.map(m => copyMeal(m, d, el.dataset.type))); haptic(); toast(`Ajouté : ${num(sum(ms, 'kcal'), 0)} kcal`); },
  'meal-copy': async el => { const m = S.get(el.dataset.id); if (!m) return; const d = day || today(); await S.save(copyMeal(m, d, d === today() ? mealNow() : m.mealType)); haptic(); toast(`${m.title} ajouté (${num(m.kcal, 0)} kcal)`); },
  'h-day': el => { const td = today(); const n = addDays(day || td, +el.dataset.d); day = n > td ? td : n; },
  'h-photo': async input => {
    const f = input.files && input.files[0]; input.value = '';
    if (!f) return;
    let img;
    try { img = await shrink(f); } catch (e) { toast(e.message); return; }
    loadingSheet('Analyse du plat', img.url);
    try {
      const r = await analyze({ image: img.data });
      const s = mealEditor({ result: r, photo: img.url });
      s._img = img.data;
    } catch (e) { closeSheet(); URL.revokeObjectURL(img.url); toast(e.message); }
  },
  'h-describe': () => {
    openForm({ title: 'Décrire un repas', fields: [{ k: 'text', label: 'Ce que tu as mangé', type: 'textarea', required: true, full: true, placeholder: 'Ex. Un grec frites avec un coca, ou 2 œufs, 2 tartines de beurre et un café au lait' }],
      submitLabel: 'Estimer', onSubmit: async v => {
        const r = await analyze({ text: v.text });
        setTimeout(() => mealEditor({ result: r, text: '' }), 0);
      } });
  },
  'h-manual': () => mealEditor(),
  'apple-link': async () => {
    if (!S.supa || !S.session) { toast('Connecte-toi d’abord (Plus › Réglages).'); return; }
    const tok = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
    await S.save({ ...(S.get('health-link') || {}), id: 'health-link', kind: 'healthlink', hash: await sha256(tok), createdAt: Date.now() });
    try { localStorage.setItem('qg-health-token', tok); } catch {}
    await S.sync();
    toast('Jeton créé : suis les étapes pour créer le Raccourci.');
  },
  'apple-unlink': async () => { await S.remove('health-link'); try { localStorage.removeItem('qg-health-token'); } catch {} toast('Apple Santé déconnecté'); },
  'copy': async el => { try { await navigator.clipboard.writeText(el.dataset.v); toast('Copié'); } catch { toast('Copie impossible : sélectionne le texte.'); } },
  'dish-add': async el => { const d = S.get(el.dataset.id); if (!d) return; if (el.closest('#modal')) closeSheet(); await addDish(d); },
  'dish-open': el => {
    const d = S.get(el.dataset.id); if (!d) return;
    // Ouvre le plat pour ajuster la portion avant de l'ajouter ; « Modifier le plat » change la fiche enregistrée.
    const s = mealEditor({ result: { title: d.title, items: d.items }, source: 'plat', dishId: d.id });
    s.querySelector('.sheet-foot').insertAdjacentHTML('afterbegin', `<button type="button" class="btn ghost sm" data-action="dish-edit" data-id="${esc(d.id)}">Modifier le plat</button>`);
  },
  'dish-edit': el => { const d = S.get(el.dataset.id); if (d) mealEditor({ dish: d }); },
  'dish-all': () => {
    const sheet = openSheet(`<h2>Mes plats</h2><div class="field"><label for="dishQ">Rechercher</label><input id="dishQ" autocomplete="off" placeholder="Riz, poulet…"></div><ul class="list" id="dishL"></ul>
      <div class="sheet-foot"><span class="spacer"></span><button class="btn ghost" data-c="close">Fermer</button></div>`);
    const draw = q => { sheet.querySelector('#dishL').innerHTML = dishesSorted().filter(d => !q || norm(d.title).includes(norm(q))).map(dishRow).join('') || '<p class="empty">Aucun plat.</p>'; };
    draw('');
    sheet.querySelector('#dishQ').addEventListener('input', e => draw(e.target.value));
    sheet.querySelector('[data-c=close]').addEventListener('click', closeSheet);
  },
  'med-edit': el => editMed(el.dataset.id ? S.get(el.dataset.id) : null),
  'med-take-all': async el => {
    const td = today(), t = el.dataset.t;
    const ms = el.dataset.ids.split(',').map(id => S.get(id)).filter(Boolean);
    await S.saveMany(ms.map(m => ({ ...m, log: { ...(m.log || {}), [td]: [...new Set([...((m.log || {})[td] || []), t])].sort() } })));
    haptic(); toast(`Prise de ${t} notée`);
  },
  'med-take': async el => {
    const m = S.get(el.dataset.id); if (!m) return;
    const td = today(), t = el.dataset.t, log = { ...(m.log || {}) }, cur = new Set(log[td] || []);
    if (cur.has(t)) cur.delete(t); else { cur.add(t); haptic(); }
    log[td] = [...cur].sort();
    await S.save({ ...m, log });
  },
  'med-box': async el => {
    const m = S.get(el.dataset.id); if (!m) return; const sk = medStock(m);
    await S.save({ ...m, stock: (sk ? sk.left : 0) + +m.boxSize, stockBase: takes(m), rxBoxes: m.rxBoxes != null && m.rxBoxes !== '' ? Math.max(0, +m.rxBoxes - 1) : m.rxBoxes });
    haptic(); toast(`Nouvelle boîte : ${plural((sk ? sk.left : 0) + +m.boxSize, 'dose')}`);
  },
  'h-scan': () => openScanner(),
  'h-meal': el => { const m = S.get(el.dataset.id); if (m) mealEditor({ meal: m }); },
  'h-sport': el => openWorkout(el.dataset.id ? S.get(el.dataset.id) : null),
  'h-weight': el => {
    const w = S.get(el.dataset.id); if (!w) return;
    openForm({ title: 'Modifier la pesée', fields: [{ k: 'kg', label: 'Poids (kg)', type: 'number', step: '0.1', min: 20, required: true }, { k: 'date', label: 'Date', type: 'date' }],
      values: w, onDelete: async () => { await S.remove(w.id); }, onSubmit: async v => { await S.save({ ...w, ...v }); } });
  },
  'h-profile': () => {
    const p = profile() || {};
    openForm({ title: 'Mon objectif',
      fields: [
        { k: 'sex', label: 'Sexe (pour la formule)', type: 'select', options: [['', 'Choisir…'], ['h', 'Homme'], ['f', 'Femme']], required: true },
        { k: 'birthYear', label: 'Année de naissance', type: 'number', min: 1940, step: '1', required: true },
        { k: 'heightCm', label: 'Taille (cm)', type: 'number', min: 120, step: '1', required: true },
        { k: 'startKg', label: 'Poids actuel (kg)', type: 'number', step: '0.1', min: 30, required: !weights().length, optional: !!weights().length, hint: weights().length ? 'Déjà connu par tes pesées : laisse vide.' : '' },
        { k: 'activity', label: 'Activité hors sport', type: 'select', options: ACTIVITY, default: '1.2', full: true, hint: 'Le sport se note à part : ne le compte pas ici.' },
        { k: 'rate', label: 'Ce que je veux', type: 'select', options: RATES, default: '0.5', full: true },
        { k: 'goalKg', label: 'Poids visé (kg)', type: 'number', step: '0.1', min: 30, optional: true },
      ],
      values: { ...p, activity: p.activity != null ? String(p.activity) : undefined, rate: p.rate != null ? String(p.rate) : undefined },
      onSubmit: async v => {
        if (!v.sex) return 'Choisis le sexe : la formule n’est pas la même.';
        await S.save({ ...p, id: 'health-profile', kind: 'healthprofile', ...v, activity: +v.activity, rate: +v.rate });
        if (v.startKg && !weights().length) await S.save({ kind: 'weight', kg: +v.startKg, date: today() });
      } });
  },
  'quick-weight': async text => {
    const kg = +String(text).replace(',', '.').replace(/[^\d.]/g, '');
    if (!(kg > 20 && kg < 400)) { toast('Indique ton poids en kg, par exemple 78,4'); return; }
    const td = today(), ex = S.all('weight').find(w => w.date === td);
    await S.save({ ...(ex || {}), kind: 'weight', kg, date: td });
    haptic(); toast(ex ? 'Pesée du jour mise à jour' : 'Pesée enregistrée');
  },
});

/** Petit panneau pour « Aujourd'hui ». */
export function healthPanel() {
  const t = targets(), td = today(), d = dayTotals(td);
  if (!t && !d.meals.length) return '';
  const budget = t ? t.target + d.sport : 0, left = budget - d.kcal;
  return `<section class="panel"><div class="panel-h"><h3>Calories</h3><a class="link" href="#sante">Journal</a></div>
    ${t ? `<p><b class="mono">${num(d.kcal, 0)}</b> / ${num(budget, 0)} kcal · <span class="${left < 0 ? 'late' : ''}">${left >= 0 ? `reste ${num(left, 0)}` : `${num(-left, 0)} de trop`}</span></p><span class="meter"><i class="${left < 0 ? 'low' : 'good'}" style="width:${Math.min(100, d.kcal / budget * 100)}%"></i></span>` : `<p><b class="mono">${num(d.kcal, 0)}</b> kcal mangées</p>`}
    <div class="acts"><label class="btn sm">${icon('camera', 14)}Photo du repas<input type="file" accept="image/*" data-change="h-photo" hidden></label></div></section>`;
}

route('sante', { title: 'Santé', render: renderHealth });
module('sante', { group: 'Corps', ic: 'flame', title: 'Santé', order: 20, value: () => { const t = targets(), d = dayTotals(today()); return t ? num(Math.abs(Math.round(t.target + d.sport - d.kcal)), 0) : d.meals.length ? num(d.kcal, 0) : ''; }, sub: () => { const t = targets(), d = dayTotals(today()); const left = t ? Math.round(t.target + d.sport - d.kcal) : 0; return t ? (left >= 0 ? 'kcal restantes, sport compris' : 'kcal de trop aujourd’hui') : d.meals.length ? `${Math.round(d.kcal)} kcal aujourd'hui` : 'Repas, médicaments, poids'; } });
