// « Dis Siri, dépense » : un Raccourci iOS envoie la phrase dictée, la dépense est enregistrée dans Mon QG
// et la réponse (du texte simple) est lue à voix haute.
// Authentification : un code secret créé dans l'appli (Réglages > Siri). Seule son empreinte SHA-256 est stockée
// (élément « siri-link »). Ce code ne permet que d'ajouter une dépense ou d'annuler la dernière dictée.
// POST { token, text } ; « annule » retire la dernière dépense dictée (moins d'une heure).
// Secrets : QG_OWNER_ID.
import { createClient } from 'npm:@supabase/supabase-js@2.105.4';
import { readExpense, expenseCategory } from './phrase.js';
import { reply, today, shop } from './reply.js';

const OWNER = Deno.env.get('QG_OWNER_ID')!;
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const say = (t: string, status = 200) => new Response(t, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
const sha256 = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const one = async (id: string) => (await sb.from('items').select('data').eq('user_id', OWNER).eq('id', id).eq('deleted', false).maybeSingle()).data?.data ?? null;
const put = (row: { id: string; kind: string; data: unknown; deleted?: boolean }) => sb.from('items').upsert([{ user_id: OWNER, deleted: false, ...row }], { onConflict: 'user_id,id' });

Deno.serve(async req => {
  if (req.method !== 'POST') return say('Mon QG : la méthode doit être POST.', 405);
  let body: any = {};
  try { body = await req.json(); } catch { return say('Le Raccourci doit envoyer du JSON.', 400); }
  const token = String(body?.token ?? '').trim(), text = String(body?.text ?? '').trim().slice(0, 200);
  const link = token.length < 20 ? null : await one('siri-link');
  if (!link?.hash || link.hash !== await sha256(token)) return say('Code refusé. Recopie celui affiché dans Mon QG, Réglages, Siri.', 401);
  if (!text) return say('Je n’ai rien entendu. Réessaie.');

  const settings = await one('settings') ?? {}, now = Date.now(), td = today(settings.tz, now);
  const { data: rows } = await sb.from('items').select('id,data').eq('user_id', OWNER).eq('kind', 'expense').eq('deleted', false).eq('data->>source', 'siri').gte('data->>createdAt', String(now - 36e5)).order('data->>createdAt', { ascending: false }).limit(1);
  const last = rows?.[0];

  if (/^(annule|annuler|annulé|supprime|efface)(?![a-zà-ÿ])/i.test(text)) {
    if (!last) return say('Il n’y a pas de dépense dictée dans la dernière heure.');
    const { error } = await put({ id: last.id, kind: 'expense', data: last.data, deleted: true });
    return say(error ? 'Je n’ai pas réussi à annuler. Regarde dans Mon QG.' : `Annulé : ${last.data.title}.`);
  }
  const r = readExpense(text, td, true);
  if (!r) return say(`Je n’ai pas entendu de montant dans « ${text} ». Dis par exemple : kebab, 8 euros 50.`);
  // Même phrase envoyée deux fois de suite (réseau lent, double appui) : une seule dépense.
  if (last && now - last.data.createdAt < 20000 && last.data.amount === r.amount && last.data.title === r.title) return say(reply(r, last.data.category, td));

  const past = (await sb.from('items').select('data').eq('user_id', OWNER).eq('kind', 'expense').eq('deleted', false).neq('data->>category', 'Autre').order('data->>date', { ascending: false }).limit(1000)).data ?? [];
  const category = settings.catRules?.[`out:${shop(r.title)}`] ?? expenseCategory(r.title, past.map(x => x.data), shop);
  const { error } = await put({ id: `siri-${now.toString(36)}`, kind: 'expense', data: { type: 'out', amount: r.amount, title: r.title, category, date: r.date, source: 'siri', said: true, createdAt: now, ...(r.cash ? { cash: true } : {}), ...(r.sar ? { sar: true } : {}) } });
  if (error) return say('Je n’ai pas réussi à enregistrer. Réessaie dans un instant.', 500);
  await put({ id: 'siri-link', kind: 'sirilink', data: { ...link, lastAt: new Date(now).toISOString() } });
  return say(reply(r, category, td));
});
