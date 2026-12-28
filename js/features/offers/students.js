// Offres : mes élèves et ma paie.
import { num } from '../../domain/format.js';
import * as S from '../../data/store.js';
import { esc, icon } from '../../ui/dom.js';
import { ago, money, students } from './model.js';

/* ---------- élèves et argent ---------- */
const eur = v => `${num(v, 2)} €`;

export function renderStudents() {
  const st = S.get('completude-status') || {};
  const list = students(), act = list.filter(s => s.active !== false), old = list.filter(s => s.active === false);
  const tot = act.reduce((a, s) => { const m = money(s); a.monthly += m.monthly; a.paid += m.paid; a.toCome += m.toCome; a.pending += m.pending; return a; }, { monthly: 0, paid: 0, toCome: 0, pending: 0 });
  let html = `<div class="banner${st.accountError ? ' bad' : ''}">${icon('repeat', 20)}<div><b>${st.accountError ? 'Synchro des élèves en erreur' : 'Synchronisé avec ton espace intervenant'}</b><span>${st.accountError ? esc(st.accountError) : `Mis à jour ${esc(ago(st.accountAt || st.lastCheck))}, toutes les 10 minutes de 8 h à 20 h.`}</span></div><button class="btn sm" data-action="offers-check">Actualiser</button></div>`;
  if (!list.length) return html + `<div class="welcome"><h3>Aucun élève pour l'instant</h3><p>Dès qu'une famille te sera attribuée, elle apparaîtra ici avec ton tarif et tes heures.</p></div>`;
  html += `<section class="panel"><div class="panel-h"><h3>Ce que tu gagnes</h3></div>
    <div class="stat-row"><div class="stat"><b class="mono">${eur(tot.monthly)}</b><span>par mois (estimation, hors vacances)</span></div>
    <div class="stat"><b class="mono">${eur(tot.paid)}</b><span>déjà réglé</span></div>
    <div class="stat"><b class="mono">${eur(tot.toCome + tot.pending)}</b><span>à venir${tot.pending ? ' (dont en attente de validation)' : ''}</span></div></div>
    <p class="hint">Montants nets avant impôt, calculés avec ton salaire horaire Complétude.</p></section>`;
  html += act.map(studentCard).join('');
  if (old.length) html += `<section class="panel"><details><summary>Anciens élèves (${old.length})</summary><ul class="list">${old.map(s => `<li class="row done"><span class="row-main"><span class="row-title">${esc(s.eleve || '')} · ${esc(s.matieres || '')}</span><span class="row-meta">${esc(s.classe || '')} · ${s.heures?.reglees ? `${num(s.heures.reglees)} h réglées` : 'aucune heure réglée'}</span></span></li>`).join('')}</ul></details></section>`;
  return html + `<p class="hint">Ces informations concernent des familles : elles restent privées, dans ton compte uniquement.</p>`;
}
function studentCard(s) {
  const m = money(s), h = s.heures || {};
  const pill = s.codeEtat === 1 ? 'warn' : /confirm|cours|actif/i.test(s.etat || '') ? 'ok' : '';
  const addr = [s.adresse, s.codePostal, s.ville].filter(Boolean).join(' ');
  const decl = (s.declarations || []).length;
  return `<section class="panel student"><div class="panel-h"><h3>${esc(s.eleve || 'Élève')}</h3><span class="pill ${pill}">${esc(s.etat || '')}</span></div>
    <p class="row-meta"><span>${esc(s.matieres || '')}</span><span>${esc(s.classe || '')}</span>${s.dureeCours ? `<span>${esc(s.dureeCours)}</span>` : ''}${s.frequence ? `<span>${esc(s.frequence)}</span>` : ''}</p>
    ${(s.aFaire || []).length ? `<div class="banner warn-soft">${icon('bell', 18)}<div><b>À faire : ${esc(s.aFaire.join(', '))}</b><span>Dans ton espace intervenant, fiche de l'élève.</span></div></div>` : ''}
    <div class="stat-row">
      <div class="stat"><b class="mono">${eur(m.taux)}</b><span>net / heure</span></div>
      <div class="stat"><b class="mono">${eur(m.perLesson)}</b><span>par cours</span></div>
      <div class="stat"><b class="mono">${eur(m.monthly)}</b><span>par mois (estim.)</span></div>
    </div>
    <p class="macros"><span><b>${num(h.reglees || 0)}</b> h réglées</span><span><b>${num(h.valide || 0)}</b> h validées</span><span><b>${num(h.attente || 0)}</b> h en attente</span>${decl ? `<span><b>${decl}</b> déclaration${decl > 1 ? 's' : ''}</span>` : ''}</p>
    ${s.premierCours ? `<p class="muted">Premier cours : ${esc(new Date(s.premierCours).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }))}</p>` : '<p class="muted">Premier cours pas encore fixé.</p>'}
    <div class="acts">${(s.telephones || []).map(t => `<a class="btn sm ghost" href="tel:${esc(String(t.numero || '').replace(/\s/g, ''))}">${icon('bell', 14)}${esc(t.libelle || 'Appeler')}</a>`).join('')}
      ${addr ? `<a class="btn sm ghost" href="https://maps.apple.com/?daddr=${encodeURIComponent(addr)}" target="_blank" rel="noopener">${icon('map', 14)}Itinéraire</a>` : ''}
      <a class="btn sm ghost" href="https://professeur.completude.com/eleves/detail/${esc(String(s.idAff))}" target="_blank" rel="noopener">${icon('share', 14)}Fiche Complétude</a></div>
    ${(s.historique || []).length ? `<details><summary>Historique (${s.historique.length})</summary><ul class="list">${s.historique.map(x => `<li class="row"><span class="row-main"><span class="row-title">${esc(x.libelle || '')}</span><span class="row-meta">${x.date ? esc(new Date(x.date).toLocaleDateString('fr-FR')) : ''}</span></span></li>`).join('')}</ul></details>` : ''}
  </section>`;
}

/* ---------- paie : affichage tolérant (le format exact n'est connu qu'avec de vraies fiches) ---------- */
const rowsOf = x => Array.isArray(x) ? x : Array.isArray(x?.Data) ? x.Data : [];
const isMoneyKey = k => /(Montant|Net|Brut|Salaire|Total|Euro|Acompte)/i.test(k);
const fmtVal = (k, v) => typeof v === 'number' ? (isMoneyKey(k) ? eur(v) : num(v, 2)) : /^\d{4}-\d{2}-\d{2}T/.test(String(v)) ? new Date(v).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', day: 'numeric' }) : String(v);
const label = k => k.replace(/Euro$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^Nb /, 'Nombre ').toLowerCase().replace(/^./, c => c.toUpperCase());
function payRow(r) {
  const entries = Object.entries(r || {}).filter(([k, v]) => v != null && v !== '' && typeof v !== 'object' && !/^Id|Token|Url|Guid/i.test(k));
  const title = entries.find(([k]) => /(Periode|Libelle|Mois|Date)/i.test(k));
  const amount = entries.find(([k]) => /(NetAPayer|Net|Montant)/i.test(k) && typeof r[k] === 'number');
  const rest = entries.filter(e => e !== title && e !== amount);
  return `<li class="row"><span class="row-main"><span class="row-title">${title ? esc(fmtVal(title[0], title[1])) : 'Fiche'}</span><span class="row-meta">${rest.slice(0, 8).map(([k, v]) => `<span>${esc(label(k))} : ${esc(fmtVal(k, v))}</span>`).join('')}</span></span>${amount ? `<span class="amount mono good">${eur(amount[1])}</span>` : ''}</li>`;
}
export function renderPay() {
  const p = S.get('completude-pay') || {};
  const paies = rowsOf(p.paies), acomptes = rowsOf(p.acomptes), recaps = Object.values(p.recaps || {});
  let html = `<div class="toolbar"><a class="btn" href="https://professeur.completude.com/documents/paie" target="_blank" rel="noopener">${icon('share', 16)}Télécharger mes fiches (PDF)</a></div>`;
  const sec = (t, arr, empty) => `<section class="panel"><div class="panel-h"><h3>${t}</h3><span class="n">${arr.length || ''}</span></div>${arr.length ? `<ul class="list">${arr.map(payRow).join('')}</ul>` : `<p class="empty">${empty}</p>`}</section>`;
  html += sec('Fiches de paie', paies, 'Aucune fiche de paie pour l’instant. Elles apparaîtront ici après ton premier mois de cours, avec une notification.');
  html += sec('Acomptes', acomptes, 'Aucun acompte.');
  if (recaps.length) html += recaps.map(r => { const d = r.data, list = rowsOf(d); return `<section class="panel"><div class="panel-h"><h3>Récapitulatif ${esc(r.libelle || '')}</h3></div>${list.length ? `<ul class="list">${list.map(payRow).join('')}</ul>` : d && typeof d === 'object' ? `<ul class="list">${payRow(d)}</ul>` : '<p class="empty">Vide.</p>'}</section>`; }).join('');
  else html += `<section class="panel"><div class="panel-h"><h3>Récapitulatif annuel</h3></div><p class="empty">Pas encore de récapitulatif (il arrive avec les premières paies).</p></section>`;
  return html + `<p class="hint">Mis à jour ${esc(ago(p.at))}.</p>`;
}
