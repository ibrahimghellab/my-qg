// Agenda, vue « Jour » : la journée est un chemin qu'on descend, avec ce qui est prévu, les trous libres et « maintenant ».
import { DAYS_S, cap, fmtLong, isEvaluation, mondayOf } from '../../domain/format.js';
import { addDays, dow, toMin } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { ART, paint } from '../../ui/art.js';
import { calm, esc, icon } from '../../ui/dom.js';
import { play } from '../../ui/motion.js';
import { OBJ, dur, read } from '../../ui/objects.js';
import * as D from '../study/model.js';
import { taskRow } from '../tasks/blocks.js';
import { dayEntries, gapsOn, ideaFor } from './model.js';

const view = document.getElementById('view'), W = () => Math.min(620, view.clientWidth + (innerWidth <= 860 ? 32 : 0));
const hm = m => D.hhmm(m).replace(/^0/, '');
/** Le dessin d'un moment, d'après son titre. */
function drawing(x) {
  const t = `${x.it.title} ${x.it.type || ''}`.toLowerCase();
  if (x.kind === 'slot') return ['livre', 'violet'];
  if (x.kind === 'exam' || isEvaluation(x.it)) return ['crayon', 'violet'];
  if (x.kind === 'task') return x.it.examKey ? ['crayon', 'violet'] : ['listes', 'jaune'];
  if (/d[iî]ner|d[eé]jeuner|resto|restaurant|repas|brunch/.test(t)) return ['kcal', 'ambre'];
  if (/padel|foot|sport|salle|muscu|grappling|piscine|course à pied|tennis/.test(t)) return ['salle', 'rose'];
  if (/cours|\btd\b|\btp\b|école|amphi/.test(t)) return ['livre', 'violet'];
  if (/travail|entreprise|réunion|bureau/.test(t)) return ['ordi', 'bleu'];
  return ['prochain', 'orange'];
}
function stops(d) {
  const td = today(), n = new Date(), nm = n.getHours() * 60 + n.getMinutes();
  const L = dayEntries(d).filter(x => x.t >= 0 && x.t < 2000).map(x => {
    const it = x.it, a = x.t, b = x.kind === 'slot' ? toMin(x.s.end) : x.kind === 'event' ? toMin(it.end) : null, [o, c] = drawing(x);
    const past = d < td || (d === td && (b ?? a + 60) <= nm), place = x.kind === 'slot' ? x.s.place || it.place : it.place;
    const at = x.kind === 'slot' ? `href="#cours/${esc(it.id)}"` : x.kind === 'exam' ? `href="#eval/${esc(it.id)}"` : `data-action="edit" data-id="${esc(it.id)}" data-date="${d}"`;
    return { m: a, h: hm(a), t: it.title.replace(/^Réviser : /, 'Révision : '), s: [place, b > a ? dur(b - a) : ''].filter(Boolean).join(', ') || (x.kind === 'task' ? (it.done ? 'fait' : 'tâche') : ''), o, c, day: x.kind === 'exam' ? +d.slice(8) : 0, ok: x.kind === 'task' ? it.done : past, at };
  });
  if (d >= td) gapsOn(d).forEach(([a, b]) => { const i = ideaFor(d); L.push({ m: a, h: hm(a), t: `Libre, ${dur(b - a)}`, s: i.x || i.t ? cap(i.txt.replace(/ \(.*\)$/, '')) : 'Rien de prévu', free: 1, at: `data-action="place-gap" data-date="${d}" data-time="${D.hhmm(a)}"` }); });
  if (d === td) {
    L.push({ m: nm - .5, now: 1 });
    L.push({ m: Math.max(1260, nm), h: '21:00', t: 'Bilan du jour', s: '2 minutes', o: 'bilans', c: 'gris', at: 'href="#bilans"', ok: !!S.get('evening-' + d) });
  }
  return L.sort((a, b) => a.m - b.m);
}
function nowBox() {
  const b = OBJ.budget.ok() && read('budget'), k = OBJ.kcal.ok() && read('kcal'), n = new Date();
  return `<b class="big-n">${n.getHours()}:${String(n.getMinutes()).padStart(2, '0')}</b><span>${b ? `<b>${esc(b.n)}</b> ${esc(b.s.replace(/ (sur|aujourd).*$/, ''))}` : 'Tu es ici'}${k ? `<br><b>${esc(k.n)}</b> ${esc(k.s.replace(/( sur|, sport).*$/, ''))}` : ''}</span>`;
}
function path(d) {
  const w = W(), L = stops(d), r = Math.min(82, w * .21), tx = Math.round(r + 72); let y = 72, side = 0, p = '', pr = null;
  const h = L.map((s, i) => {
    if (i) y += s.now || L[i - 1].now ? 128 : s.free || L[i - 1].free ? 176 : 156;
    const x = s.now ? w / 2 : side ? w - r : r;
    p += pr ? `C${pr[0]} ${(pr[1] + y) / 2} ${x} ${(pr[1] + y) / 2} ${x} ${y}` : `M${x} ${y}`; pr = [x, y];
    if (s.now) return `<div class="nowb" data-y="${y}" style="top:${y}px">${nowBox()}</div>`;
    const right = side; side = 1 - side;
    const tag = s.at.startsWith('href') ? 'a' : 'button', lab = `${s.free ? 'Placer quelque chose, ' : ''}${s.h}, ${s.t}`;
    return `<${tag} class="sp${s.free ? ' fr1' : ''}" data-y="${y}" ${s.at} aria-label="${esc(lab)}" style="left:${x}px;top:${y}px;${s.free ? '' : paint(s.c)}">${s.free ? icon('plus', 28) : ART[s.o](s.day || undefined)}${s.ok ? `<i class="vu">${icon('check', 18)}</i>` : ''}</${tag}>
      <div class="sx${right ? ' r' : ''}" style="top:${y}px;${right ? `left:16px;right:${tx}px` : `left:${tx}px;right:16px`}"><em>${s.h}</em><b>${esc(s.t)}</b><p>${esc(s.s)}</p>${s.free ? `<button class="btn sm" ${s.at}>Placer</button>` : ''}</div>`;
  }).join('');
  y += 80;
  return `<div class="wy" style="height:${y}px;width:${w}px"><svg viewBox="0 0 ${w} ${y}" aria-hidden="true"><path class="p0" d="${p}"/><path id="wp" d="${p}"/><circle id="wb" r="14"/></svg>${h}</div>`;
}
export function renderDay(d) {
  const td = today(), mon = mondayOf(d), all = dayEntries(d), bands = all.filter(x => x.t < 0), loose = all.filter(x => x.kind === 'task' && x.t === 2000), timed = stops(d).filter(x => !x.now);
  const strip = Array.from({ length: 7 }, (_, i) => addDays(mon, i)).map(x => `<button class="dy${x === d ? ' sel' : ''}${x === td ? ' today' : ''}" data-action="cal-day" data-date="${x}" aria-pressed="${x === d}" aria-label="${esc(fmtLong(x))}"><span>${DAYS_S[dow(x)].slice(0, 1)}</span><b>${+x.slice(8)}</b>${dayEntries(x).some(e => !(e.kind === 'task' && e.it.done)) ? '<i></i>' : ''}</button>`).join('');
  return `<div class="calhead"><button class="iconbtn sm" data-action="cal-day" data-step="-7" aria-label="Semaine précédente">${icon('chev-l', 18)}</button><h2 class="cap">${esc(fmtLong(d))}</h2><button class="iconbtn sm" data-action="cal-day" data-step="7" aria-label="Semaine suivante">${icon('chev-r', 18)}</button>${d !== td ? '<button class="link" data-action="cal-day" data-date="' + td + '">Aujourd’hui</button>' : ''}</div>
    <div class="dyr">${strip}</div>
    <div data-swipe="cal-day"><button hidden data-action="cal-day" data-step="-1" data-d="-1"></button><button hidden data-action="cal-day" data-step="1" data-d="1"></button>
    ${bands.length ? `<div class="dband">${bands.map(x => x.kind === 'exam' ? `<a style="--e:${esc(x.color)}" href="#eval/${esc(x.it.id)}">${esc(x.it.title)}</a>` : `<button style="--e:${esc(x.color)}" data-action="edit" data-id="${esc(x.it.id)}" data-date="${d}">${esc(x.it.title)}</button>`).join('')}</div>` : ''}
    ${timed.length ? path(d) : `<p class="empty">Rien de prévu ce jour-là.</p>`}</div>
    ${loose.length ? `<section class="panel"><div class="panel-h"><h3>Sans heure</h3><span class="n">${loose.length}</span></div><ul class="list">${loose.map(x => taskRow(x.it)).join('')}</ul></section>` : ''}`;
}
/* La boule descend le chemin avec le défilement, sans jamais remonter avant « maintenant ». */
const main = document.querySelector('main');
let on = 0;
function roll() {
  const p = document.getElementById('wp'); if (!p) return;
  const wy = p.closest('.wy'), L = p.getTotalLength(), now = wy.querySelector('.nowb'), max = main.scrollHeight - main.clientHeight, end = max > 40 && main.scrollTop >= max - 2;
  let a = 0, b = L, y = main.getBoundingClientRect().top + main.clientHeight * .6 - wy.getBoundingClientRect().top;
  if (now) y = Math.max(y, +now.dataset.y + 50);
  if (end) a = L; else for (let i = 0; i < 14; i++) { const m = (a + b) / 2; if (p.getPointAtLength(m).y < y) a = m; else b = m; }
  const q = p.getPointAtLength(a); p.style.strokeDasharray = `${a} ${L + 20}`; document.getElementById('wb').setAttribute('transform', `translate(${q.x} ${q.y})`);
  if (!calm()) wy.querySelectorAll('.sp').forEach(e => { const g = +e.dataset.y <= q.y + 30; if (g && !e.seen) play(e); e.seen = g; });
}
main.addEventListener('scroll', () => { if (!on && document.getElementById('wp')) on = requestAnimationFrame(() => { on = 0; roll(); }); }, { passive: true });
let rw = innerWidth;
addEventListener('resize', () => { if (innerWidth !== rw) { rw = innerWidth; if (document.getElementById('wp')) dispatchEvent(new Event('qg-render')); } });
export const mountDay = () => roll();
