// Santé : profil, objectif et liaison Apple Santé.
import { fmtDM, num } from '../../domain/format.js';
import { SUPABASE_URL } from '../../data/config.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, icon, toast } from '../../ui/dom.js';
import { openForm } from '../../ui/sheet.js';
import { adaptive, age, profile, targets, weights } from './model.js';

const ACTIVITY = [['1.2', 'Assis la plupart du temps (cours, bureau)'], ['1.35', 'Je marche pas mal dans la journée'], ['1.55', 'Debout / travail physique']];
const RATES = [['0', 'Garder mon poids'], ['0.25', 'Perdre doucement (−0,25 kg/sem.)'], ['0.5', 'Perdre (−0,5 kg/sem.)'], ['0.75', 'Perdre vite (−0,75 kg/sem.)'], ['-0.25', 'Prendre du poids (+0,25 kg/sem.)']];

export function renderProfile() {
  const p = profile(), t = targets();
  let html = `<section class="panel"><div class="panel-h"><h3>Mon objectif</h3></div>`;
  if (!p) return html + `<p class="muted">Indique ta taille, ton âge, ton poids et ce que tu veux (perdre, garder, prendre) : l'appli calcule combien manger par jour.</p><div class="acts"><button class="btn" data-action="h-profile">Régler mon objectif</button></div></section>` + applePanel();
  const rate = RATES.find(r => +r[0] === +p.rate)?.[1] || '';
  html += `<p>${esc(rate)}${p.goalKg ? ` · objectif ${num(p.goalKg)} kg` : ''}</p>`;
  if (t) html += `<div class="stat-row"><div class="stat"><b class="mono">${num(t.target, 0)}</b><span>kcal par jour</span></div><div class="stat"><b class="mono">${t.protein}</b><span>g de protéines</span></div></div>
    <details class="explain" open><summary>D'où vient ce chiffre ?</summary><ul>
      ${t.adaptive ? `<li><b>Objectif adaptatif appliqué</b> : ${num(t.target, 0)} kcal au lieu de ${num(t.calc, 0)} (calculé d'après tes repas et ta tendance de poids, voir plus bas).</li>` : ''}
      <li><b>Métabolisme de base</b> : ${num(t.bmr, 0)} kcal. Ce que ton corps brûle au repos (formule de Mifflin-St Jeor, avec ${num(t.kg)} kg, ${esc(p.heightCm)} cm, ${age(p)} ans).</li>
      <li><b>Dépense d'une journée sans sport</b> : ${num(t.tdee, 0)} kcal (× ${String(p.activity).replace('.', ',')} selon ton activité).</li>
      ${t.deficit ? `<li><b>${t.deficit > 0 ? 'Déficit' : 'Surplus'}</b> : ${num(Math.abs(t.deficit), 0)} kcal par jour pour ${t.deficit > 0 ? 'perdre' : 'prendre'} ${num(Math.abs(+p.rate), 2)} kg par semaine (1 kg ≈ 7 700 kcal).</li>` : ''}
      ${t.floored ? '<li>L\'objectif est relevé au minimum conseillé : descendre plus bas est difficile à tenir et fait perdre du muscle.</li>' : ''}
      <li><b>Sport</b> : les calories brûlées s'ajoutent à ce que tu peux manger ce jour-là.</li>
      <li><b>Protéines</b> : 1,6 g par kg pour garder ton muscle pendant que tu perds du gras.</li>
      <li>Ce sont des estimations (±10 %) : si au bout de 3 semaines la tendance ne bouge pas comme prévu, baisse ou monte l'objectif de 100–200 kcal.</li></ul></details>`;
  else html += `<p class="muted">Ajoute une pesée (onglet Poids) pour calculer ton objectif.</p>`;
  return html + `<div class="acts"><button class="btn ghost" data-action="h-profile">Modifier</button></div></section>` + adaptPanel() + applePanel();
}
function adaptPanel() {
  const a = adaptive(), t = targets(), p = profile();
  if (!a || !t) return '';
  const head = '<div class="panel-h"><h3>Objectif adaptatif</h3></div>';
  if (a.need) return `<section class="panel">${head}<p class="muted">${a.need === 'weights' ? 'Il faut au moins 3 pesées sur 10 jours ou plus (dans les 3 dernières semaines) pour mesurer ta vraie dépense.' : `Il faut 10 journées de repas notés en entier sur les 3 dernières semaines (tu en as ${a.n}).`} Ensuite l'appli recalcule ton objectif à partir de ce que tu manges vraiment et de ta tendance de poids.</p>${t.adaptive ? `<div class="acts"><button class="btn sm ghost" data-action="h-adapt" data-v="0">Revenir au calcul de base (${num(t.calc, 0)})</button></div>` : ''}</section>`;
  const sg = v => `${v > 0 ? '−' : v < 0 ? '+' : ''}${num(Math.abs(v), 2)} kg / sem.`;
  return `<section class="panel">${head}<ul class="list k-list">
      <li class="row k-row"><span class="row-main"><span class="row-title">Mangé en moyenne</span><span class="row-meta">${a.logged} jours notés sur ${a.days}</span></span><span class="k-right"><b class="mono">${num(a.eat, 0)} kcal</b></span></li>
      <li class="row k-row"><span class="row-main"><span class="row-title">Évolution réelle</span><span class="row-meta">d'après la tendance de poids</span></span><span class="k-right"><b class="mono">${sg(a.perWeek)}</b></span></li>
      <li class="row k-row"><span class="row-main"><span class="row-title">Dépense estimée</span><span class="row-meta">mangé + ce que tu as perdu, dont ${num(a.sport, 0)} de sport par jour</span></span><span class="k-right t-good"><b class="mono">${num(a.spend, 0)} kcal</b></span></li></ul>
    <div class="pl-free"><b class="k-num">${num(a.prop, 0)} kcal</b><span>proposés${a.diff ? ` (actuel ${num(a.cur, 0)})` : ', comme maintenant'}</span></div>
    <p class="hint">Pour ${+p.rate > 0 ? `perdre ${num(+p.rate, 2)} kg` : +p.rate < 0 ? `prendre ${num(-p.rate, 2)} kg` : 'garder ton poids'} par semaine, sport compté à part. Le changement est limité à 300 kcal à la fois.</p>
    <div class="acts">${t.adaptive ? `<button class="btn sm ghost" data-action="h-adapt" data-v="0">Revenir au calcul (${num(t.calc, 0)})</button>` : ''}${a.diff ? `<button class="btn sm" data-action="h-adapt" data-v="${a.prop}">${icon('check', 14)}Appliquer ${num(a.prop, 0)}</button>` : ''}</div></section>`;
}

/* ---------- Apple Santé (via un Raccourci iOS) ---------- */
const IMPORT_URL = () => `${SUPABASE_URL.replace(/\/$/, '')}/functions/v1/health-import`;
const sha256 = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
function applePanel() {
  const link = S.get('health-link'), tok = (() => { try { return localStorage.getItem('qg-health-token'); } catch { return null; } })();
  const last = S.all('healthday').sort((a, b) => b.date.localeCompare(a.date))[0];
  let h = `<section class="panel"><div class="panel-h"><h3>Apple Santé</h3>${link ? `<span class="pill${last ? ' ok' : ''}">${last ? 'reçu le ' + esc(fmtDM(last.date)) : 'en attente'}</span>` : ''}</div>`;
  if (!link) return h + `<p class="muted">Une web app ne peut pas lire Apple Santé. Un Raccourci iOS automatique peut en revanche envoyer chaque soir tes pas, ton énergie active, ton sommeil et ton poids à Mon QG.</p><div class="acts"><button class="btn" data-action="apple-link">Configurer</button></div></section>`;
  h += `<details class="explain"${last ? '' : ' open'}><summary>Comment créer le Raccourci</summary><ol class="steps">
    <li>Ouvre l'app <b>Raccourcis</b> › onglet <b>Automatisation</b> › <b>+</b> › <b>Heure de la journée</b> : 23:30, chaque jour, <b>Exécuter immédiatement</b>.</li>
    <li>Ajoute l'action <b>Rechercher des échantillons de santé</b> : type <b>Pas</b>, date <b>aujourd'hui</b>, regroupés par <b>jour</b>. Puis <b>Calculer les statistiques</b> › <b>Somme</b>.</li>
    <li>Refais pareil pour <b>Énergie active</b> (somme), et si tu veux <b>Analyse du sommeil</b> (durée, en heures) et <b>Poids</b> (dernier).</li>
    <li>Ajoute <b>Obtenir le contenu de l'URL</b> : l'adresse ci-dessous, méthode <b>POST</b>, corps <b>JSON</b> avec les champs <code>token</code> (texte ci-dessous), <code>steps</code>, <code>activeKcal</code>, <code>sleepHours</code>, <code>weightKg</code> (chacun = le résultat de l'étape correspondante).</li>
    <li>Lance-le une fois à la main : « Apple Santé » ci-dessus doit passer à « reçu ».</li></ol>
    <div class="field"><label>Adresse</label><div class="quick-in"><input readonly value="${esc(IMPORT_URL())}"><button class="btn sm" data-action="copy" data-v="${esc(IMPORT_URL())}">Copier</button></div></div>
    ${tok ? `<div class="field"><label>Jeton (secret)</label><div class="quick-in"><input readonly value="${esc(tok)}"><button class="btn sm" data-action="copy" data-v="${esc(tok)}">Copier</button></div><p class="hint">Ne le partage pas : il permet d'écrire dans ton Mon QG. Tu peux en générer un nouveau à tout moment (l'ancien ne marche plus).</p></div>` : '<p class="hint">Le jeton n\'est affiché que sur l\'appareil qui l\'a créé. Génère-en un nouveau si besoin.</p>'}
    <p class="hint">Astuce : ajoute aussi une automatisation à 13:30 et 19:30 pour que le compteur se mette à jour dans la journée. Sans montre, l'iPhone ne compte que ce que tu fais avec lui en poche : note toujours tes séances de sport.</p></details>
    <div class="acts"><button class="btn ghost sm" data-action="apple-link">Nouveau jeton</button><button class="btn ghost sm" data-action="apple-unlink">Déconnecter</button></div></section>`;
  return h;
}

/* ---------- actions ---------- */
register({
  'h-adapt': async el => { const p = profile(); if (!p) return; const v = +el.dataset.v; await S.save({ ...p, kcalOverride: v || null, adaptiveAt: v ? today() : null }); toast(v ? `Nouvel objectif : ${num(v, 0)} kcal` : 'Retour au calcul de base'); },
  'apple-link': async () => {
    if (!S.supa || !S.session) { toast('Connecte-toi d’abord (Plus › Réglages).'); return; }
    const tok = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
    await S.save({ ...(S.get('health-link') || {}), id: 'health-link', kind: 'healthlink', hash: await sha256(tok), createdAt: Date.now() });
    try { localStorage.setItem('qg-health-token', tok); } catch {}
    await S.sync();
    toast('Jeton créé : suis les étapes pour créer le Raccourci.');
  },
  'apple-unlink': async () => { await S.remove('health-link'); try { localStorage.removeItem('qg-health-token'); } catch {} toast('Apple Santé déconnecté'); },
  'copy': async el => { try { await navigator.clipboard.writeText(el.dataset.v); toast('Copié'); } catch { toast('Copie impossible : sélectionne le texte.'); } },
  'h-profile': () => {
    const p = profile() || {};
    openForm({ title: 'Mon objectif',
      fields: [
        { k: 'sex', label: 'Sexe (pour la formule)', type: 'select', options: [['', 'Choisir…'], ['h', 'Homme'], ['f', 'Femme']], required: true },
        { k: 'birthYear', label: 'Année de naissance', type: 'number', min: 1940, step: '1', required: true },
        { k: 'heightCm', label: 'Taille (cm)', type: 'number', min: 120, step: '1', required: true },
        { k: 'startKg', label: 'Poids actuel (kg)', type: 'number', step: '0.1', min: 30, required: !weights().length, optional: !!weights().length, hint: weights().length ? 'Déjà connu par tes pesées : laisse vide.' : '' },
        { k: 'activity', label: 'Activité hors sport', type: 'select', options: ACTIVITY, default: '1.2', full: true, hint: 'Le sport se note à part : ne le compte pas ici.' },
        { k: 'rate', label: 'Ce que je veux', type: 'select', options: RATES, default: '0.5', full: true },
        { k: 'goalKg', label: 'Poids visé (kg)', type: 'number', step: '0.1', min: 30, optional: true },
      ],
      values: { ...p, activity: p.activity != null ? String(p.activity) : undefined, rate: p.rate != null ? String(p.rate) : undefined },
      onSubmit: async v => {
        if (!v.sex) return 'Choisis le sexe : la formule n’est pas la même.';
        await S.save({ ...p, id: 'health-profile', kind: 'healthprofile', ...v, activity: +v.activity, rate: +v.rate });
        if (v.startKg && !weights().length) await S.save({ kind: 'weight', kg: +v.startKg, date: today() });
      } });
  },
}, { noUndo: ['apple-link', 'apple-unlink', 'copy'] });
