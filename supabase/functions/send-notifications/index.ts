// Fonction Supabase (Deno) : appelée chaque minute par pg_cron, elle calcule pour chaque
// utilisateur les notifications à envoyer (rappels, cours, examens, échéances…) et les pousse
// sur ses appareils. Appelée avec { test: true } par l'appli, elle envoie une notification de test.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2.105.4';
import { computeDue, localNow } from './schedule.js';

const SB_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CRON_SECRET = Deno.env.get('CRON_SECRET') ?? '';
webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT') ?? 'mailto:contact@example.com',
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!,
);
const sb = createClient(SB_URL, SERVICE_KEY, { auth: { persistSession: false } });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const RELEVANT = ['settings', 'task', 'reminder', 'course', 'exam', 'deadline', 'subscription', 'habit', 'routine', 'event', 'goal', 'wird', 'med', 'healthprofile', 'weight'];

type Sub = { id: number; user_id: string; endpoint: string; p256dh: string; auth: string };
type Note = { key: string; title: string; body: string; url: string };

async function sendTo(subs: Sub[], n: Note) {
  let ok = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ title: n.title, body: n.body, url: n.url, tag: n.key }),
        { TTL: 3600, urgency: 'high' },
      );
      ok++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await sb.from('push_subscriptions').delete().eq('id', s.id); // appareil désabonné
      else console.error('push error', code, (e as Error).message);
    }
  }
  return ok;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const body = await req.json().catch(() => ({}));

  // Notification de test, demandée depuis l'appli par l'utilisateur connecté.
  if (body.test) {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: { user } } = await sb.auth.getUser(token);
    if (!user) return json({ error: 'non connecté' }, 401);
    const { data: subs } = await sb.from('push_subscriptions').select('*').eq('user_id', user.id);
    const sent = await sendTo(subs ?? [], { key: 'test', title: 'Mon QG', body: 'Les notifications fonctionnent. Tu seras prévenu à temps.', url: './#reglages' });
    return json({ sent });
  }

  // Appel planifié (pg_cron) : protégé par un secret partagé.
  if (!CRON_SECRET || req.headers.get('x-cron-secret') !== CRON_SECRET) return json({ error: 'interdit' }, 401);

  const { data: subs, error } = await sb.from('push_subscriptions').select('*');
  if (error) return json({ error: error.message }, 500);
  const byUser = new Map<string, Sub[]>();
  for (const s of subs ?? []) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s]);

  let sent = 0;
  for (const [uid, list] of byUser) {
    try {
      const { data: rows } = await sb.from('items').select('id,kind,data').eq('user_id', uid).eq('deleted', false).in('kind', RELEVANT);
      const items = (rows ?? []).map(r => ({ ...r.data, id: r.id, kind: r.kind }));
      // Dépenses du mois en cours (et de la fin du mois précédent) pour les alertes de budget.
      const since = new Date(Date.now() - 35 * 864e5).toISOString().slice(0, 10);
      const { data: exRows } = await sb.from('items').select('id,kind,data').eq('user_id', uid).eq('deleted', false).eq('kind', 'expense').gte('data->>date', since);
      for (const r of exRows ?? []) items.push({ ...r.data, id: r.id, kind: r.kind });
      // Repas, sport et Apple Santé des 8 derniers jours pour le bilan calories du soir.
      const since8 = new Date(Date.now() - 8 * 864e5).toISOString().slice(0, 10);
      const { data: hRows } = await sb.from('items').select('id,kind,data').eq('user_id', uid).eq('deleted', false).in('kind', ['meal', 'workout', 'healthday']).gte('data->>date', since8);
      for (const r of hRows ?? []) items.push({ ...r.data, id: r.id, kind: r.kind });
      const settings = items.find(i => i.kind === 'settings') ?? {};
      const now = localNow(settings.tz || 'Europe/Paris', new Date());
      const due: Note[] = computeDue(items, settings, now);
      if (!due.length) continue;
      const { data: done } = await sb.from('notification_log').select('key').eq('user_id', uid).in('key', due.map(d => d.key));
      const seen = new Set((done ?? []).map(d => d.key));
      const fresh = due.filter(d => !seen.has(d.key)).slice(0, 6);
      if (!fresh.length) continue;
      // On note d'abord l'envoi : si deux appels se chevauchent, le second est refusé par la clé primaire.
      const { error: insErr } = await sb.from('notification_log').insert(fresh.map(f => ({ user_id: uid, key: f.key })));
      if (insErr) continue;
      for (const n of fresh) sent += await sendTo(list, n);
    } catch (e) {
      console.error('user', uid, (e as Error).message);
    }
  }

  // Ménage : le journal ne sert que quelques jours.
  if (new Date().getUTCMinutes() === 0) {
    await sb.from('notification_log').delete().lt('sent_at', new Date(Date.now() - 3 * 864e5).toISOString());
  }
  return json({ users: byUser.size, sent });
});
