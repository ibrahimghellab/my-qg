// Focus (minuteur de concentration), relié à un créneau de révision et à ses chapitres.
// À la fin d'une séance liée à une évaluation, une feuille demande où tu en es sur chaque chapitre :
// « compris » fait monter la préparation, « à revoir » ajoute un créneau avant l'évaluation.
import { mondayOf } from '../../domain/format.js';
import { addDays, diffDays } from '../../domain/schedule.js';
import { ls, today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, icon, toast } from '../../ui/dom.js';
import { on } from '../../ui/hooks.js';
import { closeSheet, openSheet } from '../../ui/sheet.js';
import * as D from './model.js';
import { ensureEval } from './model.js';

const T = () => ls.get('qg-timer', null);
const setT = v => ls.set('qg-timer', v);
const sel = () => ls.get('qg-focus-sel', { courseId: '', minutes: 50 });
const clock = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
const chapNames = (x, ids) => (ids || []).map(k => D.chaptersOf(x).find(c => c.id === k)?.name).filter(Boolean);

export function renderFocus() {
  const td = today(), t = T(), s = sel();
  const left = t ? (t.running ? Math.max(0, Math.round((t.endAt - Date.now()) / 1000)) : t.left) : s.minutes * 60;
  const total = t ? t.minutes * 60 : s.minutes * 60;
  const R = 92, C = 2 * Math.PI * R;
  const x = t?.examKey ? D.findEval(t.examKey) : null;
  const names = x ? chapNames(x, t.chapters) : [];
  const course = t?.courseId ? S.get(t.courseId) : null;
  const head = x ? `<div class="f-head"><span class="k-eyebrow" style="color:${esc(course?.color || 'var(--accent)')}">${esc(x.title)} · ${diffDays(td, x.date) <= 0 ? "aujourd'hui" : 'J-' + diffDays(td, x.date)}</span><p class="k-lead">${esc(names.length ? names.join(', ') : 'Révision')}</p></div>`
    : t ? `<div class="f-head"><span class="k-eyebrow">Focus libre</span><p class="k-lead">${esc(course?.title || 'Sans cours')}</p></div>` : '';
  const week = mondayOf(td), sessions = S.all('focus').filter(f => f.date >= week);
  const byCourse = {};
  sessions.forEach(f => { byCourse[f.courseId || ''] = (byCourse[f.courseId || ''] || 0) + (f.minutes || 0); });
  const todayMin = sessions.filter(f => f.date === td).reduce((a, f) => a + f.minutes, 0);
  const slots = S.all('task').filter(k => k.examKey && !k.done && k.due && k.due <= addDays(td, 1)).sort((a, b) => (a.due + (a.time || '')).localeCompare(b.due + (b.time || '')));
  return `<a class="back" href="#etudes">${icon('chev-l', 16)}Études</a><div class="focus">${head}
    <div class="focus-ring"><svg viewBox="0 0 220 220" aria-hidden="true"><circle cx="110" cy="110" r="${R}" class="track"/><circle cx="110" cy="110" r="${R}" class="prog" id="ring" style="${course?.color ? `stroke:${esc(course.color)}` : ''}" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - left / total)}"/></svg>
      <div class="focus-time"><b class="mono" id="clock">${clock(left)}</b><span class="muted">${t ? (t.running ? `sur ${t.minutes} min` : 'En pause') : 'Prêt'}</span></div></div>
    ${t ? `<div class="acts center">${t.running ? `<button class="btn big ghost" data-action="focus-pause">${icon('pause', 18)}Pause</button>` : `<button class="btn big ghost" data-action="focus-resume">${icon('play', 18)}Reprendre</button>`}<button class="btn big" data-action="focus-stop">${icon('stop', 18)}Terminer</button></div>`
    : `<div class="focus-setup"><select data-change="focus-course" aria-label="Cours travaillé"><option value="">Sans cours</option>${D.courses().map(c => `<option value="${esc(c.id)}"${s.courseId === c.id ? ' selected' : ''}>${esc(c.title)}</option>`).join('')}</select>
      <div class="seg" role="group" aria-label="Durée">${[25, 50, 90].map(m => `<button data-action="focus-len" data-m="${m}" aria-pressed="${s.minutes === m}">${m} min</button>`).join('')}</div>
      <button class="btn big" data-action="focus-start">${icon('play', 18)}Commencer</button></div>
      ${slots.length ? `<section class="panel"><div class="panel-h"><h3>Créneaux à faire</h3></div><ul class="list k-list">${slots.slice(0, 4).map(k => `<li><button class="row k-row" data-action="focus-go" data-task="${esc(k.id)}" data-key="${esc(k.examKey)}"><span class="k-ic">${icon('play', 16)}</span><span class="row-main"><span class="row-title">${esc(k.title.replace(/^Réviser : /, ''))}</span><span class="row-meta">${k.due === td ? "aujourd'hui" : 'demain'}${k.time ? ' ' + esc(k.time) : ''}</span></span></button></li>`).join('')}</ul></section>` : ''}`}
    <section class="panel"><div class="panel-h"><h3>Cette semaine</h3><span class="n">${Math.round(Object.values(byCourse).reduce((a, b) => a + b, 0))} min · ${todayMin} aujourd'hui</span></div>
      ${sessions.length ? `<ul class="list">${Object.entries(byCourse).sort((a, b) => b[1] - a[1]).map(([cid, m]) => { const c = S.get(cid); return `<li class="row"><span class="bar" style="background:${esc(c?.color || 'var(--muted)')}"></span><span class="row-main"><span class="row-title">${esc(c?.title || 'Sans cours')}</span></span><b class="mono">${m} min</b></li>`; }).join('')}</ul>` : '<p class="empty">Aucune séance cette semaine.</p>'}</section></div>`;
}

let tick = null;
export function mountFocus() {
  clearInterval(tick);
  tick = setInterval(() => {
    const t = T();
    if (!location.hash.startsWith('#etudes/focus')) { clearInterval(tick); return; }
    if (!t || !t.running) return;
    const left = Math.max(0, Math.round((t.endAt - Date.now()) / 1000));
    const c = document.getElementById('clock'), r = document.getElementById('ring');
    if (c) c.textContent = clock(left);
    if (r) { const C = 2 * Math.PI * 92; r.setAttribute('stroke-dashoffset', C * (1 - left / (t.minutes * 60))); }
    if (left <= 0) finishFocus(true);
  }, 1000);
}
/** Appelé au démarrage et au retour dans l'appli : clôt un minuteur terminé en arrière-plan. */
export function checkTimer() { const t = T(); if (t && t.running && t.endAt <= Date.now()) finishFocus(true); }

async function finishFocus(complete) {
  const t = T(); if (!t) return;
  setT(null);
  const elapsed = complete ? t.minutes : Math.round((t.minutes * 60 - (t.running ? Math.max(0, (t.endAt - Date.now()) / 1000) : t.left)) / 60);
  if (elapsed >= 1) await S.save({ kind: 'focus', courseId: t.courseId || null, examKey: t.examKey || null, taskId: t.taskId || null, minutes: elapsed, date: today() });
  if (complete) {
    try { const reg = await navigator.serviceWorker?.ready; if (Notification.permission === 'granted' && document.visibilityState !== 'visible') reg?.showNotification('Séance terminée', { body: 'Fais une pause de 5 minutes.', tag: 'focus' }); } catch {}
  }
  if (t.examKey && elapsed >= 5) endSheet(t, elapsed);
  else if (complete) toast(`Séance de ${t.minutes} min terminée. Fais une pause de 5 minutes.`);
  else if (elapsed >= 1) toast(`${elapsed} min enregistrées`);
}

/* ---------- fin de séance ---------- */
let fe = null; // { t, x, st: { chapId: 'ok'|'rev'|'no' }, slot: 'done'|'part' }
function endSheet(t, minutes) {
  const x = D.findEval(t.examKey); if (!x) return;
  const ch = D.chaptersOf(x), ids = (t.chapters || []).filter(k => ch.some(c => c.id === k));
  fe = { t, x, minutes, ids: ids.length ? ids : [], st: Object.fromEntries(ids.map(k => [k, ch.find(c => c.id === k).st === 'ok' ? 'ok' : null])), slot: 'done', p0: D.prepOf(x) };
  drawEnd();
}
function drawEnd() {
  const { x, minutes, ids } = fe, ch = D.chaptersOf(x);
  const btn = (k, v, ic, l) => `<button type="button" class="fe-b${(k ? fe.st[k] : fe.slot) === v ? ' on' : ''}" data-action="fe-set" data-k="${esc(k || '')}" data-v="${v}">${icon(ic, 20)}${l}</button>`;
  const rows = ids.length ? ids.map(k => `<div class="fe-ch"><b>${esc(ch.find(c => c.id === k)?.name || '')}</b><div class="fe-row">${btn(k, 'ok', 'check', 'Compris')}${btn(k, 'rev', 'alert', 'À revoir')}${btn(k, 'no', 'clock', 'Pas fini')}</div></div>`).join('')
    : `<div class="fe-row">${btn('', 'done', 'check', 'Créneau fait')}${btn('', 'part', 'clock', 'Pas fini')}</div>`;
  openSheet(`<div class="fe"><span class="k-eyebrow t-good">Séance terminée · ${minutes} min</span><h2>${ids.length ? 'C’était comment ?' : esc(x.title)}</h2>
    ${rows}
    <div class="fe-cards"><h3 class="cap">Une fiche à retenir ?</h3><input id="feQ" placeholder="Question" autocomplete="off"><textarea id="feA" rows="2" placeholder="Réponse"></textarea><p class="hint">Elle reviendra demain, puis de plus en plus espacée.</p></div>
    <button class="btn big" data-action="fe-save">${icon('check', 18)}Enregistrer</button></div>`);
}
register({
  'fe-set': el => { if (!fe) return; if (el.dataset.k) fe.st[el.dataset.k] = el.dataset.v; else fe.slot = el.dataset.v; [...el.parentElement.children].forEach(b => b.classList.toggle('on', b === el)); },
  'fe-save': async () => {
    if (!fe) return;
    const { t, ids } = fe, q = document.getElementById('feQ')?.value.trim(), a = document.getElementById('feA')?.value.trim();
    let e = await ensureEval(t.examKey); if (!e) { closeSheet(); fe = null; return; }
    const st = Object.fromEntries(Object.entries(fe.st).filter(([, v]) => v));
    if (Object.keys(st).length) e = await S.save({ ...S.get(e.id), chap: { ...(S.get(e.id).chap || {}), ...st } });
    const unfinished = ids.length ? Object.values(fe.st).some(v => v === 'no' || !v) : fe.slot === 'part';
    const task = t.taskId ? S.get(t.taskId) : null;
    if (task && !task.done && !unfinished) await S.save({ ...task, done: true, doneAt: new Date().toISOString() });
    if (q && a) await S.save({ kind: 'card', front: q, back: a, courseId: t.courseId || e.courseId || null, box: 1, due: addDays(today(), 1) });
    // Chapitres à revoir : un créneau de reprise avant l'évaluation, dans un trou libre.
    const rev = ids.filter(k => fe.st[k] === 'rev'), x = D.findEval(e.id);
    let added = null;
    if (rev.length && x) {
      for (let d = addDays(today(), 1); d < x.date; d = addDays(d, 1)) {
        const tm = D.freeSlot(d); if (!tm) continue;
        added = await S.save({ kind: 'task', title: `Réviser : ${x.title} · reprendre ${chapNames(x, rev).join(', ')}`, due: d, time: tm, priority: 'normale', category: 'Études', courseId: x.courseId || null, examKey: x.key, chapters: rev, done: false });
        break;
      }
    }
    const p1 = x ? D.prepOf(x) : null;
    closeSheet(); fe = null;
    toast(`${p1 != null ? `Préparation : ${Math.round(p1 * 100)} %` : 'Séance enregistrée'}${added ? ` · reprise ajoutée le ${added.due.slice(8)}/${added.due.slice(5, 7)}` : ''}${q && a ? ' · 1 fiche' : ''}`);
  },
  /** Lance un focus lié à un créneau (data-task) ou à une évaluation (data-key). */
  'focus-go': async el => {
    const task = el.dataset.task ? S.get(el.dataset.task) : null, key = el.dataset.key || task?.examKey;
    const x = key ? D.findEval(key) : null;
    let chapters = task?.chapters || [];
    if (!chapters.length && x) { const todo = D.chaptersOf(x).filter(c => c.st !== 'ok'); chapters = todo.slice(0, 2).map(c => c.id); }
    const minutes = task?.split && task.est ? Math.min(90, Math.max(15, +task.est)) : task?.long ? 90 : 50;
    setT({ courseId: task?.courseId || x?.courseId || '', examKey: x?.key || null, taskId: task?.id || null, chapters, minutes, endAt: Date.now() + minutes * 60000, running: true });
    try { Notification.permission === 'default' && Notification.requestPermission(); } catch {}
    location.hash = '#etudes/focus';
  },
  'focus-course': el => { const s = sel(); s.courseId = el.value; ls.set('qg-focus-sel', s); },
  'focus-len': el => { const s = sel(); s.minutes = +el.dataset.m; ls.set('qg-focus-sel', s); },
  'focus-start': () => { const s = sel(); setT({ courseId: s.courseId, minutes: s.minutes, endAt: Date.now() + s.minutes * 60000, running: true }); try { Notification.permission === 'default' && Notification.requestPermission(); } catch {} },
  'focus-pause': () => { const t = T(); if (t) setT({ ...t, running: false, left: Math.max(0, Math.round((t.endAt - Date.now()) / 1000)) }); },
  'focus-resume': () => { const t = T(); if (t) setT({ ...t, running: true, endAt: Date.now() + t.left * 1000 }); },
  'focus-stop': () => finishFocus(false),
});

on('start', checkTimer);
on('visible', checkTimer);
