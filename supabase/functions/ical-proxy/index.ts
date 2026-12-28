// Fonction Supabase : récupère un calendrier iCal (Google, iCloud, Outlook, emploi du temps…)
// pour l'appli, qui ne peut pas le lire directement depuis le navigateur (règles CORS).
// Réservée aux utilisateurs connectés de l'appli.
import { createClient } from 'npm:@supabase/supabase-js@2.105.4';
import { publicIp, publicUrl } from './host.js';

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const MAX = 8 * 1024 * 1024;

/** Un nom public peut pointer vers une adresse interne : on regarde aussi où il mène (quand la plateforme le permet). */
async function allowed(url: URL) {
  if (!publicUrl(url)) return false;
  if (/^[\d.]+$|^\[/.test(url.hostname)) return true;
  for (const type of ['A', 'AAAA'] as const) {
    try { if ((await Deno.resolveDns(url.hostname, type)).some((ip: string) => !publicIp(ip))) return false; } catch { /* pas de réponse de ce type */ }
  }
  return true;
}
/** Comme fetch, mais chaque redirection est vérifiée avant d'être suivie. null = adresse refusée. */
async function safeFetch(url: URL, init: RequestInit) {
  for (let hop = 0; hop < 6; hop++) {
    if (!await allowed(url)) return null;
    const res = await fetch(url, { ...init, redirect: 'manual' });
    const to = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
    if (!to) return res;
    await res.body?.cancel();
    url = new URL(to, url);
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: { user } } = await sb.auth.getUser(token);
  if (!user) return json({ error: 'Connecte-toi pour ajouter un calendrier en ligne.' }, 401);

  const body = await req.json().catch(() => ({}));
  const raw = String(body.url ?? '').trim().replace(/^webcals?:\/\//i, 'https://');
  let url: URL;
  try { url = new URL(raw); } catch { return json({ error: 'Ce lien n’est pas une adresse valide.' }, 400); }
  if (!publicUrl(url)) return json({ error: 'Ce lien n’est pas accepté.' }, 400);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await safeFetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'MonQG-Calendrier/1.0', Accept: 'text/calendar, text/plain, */*' } });
    if (!res) return json({ error: 'Ce lien n’est pas accepté.' }, 400);
    if (!res.ok) return json({ error: res.status === 404 ? 'Calendrier introuvable : vérifie le lien.' : res.status === 401 || res.status === 403 ? 'Ce calendrier est privé : utilise son adresse secrète iCal.' : `Le serveur du calendrier a répondu ${res.status}.` }, 502);
    const len = +(res.headers.get('content-length') ?? 0);
    if (len > MAX) return json({ error: 'Calendrier trop volumineux.' }, 413);
    const text = await res.text();
    if (text.length > MAX) return json({ error: 'Calendrier trop volumineux.' }, 413);
    if (!text.includes('BEGIN:VCALENDAR')) return json({ error: 'Ce lien ne renvoie pas un calendrier iCal (.ics).' }, 422);
    return json({ text });
  } catch (e) {
    return json({ error: (e as Error).name === 'AbortError' ? 'Le calendrier met trop de temps à répondre.' : 'Impossible de joindre ce calendrier.' }, 502);
  } finally {
    clearTimeout(timer);
  }
});
