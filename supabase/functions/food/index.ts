// Estimation des calories d'un repas (photo et/ou description) avec l'API Gemini.
// Secrets : GEMINI_API_KEY (clé créée sur aistudio.google.com), QG_OWNER_ID, GEMINI_MODEL (facultatif).
// - POST { barcode: '3017620422003' } -> { product } (fiche Open Food Facts)
// - POST { image?: base64 (jpeg), mime?: 'image/jpeg', text?: 'description ou précision' }
//   -> { title, items: [{ name, portion, grams, kcal, protein, carbs, fat }], confidence, note, model }
// La photo n'est jamais stockée : elle est envoyée à Gemini puis oubliée.
import { createClient } from 'npm:@supabase/supabase-js@2.105.4';

const OWNER = Deno.env.get('QG_OWNER_ID')!;
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const API = 'https://generativelanguage.googleapis.com/v1beta/models';
// Modèles essayés dans l'ordre (les noms changent avec le temps ; GEMINI_MODEL permet d'imposer le sien).
const MODELS = [Deno.env.get('GEMINI_MODEL'), 'gemini-flash-latest', 'gemini-2.5-flash', 'gemini-flash-lite-latest'].filter(Boolean) as string[];

const PROMPT = `Tu es un nutritionniste. Estime les calories et les macronutriments du repas (photo et/ou description de l'utilisateur).
- Identifie chaque aliment visible séparément (plat principal, accompagnement, sauce, boisson, pain…).
- Estime la portion en grammes à partir des indices visuels (taille de l'assiette, des couverts, de la main).
- Compte l'huile, le beurre et les sauces probables, souvent oubliés.
- Si l'utilisateur précise une quantité ou un ingrédient, cette précision est prioritaire sur la photo.
- Valeurs réalistes pour des portions françaises courantes. Arrondis : grammes à 5 près, kcal à 5 près, macros à l'unité.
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
          kcal: { type: 'NUMBER' }, protein: { type: 'NUMBER' }, carbs: { type: 'NUMBER' }, fat: { type: 'NUMBER' },
        },
        required: ['name', 'grams', 'kcal', 'protein', 'carbs', 'fat'],
      },
    },
    confidence: { type: 'STRING', enum: ['haute', 'moyenne', 'basse'] },
    note: { type: 'STRING' },
  },
  required: ['title', 'items', 'confidence', 'note'],
};

async function ask(model: string, parts: unknown[]) {
  const r = await fetch(`${API}/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': Deno.env.get('GEMINI_API_KEY')! },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: PROMPT }] },
      contents: [{ role: 'user', parts }],
      generationConfig: { temperature: 0.2, responseMimeType: 'application/json', responseSchema: SCHEMA },
    }),
  });
  const body = await r.json().catch(() => null);
  return { status: r.status, body };
}

const n = (x: unknown) => Math.max(0, Math.round(Number(x) || 0));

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

  const image = typeof body.image === 'string' ? body.image.replace(/^data:[^,]+,/, '') : '';
  const text = typeof body.text === 'string' ? body.text.slice(0, 500).trim() : '';
  if (!image && !text) return json({ error: 'Envoie une photo ou une description du repas.' }, 400);
  if (image.length > 6_000_000) return json({ error: 'Photo trop lourde.' }, 413);

  const parts: unknown[] = [];
  if (image) parts.push({ inline_data: { mime_type: body.mime || 'image/jpeg', data: image } });
  parts.push({ text: text ? `Précision de l'utilisateur : ${text}` : 'Estime ce repas.' });

  let last = '';
  for (const model of MODELS) {
    const { status, body: res } = await ask(model, parts);
    if (status === 404) { last = `modèle ${model} indisponible`; continue; }
    if (status === 429) return json({ error: 'Limite gratuite de Gemini atteinte pour le moment. Réessaie dans une minute (ou demain si la limite du jour est dépassée).' }, 429);
    if (status === 400 && /API key/i.test(JSON.stringify(res))) return json({ error: 'La clé GEMINI_API_KEY est refusée par Google. Vérifie-la sur aistudio.google.com.' }, 400);
    if (status >= 500 || status === 503) { last = `Gemini indisponible (${status})`; continue; }
    if (status !== 200) return json({ error: res?.error?.message || `Gemini : erreur ${status}` }, 502);
    const cand = res?.candidates?.[0];
    const raw = cand?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? '';
    if (!raw) return json({ error: cand?.finishReason === 'SAFETY' ? 'Gemini a refusé d’analyser cette image.' : 'Réponse vide de Gemini, réessaie.' }, 502);
    let out: any;
    try { out = JSON.parse(raw); } catch { return json({ error: 'Réponse illisible de Gemini, réessaie.' }, 502); }
    const items = (Array.isArray(out.items) ? out.items : []).slice(0, 20).map((i: any) => ({
      name: String(i.name ?? '').slice(0, 80), portion: String(i.portion ?? '').slice(0, 60),
      grams: n(i.grams), kcal: n(i.kcal), protein: n(i.protein), carbs: n(i.carbs), fat: n(i.fat),
    }));
    return json({ title: String(out.title ?? 'Repas').slice(0, 80), items, confidence: out.confidence ?? 'moyenne', note: String(out.note ?? '').slice(0, 300), model });
  }
  return json({ error: `Gemini ne répond pas (${last}). Réessaie plus tard.` }, 502);
});
