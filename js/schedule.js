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
export function localNow(tz, at = new Date()) {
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

/** Dépenses réelles (hors virements entre comptes) par catégorie, du 1er du mois jusqu'à `upto` inclus. */
export function catSpend(expenses, upto) {
  const from = upto.slice(0, 7) + '-01', out = { _total: 0 };
  expenses.forEach(e => {
    if (e.deleted || e.type === 'in' || e.internal || !e.date || e.date < from || e.date > upto) return;
    const c = e.category || 'Autre', v = +e.amount || 0;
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

export const DEFAULT_NOTIF = {
  budget: true, meds: true, digest: true, events: true, goals: true, wird: true, reminders: true, tasks: true, courses: true, courseLead: 15,
  exams: true, deadlines: true, subs: true, habits: true, routines: true, review: true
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
      const exams = of('exam').filter(e => e.date >= date && diffDays(date, e.date) <= 7);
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
    if (!e.date) return;
    const d = diffDays(date, e.date);
    if (d === 7) push(`exam7:${e.id}:${date}`, MORNING, `Examen dans une semaine`, e.title, '/#etudes/examens');
    if (d === 1) push(`exam1:${e.id}:${date}`, 18 * 60, `Examen demain${e.time ? ' à ' + e.time : ''}`, e.title, '/#etudes/examens');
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

  // Médicaments : une notification par heure de prise (regroupe ce qui se prend en même temps), relance 30 min après si rien n'est coché.
  if (n.meds) {
    const byTime = {};
    of('med').filter(m => medDueOn(m, date)).forEach(m => m.times.forEach(t => (byTime[t] ||= []).push(m)));
    Object.entries(byTime).forEach(([t, ms]) => {
      const left = ms.filter(m => !medTaken(m, date, t));
      if (!left.length) return;
      const body = left.map(m => `${m.title}${m.dose ? ' · ' + m.dose : ''}`).join('\n');
      const title = left.length === 1 ? `${VERB[left[0].action] || 'Prendre'} : ${left[0].title}` : `Médicaments de ${t}`;
      push(`med:${date}:${t}`, toMin(t), title, body, '/#sante/medicaments');
      push(`medlate:${date}:${t}`, toMin(t) + 30, `Pas encore coché : ${left.map(m => m.title).join(', ')}`, `Prise de ${t}. Coche-la dans Mon QG une fois faite.`, '/#sante/medicaments');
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
    const mon = addDays(date, -6), inW = d => d && d.slice(0, 10) >= mon && d.slice(0, 10) <= date;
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
