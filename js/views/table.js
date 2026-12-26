// Accueil « Table » : tes objets posés sur une table colorée, puis la journée. Et le tour du jour, en cartes.
import * as S from '../store.js';
import { esc, icon, today, plural, ls, haptic, toast, calm, isTable } from '../util.js';
import { route, HOME, parseRoute } from '../router.js';
import { register, actions } from '../actions.js';
import { ART, TABLES, dark, paint } from '../art.js';
import { OBJ, ALL, order, setOrder, read, tap } from '../objects.js';
import { taskRow, sortTasks } from './common.js';
import { todayEntries } from './tasks.js';
import { parseD } from '../schedule.js';
import { counts, play, party } from '../motion.js';

const MAX = 9;
let sel = '', arrange = false, seen = new Set(), card = 0;
const view = document.getElementById('view'), $t = () => document.getElementById('tab');
const reads = {}, get = k => reads[k] = read(k);
export const tableColor = () => { const t = TABLES[ls.get('qg-table-couleur', 0)] || TABLES[0]; return [t[dark() ? 2 : 1], dark() ? '#f1f1f4' : '#14141a']; };
export const homePaint = () => sel && !arrange ? paint(OBJ[sel].col) : (([c, k]) => `--c:${c};--k:${k}`)(tableColor());

/* ---------- la table ---------- */
const ROWS = [0, [1], [2], [1, 2], [2, 2], [2, 3], [2, 2, 2], [2, 2, 3], [2, 3, 3], [3, 3, 3]];
function slots(w, n) {
  const rw = ROWS[n] || ROWS[9], rh = 452 / rw.length, z = (rw.length === 1 ? 1.5 : rw.length === 2 ? 1.22 : 1) * (w < 370 ? .9 : 1), o = [];
  rw.forEach((c, y) => { for (let x = 0; x < c; x++) { const i = o.length, two = c === 2; o.push([(x + .5) / c * (two ? w * .94 : w - 6) + (two ? w * .03 + [6, -6][x] : 3), 52 + rh * (y + .5) + [4, -5, -3, 5, 3, -4, 2, -3, 3][i], z]); } });
  return o;
}
function place(skip, now = false) {
  const t = $t(); if (!t) return;
  const w = t.clientWidth, ord = order(), P = slots(w, ord.length), rest = ord.filter(k => k !== sel), q = w < 370 ? .88 : 1;
  const obs = [...t.querySelectorAll('.ob')];
  if (now) obs.forEach(b => { b.style.transition = 'none'; });
  obs.forEach(b => {
    const k = b.dataset.ob, i = ord.indexOf(k), j = rest.indexOf(k); if (i < 0) return;
    const p = !sel ? P[i] : k === sel ? [w / 2, 124, 1.75 * q] : [(j + .5) / rest.length * (w - 16) + 8, 562, Math.min(.42, (w - 16) / rest.length / 118)];
    b.dataset.p = p.join(','); if (b === skip) return;
    b.style.zIndex = k === sel ? 3 : 1;
    b.style.transform = `translate(${p[0]}px,${p[1]}px) scale(${p[2]})`;
  });
  if (now) { void t.offsetWidth; obs.forEach(b => { b.style.transition = ''; }); }
}
const detail = k => { const x = get(k); return `<p class="big-n${x.n.length > 6 ? ' long' : ''}">${esc(x.n)}</p><p class="dt-s">${esc(x.s)}</p><div>${x.more || ''}</div><div class="two">${tap('gh', `href="${x.href}"`, 'Tout voir')}${x.act ? tap('act', x.act[1], esc(x.act[0])) : ''}</div>`; };
function phrase(p) {
  if (arrange) return '<p class="phr">Glisse un objet pour le déplacer, touche-le pour le retirer.</p>';
  const td = today(), t = S.all('task').filter(x => !x.done && x.due && x.due <= td).sort(sortTasks)[0], when = new Date().getHours() >= 18 ? 'Ce soir' : 'Aujourd’hui';
  if (!p.left) return '<p class="phr">Tout est fait pour aujourd’hui.</p>';
  const low = s => /^.[A-ZÀ-Þ0-9]/.test(s) ? s : s[0].toLowerCase() + s.slice(1), o = p.left - 1;
  return `<a class="phr" href="#taches"><span>${when}, il te reste ${t ? `: <u>${esc(low(t.title))}</u>${o > 0 ? ` et ${plural(o, 'autre chose', 'autres choses')}` : ''}` : `<u>${plural(p.left, 'chose')}</u> à faire`}.</span></a>`;
}
const obj = (k, i) => { const x = get(k); return `<button class="ob${x.hot && !seen.has(k) && !arrange ? ' nv' : ''}" data-ob="${k}" data-action="table-pick" style="--i:${i}" aria-label="${arrange ? 'Retirer ' : ''}${esc(x.t)}, ${esc(x.n)} ${esc(x.s)}">${x.art}<span><b>${esc(x.n)}</b><em>${esc(x.short || x.t)}</em></span></button>`; };

let left = -1, won = false;
export function renderTable(p) {
  if (!p.welcome) { won = left > 0 && !p.left; left = p.left; }
  const ord = order(); if (sel && !ord.includes(sel)) sel = '';
  const top = `<section id="tab" class="${arrange ? 'arr' : sel ? 'op1' : ''}" style="${homePaint()}">${phrase(p.welcome ? { left: 0 } : p)}${ord.map(obj).join('')}<div class="dt">${sel && !arrange ? detail(sel) : ''}</div></section>`;
  if (arrange) {
    const more = ALL.filter(k => !ord.includes(k)), c = ls.get('qg-table-couleur', 0);
    return `${top}<div class="sec-h"><h3>À ajouter</h3><span>${ord.length} sur ${MAX}</span></div>
      ${more.length ? `<div class="w-grid">${more.map(k => `<button class="w" data-action="table-add" data-k="${k}" style="${paint(OBJ[k].col)}" aria-label="Ajouter ${esc(OBJ[k].t)}">${get(k).art}<b>${esc(OBJ[k].t)}</b></button>`).join('')}</div>` : '<p class="hint">Tout est déjà sur la table.</p>'}
      <div class="sec-h"><h3>Couleur de la table</h3></div>${tableColors(c)}
      <button class="btn big" data-action="table-arrange" data-v="0">Terminé</button>`;
  }
  if (p.welcome) return top + p.zone + p.welcome;
  const late = new Date().getHours() >= 18, sun = parseD(today()).getUTCDay() === 0;
  const [first, ...others] = p.panels;
  return `${top}${p.zone}${p.line}${first}
    <div class="duo"><a class="dq dk1" href="#bilans${sun ? '/semaine' : ''}">${ART.bilans()}<b>${sun ? 'Ta semaine est prête' : 'Bilan du jour'}</b><em>${late || sun ? '2 minutes' : 'Où tu en es'}</em></a><a class="dq" href="#tour">${ART.cartes()}<b>Le tour du jour</b><em>${deck().length} cartes</em></a></div>
    <div class="grid">${others.join('')}</div>
    <button class="btn ghost big" data-action="table-arrange" data-v="1">Arranger ma table</button>`;
}
export const tableColors = c => `<div class="ch">${TABLES.map((t, i) => `<button data-action="table-color" data-i="${i}" aria-pressed="${i === c}"><i style="background:${t[dark() ? 2 : 1]}"></i>${t[0]}</button>`).join('')}</div>`;
export function mountTable() { place(null, true); if (view.classList.contains('in')) counts($t()); if (won) { won = false; party(); } }

/** Pose la couleur de la table sur l'en-tête (il fait partie de la table). */
function repaint() { const tb = document.querySelector('.topbar'); homePaint().split(';').forEach(x => { const [k, v] = x.split(':'); tb.style.setProperty(k, v); $t().style.setProperty(k, v); }); }
function pick(k) {
  sel = sel === k ? '' : k;
  const t = $t(), d = t.querySelector('.dt'); t.className = sel ? 'op1' : '';
  if (sel) { seen.add(sel); const b = t.querySelector(`[data-ob="${sel}"]`); b.classList.remove('nv'); d.innerHTML = detail(sel); d.classList.remove('go'); void d.offsetWidth; d.classList.add('go'); counts(d); play(b); }
  repaint(); place();
  const m = document.querySelector('main'); if (m.scrollTop > 60) m.scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' });
}
/** Toucher « Aujourd'hui » une 2e fois referme l'objet ouvert. */
export const closeObject = () => { if (sel || arrange) { sel = ''; arrange = false; return true; } return false; };

register({
  'table-pick': el => {
    const k = el.dataset.ob;
    if (arrange) { const o = order(); if (o.length < 3) { toast('Garde au moins deux objets', null); return; } setOrder(o.filter(x => x !== k)); return; }
    haptic(); pick(k); return false;
  },
  'table-add': el => { const o = order(); if (o.length >= MAX) return toast(`${MAX} objets maximum`, null); setOrder([...o, el.dataset.k]); },
  'table-arrange': el => { arrange = el.dataset.v === '1'; sel = ''; if (parseRoute().base !== HOME) location.hash = '#' + HOME; else document.querySelector('main').scrollTop = 0; },
  'table-color': el => { ls.set('qg-table-couleur', +el.dataset.i); },
  'table-map': async el => { await actions['offers-mode']({ dataset: { m: 'carte' } }); location.hash = '#offres'; return false; },
  'table-water': async () => { const id = `water-${today()}`, c = S.get(id); haptic(); await S.save({ ...(c || {}), id, kind: 'water', date: today(), ml: (+(c?.ml) || 0) + 250 }); },
  'tour-go': el => { turn(+el.dataset.i); return false; },
});

/* ---------- le tour du jour : une carte par sujet ---------- */
const deck = () => [...order(), 'todo'].sort((a, b) => (b === 'prochain') - (a === 'prochain')).flatMap(k => k === 'prochain' ? [k, 'todo'] : [k]).filter((k, i, a) => a.indexOf(k) === i);
function kard(k) {
  if (k === 'todo') {
    const es = todayEntries({ withLate: true }), open = es.filter(e => !e.done);
    return `<section class="kc" style="${paint('orange')}"><h2>À faire aujourd’hui</h2>${ART.listes()}<p class="big-n">${open.length}</p><p class="kc-s">${open.length ? 'à finir avant ce soir' : 'Tout est fait, bravo'}</p><ul class="list kc-l">${open.slice(0, 4).map(e => e.html).join('')}</ul><div class="two">${tap('act', 'href="#taches"', 'Toutes mes tâches')}</div></section>`;
  }
  const x = get(k);
  return `<section class="kc" style="${paint(x.col)}"><h2>${esc(x.t)}</h2>${x.art}<p class="big-n${x.n.length > 6 ? ' long' : ''}">${esc(x.n)}</p><p class="kc-s">${esc(x.s)}</p><div class="kc-m">${x.more || ''}</div><div class="two">${tap('gh', `href="${x.href}"`, 'Tout voir')}${x.act ? tap('act', x.act[1], esc(x.act[0])) : ''}</div></section>`;
}
function renderTour() {
  const d = deck(), end = `<section class="kc kc-end"><h2>Et pour finir</h2>${ART.bilans()}<p class="kc-t">Ton bilan du jour</p><p class="kc-s">Ta journée en quatre chiffres, et ce qui passe à demain.</p><div class="two"><button class="gh" data-action="tour-go" data-i="0">Revoir</button><a class="act" href="#bilans">Faire le bilan</a></div></section>`;
  card = Math.min(card, d.length);
  return `<div class="tour"><div class="seg1">${[...d, 'fin'].map((k, i) => `<button data-action="tour-go" data-i="${i}" aria-label="Carte ${i + 1} sur ${d.length + 1}"><i></i></button>`).join('')}</div><div class="dk">${d.map(kard).join('')}${end}</div></div>`;
}
const cards = () => [...document.querySelectorAll('.kc')];
function deal(now) {
  cards().forEach((e, i) => {
    const o = i - card; if (now) e.style.transition = 'none';
    e.style.zIndex = 20 - Math.abs(o); e.classList.toggle('beh', o > 0); e.inert = o !== 0;
    e.style.visibility = o > 2 || o < -1 ? 'hidden' : '';
    e.style.transform = o < 0 ? 'translateX(-115%) rotate(-8deg)' : `translateY(${-o * 13}px) scale(${1 - o * .05})`;
    if (now) { void e.offsetWidth; e.style.transition = ''; }
  });
  document.querySelectorAll('.seg1 button').forEach((b, i) => { b.classList.toggle('f1', i <= card); b.toggleAttribute('aria-current', i === card); });
}
function turn(n) { const m = cards().length; n = Math.max(0, Math.min(m - 1, n)); const was = card; card = n; deal(); if (was !== n) { const e = cards()[n]; play(e); counts(e); } }
route('tour', { title: 'Le tour du jour', tab: 'aujourdhui', render: renderTour, mount: () => deal(true) });

/* ---------- gestes : attraper un objet, réarranger (appui long), lancer une carte ---------- */
let g = null, hold = 0, eat = 0;
document.addEventListener('pointerdown', e => {
  if (!e.isPrimary || e.button || !isTable()) return;
  const b = e.target.closest('.ob, .kc'); if (!b || b.inert) return;
  g = { b, x: e.clientX, y: e.clientY, l: e.clientX, v: 0, dx: 0, on: false, ob: b.dataset.ob };
  clearTimeout(hold);
  if (g.ob && !arrange && !sel) hold = setTimeout(() => {
    if (!g || g.on) return;
    arrange = true; g.on = g.long = true; haptic();
    $t().classList.add('arr'); g.b.classList.add('dg'); g.b.style.zIndex = 9;
    const p = g.b.dataset.p.split(','); g.b.style.transform = `translate(${p[0]}px,${p[1]}px) scale(${p[2] * 1.18})`;
  }, 480);
});
document.addEventListener('pointermove', e => {
  if (!g) return;
  const dx = e.clientX - g.x, dy = e.clientY - g.y;
  if (!g.on) { if (Math.hypot(dx, dy) < 8) return; clearTimeout(hold); if (!(g.ob && arrange) && Math.abs(dy) > Math.abs(dx)) { g = null; return; } g.on = true; }
  g.v = .6 * g.v + .4 * (e.clientX - g.l); g.l = e.clientX; g.dx = dx; g.b.classList.add('dg');
  if (!g.ob) { g.b.style.transform = `translateX(${dx}px) rotate(${dx / 22}deg)`; return; }
  const p = g.p = g.p || g.b.dataset.p.split(',').map(Number), x = p[0] + dx, y = p[1] + dy;
  g.b.style.zIndex = 9; g.b.style.transform = `translate(${x}px,${y}px) scale(${p[2] * 1.12}) rotate(${Math.max(-30, Math.min(30, g.v * 2.5))}deg)`;
  if (!arrange) return;
  const o = order(), P = slots($t().clientWidth, o.length), i = o.indexOf(g.ob), d = q => Math.hypot(q[0] - x, q[1] - y);
  const j = P.reduce((m, q, n) => d(q) < d(P[m]) ? n : m, 0);
  if (i !== j && d(P[j]) < 70) { o.splice(i, 1); o.splice(j, 0, g.ob); setOrder(o); place(g.b); }
});
function drop(e) {
  clearTimeout(hold); const s = g; g = null; if (!s || !s.on) return;
  eat = performance.now() + 80; s.b.classList.remove('dg');
  if (s.ob) {
    place();
    if (s.long) setTimeout(() => window.dispatchEvent(new Event('qg-render')), calm() ? 0 : 380);
    else { play(s.b); if (Math.abs(s.v) > 9 && !calm() && !arrange) s.b.querySelector('.o').animate([{ transform: 'rotate(0)' }, { transform: `rotate(${s.v > 0 ? 360 : -360}deg)` }], { duration: 700, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
  } else if (e.type === 'pointerup' && (Math.abs(s.dx) > 80 || Math.abs(s.v) > 7)) turn(card + (s.dx < 0 ? 1 : -1)); else deal();
}
document.addEventListener('pointerup', drop);
document.addEventListener('pointercancel', drop);
document.addEventListener('click', e => { if (performance.now() < eat) { e.stopPropagation(); e.preventDefault(); } }, true);
document.addEventListener('touchmove', e => { if (g?.long && e.cancelable) e.preventDefault(); }, { passive: false });
document.addEventListener('contextmenu', e => { if (e.target.closest('.ob')) e.preventDefault(); });
document.addEventListener('keydown', e => { if (parseRoute().base === 'tour' && document.getElementById('modal').hidden && /^Arrow(Left|Right)$/.test(e.key)) turn(card + (e.key === 'ArrowRight' ? 1 : -1)); });
let rw = innerWidth; addEventListener('resize', () => { if (innerWidth !== rw) { rw = innerWidth; place(null, true); } });
