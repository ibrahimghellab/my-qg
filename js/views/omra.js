// Module Omra : les étapes dans l'ordre, un compteur de tours, les douas et les achats.
// Les contenus viennent des listes dont le nom contient « Omra » ; l'avancement est dans l'élément « omra ».
import * as S from '../store.js';
import { esc, icon, plural } from '../util.js';
import { register } from '../actions.js';
import { route, module } from '../router.js';
import { confirmSheet } from '../ui.js';
import { backLink, section, row, list, note } from './kit.js';
import { emptyBox } from './common.js';
import { groupsOf, itemText, omraLists } from './lists.js';

const st = () => ({ step: 0, tawaf: 0, sai: 0, done: false, ...(S.get('omra') || {}) });
const put = patch => S.save({ ...(S.get('omra') || {}), id: 'omra', kind: 'omra', ...patch });
const duaList = () => omraLists().find(l => l.noCheck) || omraLists().find(l => /doua/i.test(l.title || ''));
const shopLists = () => omraLists().filter(l => l !== duaList());
const AFTER = /7 tours|zamzam|sortant de la mosquée/i; // douas du tawaf qui viennent après les tours

const STEPS = [
  { id: 'ihram', t: 'Ihram', s: 'Avant et au miqat', grp: /ihram/i,
    todo: ['Lave-toi et mets ton ihram. Pas de parfum sur les vêtements d’ihram.', 'Au miqat, formule ton intention, puis répète la talbiya jusqu’au début du tawaf.', 'En état d’ihram : pas de parfum, pas de cheveux ni d’ongles coupés, pas de rapports ni de chasse. Hommes : tête découverte et pas de vêtements cousus.'] },
  { id: 'tawaf', t: 'Tawaf', s: '7 tours de la Kaaba', count: 'tawaf', grp: /tawaf/i, not: AFTER,
    todo: ['Aie tes ablutions. La Kaaba reste à ta gauche.', 'Commence et finis chaque tour à la Pierre Noire. De loin, fais un signe de la main en disant « Allahou Akbar ».', 'Hommes : épaule droite découverte, et pas rapide sur les 3 premiers tours si la foule le permet.', 'Il n’y a pas de doua fixée par tour : dis ce que tu veux.'] },
  { id: 'priere', t: 'Prière et Zamzam', s: '2 rakaat', grp: /tawaf/i, only: AFTER,
    todo: ['Recouvre ton épaule droite.', 'Prie 2 rakaat derrière la station d’Ibrahim si c’est possible, sinon n’importe où dans la mosquée.', 'Bois de l’eau de Zamzam, puis va vers Safa.'] },
  { id: 'sai', t: 'Sa’y', s: '7 trajets entre Safa et Marwa', count: 'sai', grp: /sa.y/i,
    todo: ['Commence à Safa. Safa vers Marwa compte pour 1, Marwa vers Safa compte pour 2. Tu finis à Marwa.', 'Sur Safa et sur Marwa, tourne-toi vers la Kaaba et fais tes douas.', 'Hommes : pas rapide entre les repères verts.'] },
  { id: 'cheveux', t: 'Cheveux', s: 'Fin de l’ihram',
    todo: ['Hommes : rase-toi la tête, ou raccourcis tous les cheveux. Femmes : coupe la longueur d’un bout de doigt.', 'Ta Omra est finie, l’ihram aussi.'] },
];
const cur = () => Math.min(st().step, STEPS.length - 1);
const enc = encodeURIComponent;

/* ---------- compteur ---------- */
const COUNT = { tawaf: { one: 'Tour', end: 'Tour terminé', all: '7 tours faits' }, sai: { one: 'Trajet', end: 'Trajet terminé', all: '7 trajets faits' } };
const way = n => n % 2 ? 'de Marwa vers Safa' : 'de Safa vers Marwa';
const countText = k => { const n = st()[k], c = COUNT[k]; return n >= 7 ? c.all : `${c.one} ${n + 1} sur 7`; };
function counter(k) {
  const n = st()[k], c = COUNT[k];
  return `<section class="om-count"><span class="om-dots" aria-hidden="true">${Array.from({ length: 7 }, (_, i) => `<i class="${i < n ? 'on' : i === n ? 'cur' : ''}"></i>`).join('')}</span>
    <b class="om-big">${esc(countText(k))}</b>${k === 'sai' && n < 7 ? `<span class="muted">${way(n)}</span>` : ''}
    <div class="om-acts">${n ? `<button class="btn ghost big" data-action="omra-count" data-k="${k}" data-d="-1">Annuler 1</button>` : ''}${n < 7 ? `<button class="btn big om-plus" data-action="omra-count" data-k="${k}" data-d="1">${icon('check', 20)} ${c.end}</button>` : ''}</div></section>`;
}
/** Le compteur reste sous la main pendant la lecture des douas. */
function bar() {
  const x = st(), s = STEPS[cur()];
  if (x.done || !s.count) return '';
  const n = x[s.count];
  return `<div class="om-bar"><a href="#omra/etape/${s.id}"><b>${esc(s.t)}</b><span>${esc(countText(s.count))}${s.count === 'sai' && n < 7 ? ' · ' + way(n) : ''}</span></a>${n < 7 ? `<button class="btn" data-action="omra-count" data-k="${s.count}" data-d="1">${icon('check', 18)} ${COUNT[s.count].end}</button>` : `<a class="btn" href="#omra/etape/${s.id}">Suite</a>`}</div>`;
}

/* ---------- douas ---------- */
const cards = es => `<ul class="list om-duas">${es.map(x => `<li class="row"><span class="row-main">${itemText(x.t)}</span></li>`).join('')}</ul>`;
function stepDuas(s) {
  const l = duaList(); if (!l || !s.grp) return [];
  return (l.entries || []).filter(x => s.grp.test(x.g || '') && !(s.not && s.not.test(x.t.split('\n')[0])) && (!s.only || s.only.test(x.t.split('\n')[0])));
}
const isRite = g => STEPS.some(s => s.grp?.test(g));
const short = g => g.replace(/^\d+\.\s*/, '');
const isBook = g => /livret/i.test(g);
function renderDuas(name) {
  const l = duaList(); if (!l) return backLink('#omra', 'Omra') + emptyBox('Pas encore de douas', 'Crée une liste « Douas – Omra » dans Listes.');
  const v = (l.views || []).find(x => x.name === name), gs = v ? v.groups : groupsOf(l).filter(g => g === name);
  return `${backLink('#omra', 'Omra')}<div class="course-head"><h2>${esc(short(name))}</h2></div>
    ${v ? `<nav class="om-jump" aria-label="Aller à">${gs.map((g, i) => `<button class="btn ghost sm" data-action="omra-jump" data-i="${i}">${esc(short(g))}</button>`).join('')}</nav>` : ''}
    ${gs.map((g, i) => { const es = (l.entries || []).filter(x => x.g === g); return es.length ? `${v ? `<h3 class="li-sec" id="om-s${i}">${esc(short(g))}</h3>` : ''}<section class="panel">${cards(es)}</section>` : ''; }).join('')}${bar()}`;
}

/* ---------- étape ---------- */
function renderStep(id) {
  const i = Math.max(0, STEPS.findIndex(s => s.id === id)), s = STEPS[i], x = st(), here = !x.done && i === cur(), es = stepDuas(s);
  const l = duaList(), perso = l?.views?.find(v => !v.groups.some(isBook));
  return `${backLink('#omra', 'Omra')}
    <div class="course-head"><div><span class="muted small">Étape ${i + 1} sur ${STEPS.length}</span><h2>${esc(s.t)}</h2></div></div>
    ${s.count ? counter(s.count) : ''}
    ${section('À faire', `<ul class="om-todo">${s.todo.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`)}
    ${es.length ? section('Douas de cette étape', cards(es)) : ''}
    ${s.count && perso ? `<div class="menu"><a class="menu-item" href="#omra/douas/${enc(perso.name)}"><span class="mi-ic">${icon('note', 20)}</span><span class="row-main"><span class="row-title">Mes douas perso</span><span class="row-meta">Le compteur reste affiché en bas</span></span>${icon('chev-r', 18)}</a></div>` : ''}
    <div class="om-next">${here ? `<button class="btn big" data-action="omra-next">${i === STEPS.length - 1 ? 'Ma Omra est finie' : `Étape faite : passer à « ${esc(STEPS[i + 1].t)} »`}</button>` : !x.done ? `<button class="btn ghost" data-action="omra-goto" data-i="${i}">Je suis à cette étape</button>` : ''}</div>`;
}

/* ---------- achats ---------- */
function renderShop(id) {
  const l = S.get(id); if (!l || l.deleted) return backLink('#omra', 'Omra') + emptyBox('Liste introuvable', '');
  const e = (l.entries || []).map((x, i) => ({ ...x, i })), names = [...groupsOf(l), ''];
  const line = x => `<li class="row${x.d ? ' done' : ''}"><button class="check${x.d ? ' on' : ''}" data-action="list-toggle" data-id="${esc(id)}" data-i="${x.i}" aria-label="${esc(x.t)}">${icon('check', 14)}</button><span class="row-main"><span class="row-title">${esc(x.t)}</span></span></li>`;
  return `${backLink('#omra', 'Omra')}<div class="course-head"><h2>${esc(place(l))}</h2><a class="btn ghost sm" href="#liste/${enc(id)}">Modifier</a></div>
    <form class="quick" data-quick="list" data-id="${esc(id)}"><input id="quickList" placeholder="Ajouter un achat…" enterkeyhint="done" autocomplete="off" aria-label="Ajouter un achat"><button class="btn" aria-label="Ajouter">${icon('plus', 18)}</button></form>
    ${names.map(g => { const r = e.filter(x => (x.g || '') === g).sort((a, b) => (a.d ? 1 : 0) - (b.d ? 1 : 0)); return r.length ? section(g || 'Autres', `<ul class="list">${r.map(line).join('')}</ul>`, { n: r.filter(x => !x.d).length || '' }) : ''; }).join('')}`;
}
const place = l => { const t = (l.title || '').replace(/omra/i, '').replace(/^[\s–—:·-]+|[\s–—:·-]+$/g, ''); return t ? t[0].toUpperCase() + t.slice(1) : 'Achats'; };

/* ---------- accueil ---------- */
function renderHome() {
  const x = st(), c = cur(), l = duaList(), gs = l ? groupsOf(l) : [], count = g => (l.entries || []).filter(e => e.g === g).length;
  const link = (name, title, meta, ic = 'note') => row({ ic, title, meta, href: `#omra/douas/${enc(name)}`, right: icon('chev-r', 18) });
  const views = l?.views || [], inBook = gs.filter(isBook), mine = gs.filter(g => !isRite(g) && !isBook(g));
  const started = x.step > 0 || x.tawaf > 0, s = STEPS[c];
  const steps = STEPS.map((p, i) => {
    const ok = x.done || i < c, now = !x.done && i === c;
    return `<li><a class="om-step${ok ? ' ok' : ''}${now ? ' now' : ''}" href="#omra/etape/${p.id}"><i>${ok ? icon('check', 14) : i + 1}</i><span class="row-main"><span class="row-title">${esc(p.t)}</span><span class="row-meta">${esc(now && p.count ? countText(p.count) : p.s)}</span></span>${icon('chev-r', 18)}</a></li>`;
  }).join('');
  return `${backLink()}
    <section class="k-hero om-hero"><span class="k-eyebrow">${x.done ? 'Terminée' : started ? 'En cours' : 'Prochaine étape'}</span>
      <h2>${x.done ? 'Qu’Allah accepte ta Omra' : esc(s.t)}</h2><p class="k-sub">${x.done ? 'Tes douas et tes achats restent ci-dessous.' : esc(s.count ? countText(s.count) : s.s)}</p>
      <div class="acts">${x.done ? '<button class="btn ghost" data-action="omra-reset">Commencer une autre Omra</button>' : `<a class="btn big" href="#omra/etape/${s.id}">${started ? 'Continuer' : 'Commencer'}</a>`}</div></section>
    ${section('Les étapes', `<ol class="om-steps">${steps}</ol>`, { right: started && !x.done ? '<button class="link" data-action="omra-reset">Recommencer</button>' : '' })}
    ${l ? section('Mes douas', list([...views.filter(v => !v.groups.some(isBook)).map(v => link(v.name, v.name, `${v.groups.reduce((a, g) => a + count(g), 0)} à la suite`)), ...mine.map(g => link(g, short(g), plural(count(g), 'doua')))])) : note('note', 'Crée une liste « Douas – Omra » pour voir tes douas ici.')}
    ${inBook.length ? section('Le livret', list(inBook.map(g => link(g, short(g).replace(/^livret\s*:\s*/i, '').replace(/^./, m => m.toUpperCase()), plural(count(g), 'doua'))))) : ''}
    ${shopLists().length ? section('Achats', list(shopLists().map(b => { const e = b.entries || [], n = e.filter(y => !y.d).length; return row({ ic: 'list', title: place(b), meta: n ? `${n} à acheter` : e.length ? 'Tout est acheté' : 'Vide', href: `#omra/achats/${enc(b.id)}`, right: icon('chev-r', 18) }); }))) : ''}`;
}

function render(arg) {
  const k = arg.indexOf('/'), a = k < 0 ? arg : arg.slice(0, k), b = k < 0 ? '' : arg.slice(k + 1);
  return a === 'etape' ? renderStep(b) : a === 'douas' ? renderDuas(b) : a === 'achats' ? renderShop(b) : renderHome();
}
/** Pour l'accueil : la Omra en cours, sinon null. */
export const omraNow = () => { const x = st(), s = STEPS[cur()]; return !x.done && (x.step > 0 || x.tawaf > 0) ? { title: `Omra : ${s.t}`, sub: s.count ? countText(s.count) : s.s, href: `#omra/etape/${s.id}` } : null; };

route('omra', { title: 'Omra', render });
module('omra', { group: 'Foi', ic: 'moon', title: 'Omra', order: 38, show: () => !!S.get('omra') || omraLists().length > 0,
  value: () => st().done ? 'Finie' : `${cur() + 1} / ${STEPS.length}`, sub: () => st().done ? 'douas et achats' : STEPS[cur()].t });

let last = 0; // deux appuis trop proches ne comptent qu'une fois
register({
  'omra-count': async el => {
    const k = el.dataset.k, d = +el.dataset.d; if (!COUNT[k]) return;
    if (d > 0 && Date.now() - last < 1500) return;
    if (d > 0) last = Date.now(); else last = 0;
    const i = STEPS.findIndex(s => s.count === k), x = st();
    await put({ [k]: Math.max(0, Math.min(7, x[k] + d)), ...(d > 0 && x.step < i ? { step: i } : {}) });
  },
  'omra-next': async () => {
    const i = cur(), s = STEPS[i], x = st();
    if (s.count && x[s.count] < 7 && !(await confirmSheet('Passer à la suite ?', `Le compteur est à ${x[s.count]} sur 7.`, 'Passer', false))) return;
    if (i === STEPS.length - 1) { await put({ done: true }); location.hash = '#omra'; } else { await put({ step: i + 1 }); location.hash = `#omra/etape/${STEPS[i + 1].id}`; }
  },
  'omra-goto': async el => { await put({ step: +el.dataset.i, done: false }); },
  'omra-reset': async () => { if (await confirmSheet('Recommencer à la première étape ?', 'Les compteurs reviennent à zéro. Tes douas et tes achats ne changent pas.', 'Recommencer', false)) { await put({ step: 0, tawaf: 0, sai: 0, done: false }); location.hash = '#omra'; } },
  'omra-jump': el => document.getElementById('om-s' + el.dataset.i)?.scrollIntoView({ block: 'start' }),
});
