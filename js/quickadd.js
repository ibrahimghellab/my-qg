// Ajout rapide en langage naturel : « dentiste jeudi 14h », « 2 œufs et un café », « 78,4 kg »…
// Gemini (fonction food, action parse) reconnaît le type d'élément ; on ouvre la fiche pré-remplie pour valider,
// sauf pour une simple tâche sans date, ajoutée directement. Sans connexion : simple tâche pour aujourd'hui.
import * as S from './store.js';
import { today, toast } from './util.js';
import { editItem } from './kinds.js';
import { describeMeal, openWorkout, saveWeight } from './views/health.js';

const pad = n => String(n).padStart(2, '0');
const plainTask = title => S.save({ kind: 'task', title, due: today(), priority: 'normale', done: false }).then(() => toast('Tâche ajoutée'));

export async function smartAdd(text) {
  const kg = text.match(/^\s*(\d{2,3}(?:[.,]\d)?)\s*kg\s*$/i);
  if (kg) return saveWeight(+kg[1].replace(',', '.'));
  if (!S.supa || !S.session || !navigator.onLine) return plainTask(text);
  toast('Je regarde ce que c’est…');
  const d = new Date();
  let r;
  try {
    const { data, error } = await S.supa.functions.invoke('food', { body: { parse: text, today: today(), now: `${pad(d.getHours())}:${pad(d.getMinutes())}` } });
    if (error) throw error;
    r = data;
  } catch { return plainTask(text); }
  const rule = r.recurrence && r.recurrence !== 'none' ? { freq: r.recurrence, interval: 1, days: r.recurrence === 'weekly' ? r.days : [], by: r.recurrence === 'monthly' ? 'date' : null, until: null } : null;
  switch (r.type) {
    case 'event': return editItem('event', { title: r.title, date: r.date || today(), start: r.time || undefined, end: r.endTime || undefined, allDay: !r.time, place: r.place || undefined, rule });
    case 'reminder': return editItem('reminder', { title: r.title, time: r.time || '09:00', repeat: ['daily', 'weekdays', 'weekly', 'once'].includes(r.repeat) ? r.repeat : (r.date ? 'once' : 'daily'), days: r.days, date: r.date || today() });
    case 'meal': return describeMeal(r.mealText || text);
    case 'weight': return r.kg ? saveWeight(r.kg) : plainTask(text);
    case 'workout': return openWorkout(null, { sport: r.sport, minutes: r.minutes || 60, intensity: r.intensity, date: r.date || today() });
    case 'expense': return editItem('expense', { type: r.expenseType, amount: r.amount, title: r.title, date: r.date || today() });
    default:
      if (!r.date && !r.time && !rule && r.priority !== 'haute') return S.save({ kind: 'task', title: r.title, due: today(), priority: 'normale', done: false }).then(() => toast(`Tâche ajoutée : ${r.title}`));
      return editItem('task', { title: r.title, due: r.date || today(), time: r.time || undefined, priority: r.priority || 'normale', rule });
  }
}
