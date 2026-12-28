// Budget : bilan du mois.
import { monthReview, monthsTrend } from '../../domain/finance.js';
import { eur, fmtDM, fmtMonth, monthKey } from '../../domain/format.js';
import { addMonths } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, icon } from '../../ui/dom.js';
import { gauge, list, row, section } from '../../ui/kit.js';
import { budgetTabs, catBadge, catCol, pct } from './blocks.js';
import { eurShort } from './model.js';

/* ================= Bilan du mois ================= */
let rvMonth = null;
export function renderReview() {
  const td = today(); rvMonth = rvMonth || (+td.slice(8) <= 5 ? addMonths(td.slice(0, 7) + '-01', -1).slice(0, 7) : monthKey(td));
  const rv = monthReview(S.all('expense'), rvMonth, td), cur = rv.partial;
  let html = budgetTabs('budget/bilan') + `<div data-swipe="rvmonth"><div class="weeknav"><button class="iconbtn sm" data-action="rvmonth" data-d="-1" aria-label="Mois précédent">${icon('chev-l', 18)}</button><span class="cap">${esc(fmtMonth(rvMonth))}${cur ? ' (en cours)' : ''}</span><button class="iconbtn sm" data-action="rvmonth" data-d="1" aria-label="Mois suivant">${icon('chev-r', 18)}</button></div>`;
  if (!rv.out && !rv.in) return html + '<p class="empty">Aucune opération ce mois-là.</p></div>';
  const up = rv.cats.filter(x => x.avg > 0 && x.v > x.avg * 1.3 && x.v - x.avg > 20).slice(0, 2), down = cur ? [] : rv.cats.filter(x => x.avg > 30 && x.v < x.avg * 0.7 && !['Autre', 'Abonnements'].includes(x.c));
  const phrase = rv.net >= 0 ? `Tu as mis <b>${eurShort(rv.net)}</b> de côté${rv.in ? ` (${pct(rv.net / rv.in)} de ce qui est rentré)` : ''}.` : `Tu as dépensé <b>${eurShort(-rv.net)}</b> de plus que ce qui est rentré.`;
  html += `<section class="k-hero ${rv.net >= 0 ? 't-good' : 't-bad'}"><span class="k-eyebrow">Le mois en une phrase</span><p class="k-lead">${phrase}${up.length ? ` ${up.map(x => esc(x.c)).join(' et ')} ${up.length > 1 ? 'ont' : 'a'} pesé plus que d’habitude.` : ''}${down.length ? ` Bien joué sur ${down.map(x => esc(x.c)).join(', ')}.` : ''}</p></section>`;
  const d = (a, b, good) => { const x = a - b; if (Math.abs(x) < 5) return '<small class="muted">stable</small>'; const better = good ? x > 0 : x < 0; return `<small class="${better ? 'good' : 'low'}">${x > 0 ? '+' : '−'}${eurShort(Math.abs(x))}</small>`; };
  html += `<section class="panel"><div class="k-split three"><div><span>Rentré</span><b class="mono">${eurShort(rv.in)}</b>${d(rv.in, rv.prev.in, true)}</div><div><span>Dépensé</span><b class="mono">${eurShort(rv.out)}</b>${d(rv.out, rv.prev.out, false)}</div><div><span>Mis de côté</span><b class="mono ${rv.net < 0 ? 'low' : 'good'}">${rv.net < 0 ? '−' : ''}${eurShort(Math.abs(rv.net))}</b>${d(rv.net, rv.prev.in - rv.prev.out, true)}</div></div><p class="k-cap">${cur ? `Comparé au mois précédent à la même date (le ${+td.slice(8)}).` : 'Comparé au mois précédent.'}</p></section>`;
  html += trendPanel(td, rvMonth);
  const max = rv.cats[0]?.v || 1, pv = rv.prev.byCat || {};
  html += section('Où est parti l’argent', `<div class="k-cats">${rv.cats.map(({ c, v, avg }) => `<div class="k-cat">${catBadge(c, 16)}<span>${esc(c)}</span>${gauge(v / max).replace('class="k-gauge"', `class="k-gauge" style="--c:${catCol(c)}"`)}<b class="mono">${eurShort(v)}${(() => { const d = v - (pv[c] || 0); return Math.abs(d) >= 5 ? `<small class="${d > 0 ? 'low' : 'good'}"> ${d > 0 ? '+' : '−'}${eurShort(Math.abs(d))} vs ${['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'][+addMonths(rvMonth + '-01', -1).slice(5, 7) - 1]}</small>` : '<small> stable</small>'; })()}${avg ? `<small> ${cur ? 'd’hab.' : 'moy.'} ${eurShort(avg)}</small>` : ''}</b></div>`).join('')}</div>`);
  if (rv.top.length) html += section('Les plus grosses dépenses', list(rv.top.map(({ e, v }) => row({ ic: 'trend-up', title: e.title, meta: `${esc(fmtDM(e.date))} · ${esc(e.category || 'Autre')}${e.apart ? ' · à part' : ''}`, right: eur(v), action: 'edit', data: { id: e.id } }))));
  if (rv.challenge) html += section(cur ? 'Défi proposé pour ce mois' : 'Défi proposé pour le mois prochain', `<div class="k-chal">${catBadge(rv.challenge.cat)}<div><b>${esc(rv.challenge.cat)} à ${eurShort(rv.challenge.cap)} maximum</b><small>${eurShort(rv.challenge.was)} ce mois-là. Tu es prévenu à 80 % puis en cas de dépassement.</small></div></div>
    <div class="acts"><button class="btn sm" data-action="chal-set" data-c="${esc(rv.challenge.cat)}" data-v="${rv.challenge.cap}">${icon('target', 14)}Je relève le défi</button></div>`);
  return html + '</div>';
}

/** Rentré et dépensé sur 6 mois, le mois affiché mis en avant. */
function trendPanel(td, mk) {
  const pts = monthsTrend(S.all('expense'), td, 6); if (pts.filter(x => x.in || x.out).length < 2) return '';
  const W = 330, H = 140, B = 22, T = 14, max = Math.max(...pts.flatMap(x => [x.in, x.out]), 1), bw = 14, gw = W / pts.length;
  const y = v => H - B - (v / max) * (H - B - T);
  const bars = pts.map((x, i) => { const cx = gw * i + gw / 2, sel = x.mk === mk ? ' sel' : '', lab = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'][+x.mk.slice(5, 7) - 1];
    return `<g class="tr-g${sel}"><title>${esc(fmtMonth(x.mk))}${x.partial ? ' (en cours)' : ''} : rentré ${eurShort(x.in)}, dépensé ${eurShort(x.out)}</title>
      <rect class="tr-in" x="${(cx - bw - 1).toFixed(1)}" y="${y(x.in).toFixed(1)}" width="${bw}" height="${Math.max(0, H - B - y(x.in)).toFixed(1)}" rx="3"/>
      <rect class="tr-out${x.partial ? ' part' : ''}" x="${(cx + 1).toFixed(1)}" y="${y(x.out).toFixed(1)}" width="${bw}" height="${Math.max(0, H - B - y(x.out)).toFixed(1)}" rx="3"/>
      <text x="${cx.toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(lab)}</text></g>`; }).join('');
  const avgOut = pts.filter(x => !x.partial).reduce((a, x, _, arr) => a + x.out / arr.length, 0);
  return section('Sur 6 mois', `<svg class="tr-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Rentré et dépensé sur les 6 derniers mois"><line class="tr-base" x1="0" x2="${W}" y1="${H - B}" y2="${H - B}"/>${bars}</svg>
    <div class="tr-lg"><span><i class="tr-in"></i>Rentré</span><span><i class="tr-out"></i>Dépensé</span>${avgOut ? `<span class="muted">${eurShort(avgOut)} dépensés par mois en moyenne</span>` : ''}</div>`);
}

register({
  'rvmonth': el => { rvMonth = addMonths((rvMonth || monthKey(today())) + '-01', +el.dataset.d).slice(0, 7); },
});
