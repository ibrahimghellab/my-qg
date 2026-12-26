// Données de l'appli : d'abord sur l'appareil (IndexedDB), puis synchronisées avec Supabase
// quand l'utilisateur est connecté. Dernière écriture gagnante, suppressions "douces".
import { idb } from './db.js';
import { uid, tz } from './util.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { DEFAULT_NOTIF } from './schedule.js';

const map = new Map();
const listeners = new Set();
let outbox = new Set();          // ids modifiés localement, pas encore envoyés
let lastPull = null;             // horodatage serveur du dernier élément reçu
let syncTimer = null, syncing = false;

export const supa = (SUPABASE_URL && SUPABASE_ANON_KEY && window.supabase)
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  : null;
export let session = null;
export const status = { state: supa ? 'offline' : 'local', lastSync: null, error: null };

const emit = () => listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
export const subscribe = fn => { listeners.add(fn); return () => listeners.delete(fn); };

export const all = kind => [...map.values()].filter(i => !i.deleted && (!kind || i.kind === kind));
export const get = id => { const i = map.get(id); return i && !i.deleted ? i : null; };

export function settings() {
  const s = get('settings') || {};
  return { digestTime: '07:30', theme: 'auto', monthlyBudget: 0, ...s, notif: { ...DEFAULT_NOTIF, ...(s.notif || {}) } };
}

async function persistOutbox() { await idb.setMeta('outbox', [...outbox]); }

/* ---------- annuler ----------
   Pendant une action, on garde la version d'avant de chaque élément touché. */
const journals = new Set();
export const track = () => { const j = new Map(); if (journals.size) { j.mixed = true; journals.forEach(x => { x.mixed = true; }); } journals.add(j); return j; };
export const untrack = j => journals.delete(j);
const note = id => journals.forEach(j => { if (!j.has(id)) j.set(id, map.get(id) || null); });
/** Remet les éléments comme avant (un élément qui venait d'être créé est retiré). */
export const undo = j => saveMany([...j].map(([id, old]) => old || { ...map.get(id), deleted: true }));

/** Une date de fin enregistrée en nombre (ancien format) est relue comme les autres : du texte. */
const clean = i => typeof i.doneAt === 'number' ? { ...i, doneAt: new Date(i.doneAt).toISOString() } : i;
export async function save(item) {
  const it = { ...clean(item), id: item.id || uid(), _u: Date.now() };
  if (!it.createdAt) it.createdAt = Date.now();
  note(it.id);
  map.set(it.id, it);
  outbox.add(it.id);
  emit();
  try { await idb.put(it); await persistOutbox(); } catch (e) { console.error(e); }
  scheduleSync(800);
  return it;
}
export async function saveMany(items) {
  const now = Date.now();
  const out = items.map(i => ({ ...clean(i), id: i.id || uid(), _u: now, createdAt: i.createdAt || now }));
  out.forEach(i => { note(i.id); map.set(i.id, i); outbox.add(i.id); });
  emit();
  try { await idb.putMany(out); await persistOutbox(); } catch (e) { console.error(e); }
  scheduleSync(800);
  return out;
}
export const remove = id => { const i = map.get(id); return i ? save({ ...i, deleted: true }) : null; };
export const removeMany = ids => saveMany(ids.map(id => map.get(id)).filter(Boolean).map(i => ({ ...i, deleted: true })));
export const newId = uid;

export async function updateSettings(patch) {
  const cur = get('settings') || { id: 'settings', kind: 'settings' };
  return save({ ...cur, ...patch, id: 'settings', kind: 'settings', tz: tz() });
}

/* ---------- synchronisation ---------- */
export function scheduleSync(ms = 0) {
  if (!supa || !session) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(sync, ms);
}

function toRow(i) {
  const { id, kind, deleted, _u, ...data } = i;
  return { id, kind, data, deleted: !!deleted };
}

export async function sync() {
  if (!supa || !session || syncing) return;
  if (!navigator.onLine) { status.state = 'offline'; emit(); return; }
  syncing = true; status.state = 'syncing'; emit();
  try {
    // 1. Envoi des modifications locales
    const ids = [...outbox];
    if (ids.length) {
      const snap = new Map(ids.map(id => [id, map.get(id)?._u]));
      const rows = ids.map(id => map.get(id)).filter(Boolean).map(toRow);
      for (let i = 0; i < rows.length; i += 200) {
        const { error } = await supa.from('items').upsert(rows.slice(i, i + 200), { onConflict: 'user_id,id' });
        if (error) throw error;
      }
      ids.forEach(id => { if (map.get(id)?._u === snap.get(id)) outbox.delete(id); });
      await persistOutbox();
    }
    // 2. Réception des modifications distantes (avec 10 s de recouvrement)
    let since = lastPull ? new Date(new Date(lastPull).getTime() - 10000).toISOString() : '1970-01-01T00:00:00Z';
    let changed = false;
    for (let page = 0; page < 50; page++) {
      const { data, error } = await supa.from('items').select('id,kind,data,deleted,updated_at').gte('updated_at', since).order('updated_at', { ascending: true }).limit(1000);
      if (error) throw error;
      const fresh = [];
      for (const r of data) {
        if (outbox.has(r.id)) continue;
        const local = map.get(r.id);
        const it = { ...clean(r.data), id: r.id, kind: r.kind, deleted: r.deleted, _u: local?._u || 0, _s: r.updated_at };
        if (local && local._s === r.updated_at) continue;
        map.set(r.id, it); fresh.push(it);
      }
      if (fresh.length) { changed = true; await idb.putMany(fresh); }
      if (data.length) { lastPull = data[data.length - 1].updated_at; await idb.setMeta('lastPull', lastPull); }
      if (data.length < 1000) break;
      since = lastPull;
    }
    status.state = 'synced'; status.lastSync = Date.now(); status.error = null;
    if (changed) emit();
  } catch (e) {
    console.error(e);
    status.state = 'error'; status.error = e.message || String(e);
  } finally {
    syncing = false; emit();
    if (outbox.size && status.state === 'synced') scheduleSync(1500);
  }
}

/* ---------- compte ---------- */
export async function signIn(email, password) {
  const { data, error } = await supa.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}
export async function signUp(email, password) {
  const { data, error } = await supa.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
  if (error) throw error;
  return data;
}
/** Change le mot de passe du compte connecté (aussi utilisé après le lien « mot de passe oublié »). */
export async function changePassword(password) {
  const { error } = await supa.auth.updateUser({ password });
  if (error) throw error;
}
export async function resetPassword(email) {
  const { error } = await supa.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname + '#reglages' });
  if (error) throw error;
}
export async function signOut() {
  await supa.auth.signOut();
  await idb.clear(); await idb.clearMeta();
  map.clear(); outbox = new Set(); lastPull = null;
  emit();
}

/* ---------- démarrage ---------- */
export async function init() {
  try {
    const items = await idb.all();
    items.forEach(i => map.set(i.id, clean(i)));
    outbox = new Set((await idb.getMeta('outbox')) || []);
    lastPull = (await idb.getMeta('lastPull')) || null;
  } catch (e) { console.error('IndexedDB indisponible', e); }
  emit();
  if (!supa) return;
  const { data } = await supa.auth.getSession();
  await onSession(data.session);
  supa.auth.onAuthStateChange((ev, s) => { onSession(s); if (ev === 'PASSWORD_RECOVERY') setTimeout(() => window.dispatchEvent(new CustomEvent('qg-recovery')), 300); });
  window.addEventListener('online', () => scheduleSync(0));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') scheduleSync(0); });
  setInterval(() => { if (document.visibilityState === 'visible') scheduleSync(0); }, 60000);
}

async function onSession(s) {
  const was = session?.user?.id;
  session = s;
  if (!s) { status.state = 'offline'; emit(); return; }
  const owner = await idb.getMeta('owner');
  if (owner !== s.user.id) {
    // Premier compte sur cet appareil : on envoie tout ce qui a été créé hors ligne.
    map.forEach((_, id) => outbox.add(id));
    lastPull = null;
    await idb.setMeta('owner', s.user.id);
    await idb.setMeta('lastPull', null);
    await persistOutbox();
  }
  if (was !== s.user.id) { emit(); scheduleSync(0); }
}
