// Bouton « + » : on écrit (ou on dicte) comme on parle, l'appli montre tout de suite ce qu'elle a compris.
import * as S from './store.js';
import { esc, icon, today, toast, eur, num, fmtShort, haptic } from './util.js';
import { openSheet, closeSheet } from './ui.js';
import { register } from './actions.js';
import { withUndo } from './undo.js';
import { localParse, smartAdd } from './quickadd.js';
import { describeMeal, openWorkout } from './views/health.js';
import { SPORTS, toMin, fromMin } from './schedule.js';
import { editItem } from './kinds.js';
import { merchant } from './finance.js';
import { eventOccursOn } from './schedule.js';
import { ART } from './art.js';
import { dur } from './objects.js';

const FOOD = /(?<![a-zà-ÿœ])(œufs?|oeufs?|bananes?|pommes?|café|thé|poulet|riz|pâtes|pizza|salade|yaourts?|chorba|soupe|omelette|kebab|tacos|burger|sandwich|frites|couscous|tajine|pain|dattes?|fromage|thon|j’ai mangé|j’ai bu)(?![a-zà-ÿœ])/;
const NOTFOOD = /^(acheter|prendre|commander|préparer|cuisiner|courses|ramener|penser|faire)/;
const REPEAT = /(?<![a-zà-ÿ])(tous les|toutes les|chaque|rappelle|rappel)(?![a-zà-ÿ])/;
const WORDS = { foot: /\b(foot|football|five)\b/, course: /course à pied|\b(footing|jogging|couru)\b/, muscu: /\bmuscu(lation)?\b/, marche: /\b(marche rapide|marche)\b/, velo: /(?<![a-zà-ÿ])vélo(?![a-zà-ÿ])/, natation: /\b(natation|piscine)\b/, basket: /\bbasket\b/, boxe: /\bboxe\b/, grappling: /\b(grappling|jjb|lutte)\b/, tennis: /\b(tennis|padel|paddle)\b/, hiit: /\b(hiit|cardio)\b/, escalade: /\bescalade\b/ };
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
let forced = '';

/** Comprend une phrase sur l'appareil, sans réseau. can : les types possibles (le premier est le plus probable). */
export function understand(text) {
  const raw = text.trim(); if (!raw) return null;
  const t = raw.toLowerCase().replace(/'/g, '’');
  const kg = t.match(/^(?:poids |pesée |je pèse )?(\d{2,3}(?:[.,]\d)?)\s*kg$/);
  if (kg) return { k: 'kg', can: ['kg'], kg: +kg[1].replace(',', '.') };
  const m = t.match(/(\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)(?:[.,](\d{1,2}))?\s*(€|euros?(?![a-zà-ÿ])|riyals?(?![a-zà-ÿ])|riyels?(?![a-zà-ÿ])|sar(?![a-zà-ÿ]))(\d{2}(?!\d))?/);
  const sar = !!m && /^[rs]/.test(m[3]);
  const money = m ? (+m[1].replace(/\D/g, '') + (+(m[2] || m[4] || '0').padEnd(2, '0')) / 100) : 0;
  const amount = Math.round(money * (sar ? 25 : 100)) / 100;
  const rest = m ? raw.replace(/'/g, '’').replace(new RegExp(m[0].trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' ') : raw;
  const L = localParse(rest);
  let title = L.title.replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 3; i++) title = title.replace(/\s+(à|le|la|pour|vers|de|du|et|en|dès)$/i, '');
  title = cap(title || (m ? 'Dépense' : raw));
  const min = t.match(/(\d+)\s*min/), hrs = t.match(/(?<![\d,.])(\d)\s?h\s?(\d\d)?(?!\d)/);
  const sk = !m && !L.date && Object.keys(WORDS).find(k => WORDS[k].test(t)), sp = sk && [sk, SPORTS[sk]];
  const minutes = min ? +min[1] : hrs && +hrs[1] < 6 && !/(?<![a-zà-ÿ])à\s*\d/.test(t) ? +hrs[1] * 60 + +(hrs[2] || 0) : 0;
  if (sp && minutes) return { k: 'sport', can: ['sport'], sport: sp[0], label: sp[1][0], minutes };
  const food = FOOD.test(t) && !NOTFOOD.test(t) && !L.date;
  const can = [m && 'expense', L.time && 'event', 'task', !m && !L.time && !L.date && 'meal'].filter(Boolean);
  const k = can.includes(forced) ? forced : m ? 'expense' : L.time ? 'event' : food ? 'meal' : 'task';
  return { k, can, title, amount, sar: sar ? `${num(money, 2)} riyals` : '', date: L.date || today(), dated: !!L.date, time: L.time, ask: REPEAT.test(t) && !can.includes(forced) };
}
const NAME = { expense: 'Dépense', event: 'Rendez-vous', task: 'Tâche', meal: 'Repas', kg: 'Pesée', sport: 'Sport' };
const DRAW = { expense: 'budget', event: 'prochain', task: 'listes', meal: 'kcal', kg: 'kcal', sport: 'salle' };
const when = r => r.date === today() ? 'aujourd’hui' : fmtShort(r.date);
/** Catégorie d'une dépense : celle que tu as déjà donnée au même libellé, sinon « Autre » (à trier). */
function category(title) {
  const key = merchant(title), same = S.all('expense').filter(e => e.type !== 'in' && e.category && e.category !== 'Autre' && merchant(e.title) === key).sort((a, b) => b.date.localeCompare(a.date))[0];
  return same?.category || (/kebab|resto|restaurant|pizza|burger|tacos|café|sandwich/i.test(title) ? 'Restaurants' : /courses|lidl|carrefour|auchan|leclerc|intermarché/i.test(title) ? 'Courses' : /taxi|uber|train|métro|bus|essence|parking|navigo/i.test(title) ? 'Transport' : 'Autre');
}
function busy(r) { const a = toMin(r.time); return S.all('event').some(e => !e.allDay && e.start && eventOccursOn(e, r.date) && toMin(e.start) < a + 60 && (toMin(e.end) || toMin(e.start) + 60) > a); }
function info(r) {
  if (r.k === 'kg') return [`${num(r.kg, 1)} kg`, 'aujourd’hui'];
  if (r.k === 'sport') return [r.label, `${dur(r.minutes)}, calories estimées`];
  if (r.k === 'expense') return [r.title, `${r.sar ? r.sar + ', soit ' : ''}${eur(r.amount)}${r.sar ? ' (4 riyals pour 1 €)' : ''}, ${category(r.title)}`];
  if (r.k === 'event') return [r.title, `${when(r)} à ${r.time}${r.ask ? ', avec répétition' : busy(r) ? '. Tu as déjà quelque chose à cette heure.' : ''}`];
  if (r.k === 'meal') return [r.title, 'calories estimées, tu peux corriger'];
  return [r.title, r.ask ? 'je regarde la répétition en ajoutant' : when(r) + (r.time ? ' à ' + r.time : '')];
}
function preview() {
  const box = document.getElementById('addGot'), r = understand(document.getElementById('addText').value); if (!box) return;
  if (!r) { box.innerHTML = '<span class="muted">Dépense, repas, rendez-vous ou tâche : ça se range tout seul.</span>'; return; }
  const [a, b] = info(r);
  box.innerHTML = `${ART[DRAW[r.k]]()}<span class="ad-t"><b>${NAME[r.k]} : ${esc(a)}</b><small>${esc(b)}</small>${r.can.length > 1 ? `<span class="ch">${r.can.map(k => `<button type="button" data-action="add-as" data-k="${k}" aria-pressed="${k === r.k}">${NAME[k]}</button>`).join('')}</span>` : ''}</span>`;
}
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
export function addSheet() {
  forced = '';
  const td = today(), p = o => esc(JSON.stringify(o));
  openSheet(`<h2>Ajouter</h2>
    <form id="addForm" class="ad-f"><input id="addText" autocomplete="off" enterkeyhint="done" placeholder="kebab 8,50 €" aria-label="Que veux-tu ajouter ?"><label class="rd" aria-label="Photo d’un repas">${icon('camera', 22)}<input type="file" accept="image/*" data-change="h-photo" hidden></label>${Speech ? `<button type="button" class="rd" data-action="add-speak" aria-label="Dicter"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.500a2.700 2.700 0 0 0-2.700 2.700v5a2.700 2.700 0 0 0 5.400 0v-5A2.700 2.700 0 0 0 12 3.500zM6 11a6 6 0 0 0 12 0M12 17v3.500" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>` : ''}</form>
    <div id="addGot" class="ad-g" aria-live="polite"></div>
    <button class="btn big" type="submit" form="addForm">Ajouter</button>
    <p class="muted ad-l">Des exemples</p>
    <div class="ch">${['kebab 8,50 €', 'souvenir 40 riyals', '72,5 kg', 'dentiste jeudi 14h', '2 œufs et un café'].map(x => `<button type="button" data-action="add-ex">${x}</button>`).join('')}</div>
    <p class="muted ad-l">Ou remplir une fiche</p>
    <div class="ch"><button data-action="new" data-kind="task" data-preset="${p({ due: td })}">Tâche</button><button data-action="new" data-kind="event" data-preset="${p({ date: td })}">Rendez-vous</button><button data-action="new" data-kind="reminder">Rappel</button><button data-action="new" data-kind="expense">Dépense</button><button data-action="h-sport">Sport</button></div>`);
  preview();
  document.getElementById('addText').addEventListener('input', preview);
  document.getElementById('addForm').addEventListener('submit', e => { e.preventDefault(); save(); });
  setTimeout(() => document.getElementById('addText')?.focus(), 60);
}
let busyNow = false;
async function save() {
  const text = document.getElementById('addText').value.trim(), r = understand(text); if (!r || busyNow) return;
  busyNow = true; setTimeout(() => { busyNow = false; }, 700);
  closeSheet(); haptic();
  try {
    await withUndo(async () => {
      if (r.k === 'expense') { await S.save({ kind: 'expense', type: 'out', amount: r.amount, title: r.title, category: category(r.title), date: r.date }); return toast(`Dépense ajoutée : ${eur(r.amount)}`); }
      if (r.k === 'meal') return describeMeal(text);
      if (r.k === 'sport') return openWorkout(null, { sport: r.sport, minutes: r.minutes, date: today() });
      if (r.k === 'kg' || r.ask || (r.k === 'task' && forced !== 'task' && !r.dated && !r.time)) return smartAdd(text);
      if (r.k === 'event') { await S.save({ kind: 'event', type: 'rdv', title: r.title, date: r.date, allDay: false, start: r.time, end: fromMin(Math.min(1439, toMin(r.time) + 60)), remind: '30' }); return toast(`Rendez-vous ajouté : ${when(r)} à ${r.time}`); }
      await S.save({ kind: 'task', title: r.title, due: r.date, time: r.time || null, priority: 'normale', done: false }); toast(`Tâche ajoutée : ${when(r)}`);
    });
  } catch (e) { console.error(e); toast('Ajout impossible : ' + (e.message || e)); }
}
register({
  'add-as': el => { forced = el.dataset.k; preview(); document.getElementById('addText').focus({ preventScroll: true }); return false; },
  'add-ex': el => { forced = ''; const i = document.getElementById('addText'); i.value = el.textContent; preview(); return false; },
  'add-speak': el => {
    const rec = new Speech(), i = document.getElementById('addText'); rec.lang = 'fr-FR'; rec.interimResults = true;
    const off = () => el.classList.remove('on');
    rec.onresult = e => { i.value = [...e.results].map(x => x[0].transcript).join(' '); preview(); };
    rec.onend = off; rec.onerror = () => { off(); toast('La dictée n’est pas disponible ici : utilise le micro de ton clavier'); i.focus(); };
    try { rec.start(); el.classList.add('on'); } catch { rec.onerror(); }
    return false;
  },
});
