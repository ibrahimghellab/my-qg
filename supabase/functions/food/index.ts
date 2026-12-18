// Estimation des calories d'un repas (photo et/ou description) avec l'API Gemini.
// Secrets : GEMINI_API_KEY (clé créée sur aistudio.google.com), QG_OWNER_ID, GEMINI_MODEL (facultatif).
// - POST { barcode: '3017620422003' } -> { product } (fiche Open Food Facts)
// - POST { parse: 'dentiste jeudi 14h', today: '2026-12-02', now: '01:05' } -> { type, … } (ajout rapide en langage naturel)
// - POST { image?: base64 (jpeg), mime?: 'image/jpeg', text?: 'description ou précision' }
//   -> { title, items: [{ name, portion, grams, kcal, protein, carbs, fat, fiber }], confidence, note, model }
// La photo n'est jamais stockée : elle est envoyée à Gemini puis oubliée.
import { createClient } from 'npm:@supabase/supabase-js@2.105.4';

const OWNER = Deno.env.get('QG_OWNER_ID')!;
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const API = 'https://generativelanguage.googleapis.com/v1beta/models';
// Modèles essayés dans l'ordre (les noms changent avec le temps ; GEMINI_MODEL permet d'imposer le sien).
// Mesuré le 18/12/2026 : gemini-flash-latest est souvent saturé (503) ; les « lite » répondent en moins d'une seconde ;
// les 3.x « flash » complets mettent 15 à 30 s. On tente donc le meilleur modèle avec un délai court, puis les rapides.
const MODELS = [...new Set([Deno.env.get('GEMINI_MODEL'), 'gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.1-flash-lite'].filter(Boolean) as string[])];
const gone = new Set<string>(); // modèles retirés (404) : on ne les retente plus tant que la fonction tourne

const PROMPT = `Tu es un nutritionniste. Estime les calories et les macronutriments du repas (photo et/ou description de l'utilisateur).
- Identifie chaque aliment visible séparément (plat principal, accompagnement, sauce, boisson, pain…).
- Estime la portion en grammes à partir des indices visuels (taille de l'assiette, des couverts, de la main).
- Compte l'huile, le beurre et les sauces probables, souvent oubliés.
- Si l'utilisateur précise une quantité ou un ingrédient, cette précision est prioritaire sur la photo.
- Valeurs réalistes pour des portions françaises courantes. Arrondis : grammes à 5 près, kcal à 5 près, macros à l'unité.
- fiber = fibres alimentaires en grammes (légumes, légumineuses, céréales complètes, fruits en ont ; viande, huile, sucre n'en ont pas).
- title : nom court du repas en français (ex. « Poulet curry et riz »).
- confidence : "haute", "moyenne" ou "basse".
- note : une phrase courte sur ce qui rend l'estimation incertaine (ou chaîne vide).
- Si l'image ne montre pas de nourriture, renvoie items vide et explique-le dans note.`;

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' }, portion: { type: 'STRING' }, grams: { type: 'NUMBER' },
          kcal: { type: 'NUMBER' }, protein: { type: 'NUMBER' }, carbs: { type: 'NUMBER' }, fat: { type: 'NUMBER' }, fiber: { type: 'NUMBER' },
        },
        required: ['name', 'grams', 'kcal', 'protein', 'carbs', 'fat', 'fiber'],
      },
    },
    confidence: { type: 'STRING', enum: ['haute', 'moyenne', 'basse'] },
    note: { type: 'STRING' },
  },
  required: ['title', 'items', 'confidence', 'note'],
};

const PARSE_PROMPT = (today: string, wd: string, now: string) => `Tu transformes une phrase en français tapée dans une appli d'organisation personnelle en un élément structuré.
Nous sommes le ${wd} ${today}, il est ${now} (heure de Paris). Attention : « jeudi » ne veut pas dire aujourd'hui sauf si aujourd'hui est jeudi ; calcule la date exacte. Calcule les dates relatives (demain, jeudi, la semaine prochaine, le 15…) à partir de cette date ; un jour de semaine sans précision = sa prochaine occurrence (aujourd'hui compris si l'heure n'est pas passée).
Types possibles :
- "event" : rendez-vous à un moment précis : médecin, dentiste, coiffeur, entretien, réunion, cours, match, sortie, dîner… Dès qu'il y a un lieu/une personne + un jour ou une heure, c'est un event. Remplis date, time, endTime si donnée, place.
- "task" : action à faire, qui commence presque toujours par un verbe (acheter, envoyer, appeler, réviser, payer…), avec éventuellement une échéance (date) et une heure de rappel (time).
Exemples : « dentiste jeudi 14h » → event, title « Dentiste », date = jeudi prochain, time « 14:00 ». « appeler la CAF lundi » → task, title « Appeler la CAF », date = lundi.
- "reminder" : « rappelle-moi … tous les jours / chaque lundi … » (rappel qui se répète). Remplis time, repeat et days.
- "meal" : ce que l'utilisateur a mangé ou bu (mets la description complète dans mealText).
- "weight" : une pesée (kg).
- "workout" : une séance de sport faite (sport parmi foot, muscu, course, marche, velo, natation, basket, boxe, tennis, hiit, escalade, autre ; minutes ; intensity leger|normal|intense).
- "expense" : une dépense ou rentrée d'argent (amount en euros, expenseType out|in).
title : intitulé court et propre, avec majuscule, sans la date ni l'heure (ex. « Dentiste », « Appeler la CAF »).
repeat pour un rappel : daily, weekdays, weekly (avec days : 0=dimanche … 6=samedi) ou once. Pour un rendez-vous ou une tâche qui se répète, mets recurrence (none, daily, weekly, monthly, yearly) et days si hebdomadaire.
Laisse vides (chaîne vide ou 0) les champs non concernés. Heures au format HH:MM, dates au format AAAA-MM-JJ.`;

const PARSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    type: { type: 'STRING', enum: ['task', 'event', 'reminder', 'meal', 'weight', 'workout', 'expense'] },
    title: { type: 'STRING' }, date: { type: 'STRING' }, time: { type: 'STRING' }, endTime: { type: 'STRING' }, place: { type: 'STRING' },
    repeat: { type: 'STRING' }, recurrence: { type: 'STRING' }, days: { type: 'ARRAY', items: { type: 'INTEGER' } },
    priority: { type: 'STRING', enum: ['basse', 'normale', 'haute'] },
    mealText: { type: 'STRING' }, kg: { type: 'NUMBER' }, sport: { type: 'STRING' }, minutes: { type: 'NUMBER' }, intensity: { type: 'STRING' },
    amount: { type: 'NUMBER' }, expenseType: { type: 'STRING' },
  },
  required: ['type', 'title', 'date', 'time'],
};

/** Appelle Gemini (avec repli sur d'autres modèles) et renvoie le JSON produit, ou une réponse d'erreur prête à renvoyer. */
// Google retire régulièrement des modèles : on complète la liste avec les « flash lite » disponibles avec cette clé.
let found: string[] | null = null;
async function models(): Promise<string[]> {
  if (!found) {
    try {
      const r = await fetch(`${API}?pageSize=200`, { headers: { 'x-goog-api-key': Deno.env.get('GEMINI_API_KEY')! } });
      const j = await r.json();
      const names: string[] = (j.models || []).filter((m: any) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m: any) => String(m.name).replace(/^models\//, '')).filter((x: string) => /flash/.test(x) && !/image|tts|audio|live|embed|exp|8b|preview|omni/.test(x));
      const ver = (x: string) => Number((x.match(/(\d+(?:\.\d+)?)/) || [0, 0])[1]);
      const lites = names.filter(x => /lite/.test(x)).sort((a, b) => ver(b) - ver(a));
      found = [...new Set([...MODELS.filter(m => names.includes(m)), ...lites])].slice(0, 5);
    } catch { found = null; }
  }
  const l = (found && found.length ? found : MODELS).filter(m => !gone.has(m));
  return l.length ? l : MODELS;
}

async function gemini(system: string, schema: unknown, parts: unknown[], temperature = 0.2): Promise<{ out?: any; model?: string; err?: Response }> {
  let last = '', limited = false;
  const tried: string[] = [];
  const MODELS = await models();
  const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
  // Gemini renvoie souvent 503 (« surchargé ») : on passe vite au modèle suivant, chaque appel a un délai maximum
  // (le 1er, le plus précis mais le plus chargé, 12 s ; les suivants 20 s), et on garde 50 s au total au plus.
  const t0 = Date.now();
  for (const [i, model] of [...MODELS.map((m, k) => [k, m]), ...MODELS.slice(1, 3).map(m => [9, m])] as [number, string][]) {
    if (Date.now() - t0 > 50000) break;
    if (i === 9) await sleep(1500);
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), i === 0 ? 12000 : 20000);
    let r: Response;
    try {
      r = await fetch(`${API}/${model}:generateContent`, {
        method: 'POST', signal: ac.signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': Deno.env.get('GEMINI_API_KEY')! },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }], generationConfig: { temperature, responseMimeType: 'application/json', responseSchema: schema } }),
      });
    } catch { tried.push(`${model} délai`); last = 'trop lent'; continue; } finally { clearTimeout(timer); }
    const res = await r.json().catch(() => null);
    const status = r.status;
    tried.push(`${model} ${status}`);
    if (status === 404) { last = `modèle ${model} indisponible`; gone.add(model); continue; }
    if (status === 429) { limited = true; last = 'limite atteinte'; continue; } // chaque modèle a son propre quota gratuit
    if (status === 400 && /API key/i.test(JSON.stringify(res))) return { err: json({ error: 'La clé GEMINI_API_KEY est refusée par Google. Vérifie-la sur aistudio.google.com.' }, 400) };
    if (status >= 500) { last = `Gemini indisponible (${status})`; continue; }
    if (status !== 200) return { err: json({ error: res?.error?.message || `Gemini : erreur ${status}` }, 502) };
    const cand = res?.candidates?.[0];
    const raw = cand?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? '';
    if (!raw) return { err: json({ error: cand?.finishReason === 'SAFETY' ? 'Gemini a refusé de répondre.' : 'Réponse vide de Gemini, réessaie.' }, 502) };
    try { return { out: JSON.parse(raw), model }; } catch { return { err: json({ error: 'Réponse illisible de Gemini, réessaie.' }, 502) }; }
  }
  if (limited) return { err: json({ error: 'Limite gratuite de Gemini atteinte pour le moment. Réessaie dans une minute (ou demain si la limite du jour est dépassée).' }, 429) };
  console.log('gemini échec', tried.join(', '));
  return { err: json({ error: `Gemini est surchargé en ce moment (${last}). Réessaie dans quelques minutes.`, tried }, 502) };
}

const n = (x: unknown) => Math.max(0, Math.round(Number(x) || 0));
const hm = (s: unknown) => { const m = String(s ?? '').match(/(\d{1,2})\s*[:hH]\s*(\d{2})?/); return m && +m[1] < 24 ? `${m[1].padStart(2, '0')}:${(m[2] ?? '00')}` : null; };
const ymd = (s: unknown) => { const m = String(s ?? '').match(/\d{4}-\d{2}-\d{2}/); return m ? m[0] : null; };

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: { user } } = await sb.auth.getUser(token);
  if (!user || user.id !== OWNER) return json({ error: 'interdit' }, 401);
  const body = await req.json().catch(() => ({}));
  // Code-barres : relais vers Open Food Facts si l'appli n'arrive pas à le joindre directement.
  if (typeof body.barcode === 'string') {
    if (!/^\d{8,14}$/.test(body.barcode)) return json({ error: 'Code-barres invalide.' }, 400);
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${body.barcode}.json?fields=product_name,product_name_fr,brands,nutriments,serving_size,serving_quantity,product_quantity`, { headers: { 'User-Agent': 'MonQG/1.0 (usage personnel)' } });
    if (r.status === 404) return json({ product: null });
    if (!r.ok) return json({ error: `Open Food Facts : erreur ${r.status}` }, 502);
    return json({ product: (await r.json()).product ?? null });
  }
  if (!Deno.env.get('GEMINI_API_KEY')) return json({ error: 'Ajoute GEMINI_API_KEY dans les secrets Supabase (clé créée sur aistudio.google.com).' }, 400);

  // Ajout rapide : phrase -> élément structuré
  if (typeof body.parse === 'string') {
    const text = body.parse.slice(0, 300).trim();
    if (!text) return json({ error: 'Phrase vide.' }, 400);
    const today = ymd(body.today) ?? new Date().toISOString().slice(0, 10);
    const wd = new Date(today + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', timeZone: 'UTC' });
    const { out, err } = await gemini(PARSE_PROMPT(today, wd, hm(body.now) ?? '12:00'), PARSE_SCHEMA, [{ text }], 0);
    if (err) return err;
    return json({
      type: out.type, title: String(out.title ?? text).slice(0, 120), date: ymd(out.date), time: hm(out.time), endTime: hm(out.endTime), place: String(out.place ?? '').slice(0, 120),
      repeat: out.repeat || '', recurrence: out.recurrence || 'none', days: Array.isArray(out.days) ? out.days.filter((d: number) => d >= 0 && d <= 6) : [],
      priority: out.priority || 'normale', mealText: String(out.mealText ?? '').slice(0, 300), kg: Number(out.kg) || null, sport: out.sport || 'autre',
      minutes: n(out.minutes) || null, intensity: out.intensity || 'normal', amount: Number(out.amount) || null, expenseType: out.expenseType === 'in' ? 'in' : 'out',
    });
  }

  const image = typeof body.image === 'string' ? body.image.replace(/^data:[^,]+,/, '') : '';
  const text = typeof body.text === 'string' ? body.text.slice(0, 500).trim() : '';
  if (!image && !text) return json({ error: 'Envoie une photo ou une description du repas.' }, 400);
  if (image.length > 6_000_000) return json({ error: 'Photo trop lourde.' }, 413);

  const parts: unknown[] = [];
  if (image) parts.push({ inline_data: { mime_type: body.mime || 'image/jpeg', data: image } });
  parts.push({ text: text ? `Précision de l'utilisateur : ${text}` : 'Estime ce repas.' });
  const { out, model, err } = await gemini(PROMPT, SCHEMA, parts);
  if (!err) console.log('gemini ok', model);
  if (err) return err;
  const items = (Array.isArray(out.items) ? out.items : []).slice(0, 20).map((i: any) => ({
    name: String(i.name ?? '').slice(0, 80), portion: String(i.portion ?? '').slice(0, 60),
    grams: n(i.grams), kcal: n(i.kcal), protein: n(i.protein), carbs: n(i.carbs), fat: n(i.fat), fiber: n(i.fiber),
  }));
  return json({ title: String(out.title ?? 'Repas').slice(0, 80), items, confidence: out.confidence ?? 'moyenne', note: String(out.note ?? '').slice(0, 300), model });
});
