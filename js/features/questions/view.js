// Questions religieuses : une petite base de tes recherches (question, réponse, source).
import { fmtShort, plural } from '../../domain/format.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc } from '../../ui/dom.js';
import { kind } from '../../ui/kinds.js';
import { emptyBox, newBtn } from '../../ui/kit.js';
import { module, route } from '../../ui/router.js';

kind('qa', ['Nouvelle question', 'Modifier la question'], {
  label: 'question', fem: true,
  fields: () => [
    { k: 'question', label: 'Question', type: 'textarea', rows: 2, required: true, full: true, placeholder: 'Ex. Peut-on rattraper la prière du witr le matin ?' },
    { k: 'answer', label: 'Réponse', type: 'textarea', rows: 8, full: true, optional: true, hint: 'Laisse vide pour la garder « à chercher ».' },
    { k: 'theme', label: 'Thème', list: () => qaThemes(), optional: true },
    { k: 'source', label: 'Source', optional: true, placeholder: 'Savant, livre, site…' },
    { k: 'url', label: 'Lien', optional: true, full: true, placeholder: 'https://…' },
  ],
  map: (v, item) => ({ ...v, updatedAt: Date.now(), date: item.date || new Date().toISOString().slice(0, 10) }),
});

const QA_THEMES = ['Prière', 'Purification', 'Jeûne', 'Zakat', 'Coran', 'Hadith', 'Croyance', 'Famille', 'Argent et travail', 'Alimentation', 'Comportement', 'Autre'];
const qaThemes = () => [...new Set([...QA_THEMES, ...S.all('qa').map(q => q.theme).filter(Boolean)])];
const items = () => S.all('qa').sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
let theme = 'all', qs = '';
const words = () => norm(qs).split(/\s+/).filter(Boolean);
const matches = q => { const t = norm([q.question, q.answer, q.source, q.theme].join(' ')); return words().every(w => t.includes(w)); };

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const para = s => esc(s).replace(/\n{2,}/g, '</p><p>').replace(/\n/g, '<br>');
const link = u => /^https?:\/\//.test(u || '') ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40))}</a>` : '';

function card(q) {
  const open = !q.answer;
  const hit = matches(q);
  return `<details class="qa${q.answer ? '' : ' todo'}" data-q="${esc(norm([q.question, q.answer, q.source, q.theme].join(' ')))}"${open || (hit && words().length) ? ' open' : ''}${hit ? '' : ' hidden'}>
    <summary><span class="qa-q">${esc(q.question)}</span><span class="row-meta">${q.theme ? `<span class="tag">${esc(q.theme)}</span>` : ''}${q.answer ? '' : '<span class="pill warn">à chercher</span>'}<span>${esc(fmtShort((q.date || '').slice(0, 10) || new Date(q.createdAt || Date.now()).toISOString().slice(0, 10)))}</span></span></summary>
    <div class="qa-a">${q.answer ? `<p>${para(q.answer)}</p>` : '<p class="muted">Pas encore de réponse. Note-la ici quand tu l’as trouvée.</p>'}
      ${q.source || q.url ? `<p class="qa-src">Source : ${esc(q.source || '')}${q.source && q.url ? ' · ' : ''}${link(q.url)}</p>` : ''}
      <div><button class="btn ghost sm" data-action="edit" data-id="${esc(q.id)}">Modifier</button></div></div></details>`;
}

function renderQuestions() {
  const all = items();
  if (!all.length) return emptyBox('Tes questions religieuses', 'Garde une trace de tes recherches : la question, la réponse trouvée et la source (savant, site, livre). Tu peux aussi noter une question à chercher plus tard.', newBtn('qa', 'Ajouter une question'));
  const used = qaThemes().filter(t => all.some(q => q.theme === t));
  const list = theme === 'all' ? all : theme === 'todo' ? all.filter(q => !q.answer) : all.filter(q => q.theme === theme);
  const todo = all.filter(q => !q.answer).length;
  const chip = (k, l) => `<button class="qa-chip" data-action="qa-theme" data-t="${esc(k)}" aria-pressed="${theme === k}">${esc(l)}</button>`;
  return `<div class="toolbar">${newBtn('qa', 'Nouvelle question')}</div>
    <input id="qaSearch" class="qa-search" type="search" value="${esc(qs)}" placeholder="Rechercher dans ${plural(all.length, 'question')}…" autocomplete="off">
    <div class="chips qa-chips">${chip('all', 'Toutes')}${todo ? chip('todo', `À chercher (${todo})`) : ''}${used.map(t => chip(t, t)).join('')}</div>
    <div class="qa-list">${list.map(card).join('') || '<p class="empty">Rien dans ce thème.</p>'}</div>
    <p class="empty qa-none"${list.some(matches) ? ' hidden' : ''}>Aucune question ne correspond.</p>`;
}

document.addEventListener('input', e => {
  if (e.target.id !== 'qaSearch') return;
  qs = e.target.value; const ws = words();
  let n = 0;
  document.querySelectorAll('.qa-list .qa').forEach(el => { const ok = ws.every(w => el.dataset.q.includes(w)); el.hidden = !ok; if (ok) { n++; if (ws.length) el.open = true; } });
  const none = document.querySelector('.qa-none'); if (none) none.hidden = n > 0;
});

register({ 'qa-theme': el => { theme = theme === el.dataset.t ? 'all' : el.dataset.t; },
});

route('questions', { title: 'Questions religieuses', render: renderQuestions, add: () => ({ kind: 'qa', label: 'Nouvelle question' }) });
module('questions', { group: 'Foi', ic: 'note', title: 'Questions', order: 60, value: () => S.all('qa').length ? String(S.all('qa').length) : '', sub: () => S.all('qa').length ? 'question, réponse, source' : 'Question, réponse, source' });
