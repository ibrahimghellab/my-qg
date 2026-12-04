// Reçoit chaque soir les données d'Apple Santé envoyées par un Raccourci iOS (pas, énergie active, sommeil, poids).
// Authentification : un jeton secret généré dans l'appli (Santé > Objectif > Apple Santé). Seule son empreinte SHA-256
// est stockée (élément « health-link ») : le jeton lui-même n'existe que dans le Raccourci.
// POST { token, date?: 'AAAA-MM-JJ', steps?, activeKcal?, sleepHours?, weightKg? }  (nombres ou textes « 8 432 », « 512,3 »)
// Secrets : QG_OWNER_ID.
import { createClient } from 'npm:@supabase/supabase-js@2.105.4';

const OWNER = Deno.env.get('QG_OWNER_ID')!;
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });

const num = (v: unknown) => {
  if (v == null || v === '') return null;
  // Le Raccourci peut envoyer « 8 432 », « 512,3 kcal » ou une liste de valeurs séparées par des retours à la ligne (on additionne).
  const parts = String(v).split(/\n/).map(x => Number(x.replace(/[^\d,.-]/g, '').replace(',', '.'))).filter(x => Number.isFinite(x));
  if (!parts.length) return null;
  // Le Raccourci renvoie parfois deux fois la même valeur (même total listé deux fois) : on ne la compte qu'une fois.
  if (parts.length > 1 && parts.every(x => x === parts[0])) return parts[0];
  return parts.reduce((a, b) => a + b, 0);
};
const sha256 = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const parisDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ ok: true, info: 'Envoie un POST depuis le Raccourci.' });
  let body: any = {};
  try { body = await req.json(); } catch { return json({ error: 'Corps JSON attendu.' }, 400); }
  const token = String(body.token ?? '');
  if (token.length < 20) return json({ error: 'Jeton manquant.' }, 401);
  const { data: link } = await sb.from('items').select('data').eq('user_id', OWNER).eq('id', 'health-link').eq('deleted', false).maybeSingle();
  if (!link?.data?.hash || link.data.hash !== await sha256(token)) return json({ error: 'Jeton refusé. Recopie celui affiché dans Mon QG.' }, 401);

  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date ?? '')) ? body.date : parisDate();
  const steps = num(body.steps), activeKcal = num(body.activeKcal), sleepHours = num(body.sleepHours), weightKg = num(body.weightKg);
  const clean = (v: number | null, max: number) => v == null || v < 0 || v > max ? null : Math.round(v * 10) / 10;
  // Le sommeil peut arriver en heures, en minutes ou en secondes selon le Raccourci : on ramène tout en heures.
  const sleepH = sleepHours == null ? null : sleepHours <= 24 ? sleepHours : sleepHours <= 1440 ? sleepHours / 60 : sleepHours / 3600;
  const day = { date, steps: clean(steps, 200000), activeKcal: clean(activeKcal, 10000), sleepHours: clean(sleepH, 24), at: new Date().toISOString() };

  const { data: prev } = await sb.from('items').select('data').eq('user_id', OWNER).eq('id', `hd-${date}`).maybeSingle();
  const merged = { ...(prev?.data ?? {}), ...Object.fromEntries(Object.entries(day).filter(([, v]) => v != null)) };
  const rows: { user_id: string; id: string; kind: string; data: unknown; deleted: boolean }[] = [{ user_id: OWNER, id: `hd-${date}`, kind: 'healthday', data: merged, deleted: false }];
  const kg = clean(weightKg, 400);
  if (kg && kg > 20) {
    const { data: hasW } = await sb.from('items').select('id').eq('user_id', OWNER).eq('kind', 'weight').eq('deleted', false).eq('data->>date', date).neq('id', `weight-apple-${date}`).limit(1);
    if (!hasW?.length) rows.push({ user_id: OWNER, id: `weight-apple-${date}`, kind: 'weight', data: { kg, date, source: 'apple' }, deleted: false });
  }
  const { error } = await sb.from('items').upsert(rows, { onConflict: 'user_id,id' });
  if (error) return json({ error: error.message }, 500);
  await sb.from('items').upsert([{ user_id: OWNER, id: 'health-link', kind: 'healthlink', data: { ...link.data, lastAt: new Date().toISOString(), lastRaw: Object.fromEntries(Object.entries(body).filter(([k]) => k !== 'token').map(([k, v]) => [k, { type: Array.isArray(v) ? 'array' : typeof v, value: JSON.stringify(v).slice(0, 400) }])) }, deleted: false }], { onConflict: 'user_id,id' });
  return json({ ok: true, date, saved: merged });
});
