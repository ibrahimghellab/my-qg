// Ramadan : compte à rebours, lecture du Coran, soirée, calendrier de la mosquée.
import { cap, fmtDM, fmtLong, num, plural } from '../../domain/format.js';
import { KHATMA, MEAL_SHARE, TIMES, byDate, dayNo, doubtful, evening, isOn, moment, reading, toMakeUp } from '../../domain/ramadan.js';
import { addDays } from '../../domain/schedule.js';
import { ai } from '../../data/functions.js';
import { ls, today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, haptic, icon, toast } from '../../ui/dom.js';
import { readDoc } from '../../ui/files.js';
import { busy, refresh } from '../../ui/hooks.js';
import { backLink, gauge, hero, note, section } from '../../ui/kit.js';
import { route } from '../../ui/router.js';
import { confirmSheet, openForm } from '../../ui/sheet.js';
import { sessions, weekCount, weekGoal } from '../gym/model.js';
import { targets } from '../health/model.js';
import { ramadan, saveRamadan, setLog } from './model.js';

const KEY = 'qg-ramadan', job = busy();
const draft = () => ls.get(KEY, null), setDraft = d => { ls.set(KEY, d); refresh(); };
export const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
export const span = m => m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`;
const h = t => t.replace(/^0/, '').replace(':', ' h ');

/* ---------- écran ---------- */
const photoBtn = (label, big) => `<label class="btn${big ? ' big' : ' ghost sm'}">${icon('camera', 18)}${job.on('photo') ? 'Je lis le calendrier…' : label}<input type="file" accept="image/*,.pdf" data-change="rm-photo"${job.off()} hidden></label>`;
const setupRows = r => { const n = Object.keys(r.times).length, up = toMakeUp(r); return `<ul class="list k-list">
    <li><button class="row k-row" data-action="rm-edit"><span class="k-ic">${icon('calendar', 18)}</span><span class="row-main"><span class="row-title">Premier jour : ${esc(fmtLong(r.start))}</span><span class="row-meta">À confirmer à l’annonce, la veille</span></span>${icon('chev-r', 16)}</button></li>
    <li><button class="row k-row" data-action="rm-edit"><span class="k-ic">${icon('book', 18)}</span><span class="row-main"><span class="row-title">Lire ${plural(r.goal, 'page')}</span><span class="row-meta">${r.goal === KHATMA ? 'Le Coran en entier, ' : ''}environ ${Math.ceil(r.goal / r.length)} pages par jour</span></span>${icon('chev-r', 16)}</button></li>
    <li><a class="row k-row" href="#ramadan/horaires"><span class="k-ic">${icon('clock', 18)}</span><span class="row-main"><span class="row-title">${n ? `Horaires de ${plural(n, 'jour')}` : 'Horaires de ta mosquée'}</span><span class="row-meta">${n ? esc(r.place || 'Recopiés de ton calendrier') : 'Pas encore ajoutés'}</span></span>${icon('chev-r', 16)}</a></li>
    <li class="row k-row"><button class="row k-row grow" data-action="rm-edit"><span class="k-ic">${icon('repeat', 18)}</span><span class="row-main"><span class="row-title">${up ? `${plural(up, 'jour')} à rattraper` : 'Aucun jour à rattraper'}</span><span class="row-meta">Jeûnes manqués</span></span></button>${up ? '<button class="btn ghost sm" data-action="rm-made">J’en ai fait un</button>' : ''}</li></ul>`; };

function render(arg) {
  if (arg === 'horaires') return renderTimes();
  const r = ramadan(), td = today(), n = dayNo(r, td), back = backLink();
  if (n < 1) return back + hero({ value: `J-${1 - n}`, sub: 'avant le Ramadan' })
    + (Object.keys(r.times).length ? '' : section('À préparer', `<p>Prends en photo le calendrier de ta mosquée : l’appli recopie les heures, tu vérifies, et le compte à rebours marche tout le mois.</p>${photoBtn('Photo du calendrier', true)}`))
    + section('Mon mois', setupRows(r));
  if (n > r.length) return back + hero({ value: num(reading(r, td).all, 0), sub: 'pages lues ce mois-ci' }) + section('Et après', setupRows(r));
  const m = moment(r, td, nowMin()), rd = reading(r, td), miss = !!r.log[td]?.miss, t = r.times[td], tg = targets();
  const big = !m ? { value: `${n} / ${r.length}`, sub: 'jours de Ramadan' } : m.phase === 'nuit' ? { value: m.at && m.left != null ? h(m.at) : `${n} / ${r.length}`, sub: m.left != null ? 'fin du souhour, demain matin' : 'dernier soir du mois' }
    : { value: span(m.left), sub: m.phase === 'souhour' ? `avant la fin du souhour, à ${h(m.at)}` : `avant l’iftar, à ${h(m.at)}` };
  let html = back + hero(big) + `<div class="rm-d" role="img" aria-label="Jour ${n} sur ${r.length}">${Array.from({ length: r.length }, (_, i) => { const d = addDays(r.start, i); return `<i class="${i + 1 < n ? r.log[d]?.miss ? 'ko' : 'ok' : i + 1 === n ? 'now' : ''}"></i>`; }).join('')}</div>`;
  if (!t) html += note('clock', `Il manque l’heure de l’iftar pour aujourd’hui. <a class="link" href="#ramadan/horaires">Ajouter les horaires</a>`, 'warn');
  html += section('Lecture', `<div class="rm-l"><b class="k-num">${rd.now}</b><span>${rd.done ? 'pages aujourd’hui. Objectif du mois atteint.' : `page${rd.now > 1 ? 's' : ''} sur ${rd.today} aujourd’hui`}</span></div>${gauge(Math.min(1, rd.now / Math.max(1, rd.today)))}
    <div class="toolbar"><button class="btn sm" data-action="rm-read" data-n="1">+1</button><button class="btn sm" data-action="rm-read" data-n="4">+4</button><button class="btn sm" data-action="rm-read" data-n="10">+10</button><button class="btn ghost sm" data-action="rm-read" data-n="-1"${rd.now ? '' : ' disabled'}>−1</button></div>
    <p class="hint">${rd.now >= rd.today ? 'C’est fait pour aujourd’hui.' : `Par exemple ${Math.ceil(rd.today / 5)} pages après chaque prière.`} ${rd.all} pages lues sur ${r.goal}.${rd.late ? ` Tu ne finiras sans doute pas les ${r.goal} pages, et ce n’est pas grave : garde un rythme que tu tiens.` : ''}</p>`);
  const gym = sessions().length > 0 && weekCount() < weekGoal(), ev = evening(r, td, { gym, pages: rd.today });
  const kc = k => tg ? ` · environ ${num(Math.round(tg.target * MEAL_SHARE[k] / 50) * 50, 0)} kcal` : '';
  const L = { salle: ['Séance courte', '45 minutes, plus léger. Ou une heure après l’iftar.'], iftar: ['Iftar', `Des dattes et de l’eau, puis un vrai repas${kc('diner')}`], lecture: ['Lecture', `${Math.max(0, rd.today - rd.now)} pages pour finir la journée`], isha: ['Isha', 'Puis tarawih, à la mosquée ou chez toi'], souhour: ['Souhour', `Œufs, avoine, yaourt, de l’eau${kc('petitdej')}`], fin: ['Fin du souhour', t?.imsak ? 'Imsak' : 'Fajr'] };
  if (ev.length) html += section('Ta soirée', `<ol class="rm-e">${ev.map(e => `<li${e.k === 'iftar' ? ' class="hot"' : ''}><time>${esc(e.at)}</time><span><b>${L[e.k][0]}</b><small>${e.next && e.k === 'souhour' ? 'Demain matin. ' : ''}${esc(L[e.k][1])}</small></span></li>`).join('')}</ol>${tg ? '<a class="btn ghost sm" href="#manger">Je mange quoi ?</a>' : ''}`);
  html += `<section class="panel"><label class="toggle-row"><span>Je n’ai pas jeûné aujourd’hui</span><button class="switch" role="switch" aria-checked="${miss}" data-action="rm-miss"></button></label></section>`;
  return html + section('Mon mois', setupRows(r));
}

function renderTimes() {
  const r = ramadan(), back = backLink('#ramadan', 'Ramadan'), d = draft(), td = today();
  if (d) {
    const bad = doubtful(d.days), cols = TIMES.filter(([k]) => d.days.some(x => x[k]));
    return back + hero({ value: String(d.days.length), sub: 'jours lus sur ta photo' }) + (d.note ? note('alert', esc(d.note), 'warn') : '')
      + (bad.size ? note('alert', `${plural(bad.size, 'ligne')} à vérifier en priorité, en orange.`, 'warn') : '')
      + section('Compare avec ton calendrier', `<p class="hint">Touche une ligne pour la corriger. Le jour 1 est le ${esc(fmtLong(r.start))}.</p>${table(d.days.map((x, i) => ({ ...x, i, d: addDays(r.start, x.day - 1) })), cols, x => `data-action="rm-row" data-i="${x.i}"`, x => bad.has(x.day))}
        <button class="btn big" data-action="rm-keep">C’est bon, enregistrer</button><div class="toolbar"><button class="link" data-action="rm-drop">Jeter et reprendre une photo</button></div>`);
  }
  const l = Object.keys(r.times).sort().map(k => ({ d: k, day: dayNo(r, k), ...r.times[k] }));
  if (!l.length) return back + section('Horaires de ta mosquée', `<p>L’appli ne calcule pas les heures : elle les recopie de ton calendrier, et tu vérifies.</p>${photoBtn('Photo du calendrier', true)}<button class="btn ghost" data-action="rm-day" data-d="${isOn(r, td) ? td : r.start}">Écrire un jour à la main</button><p class="hint">La photo est lue par Gemini (Google).</p>`);
  const next = [...Array(r.length)].map((_, i) => addDays(r.start, i)).find(x => !r.times[x]);
  return back + section(r.place || 'Horaires', `<p class="hint">Touche un jour pour corriger.</p>${table(l, TIMES.filter(([k]) => l.some(x => x[k])), x => `data-action="rm-day" data-d="${x.d}"`, x => x.d === td)}
    <div class="toolbar">${photoBtn('Une autre photo')}${next ? `<button class="btn ghost sm" data-action="rm-day" data-d="${next}">Ajouter un jour</button>` : ''}<button class="btn ghost sm" data-action="rm-empty">Tout effacer</button></div>`);
}
const table = (l, cols, attrs, hot) => `<div class="rm-t" style="--n:${cols.length}"><div class="rm-h"><span>Jour</span>${cols.map(([, t]) => `<span>${t}</span>`).join('')}</div>${l.map(x => `<button ${attrs(x)}${hot(x) ? ' class="hot"' : ''}><span><b>${x.day}</b> ${esc(fmtDM(x.d))}</span>${cols.map(([k]) => `<span>${esc(x[k] || '–')}</span>`).join('')}</button>`).join('')}</div>`;

/* ---------- actions ---------- */
const timeFields = () => TIMES.map(([k, label]) => ({ k, label: k === 'maghrib' ? 'Maghrib (iftar)' : label, type: 'time', optional: k !== 'maghrib', required: k === 'maghrib' }));
register({
  'rm-photo': async el => {
    const f = el.files[0]; if (!f) return false;
    await job.run('photo', async () => { const doc = await readDoc(f); if (!doc.file) throw new Error('Envoie une photo ou un PDF.'); const { days, place, note: tip } = await ai('ramadan', { file: doc.file }); location.hash = '#ramadan/horaires'; setDraft({ days, place, note: tip }); });
    return false;
  },
  'rm-row': el => {
    const i = +el.dataset.i, x = draft()?.days[i]; if (!x) return false;
    openForm({ title: `Jour ${x.day}`, values: x, fields: [{ k: 'day', label: 'Jour du mois', type: 'number', min: 1, max: 30, step: 1, required: true }, ...timeFields()],
      onSubmit: async v => { const d = draft(); d.days[i] = { ...d.days[i], ...v, day: +v.day }; setDraft(d); }, onDelete: async () => { const d = draft(); d.days.splice(i, 1); setDraft(d); } });
    return false;
  },
  'rm-drop': () => { setDraft(null); },
}, { noUndo: true });
register({
  'rm-read': async el => { const r = ramadan(), was = r.log[today()]?.pages || 0; haptic(); await setLog({ pages: Math.max(0, was + +el.dataset.n) }); },
  'rm-miss': async () => { const r = ramadan(); await setLog({ miss: !r.log[today()]?.miss }); },
  'rm-made': async () => { await saveRamadan({ owed: (+ramadan().owed || 0) - 1 }); toast('Un jour rattrapé'); },
  'rm-keep': async () => { const d = draft(), r = ramadan(); if (!d) return; await saveRamadan({ times: { ...r.times, ...byDate(d.days, r.start) }, place: d.place || r.place || '' }); setDraft(null); toast('Horaires enregistrés'); location.hash = '#ramadan'; },
  'rm-empty': async () => { if (await confirmSheet('Effacer les horaires ?', 'Le compte à rebours ne marchera plus sans horaires.', 'Effacer')) await saveRamadan({ times: {}, place: '' }); },
  'rm-day': el => {
    const d = el.dataset.d, r = ramadan();
    openForm({ title: cap(fmtLong(d)), values: r.times[d] || {}, fields: timeFields(), onSubmit: async v => { const x = ramadan(); await saveRamadan({ times: { ...x.times, [d]: Object.fromEntries(TIMES.map(([k]) => [k, v[k] || null])) } }); },
      onDelete: r.times[d] ? async () => { const { [d]: _, ...times } = ramadan().times; await saveRamadan({ times }); } : null });
    return false;
  },
  'rm-edit': () => {
    const r = ramadan();
    openForm({ title: 'Mon Ramadan', values: { ...r, owed: toMakeUp(r), length: String(r.length) }, fields: [
      { k: 'start', label: 'Premier jour de jeûne', type: 'date', required: true, hint: 'Prévu le 8 février 2027. La date sûre est annoncée la veille.' },
      { k: 'length', label: 'Durée', type: 'select', options: [['30', '30 jours'], ['29', '29 jours']] },
      { k: 'goal', label: 'Pages à lire dans le mois', type: 'number', min: 1, max: 3020, step: 1, required: true, hint: `${KHATMA} pages = le Coran en entier.` },
      { k: 'owed', label: 'Jours à rattraper', type: 'number', min: 0, max: 400, step: 1, optional: true }],
    onSubmit: async v => { const x = ramadan(), miss = toMakeUp({ ...x, owed: 0 }); await saveRamadan({ start: v.start, length: +v.length, goal: +v.goal, owed: (+v.owed || 0) - miss }); } });
    return false;
  },
});
let tick = null;
route('ramadan', { title: arg => arg === 'horaires' ? 'Horaires' : 'Ramadan', render, mount: arg => {
  clearInterval(tick); if (arg || !isOn(ramadan(), today())) return;
  let last = nowMin(); // le compte à rebours avance chaque minute
  tick = setInterval(() => { if (!/^#ramadan$/.test(location.hash)) return clearInterval(tick); if (nowMin() !== last && document.getElementById('modal').hidden) { last = nowMin(); refresh(); } }, 5000);
} });
