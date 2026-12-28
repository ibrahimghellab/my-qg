// Demande à ton QG : une question en français, une réponse calculée à partir de tes données.
import { periodIn, rangeOf, understand } from '../../domain/ask.js';
import { ai } from '../../data/functions.js';
import { ls, today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { TOPICS } from '../../ui/ask.js';
import { esc, icon } from '../../ui/dom.js';
import { busy, on } from '../../ui/hooks.js';
import { backLink, hero, section } from '../../ui/kit.js';
import { module, parseRoute, route } from '../../ui/router.js';

const KEY = 'qg-demandes', job = busy();
let cur = null; // { q, a }
const past = () => ls.get(KEY, []);

/** La réponse à une question comprise : le sujet, la période, et ce qui est cherché. */
function reply(q, id, p, what = '') {
  const t = TOPICS.find(x => x.id === id); if (!t) return null;
  try { return t.answer({ text: q, what, range: rangeOf(p, today(), t.period) }); } catch (e) { console.warn('question', id, e); return null; }
}
async function ask(q) {
  const u = understand(q, TOPICS), t = TOPICS.find(x => x.id === u.topic), local = () => u.topic ? reply(q, u.topic, periodIn(q, today(), { past: !!t.past })) : null;
  let a = u.sure ? local() : null;
  if (!a && S.session && navigator.onLine) {
    const r = await ai('ask', { q, today: today(), topics: TOPICS.map(({ id, d }) => ({ id, d })) }).catch(() => null);
    if (r) { const x = TOPICS.find(y => y.id === r.topic), own = periodIn(q, today(), { past: !!x?.past }); a = x ? reply(q, r.topic, own.period ? own : r, r.what) : null; }
    else a = local();
  } else if (!a) a = local();
  cur = { q, a }; if (a) ls.set(KEY, [q, ...past().filter(x => x !== q)].slice(0, 6));
}
const examples = () => { const l = TOPICS.map(t => t.ex), d = new Date().getDate(); return Array.from({ length: 5 }, (_, i) => l[(d * 3 + i * 3) % l.length]).filter((x, i, a) => a.indexOf(x) === i); };
const chip = q => `<button data-action="qr-go" data-q="${esc(q)}">${esc(q)}</button>`;
const form = q => `<form class="ask" id="askForm"><input id="askText" autocomplete="off" enterkeyhint="search" placeholder="Pose ta question" aria-label="Ta question" value="${esc(q)}"><button class="btn" aria-label="Demander">${icon('chev-r', 20)}</button></form>`;

function render(arg) {
  if (arg && cur?.arg !== arg) { cur = { q: arg, a: null, arg }; setTimeout(() => go(arg, arg)); }
  const a = cur?.a, wait = job.on('ask'), back = backLink();
  if (!cur && !wait) return back + form('') + section('Par exemple', `<div class="k-chips ask-ex">${examples().map(chip).join('')}</div>`) + (past().length ? section('Tes dernières questions', `<div class="k-chips ask-ex">${past().map(chip).join('')}</div>`) : '')
    + '<p class="hint">La réponse vient de tes données, calculée par l’appli. Si la question n’est pas claire, seule ta phrase est envoyée à Gemini (Google) pour la comprendre, jamais tes données.</p>';
  let html = back + form(cur?.q || '');
  if (wait) return html + '<p class="k-lead">Je cherche…</p>';
  if (a?.big) html = back + hero({ value: a.big, sub: a.sub }) + form(cur.q) + (a.rows.filter(Boolean).length ? section('En détail', `<dl class="ask-l">${a.rows.filter(Boolean).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`) : '');
  else html += section(a?.none ? 'Pas de réponse' : 'Je ne sais pas', `<p>${esc(a?.none || 'Je réponds seulement avec ce qui est noté ici : dépenses, repas, agenda, cours, salle, wird, listes… Je ne donne pas d’avis et je ne relie pas deux sujets.')}</p>`);
  return html + (a?.href ? `<a class="btn big" href="${a.href}">${esc(a.go)}</a>` : '') + section('Autre question', `<div class="k-chips ask-ex">${examples().filter(x => x !== cur.q).slice(0, 4).map(chip).join('')}</div>`);
}
async function go(q, arg = null) { q = q.trim(); if (!q) return; cur = { q, a: null, arg }; await job.run('ask', () => ask(q)); if (cur) cur.arg = arg; }
document.addEventListener('submit', e => { if (e.target.id !== 'askForm') return; e.preventDefault(); const i = document.getElementById('askText'), q = i.value; i.blur(); go(q, parseRoute().arg || null); });
register({ 'qr-go': el => { go(el.dataset.q, parseRoute().arg || null); return false; } }, { noUndo: true });
on('leave', () => { if (!job.on('ask')) cur = null; });
route('demander', { title: 'Demande à ton QG', render });
module('demander', { group: 'Organisation', ic: 'search', title: 'Demander', order: 60, sub: () => 'une question sur tes données' });
