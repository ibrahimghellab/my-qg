// Transforme une phrase comprise (par Gemini, ou localement s'il ne répond pas) en élément de Mon QG,
// avec la réponse que Siri lit. Sans réseau ni base : testé par scripts/check.mjs.
import { localParse, pastDate } from './phrase.js';
import { SPORTS, addDays, dow, fromMin, sportKcal, toMin } from './schedule.js';

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const MEALS = { petitdej: 'petit-déjeuner', dejeuner: 'déjeuner', collation: 'collation', diner: 'dîner' };
const day = (d, td) => d === td ? 'aujourd’hui' : d === addDays(td, 1) ? 'demain' : d === addDays(td, -1) ? 'hier' : `${DAYS[dow(d)]} ${+d.slice(8)}${+d.slice(8) === 1 ? 'er' : ''} ${MONTHS[+d.slice(5, 7) - 1]}`;
const hour = t => `à ${+t.slice(0, 2)} h${t.slice(3) === '00' ? '' : ' ' + t.slice(3)}`;
const long = m => m < 60 ? `${m} minutes` : `${Math.floor(m / 60)} h${m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''}`;
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const FOOD = /(?<![a-zà-ÿ])(j.ai (?:mangé|bu|pris)|mangé|petit[- ]déj|repas)(?![a-zà-ÿ])/i;

/** Sans Gemini : pesée, rendez-vous à une heure donnée, ou tâche. Un repas a besoin de Gemini pour les calories. */
export function localGuess(text, td, now) {
  const kg = text.match(/^(?:poids |pesée |je pèse )?(\d{2,3}(?:[.,]\d)?)\s*(?:kg|kilos?)\.?$/i);
  if (kg) return { type: 'weight', kg: +kg[1].replace(',', '.'), sure: true };
  if (FOOD.test(text)) return { type: 'meal', items: [] };
  const L = localParse(text, td, now);
  return { type: L.time && !L.verb ? 'event' : 'task', title: L.title };
}
function mealType(text, min) {
  if (/petit[- ]déj|ce matin/i.test(text)) return 'petitdej';
  if (/(?<![a-zà-ÿ])(goûter|collation|snack)/i.test(text)) return 'collation';
  if (/(?<![a-zà-ÿ])(dîner|ce soir|hier soir)/i.test(text)) return 'diner';
  if (/(?<![a-zà-ÿ])(déjeuner|midi)(?![a-zà-ÿ])/i.test(text)) return 'dejeuner';
  return min < 630 ? 'petitdej' : min < 900 ? 'dejeuner' : min < 1080 ? 'collation' : 'diner';
}
/**
 * r : { type, title, date, time, … } ; ctx : { td, min (minutes depuis minuit), kg, weight (pesée du jour déjà notée) }.
 * Renvoie { row: { id?, kind, data }, say } ou { say } si rien n'est à enregistrer.
 */
export function build(r, text, { td, min, kg, weight }) {
  const now = fromMin(min), L = localParse(text, td, now), date = L.date || r.date || null, time = L.time || r.time || null;
  const title = cap(String(r.title || L.title || text).trim()).slice(0, 120), past = pastDate(text, td);
  const repeats = ['daily', 'weekly', 'monthly', 'yearly'].includes(r.recurrence);
  const rule = repeats ? { freq: r.recurrence, interval: 1, days: r.recurrence === 'weekly' ? (r.days?.length ? r.days : [dow(date || td)]) : [], by: r.recurrence === 'monthly' ? 'date' : null, until: null } : null;
  const each = { daily: 'tous les jours', weekly: 'chaque semaine', monthly: 'chaque mois', yearly: 'chaque année' };
  switch (r.type) {
    case 'expense': return { say: 'Tes dépenses arrivent toutes seules par ta banque. Je n’ai rien noté.' };
    case 'weight':
      if (!(r.kg >= 30 && r.kg <= 250)) return { say: 'Je n’ai pas compris le poids. Dis par exemple : 72,5 kilos.' };
      return { row: { id: weight?.id, kind: 'weight', data: { ...(weight?.data || {}), kg: r.kg, date: td } }, say: `Pesée notée : ${String(r.kg).replace('.', ',')} kilos.` };
    case 'workout': {
      const sport = SPORTS[r.sport] ? r.sport : 'autre', w = { sport, minutes: r.minutes || 60, intensity: ['leger', 'normal', 'intense'].includes(r.intensity) ? r.intensity : 'normal', date: past, note: sport === 'autre' ? title : '' };
      w.kcal = sportKcal(w, kg);
      return { row: { kind: 'workout', data: w }, say: `Sport noté : ${sport === 'autre' ? title : SPORTS[sport][0]}, ${long(w.minutes)}${past === td ? '' : ', ' + day(past, td)}, environ ${w.kcal} calories.` };
    }
    case 'meal': {
      const items = (r.items || []).filter(i => i.name && i.kcal >= 0), sum = k => Math.round(items.reduce((a, i) => a + (+i[k] || 0), 0));
      if (!items.length) return { say: 'Je n’arrive pas à estimer ce repas pour l’instant. Réessaie dans une minute, ou note-le dans Mon QG.' };
      const type = mealType(text, min);
      return { row: { kind: 'meal', data: { title, date: past, mealType: type, source: 'texte', dishId: null, items, kcal: sum('kcal'), protein: sum('protein'), carbs: sum('carbs'), fat: sum('fat'), fiber: sum('fiber') } }, say: `Repas noté, ${MEALS[type]}${past === td ? '' : ' de ' + day(past, td).replace(/^hier$/, 'la veille')} : ${title}, environ ${sum('kcal')} calories et ${sum('protein')} grammes de protéines.` };
    }
    case 'event': {
      const d = date || td, end = time && (r.endTime && r.endTime > time ? r.endTime : fromMin(Math.min(1439, toMin(time) + 60)));
      return { row: { kind: 'event', data: { type: 'rdv', title, date: d, allDay: !time, start: time, end: end || null, remind: '30', place: r.place || '', rule } }, say: `Rendez-vous noté : ${title}, ${day(d, td)}${time ? ' ' + hour(time) : ''}${rule ? ', ' + each[r.recurrence] : ''}.` };
    }
    case 'reminder': {
      const repeat = ['daily', 'weekdays', 'weekly', 'once'].includes(r.repeat) ? r.repeat : date ? 'once' : 'daily', t = time || '09:00', d = date || td;
      const days = repeat === 'weekly' ? (r.days?.length ? r.days : [dow(d)]) : [];
      const when = { daily: 'tous les jours', weekdays: 'du lundi au vendredi', weekly: 'chaque ' + days.map(x => DAYS[x]).join(' et '), once: day(d, td) }[repeat];
      return { row: { kind: 'reminder', data: { active: true, title, time: t, repeat, days, date: d } }, say: `Rappel noté : ${title}, ${when} ${hour(t)}.` };
    }
    default: {
      const d = date || td;
      return { row: { kind: 'task', data: { title, due: d, time, priority: ['basse', 'normale', 'haute'].includes(r.priority) ? r.priority : 'normale', done: false, rule, anchor: rule ? d : null } }, say: `Tâche notée : ${title}, ${day(d, td)}${time ? ' ' + hour(time) : ''}${rule ? ', ' + each[r.recurrence] : ''}.` };
    }
  }
}
