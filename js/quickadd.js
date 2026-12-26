// Ajout rapide en langage naturel : « dentiste jeudi 14h », « 2 œufs et un café », « 78,4 kg »…
// Gemini (fonction food, action parse) reconnaît le type d'élément ; un petit analyseur local complète
// (ou remplace hors connexion) la date et l'heure. On ouvre toujours la fiche pré-remplie dès qu'il y a
// une date, une heure ou une répétition ; seule une tâche toute simple est ajoutée directement.
import * as S from './store.js';
import { today, toast } from './util.js';
import { editItem } from './kinds.js';
import { describeMeal, openWorkout, saveWeight } from './views/health.js';

import { localParse as parse } from './phrase.js';

const pad = n => String(n).padStart(2, '0');
/** Analyse locale : date, heure et titre nettoyé. */
export const localParse = (text, td = today()) => { const d = new Date(); return parse(text, td, `${pad(d.getHours())}:${pad(d.getMinutes())}`); };

export async function smartAdd(text) {
  const kg = text.match(/^\s*(\d{2,3}(?:[.,]\d)?)\s*kg\s*$/i);
  if (kg) return saveWeight(+kg[1].replace(',', '.'));
  const L = localParse(text);
  let r = null;
  if (S.supa && S.session && navigator.onLine) {
    toast('Je regarde ce que c’est…');
    const d = new Date();
    try {
      const { data, error } = await S.supa.functions.invoke('food', { body: { parse: text, today: today(), now: `${pad(d.getHours())}:${pad(d.getMinutes())}` } });
      if (!error && data && data.type) r = data;
    } catch { /* hors ligne ou Gemini indisponible : analyse locale seule */ }
  }
  // L'analyse locale est fiable pour les dates et heures écrites (« jeudi », « 14h ») : elle a priorité ; Gemini complète le reste.
  if (!r) r = { type: L.time && !L.verb ? 'event' : 'task', title: L.title };
  r.date = L.date || r.date; r.time = L.time || r.time;
  if (r.type === 'task' && r.time && !L.verb && !['meal', 'weight', 'workout', 'expense'].includes(r.type)) r.type = 'event';
  if (!r.title || r.title.toLowerCase() === text.toLowerCase()) r.title = L.title;
  const rule = r.recurrence && r.recurrence !== 'none' ? { freq: r.recurrence, interval: 1, days: r.recurrence === 'weekly' ? r.days : [], by: r.recurrence === 'monthly' ? 'date' : null, until: null } : null;
  switch (r.type) {
    case 'event': return editItem('event', { title: r.title, date: r.date || today(), start: r.time || undefined, end: r.endTime || undefined, allDay: !r.time, place: r.place || undefined, rule });
    case 'reminder': return editItem('reminder', { title: r.title, time: r.time || '09:00', repeat: ['daily', 'weekdays', 'weekly', 'once'].includes(r.repeat) ? r.repeat : (r.date ? 'once' : 'daily'), days: r.days, date: r.date || today() });
    case 'meal': return describeMeal(r.mealText || text);
    case 'weight': return r.kg ? saveWeight(r.kg) : editItem('task', { title: r.title, due: today() });
    case 'workout': return openWorkout(null, { sport: r.sport, minutes: r.minutes || 60, intensity: r.intensity, date: r.date || today() });
    case 'expense': return editItem('expense', { type: r.expenseType, amount: r.amount, title: r.title, date: r.date || today() });
    default:
      if (!r.date && !r.time && !rule && r.priority !== 'haute') { await S.save({ kind: 'task', title: r.title, due: today(), priority: 'normale', done: false }); toast(`Tâche ajoutée pour aujourd'hui : ${r.title}`); return; }
      return editItem('task', { title: r.title, due: r.date || today(), time: r.time || undefined, priority: r.priority || 'normale', rule });
  }
}
