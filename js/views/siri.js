// Réglages > Siri : relier un Raccourci iPhone pour dicter une dépense sans ouvrir l'appli.
import * as S from '../store.js';
import { esc, icon, toast, eur, fmtShort } from '../util.js';
import { route } from '../router.js';
import { register } from '../actions.js';
import { backLink } from './kit.js';
import { SUPABASE_URL } from '../config.js';

const URL_ = `${String(SUPABASE_URL || '').replace(/\/$/, '')}/functions/v1/siri`, KEY = 'qg-siri-token';
const token = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const sha256 = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const copy = (label, v) => `<div class="field"><label>${label}</label><div class="quick-in"><input readonly value="${esc(v)}" aria-label="${label}"><button class="btn sm" data-action="copy" data-v="${esc(v)}">Copier</button></div></div>`;

function renderSiri() {
  const link = S.get('siri-link'), tok = token(), last = S.all('expense').filter(e => e.source === 'siri').sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0];
  const back = backLink('#reglages', 'Réglages');
  if (!S.supa || !S.session) return `${back}<section class="panel"><p class="empty">Connecte-toi d’abord dans Réglages : Siri écrit dans ton compte.</p></section>`;
  const say = `<section class="panel"><div class="panel-h"><h3>Ce que tu peux dire</h3></div><ul class="list">${[['kebab, 8 euros 50', 'range la dépense tout seul'], ['taxi, 25 riyals', 'converti en euros, 4 riyals pour 1 €'], ['courses 32 euros hier', 'avec la date'], ['souvenir 10 euros en espèces', 'la banque ne l’enverra pas'], ['annule', 'retire la dernière dépense dictée']].map(([a, b]) => `<li class="row"><span class="row-main"><span class="row-title">« ${a} »</span><span class="row-meta">${b}</span></span></li>`).join('')}</ul>
    <p class="hint">Si tu paies par carte, ta banque enverra aussi l’achat : Mon QG garde alors une seule des deux lignes.</p></section>`;
  if (!link) return `${back}<section class="panel"><div class="panel-h"><h3>Siri</h3></div><p class="muted">Dis « Dis Siri, dépense », puis « kebab, 8 euros 50 ». C’est enregistré sans ouvrir l’appli. Il faut créer un Raccourci une seule fois, en 3 minutes.</p><div class="acts"><button class="btn" data-action="siri-link">Commencer</button></div></section>${say}`;
  return `${back}<section class="panel"><div class="panel-h"><h3>Siri</h3><span class="pill${link.lastAt ? ' ok' : ''}">${link.lastAt ? 'ça marche' : 'en attente'}</span></div>
    ${last ? `<p class="muted">Dernière dépense dictée : ${esc(last.title)}, ${eur(last.amount)}, ${esc(fmtShort(last.date))}.</p>` : ''}
    <details class="explain"${link.lastAt ? '' : ' open'}><summary>Créer le Raccourci</summary>
    ${copy('Adresse', URL_)}
    ${tok ? copy('Code secret', tok) + '<p class="hint">Ne le partage pas : il permet d’ajouter des dépenses dans ton Mon QG.</p>' : '<p class="hint">Le code n’est affiché que sur l’appareil qui l’a créé. Fais « Nouveau code » si tu en as besoin.</p>'}
    <ol class="steps">
      <li>Touche <b>Ouvrir Raccourcis</b> plus bas. Un raccourci vide s’ouvre : renomme-le <b>Dépense</b>.</li>
      <li>Ajoute l’action <b>Demander une entrée</b>, type <b>Texte</b>, question : <b>Quelle dépense ?</b></li>
      <li>Ajoute l’action <b>Obtenir le contenu de l’URL</b> et colle l’<b>adresse</b>.</li>
      <li>Déplie cette action : méthode <b>POST</b>, corps <b>JSON</b>. Ajoute deux champs <b>Texte</b> : <code>token</code> avec le <b>code secret</b> collé, et <code>text</code> avec la variable de l’étape 2 (le texte demandé).</li>
      <li>Ajoute l’action <b>Afficher le résultat</b>, avec le <b>contenu de l’URL</b>.</li>
      <li>Essaie : « Dis Siri, dépense ». La première fois, l’iPhone demande l’autorisation : choisis <b>Toujours autoriser</b>.</li></ol>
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
export const siriRow = () => `<section class="panel"><div class="panel-h"><h3>Siri</h3></div><ul class="list"><li class="row"><a class="row-main" href="#siri"><span class="row-title">Dicter une dépense à Siri</span><span class="row-meta">${S.get('siri-link')?.lastAt ? 'Ça marche' : S.get('siri-link') ? 'Raccourci à finir' : 'Sans ouvrir l’appli'}</span></a>${icon('chev-r', 16)}</li></ul></section>`;
