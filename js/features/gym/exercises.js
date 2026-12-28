// Salle : page Exercices, progression et fiche.
import { MUSCLES, guessMuscle, lineId, n2 } from '../../domain/gym.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, icon, toast } from '../../ui/dom.js';
import { closeSheet, openForm, openSheet } from '../../ui/sheet.js';
import { currentKg } from '../health/model.js';
import { spark } from './blocks.js';
import { advice, defOf, fmtD, fmtKg, library, load, programs, record, runsOf, sessions, setsTxt, sign } from './model.js';

export function renderExercises() {
  const rows = library().map(d => { const runs = runsOf(d.exId); return { d, runs }; })
    .sort((a, b) => (b.runs[0]?.s.endedAt || 0) - (a.runs[0]?.s.endedAt || 0) || a.d.name.localeCompare(b.d.name, 'fr'));
  if (!rows.length) return `<div class="welcome"><h3>Pas encore d’exercice</h3><p>Ils apparaîtront ici dès que tu en ajoutes à une séance.</p></div>`;
  return `<p class="hint">Touche un exercice pour voir sa progression, ses records et sa fiche.</p><section class="panel"><ul class="list">${rows.map(({ d, runs }) => {
    const last = runs[0], rec = record(d, runs), first = runs.filter(r => r.w != null).pop(), delta = last && first && last !== first && last.w != null ? last.w - first.w : 0;
    return `<li class="row"><button class="row-main" data-action="gym-exo" data-id="${esc(d.exId)}"><span class="row-title">${esc(d.name)}</span><span class="row-meta">${last ? `<span>${esc(fmtD(last.s.date))} : ${esc(setsTxt(last))}</span>${rec ? `<span>record ${esc(load(d, rec.w))}</span>` : ''}${delta ? `<span class="tag${delta > 0 ? ' ok' : ''}">${esc(sign(d.assist ? -delta : delta))} kg${d.assist ? ' d’assistance' : ''}</span>` : ''}` : '<span>jamais fait</span>'}</span></button>${spark(runs)}</li>`;
  }).join('')}</ul></section>`;
}
/** Courbe de la charge de travail, séance après séance (une série, pas de légende ; toucher un point affiche le détail). */
function progressChart(ex, runs) {
  const pts = runs.filter(r => r.w != null).slice(0, 20).reverse(); if (pts.length < 2) return '';
  const W = 320, H = 150, L = 40, R = 14, T = 16, B = 24, ws = pts.map(r => r.w);
  let lo = Math.min(...ws), hi = Math.max(...ws); if (hi === lo) { lo -= 2.5; hi += 2.5; }
  const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
  const x = i => L + i * (W - L - R) / (pts.length - 1), y = w => T + (hi - w) * (H - T - B) / (hi - lo);
  const yl = v => ex.assist ? fmtKg(Math.abs(v)) : fmtKg(v), last = pts[pts.length - 1];
  const grid = [hi - pad, lo + pad].map(v => `<line class="gc-grid" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="gc-ax" x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${esc(yl(v))}</text>`).join('');
  const line = `<polyline class="gc-line" points="${pts.map((r, i) => `${x(i).toFixed(1)},${y(r.w).toFixed(1)}`).join(' ')}"/>`;
  const dots = pts.map((r, i) => `<circle class="gc-dot" cx="${x(i).toFixed(1)}" cy="${y(r.w).toFixed(1)}" r="4"/><circle class="gc-hit" data-action="gym-pt" data-t="${esc(`${fmtD(r.s.date)}${r.first ? ' (en 1er)' : ''} : ${setsTxt(r)}`)}" cx="${x(i).toFixed(1)}" cy="${y(r.w).toFixed(1)}" r="14"><title>${esc(`${fmtD(r.s.date)} : ${setsTxt(r)}`)}</title></circle>`).join('');
  const xl = `<text class="gc-ax" x="${L}" y="${H - 6}">${esc(fmtD(pts[0].s.date))}</text><text class="gc-ax" x="${W - R}" y="${H - 6}" text-anchor="end">${esc(fmtD(last.s.date))}</text>`;
  const lab = `<text class="gc-lab" x="${(x(pts.length - 1) - 8).toFixed(1)}" y="${(y(last.w) - 9).toFixed(1)}" text-anchor="end">${esc(load(ex, last.w))}</text>`;
  return `<figure class="gym-chart"><figcaption class="muted">Charge de travail par séance${ex.assist ? ' (assistance : plus haut = moins assisté)' : ''}</figcaption>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Progression de ${esc(ex.name)} : de ${esc(load(ex, pts[0].w))} le ${esc(fmtD(pts[0].s.date))} à ${esc(load(ex, last.w))} le ${esc(fmtD(last.s.date))}">${grid}${line}${dots}${lab}${xl}</svg>
    <p class="hint" id="gymPt">Touche un point pour voir la séance.</p></figure>`;
}
function exoSheet(exId) {
  const d = defOf(exId); if (!d) return;
  const runs = runsOf(exId), last = runs[0], rec = record(d, runs), first = runs.filter(r => r.w != null).pop();
  const progs = programs().filter(p => (p.exercises || []).some(x => lineId(x) === exId)).map(p => p.title);
  const bw = d.assist ? currentKg() : 0, eff = w => d.assist ? bw + (n2(w) || 0) : n2(w) || 0;
  const e1 = (!d.assist || bw) && runs.slice(0, 8).flatMap(r => r.ok.filter(t => (+t.r || 0) <= 15).map(t => ({ r, t, v: eff(t.w) * (1 + (+t.r || 0) / 30) }))).filter(x => x.v > 0).sort((a, b) => b.v - a.v)[0];
  const r25 = v => Math.round(v / 2.5) * 2.5;
  const goals = e1 ? [[5, 'Force'], [8, 'Volume'], [12, 'Endurance']].map(([n, l]) => { const w = e1.v / (1 + n / 30); return `<li class="row k-row"><span class="row-main"><span class="row-title">${l} · ${n} répétitions</span></span><span class="k-right"><b class="mono">${d.assist ? (bw - w >= 0 ? `assistance ${esc(fmtKg(r25(bw - w)))} kg` : `lest ${esc(fmtKg(r25(w - bw)))} kg`) : `${esc(fmtKg(r25(w)))} kg${d.perSide ? ' / côté' : ''}`}</b></span></li>`; }).join('') : '';
  const stats = last ? `<div class="stat-row">
      <div class="stat"><b class="mono">${esc(load(d, last.w))}</b><span>dernière fois, ${esc(fmtD(last.s.date))} (${esc(last.ok.map(t => t.r).join(' · '))})</span></div>
      ${rec ? `<div class="stat"><b class="mono">${esc(load(d, rec.w))}</b><span>record, ${esc(fmtD(rec.s.date))}</span></div>` : ''}
      ${first && first !== last && last.w != null ? `<div class="stat"><b class="mono">${esc(sign(d.assist ? -(last.w - first.w) : last.w - first.w))} kg</b><span>${d.assist ? 'd’assistance ' : ''}depuis le ${esc(fmtD(first.s.date))}</span></div>` : ''}
      ${e1 ? `<div class="stat"><b class="mono">≈ ${esc(fmtKg(Math.round(e1.v * 2) / 2))} kg</b><span>1RM estimé : max sur 1 répétition${d.perSide ? ' (par côté)' : ''}${d.assist ? `, poids du corps compris (${esc(fmtKg(Math.round(bw)))} kg)` : ''}</span></div>` : ''}
    </div>${goals ? `<h4 class="group-h">Charges pour tes objectifs</h4><ul class="list k-list">${goals}</ul><p class="hint">Calculé depuis ta meilleure série récente (formule d’Epley). Ce sont des repères : garde 1 ou 2 répétitions en réserve.</p>` : ''}` : '<p class="muted">Pas encore fait : sa progression apparaîtra après ta première séance.</p>';
  const table = runs.length ? `<table class="gym-table"><thead><tr><th>Date</th><th>Place</th><th>Séries</th></tr></thead><tbody>${runs.slice(0, 20).map(r => `<tr><td>${esc(fmtD(r.s.date))}</td><td>${r.first ? '1er' : 'après'}</td><td>${esc(setsTxt(r))}</td></tr>`).join('')}</tbody></table>` : '';
  openSheet(`<h2>${esc(d.name)}</h2><p class="muted">${progs.length ? `Dans ${esc(progs.join(', '))}` : 'Dans aucune séance habituelle'}${d.perSide ? ' · charge par côté' : ''}${d.assist ? ' · assistance' : ''}</p>
    ${d.note ? `<p class="hint">${icon('note', 14)} ${esc(d.note)}</p>` : ''}${stats}${progressChart(d, runs)}${table}
    <div class="acts"><button class="btn ghost" data-action="gym-exo-edit" data-id="${esc(exId)}">Modifier la fiche</button><button class="btn" data-action="close-sheet">Fermer</button></div>`);
}
function exoForm(d) {
  openForm({ title: d.name, values: { ...d, muscle: d.muscle ?? guessMuscle(d.name) ?? '', rest: d.rest ? String(d.rest) : '', weight: d.weight == null ? '' : String(Math.abs(d.weight)).replace('.', ',') }, fields: [
    { k: 'name', label: 'Exercice', required: true, full: true },
    { k: 'perSide', label: 'Charge par côté (barre, machine à disques)', type: 'checkbox' },
    { k: 'assist', label: 'Assistance (tractions, dips assistés)', type: 'checkbox' },
    { k: 'muscle', label: 'Muscle travaillé', type: 'select', options: [['', 'Autre'], ...MUSCLES], default: guessMuscle(d.name) || '' },
    { k: 'rest', label: 'Repos entre les séries', type: 'select', options: [['', 'Automatique selon l’exercice'], ['45', '45 s'], ['60', '1 min'], ['75', '1 min 15'], ['90', '1 min 30'], ['120', '2 min'], ['150', '2 min 30'], ['180', '3 min'], ['240', '4 min']], full: true },
    { k: 'weight', label: 'Charge de départ (tant qu’il n’y a pas d’historique)', optional: true },
    { k: 'note', label: 'Note / technique', type: 'textarea', optional: true, full: true },
  ], onSubmit: async v => { await S.save({ ...d, name: v.name.trim(), muscle: v.muscle || null, perSide: !!v.perSide, assist: !!v.assist, rest: +v.rest || null, note: (v.note || '').trim(), weight: n2(v.weight) == null ? null : (v.assist ? -Math.abs(n2(v.weight)) : n2(v.weight)) }); toast('Fiche enregistrée'); } });
}
export function historyOf(ex) {
  const rows = [];
  for (const s of sessions()) { const e = (s.ex || []).find(x => x.exId === ex.id); const ok = (e?.sets || []).filter(t => t.ok); if (ok.length) rows.push(`${new Date(s.date + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} : ${ok.map(t => `${t.r}×${fmtKg(Math.abs(n2(t.w) ?? 0))}`).join(', ')}`); if (rows.length >= 6) break; }
  const a = advice(ex)?.txt;
  return (a ? `<p class="hint good-txt">${esc(a)}</p>` : '') + (rows.length ? `<p class="hint"><b>Historique</b><br>${rows.map(esc).join('<br>')}</p>` : '');
}

register({
  'gym-exo': el => exoSheet(el.dataset.id),
  'gym-exo-edit': el => { const d = defOf(el.dataset.id); if (d) { closeSheet(); exoForm(d); } },
});
