// Écran Modules : les tuiles épinglées puis la liste. Chaque écran déclare sa tuile avec module() (router.js).
import { ls } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { ART, FAMILY, paint } from '../../ui/art.js';
import { esc, icon, isTable } from '../../ui/dom.js';
import { modules, route } from '../../ui/router.js';
import { openSheet } from '../../ui/sheet.js';

const GROUPS = ['Argent', 'Corps', 'Travail et études', 'Foi', 'Organisation', 'Autres'];
const DEFAULT_PINS = ['sante', 'salle', 'offres', 'budget'];
const visible = () => modules.filter(m => m.show()).map(m => ({ ...m, subText: m.sub(), badgeText: m.badge() }));

/* Présentation Table : une tuile de couleur par module, et une recherche dans toute l'appli. */
const DRAW = { sante: 'kcal', etudes: 'exam', abonnements: 'budget' }, plain = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const EXTRA = [['Widget iPhone', 'widget'], ['Horaires du Ramadan', 'ramadan/horaires'], ['Agenda', 'calendrier'], ['Mes calendriers', 'calendriers'], ['Tâches', 'taches'], ['Objectifs', 'quotidien/objectifs'], ['Habitudes et routines', 'quotidien/routines'], ['Rappels', 'quotidien/rappels'], ['Planifier ma journée', 'planifier'], ['Le tour du jour', 'tour'], ['Opérations', 'budget/operations'], ['Prélèvements et abonnements', 'abonnements'], ['Envies', 'budget/envies'], ['Rapport du mois', 'budget/bilan'], ['Je mange quoi ?', 'manger'], ['Plan du rapport d’alternance', 'journal/rapport'], ['Découper un rendu', 'decouper'], ['Fiches depuis un cours', 'fabriquer'], ['Médicaments', 'sante/medicaments'], ['Poids', 'sante/poids'], ['Objectif calories et profil', 'sante/profil'], ['Exercices', 'salle/exercices'], ['Historique des séances', 'salle/historique'], ['Mes élèves', 'offres/eleves'], ['Paie Complétude', 'offres/paie'], ['Évaluations', 'etudes/evaluations'], ['Notes et moyennes', 'etudes/notes'], ['Emploi du temps', 'etudes/planning'], ['Cours', 'etudes/cours'], ['Fiches de révision', 'etudes/fiches'], ['Minuteur de travail', 'etudes/focus'], ['Moodle et MyEfrei, comptes école', 'ecole'], ['Douas', 'omra/douas'], ['Réglages, thème, notifications', 'reglages']];
const LINK = { task: ['Tâche', () => ''], event: ['Rendez-vous', () => ''], list: ['Liste', i => '#liste/' + i.id], course: ['Cours', i => '#cours/' + i.id], exam: ['Évaluation', i => '#eval/' + i.id], deadline: ['Papiers', () => ''], qa: ['Question', () => '#questions'], subscription: ['Prélèvement', () => ''], expense: ['Dépense', () => ''], habit: ['Habitude', () => ''], reminder: ['Rappel', () => ''], goal: ['Objectif', () => ''] };
function find(q) {
  const w = plain(q).split(/\s+/).filter(Boolean), hit = t => { const p = plain(t); return w.every(x => p.includes(x)); }; if (!w.length) return '';
  const pages = [...visible().map(m => [m.title, m.id]), ...EXTRA].filter(([t]) => hit(t)).map(([t, h]) => `<li><a class="row" href="#${h}"><span class="row-main"><span class="row-title">${esc(t)}</span><span class="row-meta">Écran</span></span>${icon('chev-r', 18)}</a></li>`);
  const items = S.all().filter(i => LINK[i.kind] && hit(i.title || i.name || i.question)).sort((a, b) => String(b.due || b.date || '').localeCompare(String(a.due || a.date || ''))).slice(0, 12).map(i => { const [k, f] = LINK[i.kind], h = f(i), main = `<span class="row-main"><span class="row-title">${esc(i.title || i.name || i.question)}</span><span class="row-meta">${k}${i.done ? ', fait' : ''}</span></span>`; return `<li>${h ? `<a class="row" href="${esc(h)}">${main}${icon('chev-r', 18)}</a>` : `<button class="row" data-action="edit" data-id="${esc(i.id)}">${main}${icon('chev-r', 18)}</button>`}</li>`; });
  const ask = w.length > 1 ? `<li><a class="row" href="#demander/${encodeURIComponent(q.trim())}"><span class="row-main"><span class="row-title">Demander : « ${esc(q.trim())} »</span><span class="row-meta">Réponse calculée avec tes données</span></span>${icon('chev-r', 18)}</a></li>` : '';
  return pages.length + items.length || ask ? `<ul class="list">${ask}${pages.join('')}${items.join('')}</ul>` : '<p class="empty">Rien trouvé. Essaie avec un autre mot.</p>';
}
let query = '';
function renderTiles() {
  const mods = visible();
  const tile = m => { const v = m.value?.() || '', a = ART[DRAW[m.id] || m.id]; return `<a class="mt" href="#${m.id}" style="${paint(FAMILY[m.id])}"${m.badgeText || m.alert?.() ? ' data-dot' : ''}><span class="mt-t">${esc(m.title)}</span>${a ? a() : ''}${v ? `<b${v.length > 6 ? ' class="long"' : ''}>${esc(v)}</b>` : ''}<span class="mt-s">${esc(m.subText)}</span></a>`; };
  return `<label class="find">${icon('search', 20)}<input id="modFind" type="search" autocomplete="off" placeholder="Chercher partout" aria-label="Chercher dans l’appli" value="${esc(query)}"></label><div id="modHits">${find(query)}</div>
    <div id="modAll"${query ? ' hidden' : ''}>${GROUPS.map(g => [g, mods.filter(m => (m.group || 'Autres') === g)]).filter(([, l]) => l.length).map(([g, l]) => `<h3 class="mt-g">${esc(g)}</h3><div class="mt-r">${l.map(tile).join('')}</div>`).join('')}
    <a class="mt mt-w" href="#reglages" style="${paint(FAMILY.reglages)}"><span class="mt-t">Réglages</span>${ART.reglages()}<span class="mt-s">${esc(S.session ? 'Thème, synchro, notifications' : 'Thème, notifications, données')}</span></a></div>`;
}
document.addEventListener('input', e => { if (e.target.id !== 'modFind') return; query = e.target.value; document.getElementById('modHits').innerHTML = find(query); document.getElementById('modAll').hidden = !!query.trim(); });

function renderModules() {
  if (isTable()) return renderTiles();
  const mods = visible();
  // Chaque module en tuile vivante : son chiffre clé du moment, une ligne de contexte, un point s'il demande de l'attention.
  const tile = m => { const v = m.value?.() || ''; return `<a class="mod-live" href="#${m.id}">${m.badgeText || m.alert?.() ? '<i class="ml-dot"></i>' : ''}<span class="k-tl">${icon(m.ic, 16)}${esc(m.title)}</span>${v ? `<b class="ml-v">${esc(v)}</b>` : ''}<span class="ml-s${v ? '' : ' big'}">${esc(m.subText)}</span></a>`; };
  return GROUPS.map(g => [g, mods.filter(m => (m.group || 'Autres') === g)]).filter(([, ms]) => ms.length).map(([g, ms]) => `<div class="mod-label">${esc(g)}</div><div class="mod-grid">${ms.map(tile).join('')}</div>`).join('')
    + `<div class="menu" style="margin-top:14px"><a class="menu-item" href="#reglages"><span class="mi-ic">${icon('settings', 20)}</span><span class="row-main"><span class="row-title">Réglages</span><span class="row-meta">${esc(S.session ? `Thème, synchro · ${S.session.user.email}` : 'Thème, notifications, données')}</span></span>${icon('chev-r', 18)}</a></div>`;
}

function pinsSheet() {
  const pins = ls.get('qg-pins', DEFAULT_PINS);
  openSheet(`<h2>Modules épinglés</h2><p class="muted">Ils s'affichent en grandes tuiles en haut de Modules, dans cet ordre.</p>
    <ul class="list">${visible().map(m => `<li class="row"><span class="row-main"><span class="row-title">${esc(m.title)}</span></span><button class="switch" role="switch" aria-checked="${pins.includes(m.id)}" aria-label="Épingler ${esc(m.title)}" data-action="mod-pin" data-id="${m.id}"></button></li>`).join('')}</ul>
    <div class="acts"><button class="btn" data-action="close-sheet">Terminé</button></div>`);
}

route('plus', { title: 'Modules', render: renderModules });
window.addEventListener('hashchange', () => { if (/^#?plus$/.test(location.hash)) query = ''; });

register({
  'mod-pins': () => pinsSheet(),
  'mod-pin': el => { const p = ls.get('qg-pins', DEFAULT_PINS), id = el.dataset.id; ls.set('qg-pins', p.includes(id) ? p.filter(x => x !== id) : [...p, id]); pinsSheet(); },
});
