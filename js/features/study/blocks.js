// Études : lignes d'évaluation, date, courbe.
import { COURSE_COLOR, EVAL_COLOR } from '../../domain/format.js';
import { diffDays } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { esc } from '../../ui/dom.js';
import * as D from './model.js';

export const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
export const colorOf = x => (x.courseId && S.get(x.courseId)?.color) || (x.type === 'rendu' || x.type === 'quiz' ? COURSE_COLOR : EVAL_COLOR);
export const jTxt = n => n === 0 ? "aujourd'hui" : n === 1 ? 'demain' : n < 0 ? `il y a ${-n} j` : `J-${n}`;

/** Bloc date coloré (couleur du cours). */
export const dateBlock = (d, c) => `<span class="e-date" style="--c:${esc(c)}"><b>${+d.slice(8)}</b><small>${MONTHS[+d.slice(5, 7) - 1]}</small></span>`;
/** Petit anneau de progression (p de 0 à 1) avec un texte au centre. */
export function ring(p, label, c = 'var(--accent)', s = 40) {
  const r = (s - 6) / 2, C = 2 * Math.PI * r;
  return `<span class="e-ring" style="width:${s}px;height:${s}px"><svg width="${s}" height="${s}" aria-hidden="true"><circle cx="${s / 2}" cy="${s / 2}" r="${r}" class="tr"/><circle cx="${s / 2}" cy="${s / 2}" r="${r}" class="pr" style="stroke:${esc(c)}" stroke-dasharray="${(C * Math.max(0, Math.min(1, p))).toFixed(1)} ${C.toFixed(1)}"/></svg><b>${esc(label)}</b></span>`;
}
export const src = x => `<span class="e-src${x.src === 'myefrei' || x.src === 'ecole' ? ' off' : ''}">${esc(D.SRC_LABEL[x.src] || 'Ajout manuel')}</span>`;
const href = x => x.id ? `#eval/${esc(x.id)}` : null;

/** Ligne d'évaluation : date, intitulé, type, cours, source ; à droite la préparation ou « Planifier ». */
export function evRow(x, { past = false } = {}) {
  const td = today(), n = diffDays(td, x.date), c = x.courseId ? S.get(x.courseId) : null;
  const sl = D.slotsFor(x), rendu = x.type === 'rendu' || x.type === 'quiz', p = rendu && !sl.length ? null : D.prepOf(x);
  const right = x.handedIn ? '<span class="pill ok">rendu</span>' : past ? '' : p != null ? ring(p, sl.length ? `${sl.filter(t => t.done).length}/${sl.length}` : `${Math.round(p * 100)}%`, colorOf(x))
    : x.type === 'rendu' || x.type === 'quiz' ? `<span class="pill${n <= 3 ? ' warn' : ''}">${jTxt(n)}</span>` : '<span class="pill">à planifier</span>';
  const meta = `${esc(D.TYPE_LABEL[x.type] || 'Évaluation')}${x.time ? ' · ' + esc(x.time) : ''}${c ? ' · ' + esc(c.title) : ''} ${src(x)}`;
  const inner = `${dateBlock(x.date, colorOf(x))}<span class="row-main"><span class="row-title">${esc(x.title)}</span><span class="row-meta">${meta}</span></span>${right}`;
  return `<li>${href(x) ? `<a class="row k-row${past ? ' done' : ''}" href="${href(x)}">${inner}</a>` : `<button class="row k-row" data-action="eval-open" data-key="${esc(x.key)}">${inner}</button>`}</li>`;
}
/** Courbe simple (sparkline) d'une série de valeurs /20, avec la ligne des 10. */
export function spark(vals, w = 120, h = 44) {
  if (vals.length < 2) return '';
  const lo = Math.min(8, ...vals), hi = Math.max(16, ...vals), y = v => (h - 4 - (v - lo) / (hi - lo) * (h - 8)).toFixed(1);
  const pts = vals.map((v, i) => `${(2 + i / (vals.length - 1) * (w - 6)).toFixed(1)},${y(v)}`);
  return `<svg class="e-spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><line x1="0" x2="${w}" y1="${y(10)}" y2="${y(10)}" class="ten"/><polyline points="${pts.join(' ')}"/><circle cx="${pts[pts.length - 1].split(',')[0]}" cy="${pts[pts.length - 1].split(',')[1]}" r="3.5"/></svg>`;
}
