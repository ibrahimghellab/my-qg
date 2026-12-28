// Kit de composants partagés par tous les écrans : une seule façon d'écrire un en-tête, un chiffre clé,
// une section, une ligne, des onglets. Les styles correspondants sont dans css/app.css (« kit »).
import { esc, icon } from './dom.js';

export const exChip = it => it.example ? '<span class="ex">exemple</span>' : '';

export const emptyBox = (title, text, acts = '') => `<div class="welcome"><h3>${esc(title)}</h3><p>${esc(text)}</p>${acts ? `<div class="acts">${acts}</div>` : ''}</div>`;
export const newBtn = (kind, label, preset) => `<button class="btn" data-action="new" data-kind="${kind}"${preset ? ` data-preset="${esc(JSON.stringify(preset))}"` : ''}>${icon('plus', 18)}${esc(label)}</button>`;

/** Lien retour (par défaut vers Modules). */
export const backLink = (href = '#plus', label = 'Modules') => `<a class="back" href="${href}">${icon('chev-l', 16)}${esc(label)}</a>`;

/** Grand chiffre en tête d'écran : { eyebrow, value, unit, sub, tone: 'good'|'warn'|'bad', extra } (sub et extra en HTML). */
export const hero = ({ eyebrow = '', value, unit = '', sub = '', tone = '', extra = '' }) =>
  `<section class="k-hero${tone ? ' t-' + tone : ''}">${eyebrow ? `<span class="k-eyebrow">${esc(eyebrow)}</span>` : ''}
    <div class="k-big"><b class="k-num">${esc(value)}</b>${unit ? `<span class="k-unit">${esc(unit)}</span>` : ''}</div>${sub ? `<p class="k-sub">${sub}</p>` : ''}${extra}</section>`;

/** Section titrée : section('Avant ta paie', body, { right, n }) ; right = HTML (lien, bouton). */
export const section = (title, body, { right = '', n = '', cls = '' } = {}) =>
  `<section class="panel${cls ? ' ' + cls : ''}"><div class="panel-h"><h3>${esc(title)}</h3>${n !== '' ? `<span class="n">${esc(String(n))}</span>` : ''}${right}</div>${body}</section>`;

/** Ligne de liste : { ic, title, meta, right, rightSub, href, action, data, tone } (meta/right en HTML). */
export function row({ ic = '', title, meta = '', right = '', rightSub = '', href = '', action = '', data = {}, tone = '' }) {
  const attrs = Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
  const main = `${ic ? `<span class="k-ic">${icon(ic, 18)}</span>` : ''}<span class="row-main"><span class="row-title">${esc(title)}</span>${meta ? `<span class="row-meta">${meta}</span>` : ''}</span>${right !== '' ? `<span class="k-right${tone ? ' t-' + tone : ''}"><b class="mono">${right}</b>${rightSub ? `<small>${rightSub}</small>` : ''}</span>` : ''}`;
  if (href) return `<li><a class="row k-row" href="${href}">${main}</a></li>`;
  if (action) return `<li><button class="row k-row" data-action="${action}"${attrs}>${main}</button></li>`;
  return `<li class="row k-row">${main}</li>`;
}
export const list = rows => `<ul class="list k-list">${rows.join('')}</ul>`;

/** Onglets en segments, liés à des routes : tabs([['budget', 'Aperçu'], ['budget/operations', 'Opérations']], active). */
export const tabs = (items, active) => `<nav class="k-tabs" aria-label="Sections">${items.map(([href, label, n]) => `<a href="#${href}"${href === active ? ' aria-current="page"' : ''}>${esc(label)}${n ? ` <span class="k-dot">${esc(String(n))}</span>` : ''}</a>`).join('')}</nav>`;

/** Jauge horizontale avec repère optionnel (ex. où tu devrais en être). */
export const gauge = (p, { mark = null, tone = '' } = {}) =>
  `<span class="k-gauge"><i class="${tone ? 't-' + tone : ''}" style="width:${Math.max(0, Math.min(100, p * 100)).toFixed(1)}%"></i>${mark != null ? `<em style="left:${Math.max(0, Math.min(100, mark * 100)).toFixed(1)}%"></em>` : ''}</span>`;

/** Encadré d'information : note('alert', 'texte HTML', 'warn'). */
export const note = (ic, html, tone = '') => `<div class="k-note${tone ? ' t-' + tone : ''}">${icon(ic, 18)}<span>${html}</span></div>`;

/** Petites barres verticales (7 jours…) : [{ label, v, today }] ; limit = repère pointillé (ex. budget moyen par jour). */
export function minibars(items, limit = 0) {
  const max = Math.max(limit * 1.4, ...items.map(x => x.v), 1), h = v => (v / max * 100).toFixed(1);
  return `<div class="k-bars">${items.map(x => `<div class="k-bar${x.today ? ' today' : ''}${limit && x.v > limit ? ' over' : ''}"><span class="k-bv">${x.v ? Math.round(x.v) : ''}</span><span class="k-bt"><i style="height:${x.v ? Math.max(4, h(x.v)) : 2}%"></i>${limit ? `<em style="bottom:${h(limit)}%"></em>` : ''}</span><span class="k-bl">${esc(x.label)}</span></div>`).join('')}</div>`;
}

/** Tuiles 2 colonnes : [{ href, ic, color, label, value, sub, tone, dot }] (value/sub en texte). */
export const tiles = items => `<div class="k-tiles">${items.map(t => `<a class="k-tile${t.tone ? ' t-' + t.tone : ''}" href="${t.href}">${t.dot ? '<i class="k-tdot"></i>' : ''}<span class="k-tl"${t.color ? ` style="--c:${t.color}"` : ''}>${icon(t.ic, 15)}${esc(t.label)}</span><b class="k-tv">${esc(t.value)}</b><span class="k-ts">${esc(t.sub || '')}</span></a>`).join('')}</div>`;
