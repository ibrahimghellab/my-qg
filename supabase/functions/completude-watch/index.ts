// Surveillance des offres de cours Complétude (espace intervenant), avec l'accord explicite du titulaire du compte.
// Appelée toutes les 15 min par pg_cron (active de 7 h à 22 h, heure de Paris), ou à la demande depuis l'appli.
// Se connecte avec COMPLETUDE_LOGIN / COMPLETUDE_PASSWORD (secrets Supabase), lit « Mes offres de cours »
// comme le fait l'appli officielle, enregistre les offres dans Mon QG et envoie une notification par nouvelle offre.
// Les offres restent privées (données de familles : article 4 du mandat intervenant).
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2.105.4';

const API = 'https://sic.internetude.fr/Api/ProfesseurCompletude';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const BASE_H = { 'User-Agent': UA, Origin: 'https://professeur.completude.com', Referer: 'https://professeur.completude.com/' };
const OWNER = Deno.env.get('QG_OWNER_ID')!;
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') ?? 'mailto:contact@example.com', Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!);

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

type Offer = Record<string, any>;
const approx = (x: unknown) => typeof x === 'number' && isFinite(x) ? Math.round(x * 100) / 100 : null;
let home: { lat: number | null; lng: number | null } | null = null;
// Heure de Paris (0-23). formatToParts évite le « 22 h » du format français, qui donnait NaN.
const parisHour = () => +new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).find(p => p.type === 'hour')!.value % 24;

async function getItem(id: string) {
  const { data } = await sb.from('items').select('data').eq('user_id', OWNER).eq('id', id).maybeSingle();
  return data?.data ?? null;
}
const putItems = (rows: { id: string; kind: string; data: unknown; deleted?: boolean }[]) =>
  rows.length ? sb.from('items').upsert(rows.map(r => ({ user_id: OWNER, deleted: false, ...r })), { onConflict: 'user_id,id' }) : Promise.resolve({ error: null });

async function setStatus(patch: Record<string, unknown>) {
  const cur = (await getItem('completude-status')) ?? {};
  await putItems([{ id: 'completude-status', kind: 'cplstatus', data: { ...cur, ...patch } }]);
}

/** Lit les offres comme l'appli officielle : connexion, adresse, session de recherche, recherche à 50 km. */
async function fetchOffers(): Promise<Offer[]> {
  const t = await fetch(`${API}/TokenAuth`, {
    method: 'POST', headers: { ...BASE_H, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username: Deno.env.get('COMPLETUDE_LOGIN') ?? '', password: Deno.env.get('COMPLETUDE_PASSWORD') ?? '', grant_type: 'password' }),
  });
  const tj = await t.json().catch(() => null);
  if (!tj?.access_token) { const e = new Error(tj?.error_description || `Connexion refusée (${t.status})`); (e as any).auth = true; throw e; }
  const H = { ...BASE_H, Authorization: `Bearer ${tj.access_token}`, 'Content-Type': 'application/json' };
  const get = async (p: string) => { const r = await fetch(`${API}/${p}`, { headers: H }); if (!r.ok) throw new Error(`${p} : ${r.status}`); return r.json(); };
  const adresses = await get('intervenant/adresses');
  const a = (adresses || []).find((x: any) => x.AdresseContrat) ?? adresses?.[0];
  if (!a) throw new Error('Aucune adresse dans ton espace intervenant.');
  home = { lat: approx(a.Latitude), lng: approx(a.Longitude) };
  const session = await get('cap/session/init');
  const dLat = 50 / 111, dLng = 50 / (111 * Math.cos(a.Latitude * Math.PI / 180));
  const r = await fetch(`${API}/cap/search`, {
    method: 'POST', headers: H,
    body: JSON.stringify({
      SessionRecherche: { ...session, IdAdresse: a.Id },
      MapBox: { IdSessionRecherche: session.Id, NordOuestLatitude: a.Latitude + dLat, NordOuestLongitude: a.Longitude - dLng, SudEstLatitude: a.Latitude - dLat, SudEstLongitude: a.Longitude + dLng },
    }),
  });
  const res = await r.json().catch(() => null);
  if (!r.ok || !res) throw new Error(res?.Message || `Recherche refusée (${r.status})`);
  return res.Demandes ?? [];
}

const pick = (o: Offer) => ({
  idDemande: o.IdDemande, matiere: o.LibelleMatiere, niveau: o.LibelleCombinaison, ville: o.Ville,
  distanceKm: Math.round((o.Distance ?? 0) * 10) / 10, frequence: o.LibelleFrequence, duree: o.LibelleDuree, prix: o.DetailPrix,
  debut: o.DebutCours, lancement: o.DateLancement ?? null, semaine: !!o.AdequatSemaine, weekend: !!o.AdequatWeekend, vacances: !!o.AdequatVacance,
  incompatible: !!o.EstIncompatible, affectable: o.EstOffreAffectable !== false, chien: o.Chien ?? null, chat: o.Chat ?? null,
  eleve: o.EstFille === true ? 'Élève fille' : o.EstFille === false ? 'Élève garçon' : null,
  lat: approx(o.Latitude), lng: approx(o.Longitude),
});
const label = (o: ReturnType<typeof pick>) => `${o.matiere} · ${o.niveau} à ${o.ville} (${String(o.distanceKm).replace('.', ',')} km)`;

async function notify(title: string, body: string, tag: string) {
  const { data: subs } = await sb.from('push_subscriptions').select('*').eq('user_id', OWNER);
  for (const s of subs ?? []) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title, body, url: './#offres', tag }), { TTL: 3600, urgency: 'high' });
    } catch (e) {
      const c = (e as { statusCode?: number }).statusCode;
      if (c === 404 || c === 410) await sb.from('push_subscriptions').delete().eq('id', s.id);
    }
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const body = await req.json().catch(() => ({}));
  let manual = false;
  if (req.headers.get('x-cron-secret') !== Deno.env.get('CRON_SECRET')) {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: { user } } = await sb.auth.getUser(token);
    if (!user || user.id !== OWNER) return json({ error: 'interdit' }, 401);
    manual = true;
  }

  const settings = (await getItem('settings')) ?? {};
  const prefs = { enabled: true, maxKm: 50, skipIncompatible: true, ...(settings.completude ?? {}) };
  if (!manual && !body.force) {
    if (!prefs.enabled) return json({ skipped: 'désactivé' });
    const h = parisHour();
    if (h < 7 || h >= 22) return json({ skipped: 'hors horaires' });
  }
  const status = (await getItem('completude-status')) ?? {};
  // Après un refus de connexion, on attend 6 h pour ne pas bloquer le compte (sauf vérification manuelle).
  if (!manual && status.authFailAt && Date.now() - new Date(status.authFailAt).getTime() < 6 * 3600e3) return json({ skipped: 'identifiants refusés récemment' });

  let raw: Offer[];
  try { raw = await fetchOffers(); }
  catch (e) {
    const auth = !!(e as any).auth;
    await setStatus({ lastCheck: new Date().toISOString(), ok: false, error: auth ? 'Identifiants refusés par Complétude : vérifie COMPLETUDE_LOGIN et COMPLETUDE_PASSWORD dans Supabase.' : (e as Error).message, authFailAt: auth ? new Date().toISOString() : null });
    if (auth && !status.authFailAt) await notify('Surveillance Complétude en pause', 'Ton identifiant ou ton mot de passe a été refusé. Mets-les à jour dans Supabase.', 'cpl-auth');
    return json({ error: (e as Error).message }, 502);
  }

  const now = new Date().toISOString();
  const { data: rows } = await sb.from('items').select('id,data,deleted').eq('user_id', OWNER).eq('kind', 'offer');
  const known = new Map((rows ?? []).map(r => [r.id, r]));
  const firstRun = !status.lastOkAt && !(rows ?? []).length;
  const seenNow = new Set<string>();
  const upserts: { id: string; kind: string; data: unknown; deleted?: boolean }[] = [];
  const fresh: ReturnType<typeof pick>[] = [];

  for (const o of raw) {
    const p = pick(o), id = `cpl-${p.idDemande}`;
    seenNow.add(id);
    const prev = known.get(id);
    const data = { ...(prev?.data ?? {}), ...p, active: true, lastSeen: now, firstSeen: prev?.data?.firstSeen ?? now, goneAt: null };
    upserts.push({ id, kind: 'offer', data });
    const wasActive = prev && !prev.deleted && prev.data?.active;
    if (!wasActive) {
      const ok = (!prefs.skipIncompatible || !p.incompatible) && p.distanceKm <= (+prefs.maxKm || 50);
      if (ok) fresh.push(p);
    }
  }
  for (const [id, r] of known) {
    if (seenNow.has(id) || r.deleted) continue;
    if (r.data?.active) upserts.push({ id, kind: 'offer', data: { ...r.data, active: false, goneAt: now } });
    else if (r.data?.goneAt && Date.now() - new Date(r.data.goneAt).getTime() > 14 * 864e5) upserts.push({ id, kind: 'offer', data: r.data, deleted: true });
  }
  const { error } = await putItems(upserts);
  if (error) return json({ error: error.message }, 500);

  // Une notification uniquement pour de NOUVELLES offres. La première vérification enregistre
  // l'existant sans rien envoyer.
  if (!firstRun && settings.notif?.offers !== false && fresh.length) {
    if (fresh.length <= 4) for (const p of fresh) await notify('Nouvelle offre Complétude', `${label(p)} · ${p.frequence}, ${p.duree} · ${p.prix.split(' soit')[0]}`, `cpl-${p.idDemande}`);
    else await notify(`${fresh.length} nouvelles offres Complétude`, fresh.slice(0, 3).map(label).join(' · ') + '…', 'cpl-batch');
  }
  await setStatus({ lastCheck: now, lastOkAt: now, ok: true, error: null, authFailAt: null, count: raw.length, lastNew: fresh.length, home });
  return json({ offers: raw.length, new: fresh.length, firstRun });
});
