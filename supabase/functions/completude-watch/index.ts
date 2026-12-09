// Surveillance des offres de cours Complétude (espace intervenant), avec l'accord explicite du titulaire du compte.
// Appelée toutes les 2 min par pg_cron (active de 8 h à 20 h, heure de Paris), ou à la demande depuis l'appli.
// Se connecte avec COMPLETUDE_LOGIN / COMPLETUDE_PASSWORD (secrets Supabase), lit « Mes offres de cours »
// comme le fait l'appli officielle, enregistre les offres dans Mon QG et envoie une notification par nouvelle offre.
// Synchronise aussi les élèves (affectations), les heures déclarées / réglées, les paies, acomptes et récapitulatifs.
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
let lastGet: Awaited<ReturnType<typeof login>> | null = null;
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

async function login() {
  const t = await fetch(`${API}/TokenAuth`, {
    method: 'POST', headers: { ...BASE_H, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username: Deno.env.get('COMPLETUDE_LOGIN') ?? '', password: Deno.env.get('COMPLETUDE_PASSWORD') ?? '', grant_type: 'password' }),
  });
  const tj = await t.json().catch(() => null);
  if (!tj?.access_token) { const e = new Error(tj?.error_description || `Connexion refusée (${t.status})`); (e as any).auth = true; throw e; }
  const H = { ...BASE_H, Authorization: `Bearer ${tj.access_token}`, 'Content-Type': 'application/json' };
  const parse = async (r: Response) => { const txt = await r.text(); try { return { status: r.status, body: JSON.parse(txt) }; } catch { return { status: r.status, body: txt.slice(0, 200) as any }; } };
  const get = async (p: string) => parse(await fetch(`${API}/${p}`, { headers: H }));
  return Object.assign(get, { post: async (p: string, body: unknown) => parse(await fetch(`${API}/${p}`, { method: 'POST', headers: H, body: JSON.stringify(body) })) });
}
// Structure des réponses (sans noms, adresses, téléphones…) pour construire la synchro des élèves et de la paie.
const SAFE = /(Libelle|Matiere|Niveau|Statut|Etat|Date|Frequence|Duree|Taux|Montant|Prix|Periode|Mois|Annee|Type|Code|Classe|Heure|Euro|Salaire|Net|Brut|Total|Nb|Nombre|Mode|Motif)/i;
const PRIV = /(Nom|Prenom|Adresse|Mail|Tel|Phone|Rue|Iban|Bic|Ville|Commentaire|Login|Token|Secu)/i;
function shape(v: any, key = '', depth = 0): any {
  if (depth > 6) return '…';
  if (Array.isArray(v)) return { _n: v.length, _items: v.slice(0, 2).map(x => shape(x, key, depth + 1)) };
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x, k, depth + 1)]));
  if (typeof v === 'string') return SAFE.test(key) && !PRIV.test(key) ? v.slice(0, 80) : `<texte ${v.length}>`;
  return v;
}
async function probe() {
  const get = await login();
  const out: Record<string, unknown> = {};
  for (const p of ['intervenant', 'accueil', 'eleves/affectations', 'eleves/affectations?hideDone=true', 'paies', 'acomptes', 'recapitulatifs/annees', 'notifications', 'eleves/alerts', 'ari', 'annees-scolaire']) {
    try { const r = await get(p); out[p] = { status: r.status, body: shape(r.body) }; } catch (e) { out[p] = { error: (e as Error).message }; }
  }
  const aff = (await get('eleves/affectations')).body;
  const list = Array.isArray(aff) ? aff : (aff?.Affectations ?? aff?.Items ?? []);
  const id = list?.[0]?.IdAffectationCm ?? list?.[0]?.IdAffectation ?? list?.[0]?.Id;
  if (id) for (const p of [`eleves/affectations/${id}`, `eleves/affectations/${id}/heures/synthese`, `eleves/affectations/${id}/heures`, `eleves/affectations/${id}/history`, `eleves/affectations/${id}/heures/date-cours`]) {
    try { const r = await get(p); out[p.replace(String(id), ':id')] = { status: r.status, body: shape(r.body) }; } catch (e) { out[p] = { error: (e as Error).message }; }
  }
  const an = (await get('recapitulatifs/annees')).body;
  const y = Array.isArray(an) ? (an[0]?.Id ?? an[0]?.Annee ?? an[0]) : null;
  if (y != null && typeof y !== 'object') { const r = await get(`recapitulatifs/${y}`); out['recapitulatifs/:annee'] = { status: r.status, body: shape(r.body) }; }
  return out;
}

/** Élèves (affectations), heures déclarées / réglées et paie : tout ce que montre l'extranet professeur. */
const arr = (x: any) => Array.isArray(x) ? x : Array.isArray(x?.Data) ? x.Data : [];
async function syncAccount(get: Awaited<ReturnType<typeof login>>) {
  const now = new Date().toISOString();
  const affs = arr((await get('eleves/affectations')).body);
  const { data: rows } = await sb.from('items').select('id,data,deleted').eq('user_id', OWNER).eq('kind', 'cplstudent');
  const known = new Map((rows ?? []).map(r => [r.id, r]));
  const ups: { id: string; kind: string; data: unknown; deleted?: boolean }[] = [];
  const events: { title: string; body: string; tag: string }[] = [];
  const seen = new Set<string>();
  for (const a of affs) {
    const idA = a.IdAffectationCm ?? a.IdAffectation; if (idA == null) continue;
    const id = `cpls-${idA}`; seen.add(id);
    const base = `eleves/affectations/${idA}`;
    const [det, syn, dec, hist] = await Promise.all([get(base), get(`${base}/heures/synthese`), get(`${base}/heures`), get(`${base}/history`)]);
    const d = det.body && typeof det.body === 'object' ? det.body : {};
    const sy = syn.body && typeof syn.body === 'object' ? syn.body : {};
    const prev = known.get(id)?.data;
    const data = {
      idAff: idA, eleve: a.Eleve ?? d.Eleve, classe: a.Classe ?? d.Classe, matieres: a.Matieres ?? d.Matieres,
      etat: a.Etat ?? d.Etat, codeEtat: a.CodeEtatAffectation ?? d.CodeEtatAffectation,
      ville: a.Ville ?? d.Ville, codePostal: d.CodePostal ?? null, adresse: d.AdresseFamille ?? a.Adresse ?? null,
      telephones: Array.isArray(d.NumeroTelephone) ? d.NumeroTelephone.map((t: any) => ({ numero: t.Numero, libelle: t.Libelle })) : [],
      dureeCours: d.DureeCours ?? null, frequence: d.FrequenceCours ?? null, taux: typeof d.SalaireHoraireNetEuro === 'number' ? d.SalaireHoraireNetEuro : null,
      agence: d.AgenceLibelle ?? null, annee: d.AnneeScolaire ?? null, premierCours: a.DateDebutPremierCours ?? d.DateDebutPremierCours ?? null,
      heures: { valide: +sy.HeureValide || 0, reglees: +sy.HeureReglees || 0, avance: +sy.HeureRegleesAvance || 0, attente: +sy.HeureEnAttenteValidation || 0 },
      nbHeuresReglees: a.NbHeuresReglees ?? d.NbHeuresReglees ?? 0,
      declarations: arr(dec.body).slice(0, 200),
      historique: arr(hist.body).slice(0, 60).map((h: any) => ({ libelle: h.Libelle, date: h.DateSaisie, etat: h.Etat, type: h.Type })),
      aFaire: [hist.body?.CanAddBilanPremierCours && 'Bilan du 1er cours', hist.body?.CanAddDate1erCours && 'Date du 1er cours', hist.body?.CanAddBilanProgression && 'Bilan de progression', hist.body?.CanAddDeclaration && 'Déclarer des heures'].filter(Boolean),
      active: true, firstSeen: prev?.firstSeen ?? now, lastSeen: now, endedAt: null,
    };
    if (!prev) events.push({ title: 'Nouvel élève Complétude', body: `${data.matieres} · ${data.classe} à ${data.ville}`, tag: id });
    else if (prev.etat !== data.etat) events.push({ title: `Élève : ${data.etat}`, body: `${data.eleve} · ${data.matieres}`, tag: id + '-etat' });
    else if ((prev.heures?.reglees ?? 0) < data.heures.reglees) events.push({ title: 'Heures réglées', body: `${data.eleve} : ${String(data.heures.reglees - (prev.heures?.reglees ?? 0)).replace('.', ',')} h de plus réglées`, tag: id + '-pay' });
    ups.push({ id, kind: 'cplstudent', data });
  }
  for (const [id, r] of known) if (!seen.has(id) && !r.deleted && r.data?.active) ups.push({ id, kind: 'cplstudent', data: { ...r.data, active: false, endedAt: now } });

  const [paies, acomptes, annees] = await Promise.all([get('paies'), get('acomptes'), get('recapitulatifs/annees')]);
  const recaps: Record<string, unknown> = {};
  for (const y of arr(annees.body).slice(0, 3)) { const k = typeof y === 'object' ? (y.Id ?? y.Annee ?? y.Valeur) : y; if (k != null) recaps[String(k)] = { libelle: typeof y === 'object' ? (y.Libelle ?? String(k)) : String(k), data: (await get(`recapitulatifs/${k}`)).body }; }
  const prevPay = (await getItem('completude-pay')) ?? {};
  const pay = { paies: paies.body, acomptes: acomptes.body, annees: annees.body, recaps, at: now };
  if (arr(prevPay.paies).length < arr(paies.body).length && prevPay.at) events.push({ title: 'Nouvelle fiche de paie Complétude', body: 'Elle est disponible dans Mon QG › Complétude › Paie.', tag: 'cpl-paie' });
  if (arr(prevPay.acomptes).length < arr(acomptes.body).length && prevPay.at) events.push({ title: 'Nouvel acompte Complétude', body: 'Détail dans Mon QG › Complétude › Paie.', tag: 'cpl-acompte' });
  ups.push({ id: 'completude-pay', kind: 'cplpay', data: pay });
  const { error } = await putItems(ups);
  if (error) throw new Error(error.message);
  return { students: affs.length, events };
}

/** Lit les offres comme l'appli officielle : connexion, adresse, session de recherche, recherche à 50 km. */
async function fetchOffers(): Promise<Offer[]> {
  const g = await login();
  lastGet = g;
  const get = async (p: string) => { const r = await g(p); if (r.status >= 400) throw new Error(`${p} : ${r.status}`); return r.body; };
  const adresses = await get('intervenant/adresses');
  const a = (adresses || []).find((x: any) => x.AdresseContrat) ?? adresses?.[0];
  if (!a) throw new Error('Aucune adresse dans ton espace intervenant.');
  home = { lat: approx(a.Latitude), lng: approx(a.Longitude) };
  const session = await get('cap/session/init');
  const dLat = 50 / 111, dLng = 50 / (111 * Math.cos(a.Latitude * Math.PI / 180));
  const r = await g.post('cap/search', {
    SessionRecherche: { ...session, IdAdresse: a.Id },
    MapBox: { IdSessionRecherche: session.Id, NordOuestLatitude: a.Latitude + dLat, NordOuestLongitude: a.Longitude - dLng, SudEstLatitude: a.Latitude - dLat, SudEstLongitude: a.Longitude + dLng },
  });
  const res = r.body && typeof r.body === 'object' ? r.body : null;
  if (r.status >= 400 || !res) throw new Error(res?.Message || `Recherche refusée (${r.status})`);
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
// Même calcul que l'appli : distance depuis chez toi, ou depuis le travail / l'école (adresses dans les réglages)
// si l'offre se fait en semaine. On garde la plus petite.
const crow = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => { const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r, h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
function bestKm(o: ReturnType<typeof pick>, prefs: Record<string, any>) {
  let best = o.distanceKm;
  if (o.semaine && o.lat != null && o.lng != null) for (const pl of Object.values(prefs.places ?? {}) as any[])
    if (pl && pl.lat != null && pl.lng != null && (pl.days ?? []).length) best = Math.min(best, crow({ lat: o.lat, lng: o.lng }, pl));
  return Math.round(best * 10) / 10;
}
const label = (o: ReturnType<typeof pick>) => `${o.matiere} · ${o.niveau} à ${o.ville} (${String(o.distanceKm).replace('.', ',')} km)`;

// Résultat du dernier envoi, gardé dans le statut pour pouvoir diagnostiquer une notification qui n'arrive pas.
const pushLog: { at: string; tag: string; subs: number; ok: number; err?: string }[] = [];
async function notify(title: string, body: string, tag: string, url = './#offres') {
  const { data: subs, error } = await sb.from('push_subscriptions').select('*').eq('user_id', OWNER);
  const r = { at: new Date().toISOString(), tag, subs: subs?.length ?? 0, ok: 0, err: error ? `lecture abonnements : ${error.message}` : undefined as string | undefined };
  for (const s of subs ?? []) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title, body, url, tag }), { TTL: 3600, urgency: 'high' });
      r.ok++;
    } catch (e) {
      const c = (e as { statusCode?: number }).statusCode;
      r.err = `${c ?? ''} ${String((e as { body?: string }).body || (e as Error).message).slice(0, 160)}`.trim();
      if (c === 404 || c === 410) await sb.from('push_subscriptions').delete().eq('id', s.id);
    }
  }
  pushLog.push(r);
  console.log('push', JSON.stringify(r));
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
  const prefs: Record<string, any> = { enabled: true, maxKm: 50, skipIncompatible: true, noGirls: false, ...(settings.completude ?? {}) };
  if (!manual && !body.force) {
    if (!prefs.enabled) return json({ skipped: 'désactivé' });
    const h = parisHour();
    if (h < 8 || h >= 20) return json({ skipped: 'hors horaires' });
  }
  // Analyse ponctuelle demandée (élément « completude-probe » avec pending: true).
  const pr = await getItem('completude-probe');
  if (pr?.pending || body.probe) {
    try { await putItems([{ id: 'completude-probe', kind: 'cplprobe', data: { pending: false, at: new Date().toISOString(), result: await probe() } }]); }
    catch (e) { await putItems([{ id: 'completude-probe', kind: 'cplprobe', data: { pending: false, at: new Date().toISOString(), error: (e as Error).message } }]); }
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
      const ok = (!prefs.skipIncompatible || !p.incompatible) && !(prefs.noGirls && p.eleve === 'Élève fille') && bestKm(p, prefs) <= (+prefs.maxKm || 50);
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
  // Élèves, heures et paie (même connexion).
  let acct: { students: number; events: { title: string; body: string; tag: string }[] } | null = null, acctError: string | null = null;
  // Offres toutes les 2 min ; élèves, heures et paie changent rarement : toutes les 10 min suffisent.
  const acctDue = manual || !status.accountAt || Date.now() - new Date(status.accountAt).getTime() > 9 * 60e3;
  try { if (lastGet && acctDue) acct = await syncAccount(lastGet); } catch (e) { acctError = (e as Error).message; }
  if (acct && settings.notif?.offers !== false) for (const ev of acct.events.slice(0, 4)) await notify(ev.title, ev.body, ev.tag, './#offres/eleves');
  await setStatus({ lastCheck: now, lastOkAt: now, ok: true, error: null, authFailAt: null, count: raw.length, lastNew: fresh.length, home, students: acct ? acct.students : (status.students ?? null), accountAt: acct ? now : (status.accountAt ?? null), accountError: acctError, ...(pushLog.length ? { lastPush: pushLog[pushLog.length - 1] } : {}) });
  return json({ offers: raw.length, new: fresh.length, firstRun, students: acct?.students ?? null, accountError: acctError });
});
