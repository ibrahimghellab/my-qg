// Bilan du soir.
import { fmtShort, num, plural } from '../../domain/format.js';
import { addDays } from '../../domain/schedule.js';
import { plan as wirdPlan } from '../../domain/wird.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, haptic, icon, toast } from '../../ui/dom.js';
import { tiles } from '../../ui/kit.js';
import { route } from '../../ui/router.js';
import { dayTotals, targets } from '../health/model.js';
import { dayPlan } from '../plan/model.js';
import { taskRow } from '../tasks/blocks.js';
import { sortTasks } from '../tasks/model.js';
import { wird, wirdStarted, wirdStreak } from '../wird/model.js';
import { eveningId } from './model.js';

const ev = { mood: null, good: null };
export function renderEvening(full = true) {
  const td = today(), cur = S.get(eveningId(td)) || {};
  const mood = ev.mood ?? cur.mood ?? null, good = ev.good ?? cur.good ?? '';
  const p = dayPlan(td), pts = p ? (p.ids || []).map(id => S.get(id)).filter(Boolean) : [];
  const doneToday = S.all('task').filter(t => (t.doneAt || '').slice(0, 10) === td || (t.doneLog || []).some(x => x.slice(0, 10) === td)).length;
  const tl = [{ href: '#taches/fait', ic: 'check', label: 'Tâches', value: p && pts.length ? `${pts.filter(t => t.done).length} / ${pts.length}` : String(doneToday), sub: p && pts.length ? 'du plan du matin' : 'faites aujourd’hui' }];
  const t = targets(), d = dayTotals(td);
  if (t || d.meals.length) { const b = t ? t.target + d.sport : 0, diff = Math.round(d.kcal - b); tl.push({ href: '#sante', ic: 'flame', color: 'var(--amber)', label: 'Calories', value: num(d.kcal, 0), tone: b && diff > 150 ? 'bad' : '', sub: !b ? 'mangées' : Math.abs(diff) <= 150 ? 'pile l’objectif' : diff > 0 ? `${diff} de trop` : `${-diff} sous l’objectif` }); }
  if (wirdStarted()) { const w = wirdPlan(td, wird()), s = wirdStreak(); tl.push({ href: '#wird', ic: 'moon', label: 'Wird', value: w.revDone ? 'Fait' : 'Pas encore', tone: w.revDone ? 'good' : '', sub: s.n ? plural(s.n, 'jour') + ' d’affilée' : '' }); }
  const gs = S.all('gymsession').filter(s => s.status === 'done' && s.date === td), wo = S.all('workout').filter(w => w.date === td);
  if (gs.length || wo.length) tl.push({ href: '#salle', ic: 'dumbbell', color: 'var(--ok)', label: 'Sport', value: gs[0]?.title || wo[0]?.note || 'Fait', tone: 'good', sub: wo.length ? `${wo.reduce((a, w) => a + (+w.minutes || 0), 0)} min` : '' });
  const left = S.all('task').filter(t => !t.done && t.due && t.due <= td).sort(sortTasks);
  return `${full ? `<section class="panel"><div class="panel-h"><h3>Ta journée</h3></div>${tiles(tl)}</section>` : ''}
    <section class="panel"><div class="panel-h"><h3>Comment tu te sens ?</h3></div><div class="ev-mood">${[1, 2, 3, 4, 5].map(i => `<button class="${mood === i ? 'on' : ''}" data-action="ev-mood" data-v="${i}" aria-pressed="${mood === i}">${i}</button>`).join('')}</div><div class="ev-scale"><span>épuisé</span><span>en forme</span></div></section>
    <section class="panel"><div class="panel-h"><h3>Une chose qui s’est bien passée</h3></div><textarea id="evGood" rows="2" placeholder="Même petite.">${esc(good)}</textarea></section>
    ${left.length ? `<section class="panel"><div class="panel-h"><h3>Pas fait aujourd’hui</h3><span class="n">${left.length}</span><button class="link" data-action="ev-tomorrow">Tout passer à demain</button></div><ul class="list">${left.map(t => taskRow(t)).join('')}</ul><p class="hint">Glisse une tâche vers la gauche pour la passer à demain une par une.</p></section>` : ''}
    <div class="pl-acts"><button class="btn" data-action="ev-save">${icon('moon', 18)}${cur.at ? 'Mettre à jour' : 'Terminer la journée'}</button></div>`;
}

register({
  'ev-mood': el => { ev.good = document.getElementById('evGood')?.value ?? ev.good; ev.mood = +el.dataset.v; haptic(); },
  'ev-tomorrow': async () => {
    ev.good = document.getElementById('evGood')?.value ?? ev.good;
    const td = today(), tom = addDays(td, 1), ts = S.all('task').filter(t => !t.done && t.due && t.due <= td);
    await S.saveMany(ts.map(t => ({ ...t, due: tom })));
    toast(`${plural(ts.length, 'tâche')} passée${ts.length > 1 ? 's' : ''} à demain`);
  },
  'ev-save': async () => {
    const td = today(), cur = S.get(eveningId(td)) || {};
    const good = (document.getElementById('evGood')?.value || '').trim();
    await S.save({ ...cur, id: eveningId(td), kind: 'evening', date: td, mood: ev.mood ?? cur.mood ?? null, good, at: new Date().toISOString() });
    ev.mood = null; ev.good = null;
    toast('Bonne nuit'); location.hash = '#aujourdhui';
  },
});
route('soir', { title: 'Bilan du soir', tab: 'aujourdhui', eyebrow: () => fmtShort(today()), render: () => renderEvening() });
