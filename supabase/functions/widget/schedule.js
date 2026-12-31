// Logique de dates et de notifications partagée par l'appli et le serveur
// (supabase/functions/send-notifications/schedule.js est une copie exacte de ce fichier :
//  lancer `node scripts/check.mjs` vérifie qu'elles sont identiques).
// Module pur : aucune dépendance au navigateur ni à Deno.
export const pad = n => String(n).padStart(2, '0');
// Les dates "YYYY-MM-DD" sont manipulées en UTC pour ne jamais dépendre du fuseau.
export const parseD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
export const fmtD = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
export const addDays = (s, n) => { const d = parseD(s); d.setUTCDate(d.getUTCDate() + n); return fmtD(d); };
export const dow = s => parseD(s).getUTCDay();
export const toMin = hm => { if (!hm) return null; const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
export const fromMin = m => `${pad(Math.floor(((m % 1440) + 1440) % 1440 / 60))}:${pad(((m % 60) + 60) % 60)}`;
export const diffDays = (a, b) => Math.round((parseD(b) - parseD(a)) / 86400000);

export function addMonths(s, n) {
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(d, last));
  return fmtD(t);
}

/** Prochaine date >= `from` d'une échéance qui se répète depuis `anchor`. */
export function nextOccurrence(anchor, period, from) {
  if (!anchor) return null;
  if (anchor >= from || !period || period === 'none') return anchor;
  for (let k = 1; k < 5000; k++) {
    const c = period === 'daily' ? addDays(anchor, k)
      : period === 'weekly' ? addDays(anchor, 7 * k)
      : addMonths(anchor, period === 'yearly' ? 12 * k : k);
    if (c >= from) return c;
  }
  return null;
}
/** Date suivante d'une tâche/échéance récurrente une fois terminée. */
export function nextAfter(date, period) {
  if (period === 'daily') return addDays(date, 1);
  if (period === 'weekly') return addDays(date, 7);
  if (period === 'monthly') return addMonths(date, 1);
  if (period === 'yearly') return addMonths(date, 12);
  return null;
}

/* ---------- règles de répétition (tâches et rendez-vous) ----------
 * rule = { freq: 'daily'|'weekly'|'monthly'|'yearly', interval: N, days: [0-6] (hebdo),
 *          by: 'date'|'weekday'|'last' (mensuel : même date, Nème jour, dernier jour de semaine), until: 'YYYY-MM-DD'|null }
 * anchor = première date de la série. */
export function normRule(it) {
  if (it.rule && it.rule.freq && it.rule.freq !== 'none') return it.rule;
  if (it.recur) return { freq: it.recur, interval: 1 };
  return null;
}
const lastDayOf = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m de 1 à 12
const monthsBetween = (a, b) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7));
const mondayOfD = s => addDays(s, -((dow(s) + 6) % 7));
const nthInMonth = s => Math.ceil(+s.slice(8) / 7);
const isLastInMonth = s => +s.slice(8) + 7 > lastDayOf(+s.slice(0, 4), +s.slice(5, 7));
const sameDayClamped = (anchor, date) => +date.slice(8) === Math.min(+anchor.slice(8), lastDayOf(+date.slice(0, 4), +date.slice(5, 7)));

export function occursOn(rule, anchor, date, skip) {
  if (!anchor || date < anchor) return false;
  if (skip && skip.includes(date)) return false;
  if (!rule) return date === anchor;
  if (rule.until && date > rule.until) return false;
  const n = Math.max(1, Math.round(+rule.interval || 1));
  switch (rule.freq) {
    case 'daily': return diffDays(anchor, date) % n === 0;
    case 'weekly': {
      const days = rule.days && rule.days.length ? rule.days : [dow(anchor)];
      if (!days.includes(dow(date))) return false;
      return Math.round(diffDays(mondayOfD(anchor), mondayOfD(date)) / 7) % n === 0;
    }
    case 'monthly': {
      if (monthsBetween(anchor, date) % n) return false;
      if (rule.by === 'last') return dow(date) === dow(anchor) && isLastInMonth(date);
      if (rule.by === 'weekday') {
        if (dow(date) !== dow(anchor)) return false;
        const k = nthInMonth(anchor);
        return k >= 5 ? isLastInMonth(date) : nthInMonth(date) === k;
      }
      return sameDayClamped(anchor, date);
    }
    case 'yearly': {
      if ((+date.slice(0, 4) - +anchor.slice(0, 4)) % n) return false;
      return date.slice(5, 7) === anchor.slice(5, 7) && sameDayClamped(anchor, date);
    }
  }
  return date === anchor;
}
/** Première date >= from où la règle tombe (null si la série est terminée). */
export function nextRuleDate(rule, anchor, from, skip) {
  let d = from < anchor ? anchor : from;
  for (let i = 0; i < 4000; i++) {
    if (rule && rule.until && d > rule.until) return null;
    if (occursOn(rule, anchor, d, skip)) return d;
    d = addDays(d, 1);
  }
  return null;
}
export const eventOccursOn = (ev, date) => {
  const r = normRule(ev);
  if (!r && ev.endDate) return date >= ev.date && date <= ev.endDate && !(ev.skip || []).includes(date);
  return occursOn(r, ev.date, date, ev.skip);
};

/* ---------- objectifs de la semaine / du mois ----------
 * goal = { title, period: 'week'|'month', steps: [..] (liste à cocher) ou target: N (nombre de fois),
 *          log: { [clé de période]: [indices cochés] | nombre } } */
export const goalKey = (g, date) => g.period === 'month' ? 'M' + date.slice(0, 7) : 'W' + mondayOfD(date);
export function goalProgress(g, date) {
  const v = (g.log || {})[goalKey(g, date)];
  if (g.steps && g.steps.length) { const set = new Set(Array.isArray(v) ? v : []); return { done: set.size, total: g.steps.length, left: g.steps.filter((_, i) => !set.has(i)) }; }
  const total = Math.max(1, Math.round(+g.target || 1));
  return { done: Math.min(total, +v || 0), total, left: [] };
}
/** Dernier jour de la période en cours (dimanche ou fin de mois). */
export const goalPeriodEnd = (g, date) => g.period === 'month' ? addDays(addMonths(date.slice(0, 7) + '-01', 1), -1) : addDays(mondayOfD(date), 6);

export function reminderDueOn(r, date) {
  if (!r.active) return false;
  const d = dow(date);
  switch (r.repeat) {
    case 'daily': return true;
    case 'weekdays': return d >= 1 && d <= 5;
    case 'weekly': return (r.days || []).includes(d);
    case 'once': return r.date === date;
  }
  return false;
}
export const habitDueOn = (h, date) => !h.archived && (!h.days || !h.days.length || h.days.includes(dow(date)));

export function slotsOn(courses, date) {
  const d = dow(date), out = [];
  courses.forEach(c => (c.slots || []).forEach(s => { if (+s.day === d) out.push({ c, s }); }));
  return out.sort((a, b) => a.s.start.localeCompare(b.s.start));
}

/** Date et minute locales dans un fuseau IANA (ex. "Europe/Paris"). */
export function localNow(tz, at) {
  let parts;
  try {
    parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at);
  } catch {
    parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at);
  }
  const g = t => parts.find(p => p.type === t).value;
  return { date: `${g('year')}-${g('month')}-${g('day')}`, min: (+g('hour') % 24) * 60 + +g('minute') };
}

/** Médicament à prendre ce jour-là (entre le début et la fin du traitement, inclus). */
export const medDueOn = (m, date) => m.active !== false && (m.times || []).length > 0 && (!m.start || date >= m.start) && (!m.until || date <= m.until);
export const medTaken = (m, date, t) => ((m.log || {})[date] || []).includes(t);

/** Remboursements : une rentrée qui rembourse une dépense ne compte pas, et la dépense est réduite d'autant.
 *  Auto : même montant (à 1 ct près), reçue 0 à 45 jours après, hors salaire / aides / bourse.
 *  Manuel : rentrée.refundOf = id de la dépense, ou 'none' (pas un remboursement) ; dépense.noRefund = true.
 *  Renvoie Map id -> { refunded, by: [ids] } pour les dépenses, { of: id, amt } pour les rentrées. */
export function refunds(expenses) {
  const live = expenses.filter(e => !e.deleted && !e.internal && e.date && +e.amount > 0);
  const byId = new Map(live.map(e => [e.id, e])), res = new Map();
  const link = (o, i) => {
    const r = res.get(o.id) || { refunded: 0, by: [] }, amt = Math.min(+i.amount, +o.amount - r.refunded);
    if (amt <= 0) return false;
    res.set(o.id, { refunded: r.refunded + amt, by: [...r.by, i.id] }); res.set(i.id, { of: o.id, amt }); return true;
  };
  const ins = live.filter(e => e.type === 'in').sort((a, b) => a.date.localeCompare(b.date));
  ins.forEach(i => { if (i.refundOf && i.refundOf !== 'none' && byId.get(i.refundOf)?.type !== 'in' && byId.has(i.refundOf)) link(byId.get(i.refundOf), i); });
  const outs = live.filter(e => e.type !== 'in' && !e.noRefund);
  ins.forEach(i => {
    if (i.refundOf || res.has(i.id) || ['Salaire', 'Aides', 'Bourse'].includes(i.category) || +i.amount < 2) return;
    const back = n => new Date(Date.parse(i.date + 'T12:00Z') - n * 864e5).toISOString().slice(0, 10);
    // Le remboursement peut aussi arriver un peu AVANT le débit (paiement par carte débité 1 ou 2 jours après,
    // ou argent envoyé d'avance) : jusqu'à 5 jours avant la dépense. On prend la dépense la plus proche en date.
    // Montant à 2 % près (1 € max) : frais de carte, arrondi (« 72 € » pour un débit de 72,16 €).
    const gap = o => Math.abs(Date.parse(o.date) - Date.parse(i.date)) + Math.abs(+o.amount - +i.amount) * 864e5;
    const words = e => new Set(String(`${e.party || ''} ${e.title || ''}`).toLowerCase().normalize('NFD').replace(/[^a-z ]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !/^(vir|inst|mr|mme|ou|me|sepa|fact|carte|prlv|remb)$/.test(w)));
    const wi = words(i), org = /cpam|ameli|caf|urssaf|dgfip|impot|mutuelle/i.test(`${i.title} ${i.party || ''}`);
    const same = o => [...words(o)].some(w => wi.has(w));
    const days = o => Math.abs(Date.parse(o.date) - Date.parse(i.date)) / 864e5, d = o => Math.abs(+o.amount - +i.amount);
    // Montant exact, ou à 2 % près (1 € max) si même nom ou à 3 jours près.
    const near = o => d(o) < 0.011 || (d(o) <= Math.min(1, +o.amount * 0.02) && (same(o) || days(o) <= 3));
    const pool = outs.filter(o => !res.has(o.id) && o.date <= back(-5) && o.date >= back(45) && near(o) && (!org || o.category === 'Santé'))
      .sort((a, b) => gap(a) - gap(b));
    const c = pool.find(same) || pool.find(o => o.date >= back(21));
    if (c) link(c, i);
  });
  return res;
}
/** Montant qui compte vraiment : 0 pour une rentrée-remboursement, dépense moins ce qui a été remboursé. */
export const netAmount = (e, R) => { const r = R.get(e.id); return !r ? +e.amount || 0 : r.of ? 0 : Math.max(0, (+e.amount || 0) - r.refunded); };

/** Dépenses réelles (hors virements entre comptes et remboursements) par catégorie, du 1er du mois jusqu'à `upto` inclus. */
export function catSpend(expenses, upto) {
  const from = upto.slice(0, 7) + '-01', out = { _total: 0 }, R = refunds(expenses);
  expenses.forEach(e => {
    if (e.deleted || e.type === 'in' || e.internal || !e.date || e.date < from || e.date > upto) return;
    const c = e.category || 'Autre', v = netAmount(e, R);
    out[c] = (out[c] || 0) + v; out._total += v;
  });
  return out;
}
/** Plafonds franchis (80 % puis 100 %) : [{ cat, thr, spent, cap }] pour le mois de `date`. */
export function budgetLevels(expenses, settings, date) {
  const caps = { ...(settings.catBudgets || {}) };
  if (+settings.monthlyBudget > 0) caps._total = +settings.monthlyBudget;
  const s = catSpend(expenses, date), out = [];
  Object.entries(caps).forEach(([cat, cap]) => { cap = +cap; if (!(cap > 0)) return; const v = s[cat] || 0; const thr = v >= cap ? 100 : v >= cap * 0.8 ? 80 : 0; if (thr) out.push({ cat, thr, spent: v, cap }); });
  return out;
}

/* ---------- Sport : MET (Compendium of Physical Activities) ---------- */
export const SPORTS = {
  foot: ['Foot', 7], muscu: ['Musculation', 5], course: ['Course à pied', 9.8], marche: ['Marche rapide', 4.3], velo: ['Vélo', 7.5],
  natation: ['Natation', 7], basket: ['Basket', 6.5], boxe: ['Boxe / sport de combat', 9], grappling: ['Grappling / JJB / lutte', 8], tennis: ['Tennis / padel', 7],
  hiit: ['HIIT / cardio', 8], escalade: ['Escalade', 8], autre: ['Autre', 5],
};
export const INTENS = { leger: ['Tranquille', 0.75], normal: ['Normale', 1], intense: ['Intense', 1.25] };
/** Calories du sport en plus de la dépense de repos (déjà comptée) : (MET − 1) × kg × heures. */
export function sportKcal(w, kg) {
  const met = (SPORTS[w.sport] || SPORTS.autre)[1] * (INTENS[w.intensity] || INTENS.normal)[1];
  return Math.round(Math.max(0, met - 1) * (kg || 70) * (+w.minutes || 0) / 60);
}

/* ---------- Calories : objectif, bilan du jour et conseils (appli + notification du soir) ---------- */
/** Moyenne lissée du poids (exponentielle, 10 %/jour) : gomme l'eau, le sel, le transit. */
export function weightTrend(ws) {
  const out = []; let t = null, prev = null;
  for (const w of [...ws].filter(w => w.date && +w.kg > 0).sort((a, b) => a.date.localeCompare(b.date))) {
    if (t == null) t = +w.kg;
    else { const days = Math.max(1, diffDays(prev, w.date)); t = t + (1 - Math.pow(0.9, days)) * (+w.kg - t); }
    prev = w.date; out.push({ date: w.date, kg: +w.kg, t, id: w.id });
  }
  return out;
}
/** Mifflin-St Jeor × niveau d'activité, moins le déficit voulu (7700 kcal ≈ 1 kg), avec un plancher de sécurité. */
export function calTargets(p, kg, year) {
  if (!p || !p.heightCm || !p.sex || !kg) return null;
  const age = p.birthYear ? year - +p.birthYear : 25;
  const bmr = 10 * kg + 6.25 * +p.heightCm - 5 * age + (p.sex === 'f' ? -161 : 5);
  const tdee = bmr * (+p.activity || 1.2);
  const deficit = (+p.rate || 0) * 7700 / 7;
  const floor = p.sex === 'f' ? 1200 : 1500;
  const calc = Math.max(floor, Math.round((tdee - deficit) / 10) * 10);
  // Objectif adaptatif accepté (recalculé à partir des repas et de la tendance de poids).
  const target = +p.kcalOverride > 0 ? Math.max(floor, Math.round(+p.kcalOverride / 10) * 10) : calc;
  return { kg, bmr: Math.round(bmr), tdee: Math.round(tdee), deficit: Math.round(deficit), target, calc, adaptive: target !== calc, floored: !(+p.kcalOverride > 0) && calc > tdee - deficit + 5, protein: Math.round(kg * 1.6) };
}
const sumK = (arr, k) => arr.reduce((a, x) => a + (+x[k] || 0), 0);
/** Totaux d'une journée. Apple Santé : seule l'activité au-delà de ce que le profil prévoit déjà compte en plus. */
export function calDay(items, date, t) {
  const meals = items.filter(i => i.kind === 'meal' && !i.deleted && i.date === date);
  const wos = items.filter(i => i.kind === 'workout' && !i.deleted && i.date === date);
  const apple = items.find(i => i.kind === 'healthday' && !i.deleted && i.date === date) || null;
  const appleExtra = apple && apple.activeKcal != null && t ? Math.max(0, Math.round(apple.activeKcal - (t.tdee - t.bmr))) : 0;
  // Séances de sport de l'agenda (rendez-vous de type Sport) : comptées automatiquement,
  // sauf si une séance du même sport a déjà été notée à la main ce jour-là.
  const planned = items.filter(i => i.kind === 'event' && !i.deleted && i.type === 'sport' && i.sport && i.start && i.end && eventOccursOn(i, date) && !wos.some(w => w.sport === i.sport))
    .map(e => { const minutes = Math.max(0, toMin(e.end) - toMin(e.start)); return { id: e.id, title: e.title, sport: e.sport, minutes, kcal: sportKcal({ ...e, minutes }, t ? t.kg : 70) }; });
  const workouts = sumK(wos, 'kcal') + sumK(planned, 'kcal');
  return { meals, wos, planned, apple, appleExtra, workouts, kcal: sumK(meals, 'kcal'), protein: sumK(meals, 'protein'), carbs: sumK(meals, 'carbs'), fat: sumK(meals, 'fat'), sport: workouts + appleExtra };
}
const r10 = v => Math.round(v / 10) * 10;
/**
 * Bilan d'une journée : un verdict et quelques conseils concrets.
 * live = la journée n'est pas finie (affichage dans l'appli avant le soir) : on parle de ce qu'il reste à manger.
 */
export function calReview(items, date, { live = false } = {}) {
  const p = items.find(i => i.kind === 'healthprofile' && !i.deleted);
  const tr = weightTrend(items.filter(i => i.kind === 'weight' && !i.deleted && i.date <= date));
  const kg = tr.length ? tr[tr.length - 1].t : +(p && p.startKg) || 0;
  const t = calTargets(p, kg, +date.slice(0, 4));
  if (!t) return null;
  const d = calDay(items, date, t);
  const budget = t.target + d.sport, left = Math.round(budget - d.kcal);
  const tips = [];
  let verdict, level;
  if (!d.meals.length) {
    verdict = live ? 'Rien de noté pour l’instant.' : 'Rien de noté aujourd’hui.'; level = 'none';
    tips.push('Note au moins tes repas principaux (photo, « Mes plats » ou code-barres) : sans ça, impossible de savoir où tu en es.');
  } else if (left > 600) {
    level = 'under';
    if (live) { verdict = `Il te reste ${left} kcal pour la journée.`; tips.push(`Prévois un vrai repas d'environ ${r10(Math.min(left, 900))} kcal : sauter des repas donne surtout faim plus tard.`); }
    else {
      verdict = `${left} kcal sous ton objectif.`;
      tips.push(d.meals.length <= 2 ? 'Vérifie que tu n’as pas oublié de noter un repas ou un grignotage.' : 'Si tu n’as pas encore dîné, mange un vrai repas. Trop peu manger fait fondre les muscles et fait craquer le lendemain.');
    }
  } else if (left > 150) {
    level = 'ok'; verdict = `Il te reste ${left} kcal : bien joué.`;
    tips.push(`Tu as de la place pour une collation d'environ ${r10(left)} kcal si tu as faim${d.protein < t.protein - 20 ? ', de préférence protéinée (skyr, œufs, thon, poulet)' : ' (ex. skyr + fruit ≈ 200 kcal)'}.`);
  } else if (left >= -150) {
    level = 'ok'; verdict = 'Pile dans ton objectif.';
    tips.push(live ? 'Ton budget du jour est atteint : si tu as encore faim, choisis quelque chose de léger et protéiné.' : 'Rien à changer : continue comme ça demain.');
  } else {
    const over = -left; level = 'over'; verdict = `${over} kcal au-dessus de ton objectif.`;
    const walk = Math.round(over / (2.5 * kg / 60)); // marche ≈ 3,5 MET, soit 2,5 au-dessus du repos
    tips.push(over <= 450 ? `Pas grave sur un jour. Pour compenser : environ ${r10(over)} kcal de moins demain${walk <= 90 ? `, ou ${walk} min de marche` : ''}.`
      : `Pas grave sur un jour : étale-le avec environ ${r10(over / 3)} kcal de moins pendant 3 jours (sans sauter de repas), et une marche de 30 min si tu peux.`);
  }
  if (d.meals.length && d.protein < t.protein * 0.8) {
    const gap = Math.round(t.protein - d.protein);
    tips.push(`Protéines : ${Math.round(d.protein)} / ${t.protein} g. Il manque environ ${gap} g${live ? '' : ' (pense-y demain)'} : ${r10(gap / 0.31)} g de poulet, ou ${Math.max(1, Math.round(gap / 15))} skyr, ou ${Math.max(1, Math.round(gap / 6.5))} œufs.`);
  }
  const steps = d.apple && d.apple.steps;
  if (steps != null && !live) {
    if (steps < 5000) tips.push(`${steps} pas seulement : une marche de 20 à 30 min demain ferait du bien.`);
    else if (steps >= 10000) tips.push(`${steps} pas : très bien.`);
  }
  if (d.workouts) tips.push(`Sport : ${d.workouts} kcal brûlées, déjà ajoutées à ton budget du jour.`);
  // Les 7 derniers jours notés : c'est la tendance qui compte, pas un jour isolé.
  const week = [...Array(7)].map((_, i) => calDay(items, addDays(date, i - 6), t)).filter(x => x.meals.length);
  let weekLine = null;
  if (week.length >= 3) {
    const avg = Math.round(week.reduce((a, x) => a + x.kcal - x.sport, 0) / week.length), diff = avg - t.target;
    weekLine = diff > 100 ? `Sur ${week.length} jours : ${diff} kcal/jour au-dessus de l'objectif en moyenne.`
      : diff < -400 ? `Sur ${week.length} jours : ${-diff} kcal/jour sous l'objectif. Attention à ne pas trop te restreindre.`
      : `Sur ${week.length} jours : dans les clous (${avg} kcal nettes par jour en moyenne).`;
  }
  // Poids : vitesse réelle sur ~2 semaines comparée à l'objectif.
  let weightLine = null;
  const past = tr.filter(x => diffDays(x.date, date) >= 10);
  if (tr.length >= 3 && past.length) {
    const a = past[past.length - 1], b = tr[tr.length - 1], wk = (b.t - a.t) / Math.max(1, diffDays(a.date, b.date)) * 7;
    const goal = -(+p.rate || 0), f = v => (v > 0 ? '+' : '') + v.toFixed(2).replace('.', ',');
    weightLine = `Poids : ${f(wk)} kg/semaine (objectif ${f(goal)}).` + (goal < 0 && wk > goal / 3 ? ' Ça stagne : vérifie les quantités notées, surtout huile et sauces.' : goal < 0 && wk < goal * 1.6 ? ' Plus rapide que prévu : tu peux manger un peu plus.' : '');
  }
  return { t, d, budget, left, level, verdict, tips, weekLine, weightLine, kg };
}

export const DEFAULT_NOTIF = {
  budget: true, meds: true, digest: true, events: true, goals: true, wird: true, reminders: true, tasks: true, courses: true, courseLead: 15,
  exams: true, deadlines: true, subs: true, habits: true, routines: true, review: true, calories: true
};

const plural = (n, w, p) => `${n} ${n > 1 ? (p || w + 's') : w}`;
const MORNING = 9 * 60;
export const VERB = { prendre: 'Prendre', inhaler: 'Inhaler', appliquer: 'Appliquer', autre: 'Prendre' };

/**
 * Notifications à envoyer maintenant.
 * items : tous les éléments de l'utilisateur (non supprimés), settings : élément "settings",
 * now : { date, min } en heure locale. Une notification part si son heure cible est dans
 * la fenêtre ]min - windowMin, min]. Chaque clé contient la date : elle ne part qu'une fois par jour.
 */
export function computeDue(items, settings = {}, now, windowMin = 10) {
  const n = { ...DEFAULT_NOTIF, ...(settings.notif || {}) };
  const { date, min } = now;
  const inWin = m => m != null && m <= min && m > min - windowMin;
  const of = k => items.filter(i => i.kind === k && !i.deleted);
  const out = [];
  const push = (key, at, title, body, url = '/') => { if (inWin(at)) out.push({ key, title, body, url, at }); };

  const tasks = of('task'), courses = of('course');

  if (n.digest) {
    const at = toMin(settings.digestTime || '07:30');
    if (inWin(at)) {
      const open = tasks.filter(t => !t.done && t.due);
      const today = open.filter(t => t.due === date).length;
      const late = open.filter(t => t.due < date).length;
      const cls = slotsOn(courses, date).length;
      const evs = of('event').filter(e => eventOccursOn(e, date)).length;
      const exams = of('exam').filter(e => !e.handedIn && e.date >= date && diffDays(date, e.date) <= 7);
      const parts = [];
      if (today) parts.push(plural(today, 'tâche'));
      if (late) parts.push(`${late} en retard`);
      if (evs) parts.push(plural(evs, 'rendez-vous', 'rendez-vous'));
      if (cls) parts.push(plural(cls, 'cours'));
      if (exams.length) {
        const e = exams.sort((a, b) => a.date.localeCompare(b.date))[0];
        const d = diffDays(date, e.date);
        parts.push(`${e.title} ${d === 0 ? "aujourd'hui" : 'dans ' + plural(d, 'jour')}`);
      }
      if (parts.length) push(`digest:${date}`, at, 'Ta journée', parts.join(' · '), '/#aujourdhui');
    }
  }

  if (n.events) of('event').forEach(ev => {
    const lead = ev.remind == null || ev.remind === '' ? 30 : +ev.remind;
    if (lead < 0) return;
    const place = ev.place ? ' · ' + ev.place : '';
    if (ev.allDay || !ev.start) {
      const target = lead >= 1440 ? addDays(date, 1) : date;
      if (eventOccursOn(ev, target)) push(`ev:${ev.id}:${target}`, lead >= 1440 ? 18 * 60 : MORNING, ev.title, (lead >= 1440 ? 'Demain' : "Aujourd'hui") + place, '/#calendrier');
      return;
    }
    const st = toMin(ev.start);
    const when = lead === 0 ? 'Maintenant' : lead >= 1440 ? `Demain à ${ev.start}` : `Dans ${lead >= 60 ? lead / 60 + ' h' : lead + ' min'}, à ${ev.start}`;
    if (eventOccursOn(ev, date)) push(`ev:${ev.id}:${date}`, st - lead, ev.title, when + place, '/#calendrier');
    const tom = addDays(date, 1);
    if (st - lead < 0 && eventOccursOn(ev, tom)) push(`ev:${ev.id}:${tom}`, st - lead + 1440, ev.title, when + place, '/#calendrier');
  });

  if (n.reminders) of('reminder').forEach(r => {
    if (reminderDueOn(r, date) && r.lastDone !== date) push(`rem:${r.id}:${date}`, toMin(r.time), r.title, r.note || 'Rappel', '/#aujourdhui');
  });

  if (n.tasks) tasks.forEach(t => {
    if (!t.done && t.due === date && t.time) push(`task:${t.id}:${date}`, toMin(t.time), t.title, `Prévu à ${t.time}`, '/#taches');
  });

  if (n.courses) {
    const lead = +n.courseLead || 15;
    slotsOn(courses, date).forEach(({ c, s }) => {
      const place = s.place || c.place;
      push(`course:${c.id}:${date}:${s.start}`, toMin(s.start) - lead, c.title, `Commence à ${s.start}${place ? ' · ' + place : ''}`, '/#etudes');
    });
  }

  if (n.exams) of('exam').forEach(e => {
    if (!e.date || e.handedIn) return;
    const d = diffDays(date, e.date);
    const L = { rendu: 'Rendu', quiz: 'Quiz', de: 'DE', oral: 'Oral' }[e.type] || 'Examen', link = `/#eval/${e.id}`;
    if (d === 7 && e.type !== 'rendu' && e.type !== 'quiz') push(`exam7:${e.id}:${date}`, MORNING, `${L} dans une semaine`, e.title, link);
    if (d === 1) push(`exam1:${e.id}:${date}`, 18 * 60, `${L} demain${e.time ? ' à ' + e.time : ''}`, e.title, link);
  });

  if (n.deadlines) of('deadline').forEach(dl => {
    if (dl.done || !dl.date) return;
    const d = diffDays(date, dl.date);
    const lead = +dl.remindDays || 7;
    if (d === lead) push(`dl:${dl.id}:${date}`, MORNING, `Échéance dans ${plural(d, 'jour')}`, dl.title, '/#papiers');
    if (d === 0) push(`dl0:${dl.id}:${date}`, MORNING, `Échéance aujourd'hui`, dl.title, '/#papiers');
  });

  if (n.subs) of('subscription').forEach(s => {
    if (s.active === false) return;
    const next = nextOccurrence(s.anchor, s.period || 'monthly', date);
    if (next && diffDays(date, next) === 1) push(`sub:${s.id}:${date}`, MORNING, 'Prélèvement demain', `${s.title} · ${Number(s.amount || 0).toFixed(2).replace('.', ',')} €`, '/#abonnements');
  });

  if (n.habits) of('habit').forEach(h => {
    if (h.time && habitDueOn(h, date) && !(h.log || {})[date]) push(`hab:${h.id}:${date}`, toMin(h.time), h.title, 'Habitude du jour', '/#quotidien');
  });

  // Médicaments : une seule notification par heure de prise (regroupe ce qui se prend en même temps), sans relance.
  if (n.meds) {
    const byTime = {};
    of('med').filter(m => medDueOn(m, date)).forEach(m => m.times.forEach(t => (byTime[t] ||= []).push(m)));
    Object.entries(byTime).forEach(([t, ms]) => {
      const left = ms.filter(m => !medTaken(m, date, t));
      if (!left.length) return;
      const body = left.map(m => `${m.title}${m.dose ? ' · ' + m.dose : ''}`).join('\n');
      const title = left.length === 1 ? `${VERB[left[0].action] || 'Prendre'} : ${left[0].title}` : `Médicaments de ${t}`;
      push(`med:${date}:${t}`, toMin(t), title, body, '/#sante/medicaments');
    });
  }

  // Budget : à 19 h, si une catégorie a franchi 80 % ou 100 % de son plafond depuis hier.
  if (n.budget && inWin(19 * 60) && (settings.catBudgets || +settings.monthlyBudget > 0)) {
    const ex = of('expense'), y = addDays(date, -1);
    const before = date.slice(8) === '01' ? [] : budgetLevels(ex, settings, y);
    budgetLevels(ex, settings, date).forEach(b => {
      const was = before.find(x => x.cat === b.cat)?.thr || 0;
      if (b.thr <= was) return;
      const name = b.cat === '_total' ? 'Budget du mois' : b.cat;
      const eu = v => Math.round(v) + ' €';
      push(`budget:${b.cat}:${date}:${b.thr}`, 19 * 60, b.thr === 100 ? `${name} : plafond dépassé` : `${name} : 80 % du plafond`, `${eu(b.spent)} dépensés sur ${eu(b.cap)} ce mois-ci.`, '/#budget');
    });
  }

  // Bilan calories du soir : verdict + conseils pour demain.
  if (n.calories) {
    const at = toMin(settings.calReviewTime || '21:00');
    if (inWin(at)) {
      const r = calReview(items, date);
      if (r) push(`cal:${date}`, at, 'Bilan calories', [r.verdict, r.tips[0]].filter(Boolean).join(' '), '/#sante');
    }
  }

  if (n.routines) of('routine').forEach(r => {
    const steps = r.steps || [];
    const done = ((r.log || {})[date] || []).length;
    if (r.time && steps.length && done < steps.length) push(`rout:${r.id}:${date}`, toMin(r.time), r.title, `${steps.length - done} étape${steps.length - done > 1 ? 's' : ''} à faire`, '/#quotidien/routines');
  });

  if (n.wird) of('wird').forEach(w => {
    const l = (w.log || {})[date] || {};
    if (w.time && !l.rev) push(`wird:${date}`, toMin(w.time), 'Ton wird du jour', 'Ta partie de révision et ta nouvelle portion t’attendent.', '/#wird');
  });

  if (n.goals) of('goal').forEach(g => {
    if (g.archived) return;
    const p = goalProgress(g, date);
    if (p.done >= p.total) return;
    const end = goalPeriodEnd(g, date), left = diffDays(date, end);
    const when = g.period === 'month' ? (left === 0 ? "aujourd'hui, dernier jour du mois" : `d'ici la fin du mois, dans ${left} jours`) : "aujourd'hui, dernier jour de la semaine";
    const what = p.left.length ? `Il te reste : ${p.left.slice(0, 3).join(', ')}${p.left.length > 3 ? '…' : ''}` : `Encore ${p.total - p.done} fois`;
    if (left === 0 || (g.period === 'month' && left === 3)) push(`goal:${g.id}:${date}`, 10 * 60, g.title, `${what} (${when})`, '/#taches');
  });

  if (n.review && dow(date) === 0 && inWin(19 * 60)) {
    // Petit résumé chiffré de la semaine (lundi → aujourd'hui) dans la notification du dimanche soir.
    const mon = addDays(date, -6), inW = d => typeof d === 'string' && d.slice(0, 10) >= mon && d.slice(0, 10) <= date;
    let done = 0; tasks.forEach(t => { if (t.done && inW(t.doneAt)) done++; (t.doneLog || []).forEach(x => { if (inW(x)) done++; }); });
    const parts = [plural(done, 'tâche faite', 'tâches faites')];
    const wl = (of('wird')[0] || {}).log;
    if (wl) { let k = 0; for (let i = 0; i < 7; i++) if ((wl[addDays(mon, i)] || {}).rev) k++; parts.push(`wird ${k}/7 jours`); }
    let md = 0, mo = 0;
    of('med').forEach(m => { for (let i = 0; i < 7; i++) { const d = addDays(mon, i); if (medDueOn(m, d)) m.times.forEach(t => { md++; if (medTaken(m, d, t)) mo++; }); } });
    if (md) parts.push(`médicaments ${Math.round(mo / md * 100)} %`);
    push(`review:${date}`, 19 * 60, 'Bilan de la semaine', parts.join(' · ') + '. Ouvre ton bilan pour le reste.', '/#quotidien/bilan');
  }

  return out;
}
