// Tâches : objectifs, habitudes, routines et rappels.
import { DAYS_1, DAYS_S, WEEK_ORDER, fmtDM } from '../../domain/format.js';
import { addDays, addMonths, dow, goalProgress, habitDueOn, reminderDueOn } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { esc, icon } from '../../ui/dom.js';
import { emptyBox, exChip, newBtn, note, tiles } from '../../ui/kit.js';
import { route } from '../../ui/router.js';
import { subnav } from '../../ui/sheet.js';
import { renderReview } from '../bilans/blocks.js';
import { wirdHabit, wirdStarted } from '../wird/model.js';
import { goalRow, remRow } from './blocks.js';
import { TODO_TABS as TABS, activeGoals, rate, streak } from './model.js';

function renderHabits() {
  const hidden = wirdStarted() ? wirdHabit()?.id : null;
  const hs = S.all('habit').filter(h => h.id !== hidden).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  let html = `<div class="toolbar">${newBtn('habit', 'Nouvelle habitude')}</div>${hidden ? `<p class="hint">« ${esc(wirdHabit().title)} » est suivi dans l'onglet <a href="#wird">Wird</a>, avec ta série de jours d'affilée.</p>` : ''}`;
  if (!hs.length) return html + emptyBox('Aucune habitude', 'Lecture, sport, méditation, boire assez d’eau… Coche chaque jour ce que tu as fait et regarde ta série grandir. Tu peux choisir les jours concernés et une heure de rappel.');
  const td = today();
  const days = Array.from({ length: 14 }, (_, i) => addDays(td, i - 13));
  // En-tête : fait aujourd'hui et régularité des 14 derniers jours (vs les 14 d'avant).
  const due = hs.filter(h => habitDueOn(h, td)), doneT = due.filter(h => (h.log || {})[td]).length;
  const r14 = off => { let n = 0, ok = 0; hs.forEach(h => { for (let i = 0; i < 14; i++) { const d = addDays(td, -i - off); if (h.createdAt && d < new Date(h.createdAt).toISOString().slice(0, 10)) continue; if (habitDueOn(h, d)) { n++; if ((h.log || {})[d]) ok++; } } }); return n >= 4 ? Math.round(ok / n * 100) : null; };
  const a = r14(0) ?? (() => { let n = 0, ok = 0; hs.forEach(h => { for (let i = 0; i < 14; i++) { const d = addDays(td, -i); if (habitDueOn(h, d)) { n++; if ((h.log || {})[d]) ok++; } } }); return n ? Math.round(ok / n * 100) : null; })(), b = r14(14);
  html += tiles([{ href: '#quotidien', ic: 'check', label: 'Aujourd’hui', value: `${doneT} / ${due.length}`, sub: 'habitudes faites' },
    { href: '#quotidien', ic: 'chart', label: '14 derniers jours', value: a == null ? '–' : `${a} %`, sub: a != null && b != null ? `${a - b >= 0 ? '+' : '−'}${Math.abs(a - b)} pts vs avant` : 'de régularité' }]);
  const tip = weakDay(hs);
  if (tip) html += note('repeat', tip);
  return html + `<div class="habits">${hs.map(h => {
    const st = streak(h), r = rate(h, 30), log = h.log || {};
    return `<article class="habit" style="--c:${esc(h.color || '#3348D8')}">
      <div class="habit-top"><button class="row-main" data-action="edit" data-id="${esc(h.id)}"><span class="row-title">${esc(h.title)}</span><span class="row-meta">${h.days && h.days.length ? esc(h.days.slice().sort((a, b) => WEEK_ORDER.indexOf(a) - WEEK_ORDER.indexOf(b)).map(d => DAYS_S[d]).join(' ')) : 'Tous les jours'}${h.time ? ' · rappel ' + esc(h.time) : ''}${exChip(h)}</span></button>
        <div class="habit-kpi"><b class="mono">${st}</b><span>jour${st > 1 ? 's' : ''} de suite</span></div></div>
      <div class="habit-days d14">${days.map(d => {
        const due = habitDueOn(h, d), on = !!log[d];
        return `<button class="hday${on ? ' on' : ''}${due ? '' : ' rest'}${d === td ? ' today' : ''}${due && !on && d < td ? ' miss' : ''}" data-action="toggle-habit" data-id="${esc(h.id)}" data-date="${d}" aria-pressed="${on}" aria-label="${esc(fmtDM(d))}${on ? ', fait' : ''}"><small>${DAYS_1[dow(d)]}</small><span>${on ? icon('check', 12) : ''}</span></button>`;
      }).join('')}</div>
      <div class="habit-foot"><span class="meter"><i style="width:${r}%"></i></span><span class="mono small">${r} % sur 30 jours</span></div></article>`;
  }).join('')}</div>`;
}

const DAYS_F = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
/** Le jour de la semaine où une habitude saute le plus souvent (8 dernières semaines). */
function weakDay(hs) {
  const td = today(); let best = null;
  hs.forEach(h => {
    const miss = Array(7).fill(0), due = Array(7).fill(0);
    for (let i = 1; i <= 56; i++) { const d = addDays(td, -i); if (h.createdAt && d < new Date(h.createdAt).toISOString().slice(0, 10)) break; if (habitDueOn(h, d)) { due[dow(d)]++; if (!(h.log || {})[d]) miss[dow(d)]++; } }
    for (let k = 0; k < 7; k++) if (due[k] >= 3) { const r = miss[k] / due[k], others = due.reduce((a, x, j) => j === k ? a : a + x, 0), om = miss.reduce((a, x, j) => j === k ? a : a + x, 0); if (r >= .5 && r > (others ? om / others : 0) + .2 && (!best || r > best.r)) best = { r, h, k }; }
  });
  return best ? `Tu rates surtout « ${esc(best.h.title)} » le <b>${DAYS_F[best.k]}</b>${best.h.time ? '' : ' : ajoute une heure de rappel dans l’habitude pour ce jour-là'}.` : '';
}

function renderRoutines() {
  const rs = S.all('routine').sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
  let html = `<div class="toolbar">${newBtn('routine', 'Nouvelle routine')}</div>`;
  if (!rs.length) return html + emptyBox('Aucune routine', 'Une routine est une petite liste d’étapes à cocher chaque jour, par exemple le matin au réveil ou le soir avant de dormir. Elle se remet à zéro chaque jour.');
  const td = today();
  return html + `<div class="grid">${rs.map(r => {
    const steps = r.steps || [], done = new Set((r.log || {})[td] || []);
    return `<section class="panel"><div class="panel-h"><h3>${esc(r.title)}</h3>${r.time ? `<span class="n">${esc(r.time)}</span>` : ''}<button class="link" data-action="edit" data-id="${esc(r.id)}">Modifier</button></div>
      <span class="meter"><i style="width:${steps.length ? done.size / steps.length * 100 : 0}%"></i></span>
      <ul class="list">${steps.map((s, i) => `<li class="row${done.has(i) ? ' done' : ''}"><button class="check${done.has(i) ? ' on' : ''}" data-action="routine-step" data-id="${esc(r.id)}" data-i="${i}" aria-label="${esc(s)}">${icon('check', 14)}</button><span class="row-main"><span class="row-title">${esc(s)}</span></span></li>`).join('')}</ul></section>`;
  }).join('')}</div>`;
}

function renderReminders() {
  const rs = S.all('reminder').sort((a, b) => a.time.localeCompare(b.time));
  const td = today();
  let html = `<div class="toolbar">${newBtn('reminder', 'Nouveau rappel')}</div>`;
  if (!rs.length) return html + emptyBox('Aucun rappel', 'Par exemple : prendre tes médicaments à 8 h, réviser 30 minutes à 20 h 30, sortir les poubelles le mardi soir. Tu reçois une notification à l’heure choisie.');
  const todays = rs.filter(r => reminderDueOn(r, td));
  return html + `<div class="grid">
    <section class="panel"><div class="panel-h"><h3>Aujourd'hui</h3><span class="n">${todays.filter(r => r.lastDone === td).length}/${todays.length}</span></div>
      ${todays.length ? `<ul class="list">${todays.map(r => remRow(r)).join('')}</ul>` : '<p class="empty">Aucun rappel prévu aujourd’hui.</p>'}</section>
    <section class="panel"><div class="panel-h"><h3>Tous les rappels</h3><span class="n">${rs.length}</span></div><ul class="list">${rs.map(r => remRow(r, { toggle: true })).join('')}</ul></section></div>`;
}

function renderGoals() {
  const gs = S.all('goal').sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  let html = `<div class="toolbar">${newBtn('goal', 'Nouvel objectif')}</div>`;
  if (!gs.length) return html + emptyBox('Aucun objectif', 'Un objectif, c’est quelque chose à faire dans la semaine ou dans le mois, sans jour fixe. Par exemple « une partie de FIFA contre chacun » (une case par personne), ou « sport 3 fois par semaine » (un compteur). Il se remet à zéro au début de chaque période, et tu reçois un rappel le dernier jour s’il en reste.');
  const td = today();
  // historique : 8 dernières périodes
  const hist = g => {
    const out = [];
    for (let i = 7; i >= 0; i--) {
      const d = g.period === 'month' ? addMonths(td.slice(0, 7) + '-01', -i) : addDays(td, -7 * i);
      const p = goalProgress(g, d);
      out.push(`<span class="hcell${p.done >= p.total ? ' ok' : p.done ? ' part' : ''}${i === 0 ? ' now' : ''}" title="${p.done}/${p.total}"></span>`);
    }
    return `<div class="goal-hist" aria-label="Historique des ${g.period === 'month' ? 'mois' : 'semaines'}">${out.join('')}</div>`;
  };
  return html + `<section class="panel"><ul class="list">${activeGoals().map(g => goalRow(g) + `<li class="row hist-row"><span class="muted small">${g.period === 'month' ? '8 derniers mois' : '8 dernières semaines'}</span>${hist(g)}<button class="link" data-action="edit" data-id="${esc(g.id)}">Modifier</button></li>`).join('')}</ul></section>`;
}

function renderDaily(sub) {
  const key = sub ? 'quotidien/' + sub : 'quotidien';
  const body = sub === 'objectifs' ? renderGoals() : sub === 'routines' ? renderRoutines() : sub === 'rappels' ? renderReminders() : sub === 'bilan' ? renderReview() : renderHabits();
  return subnav(TABS, key) + body;
}

const DAILY_ADD = { '': ['habit', 'Nouvelle habitude'], objectifs: ['goal', 'Nouvel objectif'], routines: ['routine', 'Nouvelle routine'], rappels: ['reminder', 'Nouveau rappel'] };
route('quotidien', { title: 'Tâches', tab: 'taches', render: renderDaily, add: arg => DAILY_ADD[arg] ? { kind: DAILY_ADD[arg][0], label: DAILY_ADD[arg][1] } : null });
