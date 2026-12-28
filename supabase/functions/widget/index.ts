// Résumé pour le widget de l'iPhone (appli Scriptable) : prochain rendez-vous, budget du jour, calories, wird, évaluation.
// Authentification : un code secret créé dans l'appli (Réglages > Widget). Seule son empreinte SHA-256 est stockée
// (élément « widget-link »). Ce code donne seulement ces quelques chiffres ; il ne permet ni d'écrire ni de lire le reste.
// POST { tz } avec l'en-tête x-widget-code → { date, min, tiles: [{ id, t, big, sub, part? }] }.
// Secret : QG_OWNER_ID.
import { createClient } from 'npm:@supabase/supabase-js@2.105.4';
import { addDays, localNow } from './schedule.js';
import { KINDS, SINCE, summaryOf } from './summary.js';

const OWNER = Deno.env.get('QG_OWNER_ID')!;
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const sha256 = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const mine = () => sb.from('items').select('id,kind,data').eq('user_id', OWNER).eq('deleted', false);
/** Toutes les lignes d'une demande, par pages de 1000 (limite de Supabase). */
async function pages(q: () => any) {
  const out: any[] = [];
  for (let i = 0; i < 10000; i += 1000) {
    const { data, error } = await q().order('id').range(i, i + 999);
    if (error) throw new Error(error.message);
    out.push(...data); if (data.length < 1000) break;
  }
  return out;
}

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'Méthode refusée' }, 405);
  const code = (req.headers.get('x-widget-code') ?? '').trim();
  try {
    const link = code.length < 20 ? null : (await mine().eq('id', 'widget-link').maybeSingle()).data?.data;
    if (!link?.hash || link.hash !== await sha256(code)) return json({ error: 'Code refusé' }, 401);
    const body = await req.json().catch(() => ({})), tz = /^[\w+\-/]{3,40}$/.test(body?.tz ?? '') ? body.tz : 'Europe/Paris', now = new Date(), at = localNow(tz, now);
    const rows = (await Promise.all([pages(() => mine().in('kind', KINDS)), ...Object.entries(SINCE).map(([k, n]) => pages(() => mine().eq('kind', k).gte('data->>date', addDays(at.date, -n))))])).flat();
    // Dernier passage, noté au plus toutes les 12 heures, et seulement si le code n'a pas changé entre-temps.
    if (!(Date.parse(link.lastAt) > now.getTime() - 432e5)) await sb.from('items').update({ data: { ...link, lastAt: now.toISOString() } }).eq('user_id', OWNER).eq('id', 'widget-link').eq('data->>hash', link.hash);
    return json(summaryOf(rows.map(r => ({ ...r.data, id: r.id, kind: r.kind })), at));
  } catch (e) { console.error('widget', (e as Error).message); return json({ error: 'Résumé indisponible' }, 500); }
});
