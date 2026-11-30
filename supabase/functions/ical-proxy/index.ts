// Fonction Supabase : récupère un calendrier iCal (Google, iCloud, Outlook, emploi du temps…)
// pour l'appli, qui ne peut pas le lire directement depuis le navigateur (règles CORS).
// Réservée aux utilisateurs connectés de l'appli.
import { createClient } from 'npm:@supabase/supabase-js@2.105.4';

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const MAX = 8 * 1024 * 1024;
const PRIVATE = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1\]?|.*\.internal$|.*\.local$)/i;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: { user } } = await sb.auth.getUser(token);
  if (!user) return json({ error: 'Connecte-toi pour ajouter un calendrier en ligne.' }, 401);

  const body = await req.json().catch(() => ({}));
  const raw = String(body.url ?? '').trim().replace(/^webcals?:\/\//i, 'https://');
  let url: URL;
  try { url = new URL(raw); } catch { return json({ error: 'Ce lien n’est pas une adresse valide.' }, 400); }
  if (!/^https?:$/.test(url.protocol) || PRIVATE.test(url.hostname)) return json({ error: 'Ce lien n’est pas accepté.' }, 400);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, redirect: 'follow', headers: { 'User-Agent': 'MonQG-Calendrier/1.0', Accept: 'text/calendar, text/plain, */*' } });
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
