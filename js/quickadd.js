// Ajout rapide en langage naturel : « dentiste jeudi 14h », « 2 œufs et un café », « 78,4 kg »…
// Gemini (fonction food, action parse) reconnaît le type d'élément ; un petit analyseur local complète
// (ou remplace hors connexion) la date et l'heure. On ouvre toujours la fiche pré-remplie dès qu'il y a
// une date, une heure ou une répétition ; seule une tâche toute simple est ajoutée directement.
import * as S from './store.js';
import { today, toast } from './util.js';
import { addDays, dow } from './schedule.js';
import { editItem } from './kinds.js';
import { describeMeal, openWorkout, saveWeight } from './views/health.js';

const pad = n => String(n).padStart(2, '0');
const DAYS = { dimanche: 0, lundi: 1, mardi: 2, mercredi: 3, jeudi: 4, vendredi: 5, samedi: 6 };
const MONTHS = { janvier: 1, fevrier: 2, février: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, août: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12, décembre: 12 };
const VERB = /^(acheter|appeler|envoyer|payer|réviser|reviser|faire|prendre|rendre|ranger|finir|terminer|écrire|ecrire|lire|préparer|preparer|répondre|repondre|réserver|reserver|imprimer|déposer|deposer|récupérer|recuperer|nettoyer|laver|commander|contacter|demander|vérifier|verifier|renouveler|remplir|signer|penser|chercher|trouver|apprendre|travailler|mettre|aller)\b/i;

/** Analyse locale : date, heure et titre nettoyé. */
export function localParse(text, td = today()) {
  let t = ' ' + text + ' ', date = null, time = null;
  const cut = re => { const m = t.match(re); if (m) t = t.replace(m[0], ' '); return m; };
  let m;
  if ((m = cut(/\b(?:à\s*)?(\d{1,2})\s*[h:]\s*(\d{2})?\b/i)) && +m[1] < 24) time = `${pad(+m[1])}:${m[2] || '00'}`;
  else if (cut(/\b(?:à\s*)?midi\b/i)) time = '12:00';
  if (cut(/\baujourd'?hui\b|\bce soir\b/i)) date = td;
  else if (cut(/\baprès[- ]demain\b|\bapres[- ]demain\b/i)) date = addDays(td, 2);
  else if (cut(/\bdemain\b/i)) date = addDays(td, 1);
  else if ((m = cut(/\b(?:le\s+)?(\d{1,2})[\/.](\d{1,2})(?:[\/.](\d{2,4}))?\b/))) { const y = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : td.slice(0, 4); date = `${y}-${pad(+m[2])}-${pad(+m[1])}`; if (!m[3] && date < td) date = `${+y + 1}${date.slice(4)}`; }
  else if ((m = cut(new RegExp(`\\b(?:le\\s+)?(\\d{1,2})(?:er)?\\s+(${Object.keys(MONTHS).join('|')})\\b`, 'i')))) { const y = td.slice(0, 4); date = `${y}-${pad(MONTHS[m[2].toLowerCase()])}-${pad(+m[1])}`; if (date < td) date = `${+y + 1}${date.slice(4)}`; }
  else if ((m = cut(new RegExp(`\\b(?:ce\\s+|le\\s+)?(${Object.keys(DAYS).join('|')})(\\s+prochain)?\\b`, 'i')))) {
    let k = (DAYS[m[1].toLowerCase()] - dow(td) + 7) % 7;
    if (k === 0 && (m[2] || !time || time <= `${pad(new Date().getHours())}:${pad(new Date().getMinutes())}`)) k = 7;
    date = addDays(td, k);
  }
  const title = t.replace(/\s+(le|la|à|a|au|pour|ce|cette)\s*$/i, ' ').replace(/^\s*(le|à)\s+/i, ' ').replace(/\s+/g, ' ').trim();
  return { date, time, title: title ? title[0].toUpperCase() + title.slice(1) : text, verb: VERB.test(title) };
}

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
