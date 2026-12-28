// Réglages : compte, notifications, verrouillage, thème, installation, données.
import { plural } from '../../domain/format.js';
import { ls, today } from '../../data/local.js';
import { enablePush, pushState, resetPush, sendTest, syncPush, disablePush } from '../../data/push.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, icon, isTable, toast } from '../../ui/dom.js';
import { on, refresh } from '../../ui/hooks.js';
import { backLink } from '../../ui/kit.js';
import { route } from '../../ui/router.js';
import { confirmSheet, openForm } from '../../ui/sheet.js';
import { applyTheme } from '../../ui/theme.js';
import { tableColors } from '../home/blocks.js';
import { loadExamples } from './examples.js';
import { disableLock, enableLock, lockOn } from './lock.js';
import { siriRow } from './siri.js';
import { widgetRow } from './widget.js';

const SKINS = [
  ['table', 'Table', 'Tes objets sur une table, une couleur par module', ['#c9baff', '#ffdf8a', '#c5f0d8']],
  ['papier', 'Papier', 'Crème, filets fins, vert sauge', ['#F7F5F0', '#1D1C1A', '#3D6B55']],
  ['brume', 'Brume', 'Cartes douces, indigo', ['#F3F4F7', '#FFFFFF', '#4C56C9']],
  ['nuit', 'Nuit calme', 'Sombre, chiffres à empattements, sable', ['#111315', '#1B1E21', '#D9BC8C']],
  ['classique', 'Classique', 'L’ancien style de l’appli', ['#F1F3F7', '#FFFFFF', '#3348D8']],
];

/* ---------- réglages ---------- */
function renderSettings() {
  const st = S.settings();
  const n = st.notif;
  const ps = pushState();
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
  let acc = '';
  if (!S.supa) acc = `<p class="empty">L’appli fonctionne pour l’instant uniquement sur cet appareil. Pour activer le compte, la synchronisation et les notifications appli fermée, suis le guide « Mise en route » du fichier README.</p>`;
  else if (!S.session) acc = `<form class="auth" id="authForm" novalidate>
      <div class="field"><label for="authEmail">E-mail</label><input id="authEmail" type="email" autocomplete="email" inputmode="email" required></div>
      <div class="field"><label for="authPass">Mot de passe</label><input id="authPass" type="password" autocomplete="current-password" minlength="6" required></div>
      <p class="err" id="authErr" hidden></p>
      <div class="acts"><button class="btn" data-auth="in">Se connecter</button><button class="btn ghost" type="button" data-action="auth-up">Créer mon compte</button><button class="link" type="button" data-action="auth-reset">Mot de passe oublié</button></div></form>`;
  else acc = `<div class="row"><span class="row-main"><span class="row-title">${esc(S.session.user.email)}</span><span class="row-meta">${syncLabel()}</span></span><button class="btn sm ghost" data-action="sync-now">Synchroniser</button></div>
      <div class="acts"><button class="btn sm ghost" data-action="auth-password">Changer mon mot de passe</button><button class="btn sm danger" data-action="auth-out">Se déconnecter</button></div>`;
  const toggle = (k, label) => `<label class="toggle-row"><span>${label}</span><button class="switch" role="switch" aria-checked="${!!n[k]}" data-action="notif-toggle" data-k="${k}"></button></label>`;
  return `${backLink()}
  <section class="panel"><div class="panel-h"><h3>Compte et synchronisation</h3></div>${acc}</section>
  <section class="panel"><div class="panel-h"><h3>Notifications</h3></div>
    ${!standalone && isIOS ? `<div class="banner">${icon('download', 20)}<div><b>Installe d’abord l’appli</b><span>Sur iPhone, les notifications ne marchent qu’une fois l’appli ajoutée à l’écran d’accueil (voir plus bas).</span></div></div>` : ''}
    <div class="row"><span class="row-main"><span class="row-title">Notifications sur cet appareil</span><span class="row-meta">${esc(ps.label)}</span></span>
      ${ps.canEnable ? '<button class="btn sm" data-action="push-enable">Activer</button>' : ''}${ps.enabled && S.session ? '<button class="btn sm ghost" data-action="push-test">Tester</button><button class="btn sm ghost" data-action="push-reset">Réparer</button>' : ''}</div>
    <div class="field"><label for="digestTime">Résumé du matin à</label><input id="digestTime" type="time" value="${esc(st.digestTime)}" data-change="digest-time"></div>
    <div class="toggles">${toggle('digest', 'Résumé de la journée')}${toggle('events', 'Rendez-vous')}${toggle('goals', 'Objectifs (rappel le dernier jour)')}${toggle('meds', 'Médicaments (à chaque prise)')}${toggle('budget', 'Budget (80 % et dépassement)')}${toggle('calories', 'Bilan calories du soir (21:00)')}${toggle('wird', 'Wird (à l’heure choisie)')}${toggle('reminders', 'Rappels')}${toggle('tasks', 'Tâches avec une heure')}${toggle('courses', 'Cours (15 min avant)')}${toggle('exams', 'Examens (J-7 et veille)')}${toggle('deadlines', 'Papiers et échéances')}${toggle('subs', 'Prélèvements (la veille)')}${toggle('habits', 'Habitudes')}${toggle('routines', 'Routines')}${toggle('review', 'Bilan du dimanche soir')}</div></section>
  ${siriRow()}
  ${widgetRow()}
  <section class="panel"><div class="panel-h"><h3>Verrouillage</h3></div>
    <label class="toggle-row"><span>Demander Face ID à l'ouverture<br><small class="muted">Sur cet appareil. Pas de nouvelle demande si tu reviens en moins d'une minute.</small></span><button class="switch" role="switch" aria-checked="${lockOn()}" data-action="lock-toggle"></button></label></section>
  <section class="panel"><div class="panel-h"><h3>Thème</h3></div>
    <div class="skin-pick">${SKINS.map(([v, l, d, sw]) => `<button data-action="skin" data-v="${v}" aria-pressed="${ls.get('qg-skin', 'table') === v}"><span class="sw">${sw.map(c => `<i style="background:${c}"></i>`).join('')}</span><b>${l}</b><span>${d}</span></button>`).join('')}</div>
    <div class="panel-h"><h3>Apparence</h3></div>
    <div class="seg" role="group" aria-label="Apparence">${[['auto', 'Automatique'], ['light', 'Clair'], ['dark', 'Sombre']].map(([v, l]) => `<button data-action="theme" data-v="${v}" aria-pressed="${(ls.get('qg-theme', 'auto')) === v}">${l}</button>`).join('')}</div>${isTable() ? `
    <div class="panel-h"><h3>Couleur de la table</h3></div>${tableColors(ls.get('qg-table-couleur', 0))}
    <div class="panel-h"><h3>Animations</h3></div>
    <div class="seg" role="group" aria-label="Animations">${[['full', 'Toutes'], ['soft', 'Douces'], ['off', 'Aucune']].map(([v, l]) => `<button data-action="anim" data-v="${v}" aria-pressed="${ls.get('qg-anim', 'full') === v}">${l}</button>`).join('')}</div>
    <div class="acts"><button class="btn sm ghost" data-action="table-arrange" data-v="1">Arranger ma table</button></div>` : ''}</section>
  <section class="panel"><div class="panel-h"><h3>Installer sur iPhone</h3></div>
    ${standalone ? '<p class="empty">L’appli est installée. Tu peux l’ouvrir depuis ton écran d’accueil.</p>' : `<ol class="steps"><li>Ouvre cette page dans <b>Safari</b>.</li><li>Touche le bouton <b>Partager</b> ${icon('share', 16)} en bas de l’écran.</li><li>Choisis <b>Sur l’écran d’accueil</b>, puis <b>Ajouter</b>.</li><li>Ouvre Mon QG depuis l’icône, connecte-toi, puis active les notifications ici.</li></ol>`}</section>
  <section class="panel"><div class="panel-h"><h3>Mes données</h3></div>
    <div class="acts"><button class="btn sm ghost" data-action="export">${icon('download', 16)}Exporter (JSON)</button><label class="btn sm ghost" for="importFile">${icon('upload', 16)}Importer</label><input type="file" id="importFile" accept="application/json,.json" hidden data-change="import"></div>
    <div class="acts">${S.all().some(i => i.example) ? '<button class="btn sm danger" data-action="clear-examples">Supprimer les exemples</button>' : '<button class="btn sm ghost" data-action="load-examples">Charger des exemples</button>'}</div></section>
  <p class="muted small center">Mon QG · version ${window.QG_VERSION || ''}</p>`;
}
function syncLabel() {
  const s = S.status;
  if (s.state === 'syncing') return 'Synchronisation…';
  if (s.state === 'error') return 'Erreur de synchro : ' + esc(s.error || '');
  if (s.state === 'offline') return 'Hors connexion, les changements partiront au retour du réseau';
  if (s.lastSync) return 'Synchronisé à ' + new Date(s.lastSync).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return 'Connecté';
}

route('reglages', { title: 'Réglages', render: renderSettings });

register({
  'auth-up': async () => authDo('up'),
  'auth-reset': async () => {
    const email = document.getElementById('authEmail')?.value.trim();
    if (!email) return authErr('Saisis ton e-mail, puis touche « Mot de passe oublié ».');
    try { await S.resetPassword(email); toast('E-mail de réinitialisation envoyé'); } catch (e) { authErr(e.message); }
  },
  'auth-password': () => openPasswordForm(),
  'lock-toggle': async () => { if (lockOn()) await disableLock(); else await enableLock(); },
  'auth-out': async () => {
    await S.sync();
    const n = S.unsynced();
    const text = n ? `Attention : ${plural(n, 'changement')} pas encore envoyé${n > 1 ? 's' : ''} (réseau ou serveur indisponible) ${n > 1 ? 'seront perdus' : 'sera perdu'}. Le reste est sur ton compte et reviendra à la prochaine connexion.`
      : 'Les données de ce téléphone seront effacées. Elles restent sur ton compte et reviendront à la prochaine connexion.';
    if (await confirmSheet('Se déconnecter ?', text, 'Se déconnecter')) { await disablePush(); await S.signOut(); toast('Déconnecté'); }
  },
  'sync-now': () => S.sync(),
  'push-enable': async () => { try { await enablePush(); toast('Notifications activées sur cet appareil'); } catch (e) { toast(e.message || String(e)); } },
  'push-reset': async () => { try { await resetPush(); toast('Notifications réinstallées. Touche « Tester ».'); } catch (e) { toast(e.message || String(e)); } },
  'push-test': async () => { try { await sendTest(); toast('Notification de test envoyée'); } catch (e) { toast(e.message || 'Le test a échoué'); } },
  'notif-toggle': async el => { const n = S.settings().notif; await S.updateSettings({ notif: { ...n, [el.dataset.k]: !n[el.dataset.k] } }); },
  'digest-time': async el => { if (el.value) await S.updateSettings({ digestTime: el.value }); },
  'theme': el => { ls.set('qg-theme', el.dataset.v); applyTheme(); },
  'anim': el => { ls.set('qg-anim', el.dataset.v); applyTheme(); },
  'skin': el => { ls.set('qg-skin', el.dataset.v); applyTheme(); },
  'export': () => {
    const data = JSON.stringify({ app: 'mon-qg', exportedAt: new Date().toISOString(), items: S.all().map(({ _u, _s, _b, ...i }) => i) }, null, 2);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    a.download = `mon-qg-${today()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
  'import': async el => {
    const f = el.files && el.files[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      const items = (j.items || []).filter(i => i && i.id && i.kind);
      if (!items.length) throw new Error('Aucun élément trouvé dans ce fichier.');
      if (!(await confirmSheet('Importer ces données ?', `${plural(items.length, 'élément')} seront ajoutés ou remplacés.`, 'Importer', false))) return;
      await S.saveMany(items);
      toast(`${plural(items.length, 'élément')} importé${items.length > 1 ? 's' : ''}`);
    } catch (e) { toast('Import impossible : ' + (e.message || 'fichier illisible')); }
    el.value = '';
  },
  'load-examples': async el => { if (el) el.disabled = true; await loadExamples(); toast('Exemples chargés. Tu peux les supprimer dans Réglages.'); },
  'clear-examples': async () => {
    if (!(await confirmSheet('Supprimer les exemples ?', 'Seuls les éléments marqués « exemple » seront supprimés.', 'Supprimer'))) return;
    await S.removeMany(S.all().filter(i => i.example).map(i => i.id)); toast('Exemples supprimés');
  },
}, { noUndo: ['auth-up', 'auth-reset', 'auth-password', 'lock-toggle', 'auth-out', 'sync-now', 'push-enable', 'push-reset', 'push-test', 'theme', 'anim', 'skin', 'export', 'import'] });

const PW_ERR = {
  'New password should be different from the old password.': 'Le nouveau mot de passe doit être différent de l’ancien.',
  'Auth session missing!': 'Ta session a expiré : reconnecte-toi, puis recommence.',
};
export function openPasswordForm(recovery = false) {
  openForm({
    title: recovery ? 'Choisis un nouveau mot de passe' : 'Changer mon mot de passe',
    intro: '<p class="hint">Au moins 10 caractères. Idéalement une phrase facile à retenir pour toi, que tu n’utilises nulle part ailleurs.</p>',
    fields: [
      { k: 'pw', label: 'Nouveau mot de passe', type: 'password', required: true, full: true },
      { k: 'pw2', label: 'Confirme le nouveau mot de passe', type: 'password', required: true, full: true },
    ],
    submitLabel: 'Enregistrer',
    onSubmit: async v => {
      if ((v.pw || '').length < 10) return 'Le mot de passe doit faire au moins 10 caractères.';
      if (v.pw !== v.pw2) return 'Les deux mots de passe ne sont pas identiques.';
      try { await S.changePassword(v.pw); } catch (e) { const m = String(e.message || e); return PW_ERR[m] || (/at least (\d+)/.test(m) ? `Le mot de passe doit faire au moins ${m.match(/at least (\d+)/)[1]} caractères.` : m); }
      toast('Mot de passe modifié');
    },
  });
}

function authErr(m) { const e = document.getElementById('authErr'); if (e) { e.textContent = m; e.hidden = false; } else toast(m); }
const FR_ERR = { 'Invalid login credentials': 'E-mail ou mot de passe incorrect.', 'Email not confirmed': 'Confirme d’abord ton adresse grâce à l’e-mail reçu, puis reviens te connecter.', 'User already registered': 'Un compte existe déjà avec cet e-mail. Connecte-toi.', 'Signups not allowed for this instance': 'Les inscriptions sont fermées : Mon QG est réservé à son propriétaire. Connecte-toi avec ton compte.' };
export async function authDo(mode) {
  const email = document.getElementById('authEmail')?.value.trim(), pass = document.getElementById('authPass')?.value;
  if (!email || !pass) return authErr('Saisis ton e-mail et ton mot de passe.');
  if (pass.length < 6) return authErr('Le mot de passe doit faire au moins 6 caractères.');
  try {
    if (mode === 'up') {
      const r = await S.signUp(email, pass);
      if (!r.session) toast('Compte créé. Confirme ton adresse avec l’e-mail reçu, puis connecte-toi.');
      else toast('Compte créé, bienvenue');
    } else { await S.signIn(email, pass); toast('Connecté'); }
  } catch (e) { authErr(FR_ERR[e.message] || e.message); }
}

on('recovery', () => { location.hash = 'reglages'; setTimeout(() => openPasswordForm(true), 200); });
document.addEventListener('submit', async e => { if (e.target.id !== 'authForm') return; e.preventDefault(); await authDo('in'); refresh(); });

on('ready', syncPush);
