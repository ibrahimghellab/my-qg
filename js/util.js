import { pad, parseD, fmtD } from './schedule.js';

export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));

export const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
export const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris'; } catch { return 'Europe/Paris'; } };

export const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
export const DAYS_S = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
export const DAYS_1 = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
export const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;

const F = o => new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', ...o });
const fLong = F({ weekday: 'long', day: 'numeric', month: 'long' });
const fShort = F({ weekday: 'short', day: 'numeric', month: 'short' });
const fDM = F({ day: 'numeric', month: 'short' });
const fDMY = F({ day: 'numeric', month: 'short', year: 'numeric' });
const fMonth = F({ month: 'long', year: 'numeric' });
export const fmtLong = s => fLong.format(parseD(s));
export const fmtShort = s => fShort.format(parseD(s));
export const fmtDM = s => fDM.format(parseD(s));
export const fmtDMY = s => fDMY.format(parseD(s));
export const fmtMonth = ym => fMonth.format(parseD(ym + '-01'));
export const monthKey = s => s.slice(0, 7);

export function isoWeek(s) {
  const t = parseD(s); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return { year: t.getUTCFullYear(), week: Math.ceil(((t - y) / 86400000 + 1) / 7) };
}
export const mondayOf = s => { const d = parseD(s); const k = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - k); return fmtD(d); };

const money = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
export const eur = n => money.format(Number(n) || 0);
export const num = (n, d = 1) => (Math.round((Number(n) || 0) * 10 ** d) / 10 ** d).toLocaleString('fr-FR');
export const plural = (n, w, p) => `${n} ${n > 1 ? (p || w + 's') : w}`;

export const ls = {
  get(k, f) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : f; } catch { return f; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};

export const icon = (id, s = 20) => `<svg width="${s}" height="${s}" aria-hidden="true"><use href="#i-${id}"/></svg>`;

export const COLORS = ['#3348D8', '#178A5A', '#C27A12', '#C2373B', '#8A3FC4', '#0E8AA8', '#D0507F', '#5B6478', '#EE7A12', '#E0457B'];
/** Couleurs fixes : toutes les matières en orange, toutes les évaluations en rose. */
export const COURSE_COLOR = '#EE7A12';
export const EVAL_COLOR = '#E0457B';
const EVAL_ACT = /Activit[ée]\s*:\s*(DE|DS|DST|CC|EXAM\w*|PARTIEL|TOEIC|SOUT\w*|QCM)\b/i;
const EVAL_TITLE = /\b(examens?|partiels?|contr[ôo]les?|[ée]valuations?|DS|DST|QCM|soutenances?|TOEIC|interro\w*)\b/i;
/** Un événement de calendrier est-il une évaluation (examen, devoir écrit, partiel…) ? */
export const isEvaluation = e => !!e && (EVAL_ACT.test(e.notes || '') || EVAL_TITLE.test(e.title || ''));

/** Présentation « Table » active ? (sinon : anciens styles, avec l'ancien accueil) */
export const isTable = () => document.documentElement.dataset.skin === 'table';
/** Animations coupées (réglage de l'appli ou du téléphone). */
export const calm = () => document.documentElement.classList.contains('calme') || matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Message en bas de l'écran. undo : fonction du bouton « Annuler » (facultatif). */
export const undoNow = { fn: null, has: () => false };
export function toast(msg, undo = undoNow.fn && undoNow.has() ? undoNow.fn : null) {
  const box = $('#toasts');
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  if (undo) {
    undoNow.fn = null;
    box.querySelectorAll('.toast.has-undo').forEach(x => x.remove());
    t.classList.add('has-undo');
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = 'Annuler';
    b.onclick = () => { t.remove(); undo(); };
    t.appendChild(b);
  }
  box.appendChild(t);
  setTimeout(() => t.remove(), undo ? 6000 : 3800);
  while (box.children.length > 3) box.firstChild.remove();
}

export function haptic() { try { navigator.vibrate && navigator.vibrate(8); } catch {} }
