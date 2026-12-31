// Le résumé affiché par le widget de l'iPhone : quelques chiffres, calculés comme dans l'appli.
// Sert à la fonction Supabase « widget » (copies faites par scripts/release.mjs) et à l'aperçu dans Réglages.
import { evaluationsOf } from './evals.js';
import { budgetNow } from './finance.js';
import { DAYS, num, plural } from './format.js';
import { DEFAULT as RAMADAN, dayNo, isOn, moment, reading } from './ramadan.js';
import { addDays, calDay, calTargets, diffDays, dow, eventOccursOn, slotsOn, toMin, weightTrend } from './schedule.js';
import { DEFAULT as WIRD, plan, streakOf } from './wird.js';

export const TILES = [['prochain', 'Prochain'], ['budget', 'Budget'], ['calories', 'Calories'], ['wird', 'Wird'], ['rendu', 'Études'], ['ramadan', 'Ramadan']];
/** Les éléments à lire ; pour les quatre derniers, seulement depuis une date (jours avant aujourd'hui). */
export const KINDS = ['settings', 'subscription', 'event', 'course', 'exam', 'healthprofile', 'weight', 'wird', 'habit', 'ramadan', 'task'];
export const SINCE = { expense: 200, meal: 1, workout: 1, healthday: 1 };

const euros = n => `${Math.round(n).toLocaleString('fr-FR')} €`;
const when = (d, td) => { const n = diffDays(td, d); return n === 0 ? 'aujourd’hui' : n === 1 ? 'demain' : n < 7 ? DAYS[dow(d)] : `dans ${n} jours`; };

function next(of, td, nm) {
  for (let i = 0; i < 21; i++) {
    const d = addDays(td, i), l = [...of('event').filter(e => !e.allDay && e.start && eventOccursOn(e, d)).map(e => [e.start, e.title]), ...slotsOn(of('course'), d).map(({ c, s }) => [s.start, c.title]), ...of('exam').filter(e => !e.handedIn && e.date === d && e.time).map(e => [e.time, e.title])]
      .filter(([t]) => i > 0 || toMin(t) >= nm).sort((a, b) => a[0].localeCompare(b[0]));
    if (l[0]) return { big: l[0][0].replace(/^0/, ''), sub: `${l[0][1]}, ${when(d, td)}` };
  }
  return { big: 'Rien', sub: 'de prévu ces trois prochaines semaines' };
}
function budget(of, td) {
  const settings = of('settings')[0] || {}; if (!(+settings.budgetPlan?.free > 0)) return null;
  const b = budgetNow({ expenses: of('expense'), subs: of('subscription'), settings, td }), left = b.today - b.spentToday;
  return { big: euros(Math.max(0, left)), sub: left < 0 ? `dépassé de ${euros(-left)}` : 'à dépenser aujourd’hui', part: b.today ? Math.max(0, left / b.today) : 0 };
}
function calories(items, of, td) {
  const p = of('healthprofile')[0], ws = weightTrend(of('weight').filter(w => w.date && +w.kg > 0)), t = p && calTargets(p, ws.at(-1)?.t || +p.startKg || 0, +td.slice(0, 4)); if (!t) return null;
  const d = calDay(items, td, t), goal = t.target + d.sport, left = goal - d.kcal;
  return { big: num(Math.abs(left), 0), sub: left < 0 ? 'calories de trop' : 'calories restantes', part: goal ? Math.max(0, left / goal) : 0 };
}
function wird(of, td) {
  const w = of('wird')[0]; if (!w) return null;
  const s = streakOf(w, of('habit').find(h => /wird/i.test(h.title || ''))?.log, td), p = plan(td, { ...WIRD, ...w });
  return { big: `${s.n} j`, sub: `partie ${p.rev.key} ${p.revDone ? 'faite' : 'à faire'}`, part: p.revDone ? 1 : 0 };
}
function work(of, td) {
  const x = evaluationsOf({ exams: of('exam'), events: of('event'), td }).find(e => e.date >= td && !e.handedIn); if (!x) return null;
  const n = diffDays(td, x.date), steps = of('task').filter(t => t.split && t.split === x.key), done = steps.filter(t => t.done).length;
  return { big: n ? `J-${n}` : 'Auj.', sub: steps.length ? `${x.title}, ${done} sur ${plural(steps.length, 'étape')}` : x.title, ...(steps.length ? { part: done / steps.length } : {}) };
}
function ramadan(of, td, nm) {
  const r = { ...RAMADAN, ...(of('ramadan')[0] || {}) }; if (!isOn(r, td)) return null;
  const m = moment(r, td, nm), rd = reading(r, td), part = rd.today ? Math.min(1, rd.now / rd.today) : 1;
  return m?.at ? { big: m.at, sub: m.phase === 'jeune' ? 'iftar' : 'fin du souhour', part } : { big: `${dayNo(r, td)}/${r.length}`, sub: 'jours de Ramadan', part };
}

/** items : éléments à plat ({ ...données, id, kind }) ; at : { date, min }. Un sujet sans données est absent du résumé. */
export function summaryOf(items, { date: td, min: nm }) {
  const of = k => items.filter(i => i.kind === k && !i.deleted);
  const get = { prochain: () => next(of, td, nm), budget: () => budget(of, td), calories: () => calories(items, of, td), wird: () => wird(of, td), rendu: () => work(of, td), ramadan: () => ramadan(of, td, nm) };
  return { date: td, min: nm, tiles: TILES.map(([id, t]) => { try { const x = get[id](); return x && { id, t, ...x }; } catch { return null; } }).filter(Boolean) };
}
