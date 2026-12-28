// Ajout rapide en langage naturel : « dentiste jeudi 14h », « 2 œufs et un café », « 78,4 kg »…
// Gemini (fonction food, action parse) reconnaît le type d'élément ; un petit analyseur local complète
// (ou remplace hors connexion) la date et l'heure. On ouvre toujours la fiche pré-remplie dès qu'il y a
// une date, une heure ou une répétition ; seule une tâche toute simple est ajoutée directement.
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { toast } from '../../ui/dom.js';
import { localParse, pad, quicks } from '../../ui/quick.js';

export async function smartAdd(text) {
  const kg = text.match(/^\s*(\d{2,3}(?:[.,]\d)?)\s*kg\s*$/i);
  if (kg) return quicks.weight({ kg: +kg[1].replace(',', '.') });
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
  return (quicks[r.type] || quicks.task)({ ...r, rule, text });
}
