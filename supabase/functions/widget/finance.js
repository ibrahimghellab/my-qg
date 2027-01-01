// Calculs du budget, sans accès aux données ni à l'affichage : tout arrive en paramètres.
// Testé par scripts/check.mjs (node). Les vues budget/abonnements/aujourd'hui s'en servent.
import { addDays, addMonths, diffDays, netAmount, nextOccurrence, refunds } from './schedule.js';

const sum = (xs, f = x => x) => xs.reduce((a, x) => a + (+f(x) || 0), 0);
const median = xs => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };

/** Clé courte d'un commerçant à partir du libellé bancaire (« PRLV SEPA DISNEY PLUS » → « disney plus »). */
export const merchant = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/\b(prlv|sepa|prelevement|carte|cb|paiement|achat|vir|virement|inst|facture|x\d+|du|le|de)\b/g, ' ')
  .replace(/\d{2}[\/.]\d{2}([\/.]\d{2,4})?/g, ' ').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(w => w.length > 1).slice(0, 3).join(' ');

/* ---------- catégories ---------- */
/** Prélevés chaque mois : réservés d'avance, pas dans le budget du quotidien. */
export const FIXED_CATS = ['Abonnements', 'Logement'];
/** Grosses dépenses prévues à part (payées avec l'épargne). */
export const APART_CATS = ['Voyages'];
/** Une opération compte-t-elle dans le budget du quotidien ? */
export const isDaily = e => !e.deleted && !e.internal && e.type !== 'in' && !e.apart && !FIXED_CATS.includes(e.category) && !APART_CATS.includes(e.category);
const isOut = e => !e.deleted && !e.internal && e.type !== 'in';

/* ---------- dépenses dictées (bouton +, Siri) ---------- */
/**
 * Une dépense dictée puis envoyée aussi par la banque ne doit compter qu'une fois : renvoie les paires [dictée, banque].
 * Même montant (à 15 % près pour les riyals, dont le taux est approché), de la veille à 6 jours après.
 * Payé en espèces (cash) : la banque ne l'enverra jamais, on n'y touche pas.
 */
export function saidTwins(expenses) {
  const said = expenses.filter(e => e.said && !e.cash && !e.deleted && e.source !== 'bank' && e.type !== 'in' && +e.amount > 0);
  if (!said.length) return [];
  const bank = expenses.filter(e => e.source === 'bank' && !e.deleted && !e.internal && e.type !== 'in' && !e.said), used = new Set(), out = [];
  said.sort((a, b) => a.date.localeCompare(b.date)).forEach(s => {
    const gap = b => Math.abs(+b.amount - +s.amount), far = b => diffDays(s.date, b.date);
    const t = bank.filter(b => !used.has(b.id) && far(b) >= -1 && far(b) <= 6 && gap(b) <= (s.sar ? s.amount * 0.15 : 0.005))
      .sort((a, b) => gap(a) - gap(b) || Math.abs(far(a)) - Math.abs(far(b)))[0];
    if (t) { used.add(t.id); out.push([s, t]); }
  });
  return out;
}

/* ---------- abonnements ---------- */
export const perMonth = s => s.period === 'yearly' ? (+s.amount || 0) / 12 : s.period === 'weekly' ? (+s.amount || 0) * 52 / 12 : (+s.amount || 0);
export const activeSubs = subs => subs.filter(s => s.active !== false);

/** Dernier prélèvement réellement passé pour un abonnement (nom sur le relevé + montant proche). */
export function lastDebit(sub, expenses, since) {
  const keys = [sub.match, sub.title].map(merchant).filter(Boolean), amt = +sub.amount || 0;
  return expenses.filter(e => e.source === 'bank' && e.type !== 'in' && e.date >= since && Math.abs((+e.amount || 0) - amt) <= Math.max(1, amt * 0.25))
    .filter(e => { const k = merchant(e.party || e.title); return k && keys.some(m => k.includes(m) || m.includes(k)); })
    .sort((a, b) => b.date.localeCompare(a.date))[0] || null;
}

/** Prélèvements prévus entre `from` (inclus) et `to` (exclu), sans ceux déjà passés à la banque. */
export function upcomingDebits(subs, from, to) {
  const out = [];
  activeSubs(subs).filter(s => s.anchor).forEach(s => {
    let d = nextOccurrence(s.anchor, s.period || 'monthly', from);
    for (let i = 0; d && d < to && i < 8; i++) {
      if (!(s.lastPaid && Math.abs(diffDays(s.lastPaid, d)) <= 3)) out.push({ sub: s, date: d, amount: +s.amount || 0 });
      d = nextOccurrence(s.anchor, s.period || 'monthly', addDays(d, 1));
    }
  });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** Abonnements dont le dernier prélèvement n'a pas le montant prévu (hausse de prix, option en plus). */
export function priceChanges(subs, expenses, td) {
  return activeSubs(subs).map(s => ({ s, d: lastDebit(s, expenses, addDays(td, -45)) }))
    .filter(({ s, d }) => d && Math.abs(+d.amount - +s.amount) >= 0.5).map(({ s, d }) => ({ sub: s, was: +s.amount, now: +d.amount, date: d.date }));
}

/* ---------- salaire et cycle de paie ---------- */
/** Salaire : la plus grosse rentrée qui revient chaque mois depuis la même source. */
export function detectSalary(expenses, td) {
  const since = addMonths(td.slice(0, 7) + '-01', -4), g = {};
  expenses.filter(e => !e.deleted && e.type === 'in' && !e.internal && e.date >= since && +e.amount >= 300)
    .forEach(e => { const k = merchant(e.party || e.title); if (k) (g[k] ||= []).push(e); });
  let best = null;
  Object.entries(g).forEach(([key, es]) => {
    const months = new Set(es.map(e => e.date.slice(0, 7)));
    if (months.size < 2) return;
    const amount = Math.round(median(es.map(e => +e.amount)));
    const big = es.filter(e => +e.amount >= amount * 0.6).sort((a, b) => b.date.localeCompare(a.date));
    if (!best || amount > best.amount) best = { key, amount, day: median(big.map(e => +e.date.slice(8))), last: big[0].date, title: big[0].title };
  });
  return best;
}
const dayIn = (ym, d) => { const last = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate(); return `${ym}-${String(Math.min(d, last)).padStart(2, '0')}`; };

/** Cycle de paie en cours : du dernier salaire (inclus) au prochain (exclu). */
export function payCycle(expenses, settings, td) {
  const sal = detectSalary(expenses, td), plan = settings.budgetPlan || {};
  const day = +plan.payDay || sal?.day || 1;
  const prev = dayIn(addMonths(td.slice(0, 7) + '-01', -1).slice(0, 7), day);
  let start = sal?.last && sal.last <= td && diffDays(sal.last, td) < 40 ? sal.last : (dayIn(td.slice(0, 7), day) <= td ? dayIn(td.slice(0, 7), day) : prev);
  let next = dayIn(td.slice(0, 7), day);
  if (next <= td || diffDays(start, next) < 20) next = dayIn(addMonths(td.slice(0, 7) + '-01', 1).slice(0, 7), day);
  const late = sal && next > td && diffDays(start, td) > 33; // salaire attendu mais pas encore arrivé
  if (late) next = addDays(td, 1);
  return { start, next, day, salary: sal, income: +plan.income || sal?.amount || 0 };
}

/* ---------- budget du quotidien ---------- */
/** Proposition de budget du quotidien : moyenne des 3 derniers mois des catégories connues (+25 % de marge),
 *  sans les dépenses exceptionnelles (> 250 €). « Autre » est renvoyé à part : c'est ce qui reste à trier. */
export function suggestFree(expenses, td) {
  const m0 = td.slice(0, 7) + '-01', from = addMonths(m0, -3);
  const ops = expenses.filter(e => isDaily(e) && e.date >= from && e.date < m0 && +e.amount <= 250);
  const known = sum(ops.filter(e => !['Autre', 'Proches'].includes(e.category || 'Autre')), e => e.amount) / 3;
  return Math.max(100, Math.round(known * 1.25 / 50) * 50);
}
export const unsortedMonthly = (expenses, td) => { const m0 = td.slice(0, 7) + '-01'; return sum(expenses.filter(e => isDaily(e) && (e.category || 'Autre') === 'Autre' && e.date >= addMonths(m0, -3) && e.date < m0), e => e.amount) / 3; };

/**
 * Où en est le budget du quotidien : il se compte par mois civil (du 1er au dernier jour) ; combien par jour
 * jusqu'à la fin du mois, à quel rythme. Le cycle de paie (start, next) reste pour la paie et les prélèvements réservés.
 * balance : total sur les comptes (facultatif) pour afficher « après prélèvements ».
 */
export function budgetNow({ expenses, subs, settings, td, balance = null }) {
  const cyc = payCycle(expenses, settings, td), free = +(settings.budgetPlan || {}).free || 0;
  const R = refunds(expenses), net = e => netAmount(e, R);
  const envCats = envelopeCats(settings), inDaily = e => isDaily(e) && !envCats.has(e.category);
  const month = td.slice(0, 7) + '-01', end = addMonths(month, 1);
  const daily = expenses.filter(e => inDaily(e) && e.date >= month && e.date <= td);
  const spent = sum(daily, net), spentToday = sum(daily.filter(e => e.date === td), net);
  const daysLeft = diffDays(td, end), daysTotal = diffDays(month, end);
  const left = free - spent;
  const today = Math.max(0, (free - (spent - spentToday)) / daysLeft); // budget du jour, fixé le matin
  const tomorrow = daysLeft > 1 ? Math.max(0, left / (daysLeft - 1)) : 0;
  const upcoming = upcomingDebits(subs, td, cyc.next), reserved = sum(upcoming, x => x.amount);
  // 7 derniers jours (le plus ancien d'abord)
  const week = Array.from({ length: 7 }, (_, i) => { const d = addDays(td, i - 6); return { d, v: sum(expenses.filter(e => inDaily(e) && e.date === d), net) }; });
  return {
    ...cyc, free, spent, spentToday, left, daysLeft, daysTotal, today, tomorrow, upcoming, reserved, week,
    pace: free ? spent / free : 0, time: diffDays(month, td) / daysTotal, end,
    balance, afterDebits: balance == null ? null : balance - reserved,
    streak: noSpendStreak(expenses, td),
  };
}

/** Jours d'affilée sans dépense du quotidien (hier et avant), et le record sur 120 jours. */
export function noSpendStreak(expenses, td) {
  const spentOn = new Set(expenses.filter(e => isDaily(e) && +e.amount > 0).map(e => e.date));
  let cur = 0; for (let d = addDays(td, -1); !spentOn.has(d) && cur < 120; d = addDays(d, -1)) cur++;
  let best = 0, run = 0;
  for (let i = 120; i >= 1; i--) { if (spentOn.has(addDays(td, -i))) run = 0; else best = Math.max(best, ++run); }
  return { cur, best, today: !spentOn.has(td) };
}

/** Ce que coûte vraiment un achat : jours de budget, heures de travail, retard sur l'épargne. */
export function purchaseFacts(amount, b, { hourly = 0, goalMonthly = 0 } = {}) {
  const a = +amount || 0;
  return {
    days: b.today > 0 ? a / b.today : null,
    perDayAfter: Math.max(0, (b.left - a) / b.daysLeft),
    overBudget: a > Math.max(0, b.left),
    hours: hourly > 0 ? a / hourly : null,
    goalDays: goalMonthly > 0 ? Math.round(a / (goalMonthly / 30)) : null,
  };
}
/** Taux horaire net à partir du salaire mensuel (35 h par semaine). */
export const hourlyFrom = salary => salary > 0 ? salary / 151.67 : 0;

/* ---------- tri ---------- */
/** Opérations bancaires sans vraie catégorie (« Autre ») des 60 derniers jours. */
export const toSort = (expenses, td) => expenses.filter(e => !e.deleted && e.source === 'bank' && !e.internal && !e.catOk && (e.category || 'Autre') === 'Autre' && e.date >= addDays(td, -60))
  .sort((a, b) => b.date.localeCompare(a.date));

/* ---------- bilan du mois ---------- */
/** Bilan d'un mois. Pour le mois en cours (td dedans), comparaison au même jour du mois précédent. */
export function monthReview(expenses, mk, td = '') {
  const R = refunds(expenses), net = e => netAmount(e, R);
  const partial = td && td.slice(0, 7) === mk, cut = partial ? +td.slice(8) : 31;
  const dim = new Date(Date.UTC(+mk.slice(0, 4), +mk.slice(5, 7), 0)).getUTCDate(), frac = partial ? cut / dim : 1;
  const stats = (m, upto = 31) => {
    const ops = expenses.filter(e => !e.deleted && !e.internal && (e.date || '').slice(0, 7) === m && +e.date.slice(8) <= upto && !R.get(e.id)?.of);
    const out = ops.filter(isOut), byCat = {};
    out.forEach(e => { const c = e.category || 'Autre'; byCat[c] = (byCat[c] || 0) + net(e); });
    return { in: sum(ops.filter(e => e.type === 'in'), net), out: sum(out, net), byCat, ops: out };
  };
  const cur = stats(mk), prev = stats(addMonths(mk + '-01', -1).slice(0, 7), cut);
  const avg3 = {};
  [1, 2, 3].forEach(i => Object.entries(stats(addMonths(mk + '-01', -i).slice(0, 7)).byCat).forEach(([c, v]) => { avg3[c] = (avg3[c] || 0) + v * frac / 3; }));
  const cats = Object.entries(cur.byCat).filter(([, v]) => v >= 0.5).map(([c, v]) => ({ c, v, avg: avg3[c] || 0 })).sort((a, b) => b.v - a.v);
  const top = [...cur.ops].sort((a, b) => net(b) - net(a)).slice(0, 3).map(e => ({ e, v: net(e) }));
  // Défi : la catégorie de « petites » dépenses qui a le plus dérapé par rapport à d'habitude.
  const soft = ['Restaurants', 'Shopping', 'Loisirs', 'Courses', 'Transport'];
  const cand = cats.filter(x => soft.includes(x.c) && x.v >= 30).sort((a, b) => (b.v - b.avg) - (a.v - a.avg))[0];
  const challenge = cand ? { cat: cand.c, cap: Math.max(20, Math.round(Math.min(cand.v, cand.avg || cand.v) * 0.8 / 10) * 10), was: cand.v } : null;
  return { mk, ...cur, prev, partial, net: cur.in - cur.out, cats, top, challenge };
}

/** Rentrées et dépenses des `n` derniers mois (le plus ancien d'abord), mois en cours compris. */
export function monthsTrend(expenses, td, n = 6) {
  const R = refunds(expenses), net = e => netAmount(e, R);
  return Array.from({ length: n }, (_, i) => {
    const mk = addMonths(td.slice(0, 7) + '-01', i - n + 1).slice(0, 7);
    const ops = expenses.filter(e => !e.deleted && !e.internal && (e.date || '').slice(0, 7) === mk && !R.get(e.id)?.of);
    return { mk, in: sum(ops.filter(e => e.type === 'in'), net), out: sum(ops.filter(isOut), net), partial: mk === td.slice(0, 7) };
  });
}

/* ---------- enveloppes (un rôle pour chaque euro dès la paie) ---------- */
/** Catégories sorties du budget du quotidien parce qu'elles ont leur propre enveloppe. */
export const envelopeCats = settings => new Set((settings.envelopes || []).flatMap(v => v.cats || []));
/** Id de la répartition d'une paie (un par cycle). */
export const payPlanId = start => `paie-${start}`;
/**
 * État des enveloppes : pour chacune, total reçu depuis la première répartition, dépensé dans ses catégories
 * depuis, et disponible (le reste se reporte d'un mois sur l'autre). Dépensé aussi sur le cycle en cours.
 */
export function envelopes({ expenses, settings, plans, td, cycleStart }) {
  const R = refunds(expenses), net = e => netAmount(e, R);
  return (settings.envelopes || []).map(v => {
    const ps = plans.filter(p => p.lines && p.lines[v.id] != null).sort((a, b) => a.start.localeCompare(b.start));
    const since = ps[0]?.start || cycleStart, cats = new Set(v.cats || []);
    const ops = expenses.filter(e => !e.deleted && !e.internal && e.type !== 'in' && cats.has(e.category) && e.date >= since && e.date <= td);
    const got = sum(ps, p => p.lines[v.id]), spent = sum(ops, net), spentCycle = sum(ops.filter(e => e.date >= cycleStart), net);
    const cur = ps.find(p => p.start === cycleStart);
    return { ...v, got, spent, spentCycle, left: got - spent, thisCycle: cur ? +cur.lines[v.id] || 0 : 0 };
  });
}

/* ---------- envies ---------- */
export const WAIT_H = 48;
export function wishState(w, now) {
  if (w.status === 'bought' || w.status === 'dropped') return w.status;
  return now >= (w.until || 0) ? 'ready' : 'wait';
}
export const savedByDropping = (wishes, since = '') => sum(wishes.filter(w => w.status === 'dropped' && (w.decidedOn || '') >= since), w => w.amount);

/* ---------- solde prévu ---------- */
/**
 * Solde jour par jour sur `days` jours : solde actuel − dépense du quotidien habituelle − prélèvements + salaire.
 * perDay : budget du quotidien par jour s'il est réglé, sinon la moyenne des 60 derniers jours.
 */
export function forecast({ expenses, subs, settings, td, balance, days = 30 }) {
  if (balance == null) return null;
  const cyc = payCycle(expenses, settings, td), free = +(settings.budgetPlan || {}).free || 0, R = refunds(expenses);
  const past = sum(expenses.filter(e => isDaily(e) && e.date >= addDays(td, -60) && e.date < td), e => netAmount(e, R)) / 60;
  const perDay = free ? free * 12 / 365 : past;
  const end = addDays(td, days), debits = upcomingDebits(subs, addDays(td, 1), addDays(end, 1));
  const pays = []; let p = cyc.next;
  for (let i = 0; cyc.income && p && p <= end && i < 3; i++) { if (p > td) pays.push({ date: p, amount: cyc.income }); p = addMonths(p, 1); }
  const pts = [{ d: td, v: balance }]; let v = balance;
  for (let i = 1; i <= days; i++) {
    const d = addDays(td, i);
    v -= perDay;
    debits.filter(x => x.date === d).forEach(x => { v -= x.amount; });
    pays.filter(x => x.date === d).forEach(x => { v += x.amount; });
    pts.push({ d, v });
  }
  const min = pts.reduce((a, x) => x.v < a.v ? x : a, pts[0]);
  return { pts, min, end: pts[pts.length - 1], perDay, debits, pays };
}
