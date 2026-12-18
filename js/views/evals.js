// Études, côté évaluations : l'aperçu (prochaine échéance), la liste des évaluations (DE, examens, rendus
// Moodle, examens du calendrier de l'école) et la fiche d'une évaluation (chapitres, créneaux, ressources).
import { route } from '../router.js';
import * as S from '../store.js';
import { esc, icon, today, fmtShort, num, plural, toast, uid, COURSE_COLOR, EVAL_COLOR } from '../util.js';
import { addDays, diffDays } from '../schedule.js';
import { register } from '../actions.js';
import { openForm, confirmSheet } from '../ui.js';
import { tabs, section, note, gauge } from './kit.js';
import * as D from '../study-data.js';
import { fileLink, moodle } from '../moodle.js';

export const STUDY_TABS = [['etudes', 'Aperçu'], ['etudes/evaluations', 'Évaluations'], ['etudes/notes', 'Notes'], ['etudes/cours', 'Cours'], ['etudes/fiches', 'Fiches']];
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const colorOf = x => (x.courseId && S.get(x.courseId)?.color) || (x.type === 'rendu' || x.type === 'quiz' ? COURSE_COLOR : EVAL_COLOR);
export const jTxt = n => n === 0 ? "aujourd'hui" : n === 1 ? 'demain' : n < 0 ? `il y a ${-n} j` : `J-${n}`;

/** Bloc date coloré (couleur du cours). */
export const dateBlock = (d, c) => `<span class="e-date" style="--c:${esc(c)}"><b>${+d.slice(8)}</b><small>${MONTHS[+d.slice(5, 7) - 1]}</small></span>`;
/** Petit anneau de progression (p de 0 à 1) avec un texte au centre. */
export function ring(p, label, c = 'var(--accent)', s = 40) {
  const r = (s - 6) / 2, C = 2 * Math.PI * r;
  return `<span class="e-ring" style="width:${s}px;height:${s}px"><svg width="${s}" height="${s}" aria-hidden="true"><circle cx="${s / 2}" cy="${s / 2}" r="${r}" class="tr"/><circle cx="${s / 2}" cy="${s / 2}" r="${r}" class="pr" style="stroke:${esc(c)}" stroke-dasharray="${(C * Math.max(0, Math.min(1, p))).toFixed(1)} ${C.toFixed(1)}"/></svg><b>${esc(label)}</b></span>`;
}
const src = x => `<span class="e-src${x.src === 'myefrei' || x.src === 'ecole' ? ' off' : ''}">${esc(D.SRC_LABEL[x.src] || 'Ajout manuel')}</span>`;
const href = x => x.id ? `#eval/${esc(x.id)}` : null;

/** Ligne d'évaluation : date, intitulé, type, cours, source ; à droite la préparation ou « Planifier ». */
export function evRow(x, { past = false } = {}) {
  const td = today(), n = diffDays(td, x.date), c = x.courseId ? S.get(x.courseId) : null;
  const sl = D.slotsFor(x), rendu = x.type === 'rendu' || x.type === 'quiz', p = rendu && !sl.length ? null : D.prepOf(x);
  const right = past ? '' : p != null ? ring(p, sl.length ? `${sl.filter(t => t.done).length}/${sl.length}` : `${Math.round(p * 100)}%`, colorOf(x))
    : x.type === 'rendu' || x.type === 'quiz' ? `<span class="pill${n <= 3 ? ' warn' : ''}">${jTxt(n)}</span>` : '<span class="pill">à planifier</span>';
  const meta = `${esc(D.TYPE_LABEL[x.type] || 'Évaluation')}${x.time ? ' · ' + esc(x.time) : ''}${c ? ' · ' + esc(c.title) : ''} ${src(x)}`;
  const inner = `${dateBlock(x.date, colorOf(x))}<span class="row-main"><span class="row-title">${esc(x.title)}</span><span class="row-meta">${meta}</span></span>${right}`;
  return `<li>${href(x) ? `<a class="row k-row${past ? ' done' : ''}" href="${href(x)}">${inner}</a>` : `<button class="row k-row" data-action="eval-open" data-key="${esc(x.key)}">${inner}</button>`}</li>`;
}

/* ---------- Aperçu ---------- */
export function renderOverview() {
  const td = today(), up = D.upcoming(), nx = up[0];
  let html = tabs(STUDY_TABS, 'etudes');
  if (!S.all('course').length && !up.length) return html + `<section class="k-hero"><span class="k-eyebrow">Études</span><p class="k-lead">Commence par connecter Moodle ou ajouter tes cours.</p><div class="acts"><a class="btn" href="#ecole">${icon('link', 16)}Comptes école</a><button class="btn ghost" data-action="new" data-kind="course">Ajouter un cours</button></div></section>`;
  if (nx) {
    const n = diffDays(td, nx.date), sl = D.slotsFor(nx), p = D.prepOf(nx), c = nx.courseId ? S.get(nx.courseId) : null;
    const next = sl.find(t => !t.done);
    html += `<section class="k-hero e-hero"><div class="e-hero-top"><span class="k-eyebrow">Prochaine échéance</span><span class="pill${n <= 3 ? ' warn' : ''}">${jTxt(n)}</span></div>
      <div class="e-hero-main"><div><p class="k-lead">${esc(nx.title)}</p><p class="k-cap">${[c?.title, fmtShort(nx.date) + (nx.time ? ' ' + nx.time : ''), (D.TYPE_LABEL[nx.type] || '').toLowerCase() + (nx.src === 'moodle' ? ' Moodle' : '')].filter(Boolean).map(esc).join(' · ')}</p></div>
      ${p != null ? ring(p, sl.length ? `${sl.filter(t => t.done).length}/${sl.length}` : `${Math.round(p * 100)}%`, colorOf(nx), 60) : ''}</div>
      ${p != null ? `${gauge(p)}<p class="k-cap">${sl.length ? `${plural(sl.filter(t => t.done).length, 'créneau fait', 'créneaux faits')} sur ${sl.length}` : ''}${next ? ` · prochain : ${next.due === td ? "aujourd'hui" : esc(fmtShort(next.due))}${next.time ? ' ' + esc(next.time) : ''}` : ''}</p>` : ''}
      <div class="acts"><button class="btn" data-action="focus-go" data-key="${esc(nx.key)}"${next ? ` data-task="${esc(next.id)}"` : ''}>${icon('play', 16)}Travailler maintenant</button>${nx.id ? `<a class="btn ghost" href="#eval/${esc(nx.id)}">Détails</a>` : `<button class="btn ghost" data-action="eval-open" data-key="${esc(nx.key)}">Détails</button>`}</div></section>`;
  }
  // Aujourd'hui et demain : créneaux de révision + cours.
  const items = [];
  [td, addDays(td, 1)].forEach((d, k) => {
    const when = k ? 'demain' : "aujourd'hui";
    S.all('task').filter(t => t.examKey && t.due === d).forEach(t => items.push({ s: d + (t.time || '99'), html: `<li class="row k-row${t.done ? ' done' : ''}"><span class="k-ic" style="color:${esc(S.get(t.courseId)?.color || 'var(--accent)')}">${icon('clock', 18)}</span><span class="row-main"><span class="row-title">${esc(t.title.replace(/^Réviser : /, 'Révision · '))}</span><span class="row-meta">${when}${t.time ? ' ' + esc(t.time) : ''}</span></span>${t.done ? `<span class="pill ok">fait</span>` : `<button class="btn sm" data-action="focus-go" data-task="${esc(t.id)}" data-key="${esc(t.examKey)}">${icon('play', 14)}Focus</button>`}</li>` }));
  });
  const tt = D.ttEntries(td).concat(D.ttEntries(addDays(td, 1)).map(x => ({ ...x, tomorrow: true })));
  tt.forEach(x => items.push({ s: (x.tomorrow ? addDays(td, 1) : td) + (x.start || '99'), html: `<li><a class="row k-row" href="${esc(x.href)}"><span class="k-ic" style="color:${esc(x.color)}">${icon('cap', 18)}</span><span class="row-main"><span class="row-title">${esc(x.title)}</span><span class="row-meta">${x.tomorrow ? 'demain' : "aujourd'hui"} ${esc(x.start || '')}${x.end ? '–' + esc(x.end) : ''}${x.place ? ' · ' + esc(x.place) : ''}</span></span></a></li>` }));
  items.sort((a, b) => a.s.localeCompare(b.s));
  if (items.length) html += section("Aujourd'hui et demain", `<ul class="list k-list">${items.slice(0, 8).map(i => i.html).join('')}</ul>`);
  if (up.length > (nx ? 1 : 0)) html += section('À venir', `<ul class="list k-list">${up.slice(nx ? 1 : 0, 6).map(x => evRow(x)).join('')}</ul>`, { right: '<a class="link" href="#etudes/evaluations">Tout voir</a>' });
  const sem = D.semesterOf(td).key, o = D.overallAvg(sem);
  if (o != null) {
    const h = D.avgHistory(sem), last = h.length > 1 ? o - h[h.length - 2].v : null;
    const fresh = S.all('grade').filter(g => g.source && (Date.now() - (g.createdAt || 0)) < 3 * 864e5).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0];
    html += section('Moyenne', `<a class="e-avg" href="#etudes/notes"><div><b class="k-num ${D.avgClass(o)}">${num(o, 2)}</b><span class="k-unit">/20</span>${last != null && Math.abs(last) >= 0.01 ? `<p class="k-cap"><b class="${last > 0 ? 'up' : 'down'}">${last > 0 ? '+' : ''}${num(last, 2)}</b> depuis la dernière note</p>` : ''}</div>${spark(h.map(p => p.v))}</a>
      ${fresh ? note('bell', `<b>Nouvelle note</b> · ${esc(S.get(fresh.courseId)?.title || '')} : ${esc(fresh.title)}, ${num(fresh.value, 2)}/${fresh.outOf || 20}`, 'good') : ''}`);
  }
  html += `<div class="toolbar"><a class="btn ghost sm" href="#etudes/focus">${icon('clock', 16)}Focus libre</a><a class="btn ghost sm" href="#ecole">${icon('link', 16)}Comptes école${moodle() ? '' : ' · connecter Moodle'}</a></div>`;
  return html;
}
/** Courbe simple (sparkline) d'une série de valeurs /20, avec la ligne des 10. */
export function spark(vals, w = 120, h = 44) {
  if (vals.length < 2) return '';
  const lo = Math.min(8, ...vals), hi = Math.max(16, ...vals), y = v => (h - 4 - (v - lo) / (hi - lo) * (h - 8)).toFixed(1);
  const pts = vals.map((v, i) => `${(2 + i / (vals.length - 1) * (w - 6)).toFixed(1)},${y(v)}`);
  return `<svg class="e-spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><line x1="0" x2="${w}" y1="${y(10)}" y2="${y(10)}" class="ten"/><polyline points="${pts.join(' ')}"/><circle cx="${pts[pts.length - 1].split(',')[0]}" cy="${pts[pts.length - 1].split(',')[1]}" r="3.5"/></svg>`;
}

/* ---------- Évaluations ---------- */
let filter = 'all';
const FILTERS = [['all', 'Tout'], ['examen', 'Examens'], ['de', 'DE'], ['rendu', 'Rendus']];
const keep = x => filter === 'all' || x.type === filter || (filter === 'rendu' && x.type === 'quiz') || (filter === 'examen' && x.type === 'oral');
export function renderEvals() {
  const td = today(), all = D.evaluations({ from: addDays(td, -30) });
  const up = all.filter(x => x.date >= td), past = all.filter(x => x.date < td).reverse();
  let html = tabs(STUDY_TABS, 'etudes/evaluations');
  if (!moodle()) html += `<a class="row k-row" href="#ecole"><span class="k-ic">${icon('link', 18)}</span><span class="row-main"><span class="row-title">Connecter Moodle</span><span class="row-meta">Rendus, quiz et notes récupérés tout seuls</span></span>${icon('chev-r', 16)}</a>`;
  html += `<div class="k-chips" role="group" aria-label="Filtrer">${FILTERS.map(([k, l]) => `<button data-action="ev-filter" data-f="${k}" aria-pressed="${filter === k}">${l}${k === 'all' ? ` · ${up.length}` : ''}</button>`).join('')}</div>`;
  const list = up.filter(keep);
  if (!all.length) return html + `<section class="k-hero"><p class="k-lead">Aucune évaluation pour l’instant.</p><p class="k-sub">Connecte Moodle pour récupérer les rendus, ou ajoute un DE annoncé en cours. Les examens du calendrier de l’école apparaissent tout seuls.</p><div class="acts"><button class="btn" data-action="new" data-kind="exam">Ajouter un DE</button><a class="btn ghost" href="#ecole">Comptes école</a></div></section>`;
  const week = list.filter(x => diffDays(td, x.date) <= 7), later = list.filter(x => diffDays(td, x.date) > 7);
  if (week.length) html += section('Cette semaine', `<ul class="list k-list">${week.map(x => evRow(x)).join('')}</ul>`, { n: week.length });
  const byMonth = {};
  later.forEach(x => { const k = x.date.slice(0, 7); (byMonth[k] ||= []).push(x); });
  Object.entries(byMonth).forEach(([k, xs]) => { html += section(`${MONTHS[+k.slice(5) - 1].replace('.', '')} ${k.slice(0, 4)}`.replace(/^./, c => c.toUpperCase()), `<ul class="list k-list">${xs.map(x => evRow(x)).join('')}</ul>`, { n: xs.length }); });
  if (!list.length) html += `<p class="empty">Rien à venir dans cette catégorie.</p>`;
  const todo = up.filter(x => (x.type === 'examen' || x.type === 'de' || x.type === 'oral') && !D.plannedFor(x) && diffDays(td, x.date) >= 2);
  html += `<div class="toolbar">${todo.length ? `<button class="btn" data-action="plan-all">${icon('calendar', 16)}Planifier ${plural(todo.length, 'évaluation')}</button>` : ''}<button class="btn ghost" data-action="new" data-kind="exam">Ajouter un DE</button></div>`;
  if (past.filter(keep).length) html += section('Passées', `<ul class="list k-list">${past.filter(keep).slice(0, 12).map(x => evRow(x, { past: true })).join('')}</ul>`);
  return html;
}

/* ---------- fiche d'une évaluation ---------- */
const ST = { ok: ['compris', 'ok', 'check'], rev: ['à revoir', 'warn', 'alert'], no: ['pas vu', '', 'circle'] };
export function renderEval(id) {
  const x = D.findEval(id);
  if (!x) return `<a class="back" href="#etudes/evaluations">${icon('chev-l', 16)}Évaluations</a><p class="empty">Cette évaluation n’existe plus.</p>`;
  const td = today(), n = diffDays(td, x.date), c = x.courseId ? S.get(x.courseId) : null, col = colorOf(x);
  const ch = D.chaptersOf(x), sl = D.slotsFor(x), p = D.prepOf(x);
  const need = c && (x.type === 'examen') ? D.neededGrade(c) : null;
  let html = `<a class="back" href="#etudes/evaluations">${icon('chev-l', 16)}Évaluations</a>`;
  html += `<section class="k-hero e-hero" style="--c:${esc(col)}"><div class="e-hero-top"><span class="k-eyebrow">${esc(c?.title || D.TYPE_LABEL[x.type] || '')}</span><span class="pill${n >= 0 && n <= 3 ? ' warn' : ''}">${jTxt(n)}</span></div>
    <div class="e-hero-main"><div><p class="k-lead">${esc(x.title)}</p><p class="k-cap">${esc(fmtShort(x.date))}${x.time ? ' · ' + esc(x.time) : ''}${x.place ? ' · ' + esc(x.place) : ''} · ${esc(D.TYPE_LABEL[x.type] || '')} ${src(x)}</p></div>${p != null ? ring(p, `${Math.round(p * 100)} %`, col, 64) : ''}</div>
    ${need != null ? note('target', need <= 0 ? 'Ton contrôle continu suffit déjà pour valider ce cours.' : need > 20 ? 'Même 20 ne suffirait pas pour avoir 10 de moyenne dans ce cours : vise le maximum et regarde les rattrapages.' : `Il te faut <b>${num(need, 1)}</b> à cet examen pour avoir 10 dans le cours.`, need > 14 ? 'warn' : '') : ''}
    ${x.url ? `<div class="acts"><a class="btn ghost sm" href="${esc(x.url)}" target="_blank" rel="noopener">${icon('link', 14)}Ouvrir sur Moodle</a></div>` : ''}</section>`;
  // Chapitres
  const chBody = ch.length ? `<ul class="list k-list">${ch.map(k => `<li><button class="row k-row" data-action="chap-cycle" data-id="${esc(x.id)}" data-ch="${esc(k.id)}"><span class="e-st ${ST[k.st][1]}">${icon(ST[k.st][2], 18)}</span><span class="row-main"><span class="row-title">${esc(k.name)}</span></span><span class="pill ${ST[k.st][1]}">${ST[k.st][0]}</span></button></li>`).join('')}</ul><p class="hint">Touche un chapitre pour changer son état.</p>`
    : `<p class="empty">${c?.mdlId ? 'Pas de chapitres trouvés sur Moodle pour ce cours.' : 'Ajoute les chapitres à réviser, ou connecte Moodle pour les récupérer.'}</p>`;
  html += section('Chapitres', chBody + `<div class="acts"><button class="btn ghost sm" data-action="chap-add" data-id="${esc(x.id)}">${icon('plus', 14)}Ajouter un chapitre</button>${ch.length ? `<button class="link" data-action="chap-scope" data-id="${esc(x.id)}">Choisir ceux de l’examen</button>` : ''}</div>`, { right: ch.length ? `<span class="n">${ch.filter(k => k.st === 'ok').length}/${ch.length} compris</span>` : '' });
  // Créneaux
  const slotRow = t => {
    const end = t.time ? D.hhmm(D.toM(t.time) + (t.long ? 150 : 60)) : '';
    const names = (t.chapters || []).map(k => ch.find(z => z.id === k)?.name).filter(Boolean);
    return `<li class="row k-row${t.done ? ' done' : ''}"><button class="e-slot" data-action="edit" data-id="${esc(t.id)}">${dateBlock(t.due, t.long ? 'var(--accent)' : 'var(--line)')}<span class="row-main"><span class="row-title">${t.time ? `${esc(t.time)} – ${esc(end)}` : 'Dans la journée'}</span><span class="row-meta">${t.long ? '<b>Séance longue</b> · ' : t.last ? 'Dernière relecture · ' : ''}${esc(names.length ? names.join(', ') : t.title.replace(/^Réviser : [^·]*·?\s*/, '') || 'Révision')}</span></span></button>
      ${t.done ? `<button class="check on" data-action="toggle" data-id="${esc(t.id)}" aria-label="Pas encore fait">${icon('check', 14)}</button>` : `<button class="btn sm" data-action="focus-go" data-task="${esc(t.id)}" data-key="${esc(x.key)}" aria-label="Lancer le focus">${icon('play', 14)}</button>`}</li>`;
  };
  const addPreset = JSON.stringify({ title: `Réviser : ${x.title}`, due: n > 1 ? addDays(td, 1) : td, category: 'Études', courseId: x.courseId || null, examKey: x.key });
  html += section('Créneaux de révision', (sl.length ? `<ul class="list k-list">${sl.map(slotRow).join('')}</ul>` : `<p class="empty">${n >= 1 ? 'Aucun créneau. « Planifier » les place dans tes trous libres : séances d’une heure, une séance longue le week-end d’avant, une dernière relecture la veille.' : 'C’est aujourd’hui ou c’est passé.'}</p>`)
    + `<div class="acts">${!sl.length && n >= 1 ? `<button class="btn" data-action="plan-revisions" data-key="${esc(x.key)}">${icon('calendar', 16)}Planifier les créneaux</button>` : ''}<button class="btn ghost sm" data-action="new" data-kind="task" data-preset="${esc(addPreset)}">${icon('plus', 14)}Ajouter un créneau</button></div>`,
    { right: sl.length ? `<span class="n">${sl.filter(t => t.done).length}/${sl.length} faits</span>` : '' });
  // Ressources Moodle
  const files = (c?.mdlFiles || []).slice(0, 6);
  if (files.length) html += section('Ressources Moodle', `<ul class="list k-list">${files.map(f => `<li><button class="row k-row" data-action="mdl-file" data-url="${esc(f.url)}"><span class="k-ic">${icon('file', 18)}</span><span class="row-main"><span class="row-title">${esc(f.name)}</span><span class="row-meta">${esc(f.sec || '')}${f.t ? ' · ' + esc(fmtShort(new Date(f.t * 1000).toISOString().slice(0, 10))) : ''}</span></span>${icon('chev-r', 16)}</button></li>`).join('')}</ul>`);
  html += `<div class="toolbar"><button class="btn ghost sm" data-action="edit" data-id="${esc(x.id)}">Modifier</button></div>`;
  return html;
}

/* ---------- actions ---------- */
/** Évaluation enregistrée pour une clé (crée l'évaluation si elle vient du calendrier de l'école). */
export async function ensureEval(key) {
  const x = D.findEval(key);
  if (!x) return null;
  if (x.id) return S.get(x.id);
  return S.save({ kind: 'exam', title: x.title, date: x.date, time: x.time || null, place: x.place || null, courseId: x.courseId || null, big: true, type: 'examen', source: 'ecole', ev: x.ev });
}
const CYCLE = { no: 'rev', rev: 'ok', ok: 'no' };
register({
  'ev-filter': el => { filter = el.dataset.f; },
  'eval-open': async el => { const e = await ensureEval(el.dataset.key); if (e) location.hash = '#eval/' + e.id; },
  'chap-cycle': async el => { const e = S.get(el.dataset.id); if (!e) return; const cur = (e.chap || {})[el.dataset.ch] || 'no'; await S.save({ ...e, chap: { ...(e.chap || {}), [el.dataset.ch]: CYCLE[cur] } }); },
  'chap-add': el => {
    const e = S.get(el.dataset.id); if (!e) return;
    openForm({ title: 'Ajouter des chapitres', fields: [{ k: 'names', label: 'Un chapitre par ligne', type: 'lines', full: true }], submitLabel: 'Ajouter',
      onSubmit: async v => { const add = (v.names || []).map(name => ({ id: 'c' + uid().slice(0, 8), name })); if (add.length) await S.save({ ...S.get(e.id), chapList: [...(e.chapList || []), ...add] }); } });
  },
  'chap-scope': el => {
    const e = S.get(el.dataset.id); if (!e) return;
    const all = D.chaptersOf({ ...e, hide: [] });
    openForm({ title: 'Chapitres de l’examen', intro: '<p class="hint">Décoche ceux qui ne tombent pas.</p>', values: Object.fromEntries(all.map(k => ['k' + k.id, !(e.hide || []).includes(k.id)])),
      fields: all.map(k => ({ k: 'k' + k.id, label: k.name, type: 'checkbox', full: true })),
      onSubmit: async v => { await S.save({ ...S.get(e.id), hide: all.filter(k => !v['k' + k.id]).map(k => k.id) }); } });
  },
  'plan-revisions': async el => {
    let x = D.findEval(el.dataset.key || el.dataset.id); if (!x) return;
    if (!x.id) { const e = await ensureEval(x.key); x = D.findEval(e.id); }
    const plan = D.planRevisions(x);
    if (!plan.length) { toast('L’évaluation est trop proche pour planifier des séances.'); return; }
    const ok = await confirmSheet('Planifier les révisions', `${plural(plan.length, 'créneau', 'créneaux')} dans tes trous libres : ${plan.map(p => `${fmtShort(p.due)} à ${p.time}${p.long ? ' (séance longue)' : ''}`).join(', ')}. Tu es prévenu à l'heure de chaque créneau.`, 'Créer les créneaux', false);
    if (!ok) return;
    await S.saveMany(plan); toast(`${plural(plan.length, 'créneau ajouté', 'créneaux ajoutés')}`);
  },
  'plan-all': async () => {
    const td = today(), all = [];
    for (const x0 of D.upcoming().filter(x => (x.type === 'examen' || x.type === 'de' || x.type === 'oral') && !D.plannedFor(x) && diffDays(td, x.date) >= 2)) {
      let x = x0; if (!x.id) { const e = await ensureEval(x.key); x = D.findEval(e.id); }
      all.push(...D.planRevisions(x, all));
    }
    if (!all.length) { toast('Tout est déjà planifié.'); return; }
    const n = new Set(all.map(p => p.examKey)).size;
    const ok = await confirmSheet('Planifier toutes les révisions', `${plural(all.length, 'créneau', 'créneaux')} pour ${plural(n, 'évaluation')}, dans tes trous libres (au plus 2 par jour).`, 'Créer les créneaux', false);
    if (!ok) return;
    await S.saveMany(all); toast(`${plural(all.length, 'créneau ajouté', 'créneaux ajoutés')}`);
  },
  'mdl-file': el => { window.open(fileLink(el.dataset.url), '_blank', 'noopener'); },
});

route('eval', { title: id => D.findEval(id)?.title || 'Évaluation', tab: 'plus', render: renderEval,
  add: id => ({ kind: 'task', label: 'Ajouter un créneau', preset: (() => { const x = D.findEval(id); return x ? { title: `Réviser : ${x.title}`, category: 'Études', courseId: x.courseId || null, examKey: x.key, due: today() } : {}; })() }) });
