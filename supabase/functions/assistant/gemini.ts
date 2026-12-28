// Appel à Gemini, partagé par les fonctions « food » et « assistant » (copié dans food/ par scripts/release.mjs).
// Secrets : GEMINI_API_KEY (clé créée sur aistudio.google.com), GEMINI_MODEL (facultatif, impose un modèle).
const API = 'https://generativelanguage.googleapis.com/v1beta/models';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
export const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
export const preflight = () => new Response('ok', { headers: CORS });

// Modèles essayés dans l'ordre (les noms changent avec le temps ; GEMINI_MODEL permet d'imposer le sien).
// Mesuré le 18/12/2026 : gemini-flash-latest est souvent saturé (503) ; les « lite » répondent en moins d'une seconde ;
// les 3.x « flash » complets mettent 15 à 30 s. On tente donc le meilleur modèle avec un délai court, puis les rapides.
const MODELS = [...new Set([Deno.env.get('GEMINI_MODEL'), 'gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.1-flash-lite'].filter(Boolean) as string[])];
const gone = new Set<string>(); // modèles retirés (404) : on ne les retente plus tant que la fonction tourne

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

/** Délais : first pour le 1er modèle (le plus précis mais le plus chargé), next pour les suivants, total pour l'ensemble.
 *  fast : commencer par les modèles rapides (questions courtes). */
type Options = { temperature?: number; first?: number; next?: number; total?: number; fast?: boolean };
/** Appelle Gemini (avec repli sur d'autres modèles) et renvoie le JSON produit, ou une réponse d'erreur prête à renvoyer. */
export async function gemini(system: string, schema: unknown, parts: unknown[], { temperature = 0.2, first = 12000, next = 20000, total = 50000, fast = false }: Options = {}): Promise<{ out?: any; model?: string; err?: Response }> {
  let last = '', limited = false;
  const tried: string[] = [];
  const all = await models(), list = fast ? [...all.filter(m => /lite/.test(m)), ...all.filter(m => !/lite/.test(m))] : all;
  const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
  // Gemini renvoie souvent 503 (« surchargé ») : on passe vite au modèle suivant, chaque appel a un délai maximum.
  const t0 = Date.now();
  for (const [i, model] of [...list.map((m, k) => [k, m]), ...list.slice(1, 3).map(m => [9, m])] as [number, string][]) {
    const left = total - (Date.now() - t0); if (left < 3000) break;
    if (i === 9) await sleep(1500);
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), Math.min(left, i === 0 ? first : next));
    let r: Response, res: any;
    try {
      r = await fetch(`${API}/${model}:generateContent`, {
        method: 'POST', signal: ac.signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': Deno.env.get('GEMINI_API_KEY')! },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }], generationConfig: { temperature, responseMimeType: 'application/json', responseSchema: schema } }),
      });
      res = await r.json().catch(() => null);
    } catch { tried.push(`${model} délai`); last = 'trop lent'; continue; } finally { clearTimeout(timer); }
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
