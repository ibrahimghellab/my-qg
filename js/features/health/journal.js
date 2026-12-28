// Santé : la journée (repas, eau, activité, bilan).
import { fmtDM, fmtLong, num } from '../../domain/format.js';
import { INTENS, SPORTS, addDays, calReview } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, haptic, icon, toast } from '../../ui/dom.js';
import { dishPanel } from './blocks.js';
import { FIBER_GOAL, adaptive, calItems, currentKg, dayTotals, mealLabel, mealNow, mealsOf, norm, sum, targets, trendAt, waterGoal, waterId, weights, wk } from './model.js';

export let day = null;

export function renderJournal() {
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
  if (day === td && t && left > 100) html += `<a class="menu-item go" href="#manger"><span class="mi-ic">${icon('fork', 20)}</span><span class="row-main"><span class="row-title">Je mange quoi ?</span><span class="row-meta">Des idées pour finir ta journée${t.protein > d.protein + 5 ? `, il te manque ${num(t.protein - d.protein, 0)} g de protéines` : ''}</span></span>${icon('chev-r', 18)}</a>`;
  html += reviewPanel(day, td) + adaptNote() + waterPanel(day, d) + recentPanel(day) + dishPanel();

  const byType = mealsOf(day).map(([k, l]) => [l, d.meals.filter(m => (m.mealType || 'collation') === k).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))]).filter(g => g[1].length);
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
function adaptNote() {
  const a = adaptive(); if (!a || a.need || Math.abs(a.diff) < 80) return '';
  if (localStorage.getItem('qg-adapt-skip') === wk()) return '';
  return `<section class="panel"><div class="panel-h"><h3>Objectif à ajuster</h3></div><p class="muted">D'après tes repas et ta tendance de poids, ${a.diff > 0 ? `tu peux manger <b>${a.diff} kcal de plus</b>` : `il faudrait manger <b>${-a.diff} kcal de moins</b>`} par jour : ${num(a.prop, 0)} au lieu de ${num(a.cur, 0)}.</p>
    <div class="acts"><button class="btn sm ghost" data-action="h-adapt-skip">Plus tard</button><a class="btn sm" href="#sante/profil">Voir le calcul</a></div></section>`;
}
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
  if (same.length && !already.some(a => same.some(s => norm(s.title) === norm(a.title)))) rows.push(`<li class="row"><span class="mi-ic sm">${icon('repeat', 16)}</span><span class="row-main"><span class="row-title">Même chose qu'hier (${esc(mealLabel(type).toLowerCase())})</span><span class="row-meta">${same.map(m => esc(m.title)).join(', ')}</span></span><span class="amount mono">${num(sum(same, 'kcal'), 0)}</span><button class="iconbtn sm plus" data-action="meal-same" data-date="${y}" data-type="${type}" aria-label="Ajouter">${icon('plus', 16)}</button></li>`);
  freq.forEach(x => rows.push(`<li class="row"><span class="mi-ic sm">${icon('fork', 16)}</span><span class="row-main"><span class="row-title">${esc(x.m.title)}</span><span class="row-meta">${x.n} fois ce mois</span></span><span class="amount mono">${num(x.m.kcal, 0)}</span><button class="iconbtn sm plus" data-action="meal-copy" data-id="${esc(x.m.id)}" aria-label="Ajouter ${esc(x.m.title)}">${icon('plus', 16)}</button></li>`));
  return `<section class="panel"><div class="panel-h"><h3>Récents</h3></div><ul class="list">${rows.join('')}</ul></section>`;
}
const copyMeal = (m, d, type) => { const { id, _u, _s, _b, createdAt, ...rest } = m; return { ...rest, kind: 'meal', date: d, mealType: type, source: m.source === 'photo' ? 'récent' : m.source }; };

register({
  'h-adapt-skip': () => { try { localStorage.setItem('qg-adapt-skip', wk()); } catch {} },
  'h-water': async el => { const d = day || today(), cur = S.get(waterId(d)), v = +el.dataset.v, ml = +(cur?.ml) || 0; haptic(); await S.save({ ...(cur || {}), id: waterId(d), kind: 'water', date: d, ml: ml === v ? v - 250 : v }); },
  'meal-same': async el => { const d = day || today(), ms = S.all('meal').filter(m => m.date === el.dataset.date && (m.mealType || 'collation') === el.dataset.type); await S.saveMany(ms.map(m => copyMeal(m, d, el.dataset.type))); haptic(); toast(`Ajouté : ${num(sum(ms, 'kcal'), 0)} kcal`); },
  'meal-copy': async el => { const m = S.get(el.dataset.id); if (!m) return; const d = day || today(); await S.save(copyMeal(m, d, d === today() ? mealNow() : m.mealType)); haptic(); toast(`${m.title} ajouté (${num(m.kcal, 0)} kcal)`); },
  'h-day': el => { const td = today(); const n = addDays(day || td, +el.dataset.d); day = n > td ? td : n; },
});
