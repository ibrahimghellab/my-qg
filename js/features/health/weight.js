// Santé : courbe et pesées.
import { fmtDM, fmtLong, fmtShort, num } from '../../domain/format.js';
import { addDays, diffDays } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, haptic, icon, toast } from '../../ui/dom.js';
import { quickForm } from '../../ui/quick.js';
import { openForm } from '../../ui/sheet.js';
import { profile, trend } from './model.js';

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

export function renderWeight() {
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
export async function saveWeight(kg) {
  const td = today(), ex = S.all('weight').find(w => w.date === td);
  await S.save({ ...(ex || {}), kind: 'weight', kg, date: td });
  haptic(); toast(ex ? 'Pesée du jour mise à jour' : `Pesée enregistrée : ${num(kg)} kg`);
}

register({
  'h-weight': el => {
    const w = S.get(el.dataset.id); if (!w) return;
    openForm({ title: 'Modifier la pesée', fields: [{ k: 'kg', label: 'Poids (kg)', type: 'number', step: '0.1', min: 20, required: true }, { k: 'date', label: 'Date', type: 'date' }],
      values: w, onDelete: async () => { await S.remove(w.id); }, onSubmit: async v => { await S.save({ ...w, ...v }); } });
  },
});

quickForm('weight', async text => {
  const kg = +String(text).replace(',', '.').replace(/[^\d.]/g, '');
  if (!(kg > 20 && kg < 400)) { toast('Indique ton poids en kg, par exemple 78,4'); return; }
  const td = today(), ex = S.all('weight').find(w => w.date === td);
  await S.save({ ...(ex || {}), kind: 'weight', kg, date: td });
  haptic(); toast(ex ? 'Pesée du jour mise à jour' : 'Pesée enregistrée');
});
