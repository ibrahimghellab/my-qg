// Abonnement aux notifications push (Web Push, compatible iPhone iOS 16.4+ une fois l'appli installée).
import { VAPID_PUBLIC_KEY } from './config.js';
import { ls, tz } from './local.js';
import * as S from './store.js';

const b64ToBytes = b64 => {
  const p = '='.repeat((4 - b64.length % 4) % 4);
  const raw = atob((b64 + p).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
};

export function pushState() {
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!supported) return { label: /iPhone|iPad/.test(navigator.userAgent) ? 'Disponible une fois l’appli installée sur l’écran d’accueil' : 'Non pris en charge par ce navigateur', canEnable: false };
  const perm = Notification.permission;
  if (perm === 'denied') return { label: 'Bloquées. Autorise-les dans Réglages iOS > Notifications > Mon QG.', canEnable: false };
  if (!S.supa) return { label: 'Nécessite la configuration du serveur (voir README)', canEnable: false };
  if (!S.session) return { label: 'Connecte-toi pour les activer', canEnable: false };
  const enabled = perm === 'granted' && ls.get('qg-push', null) === S.session.user.id;
  return { label: enabled ? 'Activées : tu es prévenu même appli fermée' : 'Désactivées', canEnable: !enabled, enabled };
}

export async function enablePush() {
  if (!S.supa || !S.session) throw new Error('Connecte-toi d’abord.');
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) throw new Error('Installe d’abord l’appli sur l’écran d’accueil (Partager > Sur l’écran d’accueil).');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Notifications refusées. Tu peux les autoriser dans les réglages du téléphone.');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID_PUBLIC_KEY) });
  const j = sub.toJSON();
  const { error } = await S.supa.from('push_subscriptions').upsert({
    user_id: S.session.user.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, user_agent: navigator.userAgent.slice(0, 200)
  }, { onConflict: 'endpoint' });
  if (error) throw new Error('Enregistrement impossible : ' + error.message);
  await S.updateSettings({ tz: tz() });
  ls.set('qg-push', S.session.user.id);
}

/** Refait l'abonnement à neuf : iOS rend parfois un abonnement muet (Apple accepte, rien ne s'affiche). */
export async function resetPush() {
  if (!S.supa || !S.session) throw new Error('Connecte-toi d’abord.');
  const reg = await navigator.serviceWorker.ready;
  const old = await reg.pushManager.getSubscription();
  // On retire tous les anciens appareils de ce compte (un seul téléphone utilisé) puis on se réabonne.
  await S.supa.from('push_subscriptions').delete().eq('user_id', S.session.user.id);
  if (old) await old.unsubscribe().catch(() => {});
  ls.set('qg-push', null);
  await enablePush();
}

/** À la déconnexion : ce téléphone ne doit plus recevoir les rappels du compte. */
export async function disablePush() {
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (sub) { await S.supa.from('push_subscriptions').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe(); }
  } catch (e) { console.warn('disablePush', e); }
  ls.set('qg-push', null);
}

/** Au démarrage : si les notifications sont autorisées, s'assure que l'abonnement de CE téléphone est bien connu du serveur. */
export async function syncPush() {
  try {
    if (!S.supa || !S.session || !('PushManager' in window) || Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID_PUBLIC_KEY) });
    const j = sub.toJSON();
    await S.supa.from('push_subscriptions').upsert({ user_id: S.session.user.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, user_agent: navigator.userAgent.slice(0, 200) }, { onConflict: 'endpoint' });
    ls.set('qg-push', S.session.user.id);
  } catch (e) { console.warn('syncPush', e); }
}

export async function sendTest() {
  const { data, error } = await S.supa.functions.invoke('send-notifications', { body: { test: true } });
  if (error) throw new Error('Le serveur de notifications ne répond pas. Vérifie la fonction dans Supabase.');
  if (data && data.sent === 0) throw new Error('Aucun appareil abonné trouvé. Réactive les notifications.');
}
