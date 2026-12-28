// Demande à ton QG : comprendre une question simple (de quoi elle parle, sur quelle période).
import { DAYS, fmtLong, fmtMonth } from './format.js';
import { addDays, addMonths, dow, fmtD, parseD } from './schedule.js';

export const plain = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, ' ').replace(/[^a-z0-9% ]+/g, ' ').replace(/\s+/g, ' ').trim();
const MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
/** Question qui demande un avis, une cause ou un lien : l'appli ne sait pas répondre toute seule. */
const HARD = /\b(pourquoi|parce|quand je|si je|mieux|devrais|dois je|faut il|conseil|prefere|depend)\b/;

/** Période d'une question : { period, days?, date?, month? }. period vide si la question n'en donne pas. */
export function periodIn(text, td, { past = false } = {}) {
  const t = plain(text), y = td.slice(0, 4);
  const n = t.match(/\b(\d{1,3}) (?:derniers? )?jours\b/); if (n && !/\bdans \d/.test(t)) return { period: 'days', days: Math.min(400, +n[1]) };
  const dm = t.match(new RegExp(`\\b(\\d{1,2})(?:er)? (${MONTHS.join('|')})\\b`));
  if (dm) { let d = `${y}-${String(MONTHS.indexOf(dm[2]) + 1).padStart(2, '0')}-${dm[1].padStart(2, '0')}`; if (fmtD(parseD(d)) === d) { if (past && d > td) d = addMonths(d, -12); else if (!past && d < addDays(td, -60)) d = addMonths(d, 12); return { period: 'date', date: d }; } }
  if (/\bapres demain\b/.test(t)) return { period: 'date', date: addDays(td, 2) };
  if (/\bavant hier\b/.test(t)) return { period: 'date', date: addDays(td, -2) };
  if (/\b(aujourd hui|ce soir|ce matin|cet apres midi)\b/.test(t)) return { period: 'today' };
  if (/\bdemain\b/.test(t)) return { period: 'tomorrow' };
  if (/\bhier\b/.test(t)) return { period: 'yesterday' };
  if (/\bsemaine (derniere|passee)\b/.test(t)) return { period: 'last_week' };
  if (/\b(semaine prochaine|prochaine semaine)\b/.test(t)) return { period: 'next_week' };
  if (/\b(cette|la) semaine\b/.test(t)) return { period: 'week' };
  if (/\bmois (dernier|passe)\b/.test(t)) return { period: 'last_month' };
  if (/\b(ce|le) mois\b/.test(t)) return { period: 'month' };
  if (/\b(cette annee|annee)\b/.test(t)) return { period: 'year' };
  const w = DAYS.findIndex(d => new RegExp(`\\b${d}\\b`).test(t));
  if (w >= 0) { const k = (w - dow(td) + 7) % 7; return { period: 'date', date: addDays(td, past || /\b(dernier|passe)\b/.test(t) ? (k ? k - 7 : -7) : k || 7) }; }
  const m = MONTHS.findIndex(x => new RegExp(`\\b(en|de|d|mois de) ${x}\\b`).test(t));
  if (m >= 0) { let k = `${y}-${String(m + 1).padStart(2, '0')}`; if (past && k > td.slice(0, 7)) k = `${+y - 1}${k.slice(4)}`; return { period: 'one_month', month: k }; }
  return { period: '' };
}
const monday = d => addDays(d, -((dow(d) + 6) % 7));
/** Période → { from, to, label, day } ; day = un seul jour. fallback : la période à prendre quand la question n'en donne pas. */
export function rangeOf(p, td, fallback = 'month') {
  const k = p?.period || fallback, m0 = td.slice(0, 7) + '-01', mo = monday(td), day = (d, label) => ({ from: d, to: d, label, day: true });
  if (k === 'today') return day(td, 'aujourd’hui'); if (k === 'yesterday') return day(addDays(td, -1), 'hier'); if (k === 'tomorrow') return day(addDays(td, 1), 'demain');
  if (k === 'date' && p?.date) return day(p.date, fmtLong(p.date));
  if (k === 'week') return { from: mo, to: addDays(mo, 6), label: 'cette semaine' };
  if (k === 'last_week') return { from: addDays(mo, -7), to: addDays(mo, -1), label: 'la semaine dernière' };
  if (k === 'next_week') return { from: addDays(mo, 7), to: addDays(mo, 13), label: 'la semaine prochaine' };
  if (k === 'last_month') return { from: addMonths(m0, -1), to: addDays(m0, -1), label: 'le mois dernier' };
  if (k === 'one_month' && p?.month) return { from: `${p.month}-01`, to: addDays(addMonths(`${p.month}-01`, 1), -1), label: `en ${fmtMonth(p.month)}` };
  if (k === 'year') return { from: `${td.slice(0, 4)}-01-01`, to: `${td.slice(0, 4)}-12-31`, label: 'cette année' };
  if (k === 'days') { const n = Math.max(1, p?.days || 7); return { from: addDays(td, 1 - n), to: td, label: `ces ${n} derniers jours` }; }
  if (k === 'soon') return { from: td, to: addDays(td, 60), label: 'bientôt' };
  if (k === 'all') return { from: '2000-01-01', to: '2099-12-31', label: 'en tout' };
  return { from: m0, to: addDays(addMonths(m0, 1), -1), label: 'ce mois-ci' };
}

/** Comprendre sans internet : topics = [{ id, re }]. { topic, sure } ; sure = un seul sujet, et pas une question de cause ou d'avis. */
export function understand(text, topics) {
  const t = plain(text), hit = topics.filter(x => x.re.test(t));
  return { topic: HARD.test(t) ? null : hit[0]?.id || null, sure: hit.length === 1 && !HARD.test(t) };
}
const EMPTY = new RegExp(`^(${[...MONTHS, ...DAYS].join('|')}|aujourd|hui|hier|demain|avant|apres|ce|ci|la|cet|cette|ces|mois|semaine|semaines|an|annee|jours?|derniers?|dernieres?|passee?|prochaine?|matin|soir|midi|combien|quand|quel|quelle|quels|quelles|quoi|est|c|qu|que|qui|je|j|ai|tu|as|on|a|m|me|mon|ma|mes|moi|il|elle|le|la|les|l|un|une|des|du|de|d|en|au|aux|et|ou|dans|pour|par|sur|chez|seulement|encore|vraiment|tout|total|fait|argent|euros?|sous|plus|environ|deja|depuis|\\d+(er)?)$`);
/** Mots de la question qui précisent quelque chose (magasin, cours…), une fois retirés la période, les petits mots et `known`. */
export const details = (text, known) => plain(text).split(' ').filter(w => w && !EMPTY.test(w) && !known.test(w)).join(' ');
/** Le nom le plus proche de la question parmi une liste : tous les mots importants doivent s'y trouver. */
export function pick(text, names) {
  const words = s => plain(s).split(' ').map(w => w.length > 3 ? w.replace(/(s|x)$/, '') : w).filter(w => w.length > 2 && !/^(les|des|une|aux|sur|pour|avec|dans|mes)$/.test(w)), t = new Set(words(text));
  let best = null, top = 0;
  for (const n of names) { const w = words(n); if (!w.length) continue; const k = w.filter(x => t.has(x) || [...t].some(y => Math.min(x.length, y.length) >= 4 && (y.startsWith(x) || x.startsWith(y)))).length, s = k / w.length + k / 10; if (k && s > top && (k === w.length || k >= 2 || w.length <= 2)) { top = s; best = n; } }
  return best;
}
