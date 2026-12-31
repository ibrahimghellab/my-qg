// Moodle de l'école (API officielle de l'appli mobile, appelée directement depuis le téléphone).
// Le jeton personnel reste sur cet appareil (localStorage), jamais synchronisé ni envoyé ailleurs.
// Ce qui est récupéré et rangé dans tes données :
// - pour chaque cours reconnu : ses sections (= chapitres) et ses fichiers récents ;
// - les devoirs et activités datés (rendus, quiz) → évaluations de type « Rendu » ;
// - les notes publiées dans le carnet de notes Moodle → notes du cours.
// Ce que tu ajoutes toi-même (statut des chapitres, créneaux, coefficients) n'est jamais écrasé.
import { isSubmitted } from '../domain/evals.js';
import { otherGroup } from '../domain/groups.js';
import { homeTime } from '../domain/ics.js';
import { courseKey } from './courses-sync.js';
import { ls, today } from './local.js';
import * as S from './store.js';

export const MOODLE_URL = 'https://moodle.myefrei.fr';
const API = MOODLE_URL + '/webservice/rest/server.php';
const KEY = 'qg-moodle';
export const moodle = () => ls.get(KEY, null);
const setMoodle = v => v ? ls.set(KEY, v) : localStorage.removeItem(KEY);

/** Paramètres Moodle « à plat » : { courseids: [1, 2] } → courseids[0]=1&courseids[1]=2. */
function flat(obj, pre = '', out = {}) {
  Object.entries(obj).forEach(([k, v]) => {
    const key = pre ? `${pre}[${k}]` : k;
    if (v && typeof v === 'object') flat(v, key, out); else if (v != null) out[key] = String(v);
  });
  return out;
}
async function call(fn, params = {}, token = moodle()?.token) {
  if (!token) throw new Error('Moodle n’est pas connecté.');
  const res = await fetch(API, { method: 'POST', body: new URLSearchParams({ wstoken: token, wsfunction: fn, moodlewsrestformat: 'json', ...flat(params) }) });
  if (!res.ok) throw new Error(`Moodle a répondu ${res.status}`);
  const j = await res.json();
  if (j && j.exception) { const e = new Error(j.errorcode === 'invalidtoken' ? 'Clé Moodle refusée : elle a peut-être été réinitialisée.' : j.message || j.errorcode); e.code = j.errorcode; throw e; }
  return j;
}
/** Lien de téléchargement d'un fichier Moodle (le jeton est ajouté au moment d'ouvrir). */
export const fileLink = url => { const t = moodle()?.token; return t && url ? url + (url.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(t) : url; };

/* ---------- correspondance cours Moodle → cours de l'appli ---------- */
const STOP = new Set(['cours', 'avec', 'pour', 'dans', 'des', 'les', 'une', 'and', 'the', 'ing', 'semestre']);
const words = t => courseKey(t).split(' ').filter(w => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w));
function matchCourse(name, list = S.all('course')) {
  const a = new Set(words(name));
  let best = null, score = 0;
  list.forEach(c => {
    const b = words(c.title); if (!a.size || !b.length) return;
    const common = b.filter(w => a.has(w)).length, s = common / Math.min(a.size, b.length);
    if (s > score) { score = s; best = c; }
  });
  return score >= 0.6 ? best : null;
}
const mapOf = () => S.settings().moodleMap || {};
/** Cours de l'appli lié à un cours Moodle : choix manuel d'abord, sinon reconnaissance par le nom. */
export function linked(mc) {
  const m = mapOf()[mc.id];
  if (m === 'none') return null;
  return (m && S.get(m)) || matchCourse(mc.fullname || mc.shortname);
}
export const setLink = (mdlId, courseId) => S.updateSettings({ moodleMap: { ...mapOf(), [mdlId]: courseId || 'none' } });

/* ---------- connexion ---------- */
/** Description sans la valeur, pour comprendre pourquoi une clé est refusée. */
function describeToken(raw) {
  const str = String(raw || '').trim(), m = str.match(/token=([A-Za-z0-9+/=_%-]+)/i), t = m ? m[1] : str;
  let parts = null; try { if (!/^[a-f0-9]{32}$/i.test(t)) parts = atob(decodeURIComponent(t).replace(/-/g, '+').replace(/_/g, '/')).split(':::').length; } catch { /* pas du base64 */ }
  return [`${str.length} caractères`, /moodlemobile/i.test(str) ? 'adresse moodlemobile' : '', m ? 'token= trouvé' : 'pas de token=', parts > 1 ? `${parts} morceaux décodés` : ''].filter(Boolean).join(', ');
}
/** Accepte la clé seule, ou l'adresse « moodlemobile://token=… » renvoyée par launch.php (base64 de « signature:::clé:::clé privée » : la clé est le 2e morceau, la signature fait aussi 32 caractères). */
function parseToken(raw) {
  const str = String(raw || '').trim(), t = (str.match(/token=([A-Za-z0-9+/=_%-]+)/i) || [, str])[1];
  if (/^[a-f0-9]{32}$/i.test(t)) return t;
  try { const parts = atob(decodeURIComponent(t).replace(/-/g, '+').replace(/_/g, '/')).split(':::'); const k = [parts[1], ...parts].find(x => /^[a-f0-9]{32}$/i.test(x || '')); if (k) return k; } catch { /* pas du base64 */ }
  return t;
}
export async function connect(raw) {
  let token = raw;
  token = parseToken(token);
  if (!/^[a-f0-9]{32}$/i.test(token)) throw new Error(`Ce qui a été collé n’est pas une clé Moodle (${describeToken(raw)}). Attendu : 32 caractères, ou l’adresse moodlemobile://token=… en entier.`);
  let info;
  try { info = await call('core_webservice_get_site_info', {}, token); }
  catch (e) { if (e.code === 'invalidtoken') e.message = `Moodle ne reconnaît pas cette clé (${describeToken(raw)}). Elle a peut-être été remplacée : refais la manip et recopie la nouvelle.`; throw e; }
  setMoodle({ token, userid: info.userid, name: info.fullname, site: info.sitename, lastSync: null });
  return sync({ force: true });
}
export const disconnect = () => setMoodle(null);

/* ---------- synchronisation ---------- */
const day = ts => homeTime(ts * 1000).date;
const hm = ts => homeTime(ts * 1000).time;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const cmidOf = url => +(String(url || '').match(/view\.php\?id=(\d+)/) || [])[1] || 0;
let running = null;

/** Synchronise (au plus toutes les 6 h, sauf force). Renvoie un résumé { courses, sections, evals, grades }. */
export function sync({ force = false } = {}) {
  const m = moodle();
  if (!m?.token) return Promise.resolve(null);
  if (!force && m.lastSync && Date.now() - m.lastSync < 6 * 3600e3) return Promise.resolve(m.summary || null);
  return running ??= doSync(m).finally(() => { running = null; });
}

async function doSync(m) {
  const now = Math.floor(Date.now() / 1000), changes = [], group = S.settings().tdGroup;
  const put = (id, data) => {
    const i = changes.findIndex(c => c.id === id), old = i < 0 ? S.get(id) : changes[i];
    const next = { ...(old || {}), ...data, id };
    if (i >= 0) changes[i] = next; else if (!old || !same({ ...old, _u: 0 }, { ...next, _u: 0 })) changes.push(next);
  };
  const mcs = await call('core_enrol_get_users_courses', { userid: m.userid });
  const list = (mcs || []).map(mc => ({ id: mc.id, name: mc.fullname || mc.shortname, course: linked(mc) }));
  const linkedList = list.filter(x => x.course);
  let nSec = 0, nEval = 0, nGrade = 0, nItems = 0, gradeErr = null;

  for (const x of linkedList) {
    // Sections du cours = chapitres. On ignore la section d'en-tête sans nom et les sections vides.
    let secs;
    // Chargement raté : on garde les chapitres et les fichiers connus.
    try { secs = await call('core_course_get_contents', { courseid: x.id }); } catch { nSec += (x.course.mdlSections || []).length; continue; }
    const files = [];
    const sections = secs.filter(s => s.visible !== 0 && (s.modules || []).length && (s.section > 0 || (s.name && !/^g[ée]n[ée]ralit/i.test(s.name))))
      .map(s => {
        (s.modules || []).forEach(md => (md.contents || []).filter(f => f.type === 'file').forEach(f => files.push({ name: f.filename, url: f.fileurl, t: f.timemodified || 0, sec: s.name })));
        return { id: `m${s.id}`, name: s.name || `Section ${s.section}`, n: (s.modules || []).length };
      });
    nSec += sections.length;
    files.sort((a, b) => b.t - a.t);
    put(x.course.id, { mdlId: x.id, mdlSections: sections, mdlFiles: files.slice(0, 30) });
  }

  // Devoirs (dates limites), puis les autres activités datées du calendrier (quiz…).
  const byMdl = new Map(linkedList.map(x => [x.id, x.course]));
  const seen = new Set(); // numéros de page (cmid) des devoirs déjà pris
  const todo = []; // devoirs dont on demande s'ils sont déposés
  let handErr = null;
  try {
    const a = await call('mod_assign_get_assignments', { courseids: linkedList.map(x => x.id) });
    (a.courses || []).forEach(c => (c.assignments || []).forEach(as => {
      if (!as.duedate || as.duedate < now - 30 * 86400) return;
      seen.add(+as.cmid);
      if (otherGroup(as.name, group)) return;
      nEval++;
      todo.push(as.id);
      put(`mdl-a-${as.id}`, { kind: 'exam', source: 'moodle', type: 'rendu', title: as.name, date: day(as.duedate), time: hm(as.duedate), courseId: byMdl.get(c.id)?.id || null, url: `${MOODLE_URL}/mod/assign/view.php?id=${as.cmid}` });
    }));
  } catch {}
  // Déposé ou non. Si Moodle refuse la question, on garde ce qu'on savait (le bouton « Rendu » reste là).
  for (const id of todo) {
    const key = `mdl-a-${id}`, old = changes.find(c => c.id === key) || S.get(key);
    let done;
    try { done = isSubmitted(await call('mod_assign_get_submission_status', { assignid: id, userid: m.userid })); }
    catch (e) { handErr = e.code || e.message || 'erreur'; break; }
    if (done && !old?.handedIn) put(key, { ...old, handedIn: true, handedBy: 'moodle' });
    else if (!done && old?.handedBy === 'moodle' && old.handedIn) put(key, { ...old, handedIn: false, handedBy: null });
  }
  try {
    const ev = await call('core_calendar_get_action_events_by_timesort', { timesortfrom: now - 86400, limitnum: 50 });
    (ev.events || []).forEach(e => {
      if (!e.timesort || seen.has(cmidOf(e.url) || +e.instance)) return; // déjà pris comme devoir
      const c = byMdl.get(e.course?.id); if (!c || otherGroup(e.activityname || e.name, group)) return;
      nEval++;
      put(`mdl-e-${e.id}`, { kind: 'exam', source: 'moodle', type: e.modulename === 'quiz' ? 'quiz' : 'rendu', title: (e.activityname || e.name || '').replace(/ (est dû|doit être effectué|ferme|closes|is due).*$/i, '') || e.name, date: day(e.timesort), time: hm(e.timesort), courseId: c.id, url: e.url || null });
    });
  } catch {}

  // Devoirs d'un autre groupe déjà enregistrés.
  for (const x of S.all('exam')) if (x.source === 'moodle' && otherGroup(x.title, group)) await S.remove(x.id);

  // Anciens doublons : le même devoir enregistré aussi depuis le calendrier Moodle.
  for (const x of S.all('exam')) if (/^mdl-e-/.test(x.id) && seen.has(cmidOf(x.url))) await S.remove(x.id);

  // Notes publiées dans Moodle.
  for (const x of linkedList) {
    try {
      const g = await call('gradereport_user_get_grade_items', { courseid: x.id, userid: m.userid });
      (g.usergrades || []).forEach(u => (u.gradeitems || []).forEach(it => {
        if (it.itemtype === 'course' || it.itemtype === 'category') return;
        nItems++;
        if (it.graderaw == null || !it.grademax) return;
        nGrade++;
        const ts = it.gradedategraded || it.gradedatesubmitted;
        put(`mdl-g-${x.id}-${it.id}`, { kind: 'grade', source: 'moodle', courseId: x.course.id, title: it.itemname || 'Note Moodle', value: Math.round(it.graderaw * 100) / 100, outOf: it.grademax, coef: S.get(`mdl-g-${x.id}-${it.id}`)?.coef ?? 1, date: ts ? day(ts) : today() });
      }));
    } catch (e) { gradeErr ||= e.code || e.message || 'erreur'; }
  }

  const summary = { handErr, gradeItems: nItems, gradeErr, courses: list.length, linked: linkedList.length, sections: nSec, evals: nEval, grades: nGrade, unlinked: list.filter(x => !x.course).map(x => ({ id: x.id, name: x.name })) };
  setMoodle({ ...moodle(), lastSync: Date.now(), summary, all: list.map(x => ({ id: x.id, name: x.name })) });
  if (changes.length) await S.saveMany(changes); // déclenche aussi le rafraîchissement de l'écran
  else window.dispatchEvent(new Event('hashchange'));
  return summary;
}
