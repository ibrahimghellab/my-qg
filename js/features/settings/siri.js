// Réglages > Siri : relier un Raccourci iPhone pour tout dicter sans ouvrir l'appli (sauf les dépenses, qui viennent de la banque).
import { SUPABASE_URL } from '../../data/config.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, icon, toast } from '../../ui/dom.js';
import { backLink } from '../../ui/kit.js';
import { route } from '../../ui/router.js';

const URL_ = `${String(SUPABASE_URL || '').replace(/\/$/, '')}/functions/v1/siri`, KEY = 'qg-siri-token';
const token = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const sha256 = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const copy = (label, v) => `<div class="field"><label>${label}</label><div class="quick-in"><input readonly value="${esc(v)}" aria-label="${label}"><button class="btn sm" data-action="copy" data-v="${esc(v)}">Copier</button></div></div>`;

function renderSiri() {
  const link = S.get('siri-link'), tok = token(), last = link?.last;
  const back = backLink('#reglages', 'Réglages');
  if (!S.supa || !S.session) return `${back}<section class="panel"><p class="empty">Connecte-toi d’abord dans Réglages : Siri écrit dans ton compte.</p></section>`;
  const say = `<section class="panel"><div class="panel-h"><h3>Ce que tu peux dire</h3></div><ul class="list">${[['acheter du pain demain', 'une tâche'], ['dentiste jeudi à 14 heures', 'un rendez-vous, avec un rappel 30 minutes avant'], ['j’ai mangé 2 œufs et un café', 'un repas, calories estimées'], ['rappelle-moi de boire tous les jours à 10 heures', 'un rappel qui se répète'], ['foot 1 heure 30', 'du sport, calories estimées'], ['72,5 kilos', 'ta pesée du jour'], ['ajoute du lait à ma liste', 'dans « À acheter ». Pour une autre liste, dis son nom.'], ['annule', 'retire le dernier ajout']].map(([a, b]) => `<li class="row"><span class="row-main"><span class="row-title">« ${a} »</span><span class="row-meta">${b}</span></span></li>`).join('')}</ul>
    <p class="hint">Pas de dépenses ici : elles arrivent toutes seules par ta banque. La phrase est lue par Gemini (Google), comme avec le bouton +.</p></section>`;
  if (!link) return `${back}<section class="panel"><div class="panel-h"><h3>Siri</h3></div><p class="muted">Dis « Dis Siri, mon QG », puis « dentiste jeudi à 14 heures » ou « j’ai mangé un kebab ». C’est noté sans ouvrir l’appli. Il faut créer un Raccourci une seule fois, en 3 minutes.</p><div class="acts"><button class="btn" data-action="siri-link">Commencer</button></div></section>${say}`;
  return `${back}<section class="panel"><div class="panel-h"><h3>Siri</h3><span class="pill${link.lastAt ? ' ok' : ''}">${link.lastAt ? 'ça marche' : 'en attente'}</span></div>
    ${last ? `<p class="muted">Dernier ajout : ${esc(last.say)}</p>` : ''}
    <details class="explain"${link.lastAt ? '' : ' open'}><summary>Créer le Raccourci</summary>
    ${copy('Adresse', URL_)}
    ${tok ? copy('Code secret', tok) + '<p class="hint">Ne le partage pas : il permet d’ajouter des choses dans ton Mon QG (pas de lire tes données).</p>' : '<p class="hint">Le code n’est affiché que sur l’appareil qui l’a créé. Fais « Nouveau code » si tu en as besoin.</p>'}
    <ol class="steps">
      <li>Touche <b>Ouvrir Raccourcis</b> plus bas. Un raccourci vide s’ouvre : renomme-le <b>Mon QG</b>, c’est ce que tu diras à Siri.</li>
      <li>Ajoute l’action <b>Demander une entrée</b>, type <b>Texte</b>, question : <b>Je note quoi ?</b></li>
      <li>Ajoute l’action <b>Obtenir le contenu de l’URL</b> et colle l’<b>adresse</b>.</li>
      <li>Déplie cette action : méthode <b>POST</b>, corps <b>JSON</b>. Ajoute deux champs <b>Texte</b> : <code>token</code> avec le <b>code secret</b> collé, et <code>text</code> avec la variable de l’étape 2 (le texte demandé).</li>
      <li>Ajoute l’action <b>Afficher le résultat</b>, avec le <b>contenu de l’URL</b>.</li>
      <li>Essaie : « Dis Siri, mon QG ». La première fois, l’iPhone demande l’autorisation : choisis <b>Toujours autoriser</b>.</li></ol>
    <div class="acts"><a class="btn" href="shortcuts://create-shortcut">Ouvrir Raccourcis</a></div></details>
    <div class="acts"><button class="btn ghost sm" data-action="siri-link">Nouveau code</button><button class="btn ghost sm" data-action="siri-unlink">Déconnecter</button></div></section>${say}`;
}
route('siri', { title: 'Siri', render: renderSiri });
register({
  'siri-link': async () => {
    const tok = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem(KEY, tok); } catch { /* affiché tant que la page reste ouverte */ }
    await S.save({ id: 'siri-link', kind: 'sirilink', hash: await sha256(tok), createdAt: Date.now() });
    await S.sync();
    toast('Code créé : suis les étapes');
  },
  'siri-unlink': async () => { await S.remove('siri-link'); try { localStorage.removeItem(KEY); } catch { /* rien à retirer */ } toast('Siri est déconnecté'); },
});
export const siriRow = () => `<section class="panel"><div class="panel-h"><h3>Siri</h3></div><ul class="list"><li class="row"><a class="row-main" href="#siri"><span class="row-title">Tout dicter à Siri</span><span class="row-meta">${S.get('siri-link')?.lastAt ? 'Ça marche' : S.get('siri-link') ? 'Raccourci à finir' : 'Tâches, repas, rendez-vous, sans ouvrir l’appli'}</span></a>${icon('chev-r', 16)}</li></ul></section>`;
