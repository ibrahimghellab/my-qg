// Lecture des calendriers iCal (.ics) : fichiers importés et abonnements par lien.
// Convertit les VEVENT en rendez-vous Mon QG (répétitions, exceptions, journées entières, fuseaux).
import { pad, addDays, nextRuleDate, fmtD } from './schedule.js';

const unescape = s => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();

function splitLine(line) {
  let q = false, i = 0;
  for (; i < line.length; i++) { const c = line[i]; if (c === '"') q = !q; else if (c === ':' && !q) break; }
  const head = line.slice(0, i), value = line.slice(i + 1);
  const parts = head.split(';');
  const params = {};
  parts.slice(1).forEach(p => { const k = p.indexOf('='); if (k > 0) params[p.slice(0, k).toUpperCase()] = p.slice(k + 1).replace(/^"|"$/g, ''); });
  return { name: parts[0].toUpperCase(), params, value };
}

/* ---------- fuseaux ---------- */
// Les heures sont toujours celles de France, même quand le téléphone est réglé sur un autre fuseau (voyage) :
// un cours de 9 h 30 reste à 9 h 30.
export const HOME_TZ = 'Europe/Paris';
/** Instant (ms) -> { date, time } à l'heure de France. */
export function homeTime(ms) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: HOME_TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms));
  const g = t => p.find(x => x.type === t).value;
  return { date: `${g('year')}-${g('month')}-${g('day')}`, time: `${g('hour')}:${g('minute')}` };
}
function tzOffsetMs(tz, utcMs) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(utcMs));
  const g = t => +p.find(x => x.type === t).value;
  return Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute'), g('second')) - utcMs;
}

/** Valeur DTSTART/DTEND -> { date, time, allDay } à l'heure de France. */
export function parseDT(v, params = {}) {
  v = (v || '').trim();
  if (params.VALUE === 'DATE' || /^\d{8}$/.test(v)) return { date: `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`, time: null, allDay: true };
  const m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/);
  if (!m) return null;
  const [y, mo, d, h, mi] = [+m[1], +m[2], +m[3], +m[4], +m[5]];
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  let utc = null;
  if (m[7]) utc = wall;
  else if (params.TZID && params.TZID !== HOME_TZ) {
    try { const off = tzOffsetMs(params.TZID, wall); utc = wall - off; utc = wall - tzOffsetMs(params.TZID, utc); } catch { utc = null; }
  }
  if (utc == null) return { date: `${m[1]}-${m[2]}-${m[3]}`, time: `${m[4]}:${m[5]}`, allDay: false };
  return { ...homeTime(utc), allDay: false };
}

/* ---------- RRULE -> règle Mon QG ---------- */
const DAYMAP = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
export function parseRRule(str, anchor) {
  const r = {};
  str.split(';').forEach(kv => { const [k, v] = kv.split('='); if (k && v != null) r[k.toUpperCase()] = v; });
  const freq = { DAILY: 'daily', WEEKLY: 'weekly', MONTHLY: 'monthly', YEARLY: 'yearly' }[r.FREQ];
  if (!freq) return null;
  const rule = { freq, interval: Math.max(1, +r.INTERVAL || 1), days: [], by: null, until: null };
  if (r.BYDAY) {
    const items = r.BYDAY.split(',').map(x => x.match(/^([+-]?\d+)?([A-Z]{2})$/)).filter(Boolean);
    if (freq === 'weekly') rule.days = items.map(x => DAYMAP[x[2]]).filter(x => x != null);
    if (freq === 'monthly' && items.length === 1) rule.by = items[0][1] && +items[0][1] < 0 ? 'last' : 'weekday';
  }
  if (freq === 'monthly' && !rule.by) rule.by = 'date';
  if (r.UNTIL) { const u = parseDT(r.UNTIL, {}); if (u) rule.until = u.date; }
  else if (r.COUNT) {
    let d = anchor, n = Math.min(+r.COUNT || 1, 1000);
    for (let i = 1; i < n && d; i++) d = nextRuleDate(rule, anchor, addDays(d, 1));
    rule.until = d || anchor;
  }
  return rule;
}

/* ---------- fichier complet ---------- */
export function parseIcs(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  let calName = null;
  const raw = [];
  let cur = null, inAlarm = false;
  for (const line of lines) {
    if (!line) continue;
    if (line === 'BEGIN:VEVENT') { cur = { exdate: [] }; continue; }
    if (line === 'END:VEVENT') { if (cur) raw.push(cur); cur = null; continue; }
    if (line.startsWith('BEGIN:VALARM')) { inAlarm = true; continue; }
    if (line.startsWith('END:VALARM')) { inAlarm = false; continue; }
    if (inAlarm) continue;
    const { name, params, value } = splitLine(line);
    if (!cur) { if (name === 'X-WR-CALNAME') calName = unescape(value); continue; }
    switch (name) {
      case 'SUMMARY': cur.title = unescape(value); break;
      case 'LOCATION': cur.place = unescape(value); break;
      case 'DESCRIPTION': cur.notes = unescape(value).slice(0, 2000); break;
      case 'UID': cur.uid = value.trim(); break;
      case 'STATUS': cur.status = value.trim().toUpperCase(); break;
      case 'DTSTART': cur.start = parseDT(value, params); break;
      case 'DTEND': cur.end = parseDT(value, params); break;
      case 'RRULE': cur.rrule = value.trim(); break;
      case 'EXDATE': value.split(',').forEach(v => { const d = parseDT(v, params); if (d) cur.exdate.push(d.date); }); break;
      case 'RECURRENCE-ID': cur.recurrenceId = parseDT(value, params); break;
    }
  }
  return { calName, events: raw };
}

export function hash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }

/**
 * Convertit en éléments « event ». Garde les événements de -60 jours à +2 ans.
 * opts : { prefix (ids stables), source: { sub | importId }, color, remind, today }
 */
export function toEvents(parsed, opts) {
  const today = opts.today, min = addDays(today, -60), max = addDays(today, 730);
  const masters = new Map(), out = [];
  parsed.events.forEach(e => { if (e.uid && !e.recurrenceId && e.rrule) masters.set(e.uid, e); });
  // une occurrence modifiée remplace la date d'origine de la série
  parsed.events.forEach(e => { if (e.recurrenceId && masters.has(e.uid)) masters.get(e.uid).exdate.push(e.recurrenceId.date); });
  for (const e of parsed.events) {
    if (!e.start || e.status === 'CANCELLED') continue;
    const s = e.start;
    let rule = e.rrule && !e.recurrenceId ? parseRRule(e.rrule, s.date) : null;
    let endDate = null, end = null;
    if (e.end) {
      if (s.allDay) { const last = addDays(e.end.date, -1); if (last > s.date) endDate = last; }
      else if (e.end.date === s.date) end = e.end.time;
      else endDate = e.end.date;
    }
    if (rule) { if (rule.until && rule.until < min) continue; endDate = null; }
    else if ((endDate || s.date) < min) continue;
    if (s.date > max) continue;
    const key = (e.uid || e.title + s.date) + (e.recurrenceId ? '@' + e.recurrenceId.date : '');
    const ev = {
      id: `${opts.prefix}-${hash(key)}-${key.length.toString(36)}`, kind: 'event',
      title: e.title || 'Sans titre', date: s.date, allDay: !!s.allDay, start: s.allDay ? null : s.time, end, endDate,
      place: e.place || null, notes: e.notes || null, type: 'autre', color: opts.color || null, remind: opts.remind ?? '-1',
      rule, skip: e.exdate.length ? [...new Set(e.exdate)] : null, ...opts.source,
    };
    out.push(ev);
    if (out.length >= 1500) break;
  }
  return out;
}
export { fmtD };
