// Comptes école : Moodle (clé personnelle, synchro depuis le téléphone) et MyEfrei (compte accompagnateur,
// synchronisé côté serveur : les identifiants vivent dans les secrets Supabase, jamais dans l'appli).
import { plural } from '../../domain/format.js';
import { MOODLE_URL, connect, disconnect, linked, moodle, setLink, sync } from '../../data/moodle.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, icon, toast } from '../../ui/dom.js';
import { on } from '../../ui/hooks.js';
import { note, section } from '../../ui/kit.js';
import { route } from '../../ui/router.js';
import { confirmSheet, openForm } from '../../ui/sheet.js';
import { courses } from './model.js';

const ago = ts => { if (!ts) return 'jamais'; const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? "à l'instant" : m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : `il y a ${Math.round(m / 1440)} j`; };
let busy = false;

function renderSchool() {
  const m = moodle();
  let html = `<a class="back" href="#etudes">${icon('chev-l', 16)}Études</a>`;
  if (m) {
    const sm = m.summary || {};
    const opts = cid => `<option value="">Ne pas lier</option>${courses().map(c => `<option value="${esc(c.id)}"${c.id === cid ? ' selected' : ''}>${esc(c.title)}</option>`).join('')}`;
    const list = (m.all || []).map(mc => { const c = linked({ id: mc.id, fullname: mc.name }); return `<li class="row k-row"><span class="row-main"><span class="row-title">${esc(mc.name)}</span></span><select class="e-link" data-change="mdl-link" data-mdl="${mc.id}" aria-label="Cours lié">${opts(c?.id)}</select></li>`; }).join('');
    html += section('Moodle', `<div class="e-acct"><span class="k-ic">${icon('book', 18)}</span><div><b>${esc(m.name || 'Connecté')}</b><span class="row-meta">${esc(MOODLE_URL.replace('https://', ''))}</span></div><span class="pill ok">connecté</span></div>
      <ul class="list k-list"><li class="row k-row"><span class="k-ic">${icon('refresh', 18)}</span><span class="row-main"><span class="row-title">Synchronisé ${ago(m.lastSync)}</span><span class="row-meta">${sm.linked != null ? `${plural(sm.linked, 'cours lié', 'cours liés')} sur ${sm.courses} · ${plural(sm.sections || 0, 'chapitre')} · ${plural(sm.evals || 0, 'échéance')} · ${plural(sm.grades || 0, 'note')}` : 'pas encore synchronisé'}</span></span><button class="btn sm" data-action="mdl-sync"${busy ? ' disabled' : ''}>${busy ? 'En cours…' : 'Maintenant'}</button></li></ul>
      ${sm.gradeErr ? note('alert', `Moodle refuse l’accès aux notes (${esc(sm.gradeErr)}). Utilise « Coller mes notes » dans Études → Notes.`, 'warn') : sm.linked != null && !sm.grades ? note('cap', sm.gradeItems ? `${plural(sm.gradeItems, 'élément noté', 'éléments notés')} dans Moodle, mais aucune note publiée pour l’instant.` : 'Aucun élément noté dans tes cours Moodle : l’école publie sans doute ses notes sur MyEfrei. Utilise « Coller mes notes » dans Études → Notes.') : ''}
      ${list ? `<details${sm.unlinked?.length ? ' open' : ''}><summary>Cours Moodle et cours de l’appli${sm.unlinked?.length ? ` · ${sm.unlinked.length} non liés` : ''}</summary><ul class="list k-list">${list}</ul><p class="hint">Les cours sont reconnus par leur nom. Corrige ici si besoin.</p></details>` : ''}
      <div class="acts"><button class="link" data-action="mdl-off">Déconnecter Moodle</button></div>`);
  } else {
    html += section('Moodle', `<div class="e-acct"><span class="k-ic">${icon('book', 18)}</span><div><b>Pas connecté</b><span class="row-meta">${esc(MOODLE_URL.replace('https://', ''))}</span></div></div>
      <ol class="steps"><li>Sur ton téléphone ou ton ordi, ouvre <b>Moodle</b> et connecte-toi.</li><li>Menu de ton profil → <b>Préférences</b> → <b>Clés de sécurité</b>.</li><li>Copie la clé du service <b>Moodle mobile web service</b> (32 caractères).</li><li>Reviens ici et colle-la.</li></ol>
      <details><summary>Pas de clé dans la liste ?</summary><ol class="steps"><li>Sur un ordinateur, dans <b>Chrome</b>, connecte-toi à Moodle.</li><li>Ouvre la Console (<b>F12</b>, ou Cmd + Option + J sur Mac).</li><li>Dans le même onglet, va sur l’adresse ci-dessous. La page reste blanche, c’est normal.</li><li>Une ligne rouge apparaît : <b>Failed to launch 'moodlemobile://token=…'</b>. Copie tout ce qui est entre les guillemets et colle-le ici, sur le téléphone (par Notes ou AirDrop). L’appli s’occupe de le décoder.</li></ol><p class="hint mono" style="word-break:break-all">${esc(MOODLE_URL)}/admin/tool/mobile/launch.php?service=moodle_mobile_app&amp;passport=12345&amp;urlscheme=moodlemobile</p></details>
      <div class="acts"><a class="btn ghost" href="${MOODLE_URL}/user/managetoken.php" target="_blank" rel="noopener">${icon('link', 16)}Ouvrir les clés</a><button class="btn" data-action="mdl-connect">Coller ma clé</button></div>
      <div class="acts"><button class="btn ghost" data-action="mdl-from-server">${icon('refresh', 16)}Récupérer la clé depuis Supabase</button></div>
      <p class="hint">Si tu as mis la clé (ou l’adresse moodlemobile://token=…) dans les secrets Supabase sous le nom <b>MOODLE_TOKEN</b>.</p>
      <p class="hint">${icon('lock', 14)} La clé reste sur ce téléphone, elle n’est ni synchronisée ni envoyée ailleurs que sur Moodle. Elle donne accès à ton compte Moodle : ne la partage pas.</p>`);
  }
  const ef = S.get('efreistatus');
  html += section('MyEfrei', `<div class="e-acct"><span class="k-ic">${icon('school', 18)}</span><div><b>${ef?.state === 'ok' ? 'Compte accompagnateur' : 'Notes officielles'}</b><span class="row-meta">${ef?.state === 'ok' ? `synchronisé ${ago(ef.lastSync)}` : 'compte accompagnateur, lecture seule'}</span></div><span class="pill ${ef?.state === 'ok' ? 'ok' : ef?.state === 'error' ? 'warn' : ''}">${ef?.state === 'ok' ? 'connecté' : ef?.state === 'error' ? 'erreur' : 'en attente'}</span></div>
    ${ef?.state === 'error' ? note('alert', esc(ef.error || 'La dernière synchro a échoué.'), 'warn') : ''}
    ${note('lock', 'MyEfrei n’a pas d’API publique : la synchro se fait côté serveur avec un compte accompagnateur. Son identifiant et son mot de passe vont dans les secrets du serveur (EFREI_LOGIN, EFREI_PASSWORD), jamais dans l’appli ni dans un message.')}`);
  return html;
}

register({
  'mdl-connect': () => openForm({
    title: 'Clé Moodle', submitLabel: 'Connecter',
    intro: '<p class="hint">Colle la clé « Moodle mobile web service » de la page Clés de sécurité, ou toute l’adresse « moodlemobile://token=… ».</p>',
    fields: [{ k: 'token', label: 'Clé ou adresse moodlemobile://', type: 'password', full: true, required: true }],
    onSubmit: async v => {
      try { const r = await connect(v.token); toast(r ? `Moodle connecté : ${plural(r.linked, 'cours lié', 'cours liés')}, ${plural(r.evals, 'échéance')}` : 'Moodle connecté'); }
      catch (e) { return e.message || 'Connexion impossible'; }
    },
  }),
  'mdl-from-server': async () => {
    if (!S.supa) return toast('Connecte-toi d’abord pour activer la synchro.');
    const { data, error } = await S.supa.functions.invoke('moodle-key', { body: {} });
    if (error || !data?.token) { let msg = data?.error; try { msg = msg || (await error?.context?.json())?.error; } catch { /* rien */ } return toast(msg === 'interdit' ? 'Connecte-toi d’abord (Réglages → synchro).' : msg || 'Clé introuvable sur Supabase'); }
    try { const r = await connect(data.token); toast(r ? `Moodle connecté : ${plural(r.linked, 'cours lié', 'cours liés')}, ${plural(r.evals, 'échéance')}` : 'Moodle connecté'); }
    catch (e) { toast(e.message || 'Connexion impossible'); }
  },
  'mdl-sync': async () => {
    busy = true;
    try { const r = await sync({ force: true }); toast(r ? `Moodle à jour : ${plural(r.evals, 'échéance')}, ${plural(r.grades, 'note')}` : 'Moodle à jour'); }
    catch (e) { toast(e.message || 'Synchro impossible'); }
    finally { busy = false; }
  },
  'mdl-link': async el => { await setLink(el.dataset.mdl, el.value); sync({ force: true }).catch(() => {}); },
  'mdl-off': async () => { if (await confirmSheet('Déconnecter Moodle', 'La clé est effacée de ce téléphone. Ce qui a déjà été récupéré reste dans tes cours.', 'Déconnecter', true)) { disconnect(); toast('Moodle déconnecté'); } },
});

route('ecole', { title: 'Comptes école', tab: 'plus', render: renderSchool });

on('ready', sync);
on('visible', sync);
