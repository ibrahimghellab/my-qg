// Verrouillage de l'appli avec Face ID / Touch ID (WebAuthn, clé d'accès propre à cet appareil).
// C'est un écran de verrouillage : il empêche quelqu'un qui a ton téléphone déverrouillé d'ouvrir Mon QG,
// mais les données restent stockées sur l'appareil (protégées par le code de l'iPhone).
import { toast } from './util.js';

const KEY = 'qg-lock';
const GRACE = 60 * 1000; // pas de nouvelle demande si l'appli n'a été quittée que moins d'une minute
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const rand = n => crypto.getRandomValues(new Uint8Array(n));
const conf = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
export const lockOn = () => !!conf();
export const lockAvailable = async () => !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable?.().catch(() => false));

const el = () => document.getElementById('lock');
function show() { const l = el(); if (l) { l.hidden = false; document.documentElement.classList.add('locked-app'); } }
function hide() { const l = el(); if (l) { l.hidden = true; document.documentElement.classList.remove('locked-app'); } }

async function verify(c = conf()) {
  await navigator.credentials.get({ publicKey: { challenge: rand(32), rpId: location.hostname, allowCredentials: [{ type: 'public-key', id: unb64(c.id) }], userVerification: 'required', timeout: 60000 } });
}

let busy = false;
export async function unlock() {
  const c = conf(); if (!c) return hide();
  if (busy) return; busy = true;
  const msg = document.getElementById('lockMsg');
  try { await verify(c); hide(); try { sessionStorage.setItem('qg-unlocked', String(Date.now())); } catch {} }
  catch (e) { if (msg) msg.textContent = e.name === 'NotAllowedError' ? 'Touche le bouton pour réessayer.' : 'Face ID indisponible : ' + e.message; }
  busy = false;
}

export async function enableLock() {
  if (!await lockAvailable()) { toast('Face ID / Touch ID n’est pas disponible sur cet appareil.'); return false; }
  try {
    const cred = await navigator.credentials.create({ publicKey: {
      rp: { name: 'Mon QG', id: location.hostname }, user: { id: rand(16), name: 'Verrouillage Mon QG', displayName: 'Verrouillage Mon QG' },
      challenge: rand(32), pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' }, timeout: 60000,
    } });
    localStorage.setItem(KEY, JSON.stringify({ id: b64(cred.rawId), at: Date.now() }));
    toast('Verrouillage activé'); return true;
  } catch (e) { toast(e.name === 'NotAllowedError' ? 'Activation annulée' : 'Impossible : ' + e.message); return false; }
}
export async function disableLock() {
  try { await verify(); } catch { toast('Confirme avec Face ID pour désactiver.'); return false; }
  localStorage.removeItem(KEY); toast('Verrouillage désactivé'); return true;
}

export function initLock() {
  if (!lockOn()) return hide();
  document.getElementById('lockBtn')?.addEventListener('click', unlock);
  let recent = 0; try { recent = +sessionStorage.getItem('qg-unlocked') || 0; } catch {}
  if (Date.now() - recent > GRACE) { show(); unlock(); } else hide();
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (!lockOn()) return;
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); show(); } // masque aussi l'aperçu du sélecteur d'applis
    else if (Date.now() - hiddenAt < GRACE) hide();
    else unlock();
  });
}
