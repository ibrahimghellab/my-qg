// Remet la clé Moodle (secret Supabase MOODLE_TOKEN) à l'appli du titulaire du compte, et à personne d'autre.
// Le secret peut contenir la clé seule (32 caractères) ou l'adresse « moodlemobile://token=… » complète.
// Secrets : MOODLE_TOKEN, QG_OWNER_ID.
import { createClient } from 'npm:@supabase/supabase-js@2.105.4';

const OWNER = Deno.env.get('QG_OWNER_ID')!;
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const HEX = /^[a-f0-9]{32}$/i;

function parseToken(raw: string): string | null {
  const s = raw.trim(), t = (s.match(/token=([A-Za-z0-9+/=_%-]+)/i) || [, s])[1]!;
  if (HEX.test(t)) return t;
  try { const p = atob(decodeURIComponent(t).replace(/-/g, '+').replace(/_/g, '/')).split(':::'); const k = [p[1], ...p].find(x => HEX.test(x || '')); if (k) return k; } catch { /* pas du base64 */ }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: { user } } = await sb.auth.getUser(jwt);
  if (!user || user.id !== OWNER) return json({ error: 'interdit' }, 401);
  const raw = Deno.env.get('MOODLE_TOKEN');
  if (!raw) return json({ error: 'Aucun secret MOODLE_TOKEN dans Supabase.' }, 404);
  const token = parseToken(raw);
  if (!token) {
    const str = raw.trim(), m = str.match(/token=([A-Za-z0-9+/=_%-]+)/i);
    const d = [`${str.length} caractères`, /moodlemobile/i.test(str) ? 'adresse moodlemobile' : '', m ? 'token= trouvé' : 'pas de token='].filter(Boolean).join(', ');
    return json({ error: `MOODLE_TOKEN ne contient pas de clé Moodle lisible (${d}).` }, 422);
  }
  return json({ token });
});
