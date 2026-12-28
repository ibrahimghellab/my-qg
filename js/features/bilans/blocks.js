// Bilan de la semaine.
import { fmtDM, isoWeek, mondayOf } from '../../domain/format.js';
import { addDays, habitDueOn, medDueOn, medTaken, netAmount, refunds } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, toast } from '../../ui/dom.js';
import { openForm } from '../../ui/sheet.js';
import { dayTotals, targets, trendAt } from '../health/model.js';
import { wirdStarted } from '../wird/model.js';

/* ---------- bilan de la semaine ---------- */
export function weekStats(monday) {
  const end = addDays(monday, 6);
  const inW = d => d && d.slice(0, 10) >= monday && d.slice(0, 10) <= end;
  let tasksDone = 0;
  S.all('task').forEach(t => { if (t.done && inW(t.doneAt)) tasksDone++; (t.doneLog || []).forEach(x => { if (inW(x)) tasksDone++; }); });
  let due = 0, ok = 0;
  S.all('habit').forEach(h => { for (let i = 0; i < 7; i++) { const d = addDays(monday, i); if (d > today()) break; if (habitDueOn(h, d)) { due++; if ((h.log || {})[d]) ok++; } } });
  const focus = S.all('focus').filter(f => inW(f.date)).reduce((a, f) => a + (f.minutes || 0), 0);
  const allEx = S.all('expense'), R = refunds(allEx), spent = allEx.filter(e => e.type !== 'in' && !e.internal && inW(e.date)).reduce((a, e) => a + netAmount(e, R), 0);
  const days = [...Array(7)].map((_, i) => addDays(monday, i)).filter(d => d <= today());
  // Wird : jours où la révision a été faite
  const wl = (S.get('wird') || {}).log || {};
  const wird = wirdStarted() ? { done: days.filter(d => (wl[d] || {}).rev).length, of: days.length } : null;
  // Médicaments : prises cochées / prévues
  let mDue = 0, mOk = 0;
  S.all('med').forEach(m => days.forEach(d => { if (medDueOn(m, d)) m.times.forEach(t => { mDue++; if (medTaken(m, d, t)) mOk++; }); }));
  // Calories : moyenne nette des jours notés, sport
  const tots = days.map(d => dayTotals(d)), noted = tots.filter(x => x.meals.length);
  const kcal = noted.length ? Math.round(noted.reduce((a, x) => a + x.kcal - x.sport, 0) / noted.length) : null;
  const wos = S.all('workout').filter(w => inW(w.date));
  const w0 = trendAt(addDays(monday, -1)), w1 = trendAt(end);
  return { tasksDone, habits: due ? Math.round(ok / due * 100) : null, focus, spent, wird, meds: mDue ? Math.round(mOk / mDue * 100) : null,
    kcal, kcalDays: noted.length, target: targets()?.target ?? null, sport: wos.length, sportMin: wos.reduce((a, w) => a + (+w.minutes || 0), 0),
    weight: w0 != null && w1 != null ? Math.round((w1 - w0) * 10) / 10 : null };
}
const reviewId = monday => { const w = isoWeek(monday); return `review-${w.year}-W${String(w.week).padStart(2, '0')}`; };

export function renderReview(full = true) {
  const td = today(), monday = mondayOf(td);
  const st = weekStats(monday);
  const cur = S.get(reviewId(monday));
  const past = S.all('review').filter(r => r.id !== reviewId(monday)).sort((a, b) => b.monday.localeCompare(a.monday)).slice(0, 12);
  return `<div class="stat-row">
      <div class="stat"><b class="mono">${st.tasksDone}</b><span>tâches faites</span></div>
      <div class="stat"><b class="mono">${st.habits == null ? '–' : st.habits + ' %'}</b><span>habitudes tenues</span></div>
      <div class="stat"><b class="mono">${Math.round(st.focus / 6) / 10} h</b><span>de travail perso</span></div>
      ${full ? `<div class="stat"><b class="mono">${Math.round(st.spent)} €</b><span>dépensés</span></div>` : ''}
      ${full && st.wird ? `<div class="stat"><b class="mono">${st.wird.done}/${st.wird.of}</b><span>jours de wird</span></div>` : ''}
      ${st.meds != null ? `<div class="stat"><b class="mono ${st.meds >= 90 ? 'good' : st.meds >= 70 ? 'mid' : 'low'}">${st.meds} %</b><span>médicaments pris</span></div>` : ''}
      ${st.kcal != null ? `<div class="stat"><b class="mono${st.target ? (st.kcal <= st.target ? ' good' : ' low') : ''}">${st.kcal}</b><span>kcal nettes/jour${st.target ? ` (obj. ${st.target})` : ''}, ${st.kcalDays} j notés</span></div>` : ''}
      ${st.sport ? `<div class="stat"><b class="mono">${st.sport}</b><span>séance${st.sport > 1 ? 's' : ''} de sport, ${Math.round(st.sportMin / 6) / 10} h</span></div>` : ''}
      ${st.weight != null ? `<div class="stat"><b class="mono">${st.weight > 0 ? '+' : st.weight < 0 ? '−' : ''}${String(Math.abs(st.weight)).replace('.', ',')} kg</b><span>poids (tendance)</span></div>` : ''}</div>
    <section class="panel"><div class="panel-h"><h3>Semaine du ${esc(fmtDM(monday))}</h3><span class="n">semaine ${isoWeek(td).week}</span></div>
      ${cur ? reviewBody(cur) + `<div><button class="btn sm ghost" data-action="review-edit">Modifier mon bilan</button></div>` : `<p class="empty">Prends 5 minutes, idéalement le dimanche soir : qu’est-ce qui a marché, qu’est-ce qui a coincé, quelles sont tes 3 priorités pour la semaine prochaine ?</p><div><button class="btn" data-action="review-edit">Faire mon bilan</button></div>`}
    </section>
    ${past.length ? `<section class="panel"><div class="panel-h"><h3>Bilans précédents</h3></div>${past.map(r => `<details><summary>Semaine du ${esc(fmtDM(r.monday))}</summary>${reviewBody(r)}</details>`).join('')}</section>` : ''}`;
}
const reviewBody = r => `<dl class="review-dl">${r.wins ? `<dt>Ce qui a marché</dt><dd class="pre">${esc(r.wins)}</dd>` : ''}${r.blocks ? `<dt>Ce qui a coincé</dt><dd class="pre">${esc(r.blocks)}</dd>` : ''}${r.next ? `<dt>Priorités de la semaine suivante</dt><dd class="pre">${esc(r.next)}</dd>` : ''}${r.mood ? `<dt>Ressenti</dt><dd>${'●'.repeat(+r.mood)}${'○'.repeat(5 - +r.mood)}</dd>` : ''}</dl>`;

register({
  'review-edit': () => {
    const monday = mondayOf(today()), id = reviewId(monday), cur = S.get(id) || {};
    openForm({
      title: 'Bilan de la semaine',
      values: cur,
      fields: [
        { k: 'wins', label: 'Ce qui a marché', type: 'textarea', full: true, rows: 3 },
        { k: 'blocks', label: 'Ce qui a coincé', type: 'textarea', full: true, rows: 3 },
        { k: 'next', label: 'Mes 3 priorités pour la semaine prochaine', type: 'textarea', full: true, rows: 3 },
        { k: 'mood', label: 'Ressenti de la semaine', type: 'select', options: [['', 'Choisir…'], ['1', '1 · Difficile'], ['2', '2'], ['3', '3 · Correct'], ['4', '4'], ['5', '5 · Excellent']] },
        { k: 'toTasks', label: 'Ajouter mes priorités à mes tâches (une par ligne)', type: 'checkbox' },
      ],
      onSubmit: async v => {
        const { toTasks, ...data } = v;
        await S.save({ ...cur, ...data, id, kind: 'review', monday });
        if (toTasks && v.next) {
          const lines = v.next.split('\n').map(s => s.replace(/^[-•\d.)\s]+/, '').trim()).filter(Boolean).slice(0, 5);
          const nextMon = addDays(monday, 7);
          await S.saveMany(lines.map(t => ({ kind: 'task', title: t, due: nextMon, priority: 'haute', category: 'Perso', done: false })));
        }
        toast('Bilan enregistré');
      },
    });
  },
});
