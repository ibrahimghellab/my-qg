// Listes : courses, idées, à lire…
import { plural } from '../../domain/format.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { ART } from '../../ui/art.js';
import { esc, icon } from '../../ui/dom.js';
import { kind } from '../../ui/kinds.js';
import { backLink, emptyBox, exChip, newBtn } from '../../ui/kit.js';
import { object } from '../../ui/objects.js';
import { quickForm } from '../../ui/quick.js';
import { module, route } from '../../ui/router.js';
import { openForm } from '../../ui/sheet.js';
import { href, itemText, sorted } from './blocks.js';
import { groupsOf, omraLists, plain } from './model.js';

kind('list', ['Nouvelle liste', 'Renommer la liste'], {
  label: 'liste', fem: true,
  fields: () => [{ k: 'title', label: 'Nom de la liste', required: true, full: true, placeholder: 'Ex. Courses, Idées de cadeaux, À lire' }, { k: 'noCheck', label: 'Liste à relire : ni cases à cocher, ni suppression', type: 'checkbox', full: true }],
  defaults: { entries: [] },
});
const openLists = () => { const o = omraLists(); return S.all('list').filter(l => !o.includes(l)); };

object('listes', { order: 90, t: 'Listes', col: 'orange', href: '#listes', ok: () => openLists().length > 0, get() {
  const l = openLists(), left = x => (x.entries || []).filter(e => !e.d).length;
  return { n: String(l.length), s: l.length > 1 ? 'listes en cours' : 'liste en cours', art: ART.listes(), more: l.slice(0, 3).map(x => `<a class="ln" href="#liste/${encodeURIComponent(x.id)}"><span>${esc(x.title)}</span><b>${left(x) || 'vide'}</b></a>`).join(''), act: ['Nouvelle liste', 'data-action="new" data-kind="list"'] };
} });
function renderLists() {
  const ls_ = plain().sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  let html = `${backLink()}<div class="toolbar">${newBtn('list', 'Nouvelle liste')}</div>`;
  if (omraLists().length) html += `<div class="menu" style="margin-bottom:14px"><a class="menu-item" href="#omra"><span class="mi-ic">${icon('moon', 20)}</span><span class="row-main"><span class="row-title">Omra</span><span class="row-meta">Étapes, douas et achats</span></span>${icon('chev-r', 18)}</a></div>`;
  if (!ls_.length) return html + emptyBox('Aucune liste', 'Liste de courses, idées de cadeaux, livres à lire, films à voir, choses à acheter pour l’appart…');
  return html + `<div class="menu">${ls_.map(l => { const e = l.entries || [], left = e.filter(x => !x.d).length; return `<a class="menu-item" href="#liste/${esc(l.id)}"><span class="mi-ic">${icon('list', 20)}</span><span class="row-main"><span class="row-title">${esc(l.title)} ${exChip(l)}</span><span class="row-meta">${l.noCheck && e.length ? plural(e.length, 'élément') : left ? plural(left, 'élément') + ' à faire' : e.length ? 'Tout est coché' : 'Vide'}</span></span>${icon('chev-r', 18)}</a>`; }).join('')}</div>`;
}
const cleanName = v => String(v || '').replace(/\//g, '-').trim();
// l.noCheck : liste à relire (douas, citations), sans case à cocher, ni suppression, ni compteur « à faire ».
const itemRows = (id, rows, ro) => `<ul class="list">${rows.map(x => `<li class="row${x.d ? ' done' : ''}">${ro ? '' : `<button class="check${x.d ? ' on' : ''}" data-action="list-toggle" data-id="${esc(id)}" data-i="${x.i}" aria-label="${esc(String(x.t).split('\n')[0])}">${icon('check', 14)}</button>`}<span class="row-main">${itemText(x.t)}</span>${ro ? '' : `<button class="iconbtn sm ghost" data-action="list-rm" data-id="${esc(id)}" data-i="${x.i}" aria-label="Retirer">${icon('x', 14)}</button>`}</li>`).join('')}</ul>`;
const quick = (id, g, ph) => `<form class="quick" data-quick="list" data-id="${esc(id)}"${g ? ` data-g="${esc(g)}"` : ''}><input id="quickList" placeholder="${esc(ph)}" enterkeyhint="done" autocomplete="off" aria-label="Ajouter un élément"><button class="btn" aria-label="Ajouter">${icon('plus', 18)}</button></form>`;

function renderList(arg) {
  const k = String(arg || '').indexOf('/');
  const id = k < 0 ? arg : arg.slice(0, k), grp = k < 0 ? '' : arg.slice(k + 1);
  const l = S.get(id);
  if (!l) return emptyBox('Liste introuvable', 'Elle a peut-être été supprimée.', '<a class="btn" href="#listes">Mes listes</a>');
  const e = (l.entries || []).map((x, i) => ({ ...x, i }));
  const groups = groupsOf(l);
  const clear = rows => rows.some(x => x.d) ? `<div class="toolbar"><button class="btn ghost sm" data-action="list-clear" data-id="${esc(id)}"${grp ? ` data-g="${esc(grp)}"` : ''}>Retirer les éléments cochés</button></div>` : '';

  // l.views : pages qui réunissent plusieurs sous-catégories à la suite, [{ name, groups }].
  const views = (l.views || []).map(v => ({ ...v, groups: v.groups.filter(g => groups.includes(g)) })).filter(v => v.groups.length);
  const view = views.find(v => v.name === grp);
  if (view) return `${backLink(href(id), l.title)}
      <div class="course-head"><h2>${esc(view.name)}</h2></div>
      ${view.groups.map(g => { const rows = sorted(e.filter(x => x.g === g)); return rows.length ? `<h3 class="li-sec">${esc(g)}</h3><section class="panel">${itemRows(id, rows, l.noCheck)}</section>` : ''; }).join('')}`;

  if (grp) {
    const rows = sorted(e.filter(x => x.g === grp));
    return `${backLink(href(id), l.title)}
      <div class="course-head"><h2>${esc(grp)}</h2><button class="btn ghost sm" data-action="list-group" data-id="${esc(id)}" data-g="${esc(grp)}">Modifier</button></div>
      ${quick(id, grp, 'Ajouter pour ' + grp + '…')}
      <section class="panel">${rows.length ? itemRows(id, rows, l.noCheck) : '<p class="empty">Rien pour l’instant. Ajoute un élément ci-dessus.</p>'}</section>${clear(rows)}`;
  }

  const loose = sorted(e.filter(x => !x.g));
  const viewMenu = views.length ? `<div class="menu li-views">${views.map(v => `<a class="menu-item" href="${href(id, v.name)}"><span class="mi-ic">${icon('list', 20)}</span><span class="row-main"><span class="row-title">${esc(v.name)}</span><span class="row-meta">${plural(e.filter(x => v.groups.includes(x.g)).length, 'élément')} à la suite</span></span>${icon('chev-r', 18)}</a>`).join('')}</div>` : '';
  const menu = groups.length ? `<div class="menu">${groups.map(g => { const r = e.filter(x => x.g === g), left = r.filter(x => !x.d).length; return `<a class="menu-item" href="${href(id, g)}"><span class="mi-ic">${icon('list', 20)}</span><span class="row-main"><span class="row-title">${esc(g)}</span><span class="row-meta">${l.noCheck && r.length ? plural(r.length, 'élément') : left ? plural(left, 'élément') + ' à faire' : r.length ? 'Tout est coché' : 'Vide'}</span></span>${icon('chev-r', 18)}</a>`; }).join('')}</div>` : '';
  return `${backLink('#listes', 'Listes')}
    <div class="course-head"><h2>${esc(l.title)}</h2><button class="btn ghost sm" data-action="edit" data-id="${esc(id)}">Renommer</button></div>
    ${viewMenu}${menu}
    <div class="toolbar"><button class="btn ghost sm" data-action="list-group" data-id="${esc(id)}">${icon('plus', 14)} Nouvelle sous-catégorie</button></div>
    ${quick(id, '', groups.length ? 'Ajouter hors catégorie…' : 'Ajouter…')}
    ${loose.length || !groups.length ? `<section class="panel">${loose.length ? itemRows(id, loose, l.noCheck) : '<p class="empty">Liste vide. Ajoute un élément ci-dessus.</p>'}</section>` : ''}${clear(loose)}
    ${l.noCheck ? '' : `<label class="toggle-row"><span>Afficher aussi dans Tâches</span><button class="switch" role="switch" aria-checked="${!!l.inTasks}" aria-label="Afficher aussi dans Tâches" data-action="list-tasks" data-id="${esc(id)}"></button></label>`}`;
}

function groupSheet(id, old) {
  const l = S.get(id); if (!l) return;
  openForm({
    title: old ? 'Modifier la sous-catégorie' : 'Nouvelle sous-catégorie',
    fields: [{ k: 'name', label: 'Nom', required: true, full: true, placeholder: 'Ex. Maman, Fruits, À lire cet été' }],
    values: { name: old || '' },
    onSubmit: async v => {
      const name = cleanName(v.name); if (!name) return;
      const cur = S.get(id), gs = groupsOf(cur);
      if (old) {
        await S.save({ ...cur, ...(cur.views ? { views: cur.views.map(v => ({ ...v, groups: v.groups.map(g => g === old ? name : g) })) } : {}), groups: gs.map(g => g === old ? name : g).filter((g, i, a) => a.indexOf(g) === i), entries: (cur.entries || []).map(x => x.g === old ? { ...x, g: name } : x) });
        location.hash = href(id, name);
      } else {
        if (!gs.includes(name)) await S.save({ ...cur, groups: [...gs, name] });
        location.hash = href(id, name);
      }
    },
    onDelete: old && !l.noCheck ? async () => {
      const cur = S.get(id);
      await S.save({ ...cur, groups: groupsOf(cur).filter(g => g !== old), entries: (cur.entries || []).filter(x => x.g !== old) });
      location.hash = href(id);
    } : null,
    deleteLabel: 'Supprimer avec ses éléments',
  });
}

route('listes', { title: 'Listes', render: renderLists, add: () => ({ kind: 'list', label: 'Nouvelle liste' }) });
route('liste', { title: 'Listes', render: renderList });
module('listes', { group: 'Organisation', ic: 'list', title: 'Listes', order: 90, value: () => plain().length ? String(plain().length) : '', sub: () => { const n = plain().length; return n ? plain().map(l => l.title).filter(Boolean).join(', ') : 'Courses, idées, à lire…'; } });

register({
  'list-toggle': async el => { const l = S.get(el.dataset.id); if (!l) return; const e = (l.entries || []).slice(); const i = +el.dataset.i; e[i] = { ...e[i], d: !e[i].d }; await S.save({ ...l, entries: e }); },
  'list-rm': async el => { const { id } = el.dataset, i0 = +el.dataset.i, l = S.get(id); if (!l) return; if (l.noCheck) return; const e = (l.entries || []).filter((_, i) => i !== i0); await S.save({ ...l, entries: e }); },
  'list-clear': async el => { const l = S.get(el.dataset.id), g = el.dataset.g || ''; if (l) await S.save({ ...l, entries: (l.entries || []).filter(x => !x.d || (x.g || '') !== g) }); },
  'list-tasks': async el => { const l = S.get(el.dataset.id); if (l) await S.save({ ...l, inTasks: !l.inTasks }); },
  'list-group': el => groupSheet(el.dataset.id, el.dataset.g || ''),
});

quickForm('list', async (title, f) => {
  const l = S.get(f.dataset.id); if (!l) return;
  // « Maman · abaya » ou « Maman : abaya » range l'élément dans la sous-catégorie si elle existe.
  let g = f.dataset.g || '', t = title;
  const m = !g && title.match(/^(.+?)\s*[·:]\s*(.+)$/), known = m && groupsOf(l).find(x => x.toLowerCase() === m[1].trim().toLowerCase());
  if (known) { g = known; t = m[2].trim(); }
  await S.save({ ...l, entries: [...(l.entries || []), g ? { t, d: false, g } : { t, d: false }] });
});
