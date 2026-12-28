// Wird : programme de révision du Coran (mourâja'a).
// - Rotation des parties déjà solides : une partie par jour, en alternance (A, B, puis C, D quand elles grossissent).
// - Une nouvelle portion par jour (≈ 1 page), découpée par sourate, en remontant de la fin d'Al-Jinn
//   jusqu'à Adh-Dhâriyât. Une portion « acquise » rejoint la rotation.
// - Le vendredi : pas de nouvelle portion, on consolide les portions de la semaine.
import { arNum, verses } from '../../domain/coran.js';
import { fmtShort, plural } from '../../domain/format.js';
import { addDays, diffDays } from '../../domain/schedule.js';
import { DAYS7, DEFAULT, MAX_PAGES, UNITS, fmtPages, fragStep, fragileToday, groupLabel, groups, plan, runs, setLog, surahName, surahsOf } from '../../domain/wird.js';
import { surahText } from '../../data/coran-text.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, haptic, icon, toast } from '../../ui/dom.js';
import { module, route } from '../../ui/router.js';
import { openForm, openSheet, subnav } from '../../ui/sheet.js';
import { TODO_TABS } from '../tasks/model.js';
import { markHabit, saveWird, wird, wirdHabit, wirdStarted, wirdStreak } from './model.js';

/* ---------- lire une portion ---------- */
const readBtn = (u, label = 'Lire') => `<button class="btn sm ghost" data-action="wird-read" data-s="${u.s}" data-a="${u.half === 2 ? Math.min(u.mid + 1, u.b) : u.a}" data-b="${u.half === 1 ? u.mid : u.b}">${icon('book', 14)}${esc(label)}</button>`;
/** Texte arabe des versets a à b, avec un repère à chaque changement de page du mushaf. */
async function readSheet(s, a, b) {
  let list;
  try { list = await surahText(s); } catch { return toast('Texte indisponible hors connexion pour l’instant. Ouvre-le une fois avec du réseau.'); }
  const part = list.slice(a - 1, b), whole = a === 1 && b === list.length;
  let page = 0;
  const body = part.map(([p, t], i) => { const sep = p !== page ? `${i ? '</p>' : ''}<span class="cq-p">Page ${p}</span><p class="cq" lang="ar" dir="rtl">` : ''; page = p; return `${sep}${esc(t)} <span class="cq-n">﴿${arNum(a + i)}﴾</span> `; }).join('') + '</p>';
  openSheet(`<h2>${esc(surahName(s))}</h2><p class="muted">${whole ? 'Sourate entière' : esc(verses(a, b).replace(/^./, c => c.toUpperCase()))}</p>
    <div class="cq-box">${a === 1 ? '<p class="cq cq-b" lang="ar" dir="rtl">بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ</p>' : ''}${body}</div>
    <div class="acts">${whole ? '' : `<button class="btn ghost" data-action="wird-read" data-s="${s}" data-a="1" data-b="${list.length}">Toute la sourate</button>`}<button class="btn" data-action="close-sheet">Fermer</button></div>
    <p class="hint">Texte du Mushaf de Médine (lecture Hafs), Encyclopédie du Noble Coran.</p>`, { wide: true });
}

/* ---------- écran #wird ---------- */
/** Régularité sur 6 semaines : révision entière, partielle ou manquée, du lundi au dimanche. */
function regularity(w) {
  const td = today(), hab = (wirdHabit() || {}).log || {}, log = w.log || {};
  const start = addDays(td, -((new Date(td + 'T12:00').getDay() + 6) % 7) - 35);
  let full = 0, part = 0, miss = 0;
  const first = [...Object.keys(log).filter(d => log[d] && (log[d].rev || log[d].part)), ...Object.keys(hab)].sort()[0] || td;
  const cells = Array.from({ length: 42 }, (_, i) => {
    const d = addDays(start, i), l = log[d] || {};
    if (d > td) return '<span class="wr-c fut"></span>';
    if (d < first) return '<span class="wr-c pre"></span>';
    const st = l.rev || hab[d] ? 'full' : l.part ? 'part' : d === td ? 'now' : 'miss';
    if (st === 'full') full++; else if (st === 'part') part++; else if (st === 'miss') miss++;
    return `<span class="wr-c ${st}" title="${d}"></span>`;
  }).join('');
  if (!full && !part) return '';
  return `<section class="panel"><div class="panel-h"><h3>Régularité</h3><span class="n">6 semaines</span></div>
    <div class="wr-g">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(x => `<span class="wr-h">${x}</span>`).join('')}${cells}</div>
    <div class="wr-lg"><span><i class="wr-c full"></i>${full} entières</span><span><i class="wr-c part"></i>${part} partielles</span><span><i class="wr-c miss"></i>${miss} manquées</span></div></section>`;
}

function renderWird() {
  if (!wirdStarted()) return subnav(TODO_TABS, 'wird') + `
    <div class="welcome"><h3>Programme de révision du wird</h3>
    <p>Chaque jour : une partie de ta révision (en alternance) et une nouvelle portion d'environ une page, en remontant depuis la fin d'Al-Jinn jusqu'à Adh-Dhâriyât. Chaque portion acquise rejoint ta révision. Le vendredi, pas de nouvelle portion : tu consolides la semaine.</p>
    <p>Aujourd'hui, quelle partie dois-tu réviser ?</p>
    <div class="acts"><button class="btn" data-action="wird-start" data-g="0">A : An-Nâs → An-Naba'</button><button class="btn ghost" data-action="wird-start" data-g="1">B : Al-Moursalât → Al-Jinn</button></div></div>`;
  const td = today(), w = wird(), p = plan(td, w);
  const left = UNITS.length - w.unit;
  const perWeek = (+w.consolidationDay >= 0 ? 6 : 7) * (+w.pace || 1);
  const end = left ? addDays(td, Math.ceil((left - (+w.pace === 0.5 && w.half ? 0.5 : 0)) / perWeek * 7)) : td;
  const pct = Math.round(w.unit / UNITS.length * 100);
  const newBlock = p.consolidation
    ? `<section class="panel"><div class="panel-h"><h3>Vendredi : consolidation</h3></div><p class="empty">Pas de nouvelle portion aujourd'hui. Récite de mémoire les portions acquises cette semaine, et reprends celles qui accrochent.</p>
      ${p.week.length ? `<ul class="list">${p.week.map(u => `<li class="row"><span class="row-main"><span class="row-title">${esc(u.label)}</span><span class="row-meta">${esc(u.vs)} · ${esc(u.where)}</span></span>${readBtn(u)}</li>`).join('')}</ul>` : ''}
      <div><button class="btn${((w.log || {})[td] || {}).conso ? ' ghost' : ''}" data-action="wird-conso">${((w.log || {})[td] || {}).conso ? 'Consolidation faite' : 'Consolidation faite'}</button>${left ? ` <button class="btn ghost" data-action="wird-force-new">Avancer quand même : nouvelle portion</button>` : ''}</div></section>`
    : left ? `<section class="panel"><div class="panel-h"><h3>Nouvelle portion</h3><span class="n">${w.unit + 1}/${UNITS.length}</span></div>
      ${p.newDone ? `<p class="empty">${p.halfMode && p.half ? `1re moitié acquise aujourd'hui, bravo. Demain : la 2e moitié de <b>${esc(UNITS[w.unit]?.label || '')}</b>, puis la portion entière.` : `Acquise aujourd'hui, bravo. Elle fait maintenant partie de ta révision. La suivante : <b>${esc(UNITS[w.unit]?.label || '')}</b>.`}</p>${p.newExtra ? `<p class="hint">Aujourd'hui : ${plural(p.newExtra + 1, 'portion')} acquise${p.newExtra ? 's' : ''} en tout.</p>` : ''}
      <div class="acts">${UNITS[w.unit] ? `<button class="btn ghost" data-action="wird-new-more">${icon('plus', 14)} Avancer : faire aussi la suivante</button>` : ''}<button class="link" data-action="wird-undo">Annuler</button></div>`
        : `<p class="big-portion">${p.news.map(u => `${esc(u.label)}<br><span class="muted">${p.halfMode ? '' : esc(u.vs) + ' · '}${esc(u.where)}</span>`).join('<br>')}</p>
      <div class="acts">${p.news.map(u => readBtn(u, p.news.length > 1 ? `Lire ${u.label.split(' — ')[0]}` : 'Lire la portion')).join('')}</div>
      <ol class="steps">${p.halfMode && p.half ? '<li>Révise d’abord la 1re moitié d’hier, de mémoire.</li>' : ''}<li>Lis la portion <b>5 fois</b> en regardant, à voix basse, en soignant le tajwîd.</li><li>Récite-la <b>3 fois sans regarder</b>. Corrige chaque erreur sur le mushaf.</li>${p.halfMode && p.half ? '<li>Récite ensuite <b>toute la portion</b> d’une traite, 2 fois.</li>' : ''}${p.prev && !(p.halfMode && p.half) ? `<li>Relie-la à la portion précédente : récite <b>${esc(p.prev.label)}</b> puis la nouvelle, d'une traite.</li>` : ''}<li>Récite-la dans une prière de la journée (sunna, witr…).</li></ol>
      ${p.newMore ? `<p class="hint">Portion en plus pour avancer. Ne la valide que si elle est vraiment solide.</p>` : ''}
      <div class="acts"><button class="btn ok" data-action="wird-new" data-r="ok">Acquise</button>${p.newMore ? '<button class="btn ghost" data-action="wird-new" data-r="stop">Pas aujourd’hui finalement</button>' : '<button class="btn ghost" data-action="wird-new" data-r="again">À reprendre demain</button>'}</div>${p.forceNew ? '<div><button class="link" data-action="wird-force-new">Revenir à la consolidation</button></div>' : ''}`}</section>`
    : `<section class="panel"><p class="empty">Tu as tout réactivé jusqu'à Adh-Dhâriyât. Continue la rotation chaque jour pour garder tout solide.</p></section>`;
  return subnav(TODO_TABS, 'wird') + `
    <div class="stat-row"><div class="stat"><b class="mono">${wirdStreak(w).n}</b><span>jour${wirdStreak(w).n > 1 ? 's' : ''} d'affilée</span></div><div class="stat"><b class="mono">${w.unit}/${UNITS.length}</b><span>portions réactivées</span></div></div>
    <div class="avg-hero"><span class="eyebrow">Progression jusqu'à Adh-Dhâriyât</span><b class="mono">${pct} %</b><span class="muted">${plural(w.unit, 'portion')} réactivée${w.unit > 1 ? 's' : ''} sur ${UNITS.length} · ${left ? `fin estimée vers le ${esc(fmtShort(end))} à ce rythme` : 'terminé'}</span></div>
    <span class="meter big"><i class="good" style="width:${pct}%"></i></span>
    <section class="panel"><div class="panel-h"><h3>Révision du jour</h3><button class="link" data-action="wird-swap">Changer de partie</button></div>
      <p class="big-portion">${esc(groupLabel(p.rev))}</p>
      ${p.rev.units.length ? `<p class="hint">Inclut les portions réactivées : ${esc(p.rev.units.slice(-3).map(u => u.label).join(', '))}${p.rev.units.length > 3 ? '…' : ''}</p>` : ''}
      ${p.extras.length ? `<p class="hint">Aussi révisé${p.extras.length > 1 ? 'es' : 'e'} pour avancer : ${p.extras.map(x => `partie ${esc(x.key)}`).join(', ')}</p>` : ''}
      ${p.rev.rest ? `<p class="hint">Déjà fait : ${esc(runs(p.rev.doneList))}.</p>` : ''}
      <div class="acts"><button class="btn${p.revDone ? ' ghost' : ''}" data-action="wird-rev">${p.revDone ? 'Révision faite' : p.rev.rest ? 'J’ai fini la partie' : 'Révision faite'}</button>${!p.revDone ? `<button class="btn ghost" data-action="wird-part">J’en ai fait une partie</button>` : ''}${p.revDone && p.groups.length > 1 && p.extras.length < p.groups.length - 1 ? `<button class="btn ghost" data-action="wird-rev-more">${icon('plus', 14)} Avancer : partie ${esc(p.next.key)} aussi</button>` : ''}</div>
      ${(() => { const k = wirdStreak(w); return k.catchUp && p.groups.length > 1 ? `<p class="banner warn-soft">Tu as raté ${k.catchUp > 2 ? `${k.catchUp - 1} jours` : 'hier'} : révise <b>${k.catchUp} parties en tout</b> aujourd'hui (avec « Avancer ») pour rattraper et garder ta série à ${k.catchStreak} jours.</p>` : ''; })()}
      ${!p.revDone && p.groups.length > 1 ? `<p class="hint">Pas pu la faire hier ou tu préfères une autre partie ? « Changer de partie » passe à la suivante.</p>` : ''}</section>
    ${newBlock}
    ${fragilePanel(w, p)}
    ${hardPanel(w, p)}
    ${regularity(w)}
    <section class="panel"><div class="panel-h"><h3>Ta rotation</h3><span class="n">une partie par jour</span></div>
      <ul class="list">${p.groups.map((x, i) => { const isToday = i === p.todayIdx, isNext = (p.todayIdx + 1) % p.groups.length === i; return `<li class="row${isToday ? '' : ' off'}"><span class="jbadge">${x.key}</span><span class="row-main"><span class="row-title">${esc(x.from)} → ${esc(x.to)}</span><span class="row-meta">${fmtPages(x.pages)}${x.key !== 'A' && x === p.groups[p.groups.length - 1] ? ` · grossit d’une demi-page par jour jusqu’à ${MAX_PAGES}` : ''}${isToday ? " · aujourd'hui" : isNext ? ' · demain' : ''}</span></span></li>`; }).join('')}</ul>
      <p class="hint">Chaque portion apprise entre tout de suite dans ta révision. Quand la dernière partie atteint ${MAX_PAGES} pages (environ un juz'), une nouvelle partie démarre et ta rotation gagne un jour : jamais plus d'un juz' de révision par jour.</p></section>
    <section class="panel"><div class="panel-h"><h3>Prochaines portions, dans l’ordre</h3></div><ul class="list">${UNITS.slice(w.unit, w.unit + 7).map((u, i) => `<li class="row"><span class="jbadge">${i === 0 ? "Suivante" : w.unit + i + 1}</span><span class="row-main"><span class="row-title">${esc(u.label)}</span><span class="row-meta">${esc(u.vs)} · ${esc(u.where)}</span></span>${readBtn(u)}</li>`).join('')}</ul></section>
    <div class="toolbar"><button class="btn ghost sm" data-action="wird-settings">Réglages du programme</button><a class="btn ghost sm" href="#questions">${icon('book', 16)}Questions religieuses</a></div>
    <p class="hint">Une portion commence toujours au début d’une sourate, ou là où la précédente s’est arrêtée, et fait environ une page. Les pages sont celles du Mushaf de Médine (604 pages) ; avec un autre mushaf, fie-toi aux versets.</p>`;
}
function fragilePanel(w, p) {
  const f = fragileToday(w, today(), p);
  if (!f.all.length) return '';
  const day = x => `<span class="wh-dots" aria-label="${x.n} jour${x.n > 1 ? 's' : ''} sur ${DAYS7}">${Array.from({ length: DAYS7 }, (_, i) => `<i class="${i < x.n ? 'on' : ''}"></i>`).join('')}</span>`;
  const row = x => `<li class="row"><span class="row-main"><span class="row-title">${esc(x.u.label)}</span><span class="row-meta"><span>${esc(x.u.vs)}, ${esc(x.u.where)}</span>${x.hard ? '<span class="tag warn">a accroché</span>' : ''}<span style="display:inline-flex;align-items:center;gap:8px;white-space:nowrap">jour ${x.n + 1} sur ${DAYS7}${day(x)}</span></span>
    <span class="fr-acts">${readBtn(x.u)}<button class="btn sm ghost" data-action="wird-frag" data-i="${x.i}" data-ok="0">Ça accroche</button><button class="btn sm" data-action="wird-frag" data-i="${x.i}" data-ok="1">${icon('check', 14)}Solide</button></span></span></li>`;
  return `<section class="panel"><div class="panel-h"><h3>Nouvelles portions, 7 jours d’affilée</h3>${f.due.length ? `<span class="n">${f.due.length} à relire</span>` : ''}</div>
    ${f.due.length ? `<ul class="list">${f.due.map(row).join('')}</ul>${f.due.length > 1 ? '<div class="acts"><button class="btn" data-action="wird-frag-all">Tout relu, c’est solide</button></div>' : ''}<p class="hint">Récite de mémoire, puis vérifie sur le mushaf. Chaque nouvelle portion revient tous les jours pendant 7 jours. « Ça accroche » : elle repart pour 7 jours. Un jour manqué se rajoute à la fin.</p>` : `<p class="hint">${f.done ? 'C’est fait pour aujourd’hui.' : 'Rien à relire en plus aujourd’hui.'}</p>`}
    ${f.inRev.length ? `<p class="hint">${esc(f.inRev.map(x => x.u.label).join(', '))} : ${p.revDone ? 'relu avec ta révision d’aujourd’hui' : 'déjà dans ta révision du jour, compté quand tu la coches'}.</p>` : ''}
    ${f.soon.length ? `<p class="muted small">Demain : ${f.soon.map(x => `${esc(x.u.label)} (jour ${x.n + 1} sur ${DAYS7})`).join(', ')}.</p>` : ''}</section>`;
}

/* ---------- passages où je bloque ---------- */
const MASTER = 3;
function hardPanel(w, p) {
  const all = w.hard || [], open = all.filter(x => (x.n || 0) < MASTER), done = all.filter(x => (x.n || 0) >= MASTER && (x.ok || '') >= addDays(today(), -30));
  const inRev = new Set(surahsOf(p.rev));
  const row = x => `<li class="row"><span class="mi-ic sm">${icon('book', 16)}</span><span class="row-main"><span class="row-title">${esc(surahName(x.s))}${inRev.has(x.s) ? ' <span class="tag ok">dans ta révision du jour</span>' : ''}</span><span class="row-meta">${x.ref ? esc(x.ref) + ' · ' : ''}marqué ${esc(ago(x.at))}</span></span>
    <span class="wh-dots" aria-label="${x.n || 0} sur ${MASTER}">${Array.from({ length: MASTER }, (_, i) => `<i class="${i < (x.n || 0) ? 'on' : ''}"></i>`).join('')}</span>
    <button class="btn sm ghost" data-action="wird-hard-ok" data-id="${esc(x.id)}" aria-label="Lu sans hésiter">${icon('check', 14)}</button></li>`;
  return `<section class="panel"><div class="panel-h"><h3>Passages à revoir</h3>${open.length ? `<span class="n">${open.length}</span>` : ''}<button class="link" data-action="wird-hard-add">${icon('plus', 14)}Je bloque</button></div>
    ${open.length ? `<ul class="list">${[...open].sort((a, b) => inRev.has(b.s) - inRev.has(a.s) || (a.at || '').localeCompare(b.at || '')).map(row).join('')}</ul><p class="hint">Coche quand tu l’as lu sans hésiter : au bout de ${MASTER} fois, le passage est maîtrisé.</p>` : '<p class="hint">Un verset qui accroche pendant la révision ? Note-le avec « Je bloque » : il reste ici jusqu’à ce que tu le lises trois fois sans hésiter.</p>'}
    ${done.length ? `<details><summary>Maîtrisés ce mois (${done.length})</summary><p class="muted small">${done.map(x => esc(surahName(x.s) + (x.ref ? ' ' + x.ref : ''))).join(' · ')}</p></details>` : ''}</section>`;
}
const ago = d => { const n = d ? diffDays(d.slice(0, 10), today()) : 0; return n <= 0 ? "aujourd'hui" : n === 1 ? 'hier' : `il y a ${n} j`; };

const actionsRef = register({
  'wird-read': el => readSheet(+el.dataset.s, +el.dataset.a, +el.dataset.b),
  'wird-start': async el => { await saveWird({ ...DEFAULT, nextGroup: +el.dataset.g, createdAt: Date.now() }); toast('Programme lancé'); },
  'wird-rev': async () => {
    let w = wird(); const n = groups(w).length, done = !!((w.log || {})[today()] || {}).rev; haptic();
    const extra = done ? +((w.log || {})[today()] || {}).revExtra || 0 : 0;
    const l0 = (w.log || {})[today()] || {};
    if (!done) fragileToday(w, today()).inRev.forEach(x => { w = fragStep(w, x.i, true, today()); });
    w = setLog(w, { rev: !done, revExtra: 0, partBefore: done ? null : w.part || null }, today());
    w.nextGroup = done ? (((w.nextGroup - 1 - extra) % n) + n) % n : (w.nextGroup + 1) % n;
    w.part = done ? l0.partBefore || null : null;
    await saveWird(w);
    if (!done) { await markHabit(); toast('Révision faite, qu\'Allah te la facilite'); }
  },
  'wird-part': () => {
    const w = wird(), p = plan(today(), w), list = p.rev.rest || surahsOf(p.rev);
    if (list.length < 2) return;
    const opts = list.map(x => [String(x), surahName(x)]);
    openForm({
      title: `Partie ${p.rev.key} : ce que tu as fait`,
      intro: '<p class="hint">Choisis la première et la dernière sourate récitées. Le reste de la partie t’attend demain (ou plus tard aujourd’hui).</p>',
      values: { a: String(list[0]), b: String(list[Math.min(list.length - 1, 9)]) },
      fields: [
        { k: 'a', label: 'De', type: 'select', options: opts, full: true },
        { k: 'b', label: 'Jusqu’à', type: 'select', options: opts, full: true },
      ],
      submitLabel: 'Enregistrer',
      onSubmit: async v => {
        const [a, b] = [+v.a, +v.b].sort((x, y) => x - y);
        let x = wird(); const prev = x.part && x.part.key === p.rev.key ? x.part.done || [] : [];
        const done = [...new Set([...prev, ...list.filter(s => s >= a && s <= b)])].sort((m, n) => m - n);
        const rest = surahsOf(p.rev).filter(s => !done.includes(s));
        if (!rest.length) { await saveWird({ ...x, part: null }); await actionsRef['wird-rev'](); return; }
        x = setLog({ ...x, part: { key: p.rev.key, done } }, { part: true }, today());
        await saveWird(x); await markHabit();
        toast(`Noté. Il reste : ${runs(rest)}`);
      },
    });
  },
  'wird-rev-more': async () => {
    let w = wird(); const n = groups(w).length, l = (w.log || {})[today()] || {}; if (!l.rev) return; haptic();
    const key = groups(w)[w.nextGroup % n].key;
    w = setLog(w, { revExtra: (+l.revExtra || 0) + 1 }, today()); w.nextGroup = (w.nextGroup + 1) % n;
    await saveWird(w); toast(`Partie ${key} révisée en plus, tu prends de l'avance`);
  },
  'wird-rev-less': async () => {
    let w = wird(); const n = groups(w).length, l = (w.log || {})[today()] || {}; if (!(+l.revExtra > 0)) return;
    w = setLog(w, { revExtra: +l.revExtra - 1 }, today()); w.nextGroup = (w.nextGroup - 1 + n) % n; await saveWird(w);
  },
  'wird-new-more': async () => { let w = wird(); const l = (w.log || {})[today()] || {}; if (l.unit !== 'ok' || !UNITS[w.unit]) return; await saveWird(setLog(w, { unit: 'more' }, today())); },
  'wird-force-new': async () => { let w = wird(); const l = (w.log || {})[today()] || {}; await saveWird(setLog(w, { forceNew: !l.forceNew }, today())); },
  'wird-new': async el => {
    let w = wird(); haptic(); const l = (w.log || {})[today()] || {}, more = l.unit === 'more';
    if (el.dataset.r === 'stop') { await saveWird(setLog(w, { unit: 'ok' }, today())); return; }
    if (el.dataset.r === 'ok') {
      w = setLog(w, { unit: 'ok', from: more ? l.from : w.unit, fromHalf: more ? l.fromHalf : +w.half || 0, newExtra: more ? (+l.newExtra || 0) + 1 : 0 }, today());
      if (+w.pace === 0.5 && !w.half) { w.half = 1; toast('1re moitié acquise. Demain : la 2e moitié, puis la portion entière.'); }
      else { w.unit = Math.min(UNITS.length, w.unit + Math.max(1, +w.pace || 1)); w.half = 0; toast('Portion acquise, elle rejoint ta révision'); }
    }
    else { w = setLog(w, { unit: 'again' }, today()); toast('On la reprend demain'); }
    await saveWird(w);
  },
  'wird-undo': async () => { let w = wird(); const l = (w.log || {})[today()] || {}; if (l.unit === 'ok' || l.unit === 'more') { w.unit = l.from ?? Math.max(0, w.unit - 1); w.half = l.fromHalf ?? 0; w = setLog(w, { unit: null, newExtra: 0 }, today()); await saveWird(w); } },
  'wird-hard-add': () => {
    const w = wird(), p = plan(today(), w), list = [...new Set(groups(w).flatMap(g => surahsOf(g)))].sort((a, b) => b - a);
    openForm({
      title: 'Je bloque sur un passage',
      values: { s: String(surahsOf(p.rev)[0] ?? list[0]) },
      fields: [
        { k: 's', label: 'Sourate', type: 'select', options: list.map(x => [String(x), surahName(x)]), full: true },
        { k: 'ref', label: 'Versets', optional: true, full: true, placeholder: 'Ex. v. 17 à 20' },
      ],
      submitLabel: 'Ajouter',
      onSubmit: async v => {
        let x = wird(); x = { ...x, hard: [...(x.hard || []), { id: S.newId(), s: +v.s, ref: (v.ref || '').trim(), n: 0, at: today() }] };
        UNITS.forEach((u, i) => { if (u.s === +v.s && i < x.unit) x = fragStep(x, i, false, today()); });
        await saveWird(x); toast('Noté, il reviendra ici');
      },
    });
  },
  'wird-hard-ok': async el => {
    const x = wird(); haptic(); let msg = '';
    const hard = (x.hard || []).map(h => { if (h.id !== el.dataset.id) return h; const n = (h.n || 0) + 1; msg = n >= MASTER ? 'Passage maîtrisé, ma shâ Allah' : `${n} sur ${MASTER}`; return { ...h, n, last: today(), ok: n >= MASTER ? today() : null }; })
      .filter(h => !(h.n >= MASTER && (h.ok || '') < addDays(today(), -60)));
    await saveWird({ ...x, hard }); toast(msg);
  },
  'wird-frag': async el => {
    const ok = el.dataset.ok === '1'; haptic();
    await saveWird(fragStep(wird(), +el.dataset.i, ok, today()));
    const n = (wird().frag || {})[el.dataset.i]?.n || 0;
    toast(!ok ? 'Elle repart pour 7 jours, dès demain' : n >= DAYS7 ? '7 jours sur 7, ma shâ Allah' : `Jour ${n} sur ${DAYS7}`);
  },
  'wird-frag-all': async () => {
    let w = wird(); haptic(); const due = fragileToday(w, today()).due;
    due.forEach(x => { w = fragStep(w, x.i, true, today()); });
    await saveWird(w); toast(`${plural(due.length, 'portion relue', 'portions relues')}, qu’Allah te ${due.length > 1 ? 'les' : 'la'} facilite`);
  },
  'wird-conso': async () => { let w = wird(); const d = !!((w.log || {})[today()] || {}).conso; await saveWird(setLog(w, { conso: !d }, today())); },
  'wird-swap': async () => { const w = wird(), n = groups(w).length; await saveWird({ ...w, part: null, nextGroup: (w.nextGroup + 1) % n }); },
  'wird-settings': () => {
    const w = wird();
    openForm({
      title: 'Réglages du wird',
      values: { pace: String(w.pace || 1), consolidationDay: String(w.consolidationDay), time: w.time, unit: String(w.unit) },
      fields: [
        { k: 'pace', label: 'Nouvelles portions par jour', type: 'select', options: [['0.5', 'Une demi-portion (recommandé pour reprendre)'], ['1', '1 portion, environ une page'], ['2', '2 portions (vacances)']], full: true },
        { k: 'consolidationDay', label: 'Jour de consolidation (sans nouvelle portion)', type: 'select', full: true, options: [['5', 'Vendredi'], ['6', 'Samedi'], ['0', 'Dimanche'], ['-1', 'Aucun']] },
        { k: 'time', label: 'Me le rappeler à', type: 'time', optional: true, hint: 'Notification si la révision du jour n’est pas cochée.' },
        { k: 'unit', label: 'Où j’en suis (prochaine portion à réactiver)', type: 'select', full: true, options: UNITS.map((u, i) => [String(i), `${u.label}, ${u.vs}`]).concat([[String(UNITS.length), 'Tout est réactivé']]) },
      ],
      onSubmit: async v => { await saveWird({ ...w, half: +v.pace === 0.5 && +v.unit === w.unit ? (w.half || 0) : 0, pace: +v.pace, consolidationDay: +v.consolidationDay, time: v.time || null, unit: +v.unit }); toast('Réglages enregistrés'); },
    });
  },
});

route('wird', { title: 'Wird', tab: 'taches', render: renderWird });
module('wird', { group: 'Foi', ic: 'moon', title: 'Wird', order: 40, value: () => plan(today(), wird()).revDone ? 'Fait' : `Partie ${plan(today(), wird()).rev.key}`, show: () => wirdStarted(), sub: () => { const s = wirdStreak(); return s.n ? `${plural(s.n, 'jour')} d’affilée` : 'commence ta série'; } });
