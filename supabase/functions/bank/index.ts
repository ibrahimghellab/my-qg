// Connexion bancaire (lecture seule) via Enable Banking — usage personnel en mode « restreint ».
// Secrets : EB_APP_ID (id de l'application = nom du fichier .pem), EB_PRIVATE_KEY (contenu du .pem),
//           QG_OWNER_ID, CRON_SECRET, APP_URL (facultatif).
// - POST { action: 'aspsps' }             -> banques françaises disponibles
// - POST { action: 'start', aspsp }       -> URL de la banque pour donner ton accord
// - GET  ?code=…&state=…                  -> retour de la banque (URL à déclarer chez Enable Banking)
// - POST { action: 'sync' }               -> soldes + opérations (cron 2×/jour ou bouton)
// - POST { action: 'disconnect', id }     -> révoque l'accès
import { createClient } from 'npm:@supabase/supabase-js@2.105.4';
import { withIds } from './ids.js';
import { allRows, chunks } from './rows.js';

const EB = 'https://api.enablebanking.com';
const OWNER = Deno.env.get('QG_OWNER_ID')!;
const SELF_URL = `${Deno.env.get('SUPABASE_URL')}/functions/v1/bank`;
const APP_URL = Deno.env.get('APP_URL') ?? 'https://ibrahimghellab.github.io/my-qg/';
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

/* ---------- JWT RS256 signé avec la clé de l'application ---------- */
const b64url = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));
/** Accepte une clé PKCS#8 (« BEGIN PRIVATE KEY ») ou PKCS#1 (« BEGIN RSA PRIVATE KEY »), même collée sans retours à la ligne. */
export function pemToPkcs8(pem: string): Uint8Array {
  const isPkcs1 = /BEGIN RSA PRIVATE KEY/.test(pem);
  const b64 = pem.replace(/-----(BEGIN|END)[A-Z ]+-----/g, '').replace(/[^A-Za-z0-9+/=]/g, '');
  const der = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  if (!isPkcs1) return der;
  // Enveloppe PKCS#1 dans une structure PKCS#8.
  const len = (n: number) => n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255];
  const algo = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
  const octet = [0x04, ...len(der.length), ...der];
  const body = [0x02, 0x01, 0x00, ...algo, ...octet];
  return new Uint8Array([0x30, ...len(body.length), ...body]);
}
let keyP: Promise<CryptoKey> | null = null;
async function jwt() {
  keyP ??= crypto.subtle.importKey('pkcs8', pemToPkcs8(Deno.env.get('EB_PRIVATE_KEY') ?? '') as BufferSource, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const iat = Math.floor(Date.now() / 1000);
  const data = `${enc({ typ: 'JWT', alg: 'RS256', kid: Deno.env.get('EB_APP_ID') })}.${enc({ iss: 'enablebanking.com', aud: 'api.enablebanking.com', iat, exp: iat + 3600 })}`;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', await keyP, new TextEncoder().encode(data));
  return `${data}.${b64url(sig)}`;
}
async function eb(path: string, init: RequestInit = {}) {
  const r = await fetch(EB + path, { ...init, headers: { Authorization: `Bearer ${await jwt()}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) } });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error(body?.message || body?.error || `Enable Banking : erreur ${r.status}`);
  return body;
}

/* ---------- stockage (table items du propriétaire) ---------- */
// Toute erreur d'écriture ou de lecture est levée : sinon des opérations manquent sans que rien ne le dise.
async function put(rows: { id: string; kind: string; data: unknown; deleted?: boolean }[]) {
  for (const part of chunks(rows, 200)) {
    const { error } = await sb.from('items').upsert(part.map((r: typeof rows[number]) => ({ user_id: OWNER, deleted: false, ...r })), { onConflict: 'user_id,id' });
    if (error) throw new Error(`Enregistrement impossible : ${error.message}`);
  }
}
const byKind = (kind: string): Promise<any[]> => allRows(() => sb.from('items').select('id,data').eq('user_id', OWNER).eq('kind', kind).eq('deleted', false));

/* ---------- catégories automatiques ---------- */
const RULES: [RegExp, string][] = [
  [/voyage|transavia|easyjet|ryanair|air ?france|vueling|volotea|booking\.com|airbnb|hotel|h[ôo]tel/i, 'Voyages'],
  [/auto.?[ée]cole|conduite|ornikar|stych|code de la route/i, 'Transport'],
  [/carrefour|lidl|auchan|monoprix|franprix|leclerc|intermarch|casino|aldi|picard|super ?u\b|biocoop|naturalia|g20|netto|grand frais/i, 'Courses'],
  [/sncf|ratp|navigo|uber(?! ?eats)|bolt|heetch|blablacar|total ?energies|esso|bp |shell|avia|transilien|comutitres|lime|dott|velib/i, 'Transport'],
  [/mcdo|mc donald|burger|kfc|quick|subway|deliveroo|uber ?eats|just ?eat|starbucks|boulangerie|restaurant|pizza|kebab|sushi|o'tacos|tacos|columbus/i, 'Restaurants'],
  [/netflix|spotify|deezer|disney|canal|prime video|youtube|apple\.com|icloud|google|chatgpt|openai|anthropic|claude|free mobile|sfr|orange|bouygues|basic.?fit|fitness park|on air/i, 'Abonnements'],
  [/amazon|fnac|darty|zara|h&m|primark|decathlon|ikea|shein|vinted|cdiscount|boulanger|action\b/i, 'Shopping'],
  [/pharmacie|doctolib|m[ée]decin|dentiste|kin[ée]|optic|mutuelle|ameli|cpam/i, 'Santé'],
  [/loyer|edf|engie|eau |assurance habitation|maif|macif|matmut/i, 'Logement'],
  [/efrei|scolarit|cours |manuel|librairie/i, 'Études'],
  [/cin[ée]ma|ugc|path[ée]|mk2|fnac spectacles|steam|playstation|xbox|nintendo|fifa|urban ?soccer|le five|bowling|laser ?game/i, 'Loisirs'],
];
const IN_RULES: [RegExp, string][] = [[/compl[ée]tude|salaire|paie|urssaf/i, 'Salaire'], [/caf\b|allocation/i, 'Aides'], [/crous|bourse/i, 'Bourse'], [/rembours/i, 'Remboursement']];
/* ---------- virements entre tes propres comptes (ni dépense ni rentrée) ---------- */
const norm = (x: string) => (x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
/** Tes noms (réglages privés + titulaires des comptes connectés) : on les reconnaît dans la contrepartie. */
async function ownNames(): Promise<string[][]> {
  const settings = (await sb.from('items').select('data').eq('user_id', OWNER).eq('id', 'settings').maybeSingle()).data?.data ?? {};
  const holders = (await byKind('bankconn')).flatMap(c => (c.data.accounts ?? []).map((a: any) => a.holder)).filter(Boolean);
  const extra = (await sb.from('items').select('data').eq('user_id', OWNER).eq('id', 'bank-owner').maybeSingle()).data?.data?.names ?? [];
  return [...(settings.bankOwnNames ?? []), ...extra, ...holders].map((n: string) => norm(n).split(' ').filter(t => t.length > 1 && !['MR', 'MME', 'ME', 'MLLE', 'OU', 'M'].includes(t))).filter(t => t.length >= 2);
}
/** Tous les mots d'un de tes noms (ex. IBRAHIM + GHELLAB) présents dans le texte : c'est toi. */
const isMe = (text: string, names: string[][]) => { const words = new Set(norm(text).split(' ')); return names.some(n => n.every(t => words.has(t) || [...words].some(w => w.startsWith(t) && t.length >= 5))); };
function isInternal(o: { party: string; info: string; bank: string; counterIban: string }, names: string[][], ownIbans: Set<string>) {
  if (o.counterIban && ownIbans.has(o.counterIban)) return true;
  const info = norm(o.info), party = norm(o.party), revolutSide = /REVOLUT/i.test(o.bank);
  if (/\bTOP UP\b/.test(info)) return true;                                   // rechargement de Revolut avec ta carte
  if (!revolutSide && /\bREVOLUT\b/.test(`${party} ${info}`)) return true;     // côté banque : envoi vers / depuis ton Revolut
  // côté Revolut, « Envoyé depuis Revolut To X » : interne seulement si X, c'est toi
  const who = party || (info.match(/\bTO (.+)$/)?.[1] ?? '') || info;
  return isMe(who, names) || (!party && isMe(info, names));
}
/** Nom de commerçant simplifié, identique côté appli (kinds.js) : « KAPTAIN FRY FACT 110926 … » → « kaptain fry ». */
const shopKey = (t: string) => (t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\bfact\b.*$/, '').replace(/\b(prlv|sepa|vir|inst|cb|carte|paiement|achat)\b/g, ' ').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
/** Tes corrections de catégorie (réglages › catRules) passent avant les règles automatiques. */
const guess = (text: string, out: boolean, learned: Record<string, string> = {}, key = '') => {
  if (key && learned[`${out ? 'out' : 'in'}:${key}`]) return learned[`${out ? 'out' : 'in'}:${key}`];
  for (const [re, c] of out ? RULES : IN_RULES) if (re.test(text)) return c; return 'Autre';
};

const clean = (s: string) => s.replace(/\s+/g, ' ').replace(/^(CB|PRLV SEPA|VIR SEPA|PAIEMENT PAR CARTE|ACHAT CB)\s*/i, '').trim().slice(0, 80);
const pickBalance = (list: any[]) => {
  const pref = ['ITAV', 'CLAV', 'ITBD', 'CLBD', 'XPCD', 'OTHR'];
  return [...(list ?? [])].sort((a, b) => pref.indexOf(a.balance_type) - pref.indexOf(b.balance_type))[0] ?? null;
};

/** Importe soldes et opérations d'une connexion. Ne réécrit jamais une opération déjà importée (tes modifications restent). */
async function syncConn(conn: { id: string; data: any }, history = false) {
  const c = conn.data;
  if (new Date(c.validUntil) < new Date()) { await put([{ id: conn.id, kind: 'bankconn', data: { ...c, error: 'Accord expiré : reconnecte ta banque.' } }]); return 0; }
  const ownIbans = new Set((await byKind('bankconn')).flatMap(x => (x.data.accounts ?? []).map((a: any) => a.iban)).filter(Boolean));
  const names = await ownNames();
  const learned = (await sb.from('items').select('data').eq('user_id', OWNER).eq('id', 'settings').maybeSingle()).data?.data?.catRules ?? {};
  const longest = history || !c.lastSync; // première synchro ou demande explicite : le plus d'historique possible
  const from = longest ? new Date(Date.now() - 730 * 864e5) : new Date(Date.parse(c.lastSync) - 10 * 864e5);
  let oldest: string | null = c.oldest ?? null;
  let added = 0;
  const accounts = [];
  for (const a of c.accounts ?? []) {
    let balance = a.balance ?? null, error = null;
    try {
      const b = await eb(`/accounts/${a.uid}/balances`);
      const bal = pickBalance(b.balances);
      if (bal) balance = { amount: +bal.balance_amount.amount, currency: bal.balance_amount.currency, at: new Date().toISOString() };
      const txs: any[] = [];
      let key: string | null = null, pages = 0;
      do {
        const q = new URLSearchParams({ date_from: from.toISOString().slice(0, 10), ...(longest ? { strategy: 'longest' } : {}), ...(key ? { continuation_key: key } : {}) });
        const r = await eb(`/accounts/${a.uid}/transactions?${q}`);
        txs.push(...(r.transactions ?? []));
        key = r.continuation_key ?? null;
      } while (key && ++pages < 60);
      const rows = withIds(a.hash, txs.filter(t => ['BOOK', 'PDNG'].includes(t.status ?? 'BOOK'))).map(({ t, id }) => {
        const out = t.credit_debit_indicator === 'DBIT';
        const party = (out ? t.creditor?.name : t.debtor?.name) ?? '';
        const info = (t.remittance_information ?? []).join(' ');
        const text = `${party} ${info}`;
        const counterIban = (out ? t.creditor_account?.iban : t.debtor_account?.iban) ?? '';
        const date = t.booking_date ?? t.value_date ?? t.transaction_date;
        return { id, kind: 'expense', data: {
          title: clean(party || info) || (out ? 'Dépense' : 'Rentrée'), amount: Math.abs(+t.transaction_amount.amount), type: out ? 'out' : 'in',
          category: guess(text, out, learned, shopKey(party || info)), date, source: 'bank', bank: c.aspsp.name, account: a.label,
          internal: isInternal({ party, info, bank: c.aspsp.name, counterIban }, names, ownIbans), party: party || null, counterIban: counterIban || null, note: info.slice(0, 200) || null, createdAt: Date.now(),
          ...(t.status === 'PDNG' ? { pending: true } : {}),
        } };
      }).filter(r => r.data.date && r.data.amount);
      rows.forEach(r => { if (!oldest || r.data.date < oldest) oldest = r.data.date; });
      if (rows.length) {
        // Par petits paquets : une liste trop longue ferait échouer la lecture, et tout serait réécrit par-dessus.
        const existing: any[] = [];
        for (const ids of chunks(rows.map(r => r.id), 100)) existing.push(...await allRows(() => sb.from('items').select('id,data').eq('user_id', OWNER).in('id', ids)));
        const have = new Map(existing.map(e => [e.id, e.data]));
        const fresh = rows.filter(r => !have.has(r.id));
        // Opération « en attente » devenue définitive sous le même identifiant : on garde tes modifications, on retire juste l'attente.
        const settled = rows.filter(r => !r.data.pending && have.get(r.id)?.pending).map(r => { const { pending: _p, ...old } = have.get(r.id); return { id: r.id, kind: 'expense', data: { ...old, date: r.data.date, amount: r.data.amount } }; });
        // Opérations en attente déjà enregistrées pour ce compte : remplacées par la version définitive, ou retirées si annulées.
        const pend: any[] = await allRows(() => sb.from('items').select('id,data').eq('user_id', OWNER).eq('kind', 'expense').eq('deleted', false).eq('data->>bank', c.aspsp.name).eq('data->>account', a.label).eq('data->>pending', 'true'));
        const seen = new Set(rows.map(r => r.id)), drop: { id: string; kind: string; data: unknown; deleted: boolean }[] = [];
        const days = (x: string, y: string) => Math.abs(Date.parse(x) - Date.parse(y)) / 864e5;
        for (const pr of pend) {
          if (seen.has(pr.id) && rows.find(r => r.id === pr.id)?.data.pending) continue;      // toujours en attente
          if (settled.some(x => x.id === pr.id)) continue;
          const twin = fresh.find(r => !r.data.pending && r.data.type === pr.data.type && Math.abs(r.data.amount - pr.data.amount) < 0.01 && days(r.data.date, pr.data.date) <= 7);
          if (twin) { twin.data = { ...twin.data, category: pr.data.category ?? twin.data.category, internal: pr.data.internalManual ? pr.data.internal : twin.data.internal }; drop.push({ id: pr.id, kind: 'expense', data: pr.data, deleted: true }); }
          else if (!seen.has(pr.id) && pr.data.date >= from.toISOString().slice(0, 10)) drop.push({ id: pr.id, kind: 'expense', data: pr.data, deleted: true });
        }
        await put([...fresh, ...settled, ...drop]);
        added += fresh.length;
      }
    } catch (e) { error = (e as Error).message; }
    accounts.push({ ...a, balance, error });
  }
  await put([{ id: conn.id, kind: 'bankconn', data: { ...c, accounts, oldest, // En cas d'échec, la date n'avance pas : la prochaine synchro reprend au même endroit.
    ...(accounts.some(x => x.error) ? {} : { lastSync: new Date().toISOString(), ...(longest ? { historyAt: new Date().toISOString() } : {}) }), error: accounts.find(x => x.error)?.error ?? null } }]);
  return added;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const url = new URL(req.url);

  // Retour de la banque après ton accord.
  if (req.method === 'GET') {
    const state = url.searchParams.get('state'), code = url.searchParams.get('code');
    const back = (_msg: string) => Response.redirect(`${APP_URL}#budget`, 302);
    if (!state) return back('');
    const pend = (await byKind('bankpending')).find(p => p.data.state === state);
    if (!pend) return back('');
    await put([{ id: pend.id, kind: 'bankpending', data: pend.data, deleted: true }]);
    if (!code) { await put([{ id: 'bank-status', kind: 'bankstatus', data: { error: url.searchParams.get('error_description') || 'Connexion annulée.', at: new Date().toISOString() } }]); return back(''); }
    try {
      const s = await eb('/sessions', { method: 'POST', body: JSON.stringify({ code }) });
      const conn = { id: `bankconn-${s.session_id}`, data: {
        aspsp: s.aspsp, sessionId: s.session_id, validUntil: s.access?.valid_until ?? pend.data.validUntil, createdAt: Date.now(),
        accounts: (s.accounts ?? []).filter((a: any) => a.uid).map((a: any) => ({
          uid: a.uid, hash: a.identification_hash, iban: a.account_id?.iban ?? null, currency: a.currency, holder: a.name ?? null,
          label: a.details || a.product || a.name || `Compte ${String(a.account_id?.iban ?? '').slice(-4)}`,
        })),
      } };
      await put([{ id: conn.id, kind: 'bankconn', data: conn.data }, { id: 'bank-status', kind: 'bankstatus', data: { error: null, at: new Date().toISOString() } }]);
      await syncConn(conn);
    } catch (e) {
      await put([{ id: 'bank-status', kind: 'bankstatus', data: { error: (e as Error).message, at: new Date().toISOString() } }]);
    }
    return back('');
  }

  // Appels de l'appli (utilisateur connecté) ou du cron.
  const body = await req.json().catch(() => ({}));
  if (req.headers.get('x-cron-secret') !== Deno.env.get('CRON_SECRET')) {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: { user } } = await sb.auth.getUser(token);
    if (!user || user.id !== OWNER) return json({ error: 'interdit' }, 401);
  }
  if (!Deno.env.get('EB_APP_ID') || !Deno.env.get('EB_PRIVATE_KEY')) return json({ error: 'Ajoute EB_APP_ID et EB_PRIVATE_KEY dans les secrets Supabase.' }, 400);

  try {
    switch (body.action) {
      case 'aspsps': {
        const r = await eb('/aspsps?country=FR&psu_type=personal');
        return json({ aspsps: (r.aspsps ?? []).filter((a: any) => (a.psu_types ?? ['personal']).includes('personal')).map((a: any) => ({ name: a.name, logo: a.logo, days: Math.floor((a.maximum_consent_validity ?? 7776000) / 86400), beta: a.beta })) });
      }
      case 'start': {
        const r = await eb('/aspsps?country=FR&psu_type=personal');
        const a = (r.aspsps ?? []).find((x: any) => x.name === body.aspsp);
        if (!a) return json({ error: 'Banque introuvable.' }, 400);
        const days = Math.min(180, Math.floor((a.maximum_consent_validity ?? 7776000) / 86400));
        const validUntil = new Date(Date.now() + days * 864e5).toISOString();
        const state = crypto.randomUUID();
        await put([{ id: `bankpending-${state}`, kind: 'bankpending', data: { state, aspsp: a.name, validUntil, createdAt: Date.now() } }]);
        const auth = await eb('/auth', { method: 'POST', body: JSON.stringify({ access: { valid_until: validUntil }, aspsp: { name: a.name, country: 'FR' }, state, redirect_url: SELF_URL, psu_type: 'personal' }) });
        return json({ url: auth.url });
      }
      case 'sync': {
        let added = 0;
        for (const c of await byKind('bankconn')) added += await syncConn(c);
        return json({ added });
      }
      case 'history': {
        const out: Record<string, unknown> = {};
        for (const c of await byKind('bankconn')) { const n = await syncConn(c, true); const fresh = (await byKind('bankconn')).find(x => x.id === c.id); out[c.data.aspsp?.name ?? c.id] = { added: n, oldest: fresh?.data.oldest ?? null }; }
        return json(out);
      }
      case 'reclassify': {
        const names = await ownNames();
        const ownIbans = new Set((await byKind('bankconn')).flatMap(x => (x.data.accounts ?? []).map((a: any) => a.iban)).filter(Boolean));
        const rows = await byKind('expense');
        const changed = rows.filter(r => r.data.source === 'bank' && !r.data.internalManual).map(r => {
          const d = r.data, party = d.party ?? (d.title && d.note && d.title !== d.note ? d.title : '');
          const internal = isInternal({ party, info: d.note ?? d.title ?? '', bank: d.bank ?? '', counterIban: d.counterIban ?? '' }, names, ownIbans);
          return internal === !!d.internal ? null : { id: r.id, kind: 'expense', data: { ...d, internal } };
        }).filter(Boolean) as { id: string; kind: string; data: unknown }[];
        await put(changed);
        return json({ changed: changed.length, names: names.length });
      }
      case 'disconnect': {
        const c = (await byKind('bankconn')).find(x => x.id === body.id);
        if (!c) return json({ error: 'Connexion introuvable.' }, 404);
        try { await eb(`/sessions/${c.data.sessionId}`, { method: 'DELETE' }); } catch { /* déjà expirée */ }
        await put([{ id: c.id, kind: 'bankconn', data: c.data, deleted: true }]);
        return json({ ok: true });
      }
    }
    return json({ error: 'action inconnue' }, 400);
  } catch (e) {
    return json({ error: (e as Error).message }, 502);
  }
});
