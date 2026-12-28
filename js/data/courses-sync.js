// Matières créées automatiquement à partir des calendriers d'emploi du temps (abonnements).
// - Un abonnement compte comme emploi du temps si son réglage le dit, ou, en mode « auto »,
//   si son nom évoque des cours (« Cours », « Emploi du temps », « EDT »…).
// - Les matières sont fusionnées par nom : deux calendriers qui contiennent « Cryptographie »
//   donnent une seule matière. Ce que tu ajoutes (notes, coefficient, couleur…) n'est jamais écrasé.
// - Une matière automatique supprimée ne revient pas (clé gardée dans settings.courseIgnore).
import { COURSE_COLOR } from '../domain/format.js';
import { hash } from '../domain/ics.js';
import * as S from './store.js';

const COURSE_RX = /\b(cours|emploi du temps|edt|planning|timetable)\b/i;
export const courseKey = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const isCourseCal = s => s.isCourses === 'oui' || s.isCourses === true || ((s.isCourses == null || s.isCourses === 'auto') && COURSE_RX.test(s.title || ''));

const meta = notes => ({
  code: ((notes || '').match(/Code module\s*:\s*([A-Z0-9]+)/i) || [])[1] || null,
  teacher: ((notes || '').match(/Enseignant\(s\)\s*:\s*(.+?)(?:\s+Groupes?\(s\)|\n|$)/i) || [])[1]?.trim() || null,
});

/** Séances (événements) des calendriers d'emploi du temps, regroupées par clé de matière. */
export function sessionsByKey() {
  const subs = new Set(S.all('calsub').filter(isCourseCal).map(s => s.id));
  const map = new Map();
  S.all('event').filter(e => e.sub && subs.has(e.sub)).forEach(e => { const k = courseKey(e.title); if (!k) return; (map.get(k) || map.set(k, []).get(k)).push(e); });
  return map;
}
/** Matière correspondant à un événement d'emploi du temps (pour la couleur et le lien). */
export function courseOfEvent(e) {
  if (!e.sub) return null;
  const k = courseKey(e.title);
  return S.all('course').find(c => c.autoKey === k || courseKey(c.title) === k) || null;
}
export const courseSessions = c => (sessionsByKey().get(c.autoKey || courseKey(c.title)) || []).slice().sort((a, b) => (a.date + (a.start || '')).localeCompare(b.date + (b.start || '')));

let running = false;
export async function syncCourses() {
  if (running) return;
  running = true;
  try {
    const groups = sessionsByKey();
    if (!groups.size && S.settings().coursesOrange) return;
    const ignore = new Set(S.settings().courseIgnore || []);
    const courses = S.all('course');
    const out = [];
    for (const [key, evs] of groups) {
      if (ignore.has(key)) continue;
      const m = evs.map(e => meta(e.notes)).reduce((a, b) => ({ code: a.code || b.code, teacher: a.teacher || b.teacher }), {});
      const cur = courses.find(c => c.autoKey === key) || courses.find(c => courseKey(c.title) === key);
      if (cur) {
        const patch = {};
        if (!cur.autoKey) patch.autoKey = key;
        if (!cur.teacher && m.teacher) patch.teacher = m.teacher;
        if (!cur.code && m.code) patch.code = m.code;
        if (!S.settings().coursesOrange && cur.color !== COURSE_COLOR) patch.color = COURSE_COLOR;
        if (Object.keys(patch).length) out.push({ ...cur, ...patch });
      } else {
        out.push({ id: 'course-auto-' + hash(key), kind: 'course', title: evs[0].title.trim(), teacher: m.teacher, code: m.code, place: null, color: COURSE_COLOR, coef: 1, slots: [], notes: '', autoKey: key, auto: true });
      }
    }
    // Une fois : toutes les matières existantes passent en orange (ensuite, chaque couleur choisie est respectée).
    if (!S.settings().coursesOrange) {
      S.all('course').filter(c => c.color !== COURSE_COLOR && !out.some(o => o.id === c.id)).forEach(c => out.push({ ...c, color: COURSE_COLOR }));
      await S.updateSettings({ coursesOrange: true });
    }
    if (out.length) await S.saveMany(out);
  } finally { running = false; }
}
