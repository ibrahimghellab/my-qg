// Réglages > Widget : le résumé de Mon QG sur l'écran d'accueil, affiché par l'appli gratuite Scriptable.
import { fmtDM } from '../../domain/format.js';
import { TILES, summaryOf } from '../../domain/summary.js';
import { SUPABASE_URL } from '../../data/config.js';
import { nowMin, today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { FAMILY, paint, tints } from '../../ui/art.js';
import { esc, icon, toast } from '../../ui/dom.js';
import { backLink, section } from '../../ui/kit.js';
import { route } from '../../ui/router.js';
import { confirmSheet } from '../../ui/sheet.js';
import { newCode, sha256 } from './code.js';
import { widgetScript } from './widget-script.js';

const KEY = 'qg-widget-token', COL = { prochain: 'prochain', budget: 'budget', calories: 'sante', wird: 'wird', rendu: 'etudes', ramadan: 'ramadan' };
let shown = null; // le code, si l'appareil refuse de le garder
const code = () => { try { return localStorage.getItem(KEY) || shown; } catch { return shown; } };
const script = () => widgetScript({ url: `${String(SUPABASE_URL || '').replace(/\/$/, '')}/functions/v1/widget`, code: code(), colors: Object.fromEntries(TILES.map(([id]) => [id, tints(FAMILY[COL[id]])])) });
const tile = (x, cls = '') => `<div class="wg ${cls}" style="${paint(FAMILY[COL[x.id]])}"><small>${esc(x.t)}</small><b>${esc(x.big)}</b><span>${esc(x.sub)}</span></div>`;

function render() {
  const back = backLink('#reglages', 'Réglages'), link = S.get('widget-link'), t = summaryOf(S.all(), { date: today(), min: nowMin() }).tiles;
  const look = section('À quoi il ressemble', `<div class="wgs">${tile(t[0], 'wg-l')}<div class="wg-r">${t.slice(1, 5).map(x => tile(x)).join('')}</div></div><p class="hint">Avec tes chiffres de maintenant. En petit, il montre un seul sujet.</p>`);
  if (!S.supa || !S.session) return `${back}${look}${section('Installer', '<p>Connecte-toi d’abord dans Réglages : le widget lit un résumé de ton compte.</p>')}`;
  if (!link) return `${back}${look}${section('Installer', '<p>Le widget passe par Scriptable, une appli gratuite de l’App Store. À faire une seule fois, en 3 minutes.</p>')}<button class="btn big" data-action="widget-link">Commencer</button>`;
  const steps = code() ? `<ol class="steps">
      <li>Installe <b>Scriptable</b> depuis l’App Store.</li>
      <li>Touche <b>Copier le script</b> plus bas.</li>
      <li>Ouvre Scriptable, touche <b>+</b>, colle, puis renomme le script <b>Mon QG</b> (touche son nom en haut). Lance-le une fois : le widget doit s’afficher.</li>
      <li>Sur l’écran d’accueil, garde le doigt appuyé, puis <b>Modifier</b>, <b>Ajouter un widget</b>, <b>Scriptable</b>. Choisis petit ou moyen.</li>
      <li>Garde le doigt sur le widget, <b>Modifier le widget</b>, et choisis le script <b>Mon QG</b>.</li></ol>
    <p class="hint">Pour choisir le sujet montré en petit, écris un mot dans la case Parameter : ${TILES.slice(1).map(([id]) => id).join(', ')}.</p>`
    : '<p>Le code n’est gardé que sur l’appareil qui l’a créé. Fais « Nouveau code », puis recopie le script.</p>';
  return `${back}${look}${section('Installer', steps, { right: `<span class="pill${link.lastAt ? ' ok' : ''}">${link.lastAt ? `ça marche, vu le ${fmtDM(link.lastAt.slice(0, 10))}` : 'en attente'}</span>` })}
    ${code() ? '<button class="btn big" data-action="widget-copy">Copier le script</button>' : ''}
    <div class="toolbar"><button class="btn ghost sm" data-action="widget-link">Nouveau code</button><button class="btn ghost sm" data-action="widget-unlink">Déconnecter</button></div>
    ${section('Bon à savoir', '<p class="hint">C’est l’iPhone qui décide quand le widget se met à jour, en général toutes les 15 à 30 minutes. Sans réseau, il garde les derniers chiffres et le dit.</p><p class="hint">Toucher le widget ouvre Scriptable, pas Mon QG. L’iPhone ne permet pas encore d’ouvrir une appli installée depuis Safari.</p><p class="hint">Le script contient ton code secret : ne le partage pas. Il ne donne que ces quelques chiffres. Si tu penses que quelqu’un l’a vu, fais « Nouveau code ».</p>')}`;
}
route('widget', { title: 'Widget iPhone', render });
register({
  'widget-link': async () => {
    if (S.get('widget-link') && !await confirmSheet('Créer un nouveau code ?', 'Le widget déjà installé s’arrêtera. Il faudra recopier le script dans Scriptable.', 'Nouveau code')) return false;
    const c = newCode(); shown = c; try { localStorage.setItem(KEY, c); } catch { /* affiché tant que la page reste ouverte */ }
    await S.save({ id: 'widget-link', kind: 'widgetlink', hash: await sha256(c), createdAt: Date.now() }); await S.sync();
    toast('Code créé : suis les étapes');
  },
  'widget-copy': async () => { try { await navigator.clipboard.writeText(script()); toast('Script copié : colle-le dans Scriptable'); } catch { toast('La copie n’a pas marché, réessaie'); } return false; },
  'widget-unlink': async () => { await S.remove('widget-link'); shown = null; try { localStorage.removeItem(KEY); } catch { /* rien à retirer */ } toast('Le widget est déconnecté'); },
}, { noUndo: true });
export const widgetRow = () => `<section class="panel"><div class="panel-h"><h3>Widget</h3></div><ul class="list"><li class="row"><a class="row-main" href="#widget"><span class="row-title">Ton QG sur l’écran d’accueil</span><span class="row-meta">${S.get('widget-link')?.lastAt ? 'Ça marche' : S.get('widget-link') ? 'Script à coller dans Scriptable' : 'Prochain rendez-vous, budget, calories, wird'}</span></a>${icon('chev-r', 16)}</li></ul></section>`;
