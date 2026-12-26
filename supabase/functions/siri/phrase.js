// Comprendre une phrase écrite ou dictée, sans réseau ni accès aux données : date, heure, montant, catégorie.
// Sert au bouton + et à Siri : supabase/functions/siri/phrase.js en est la copie exacte (vérifiée par scripts/check.mjs).
const addDays = (s, n) => new Date(Date.parse(s + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const dow = s => new Date(s + 'T00:00:00Z').getUTCDay();
const pad = n => String(n).padStart(2, '0');
const DAYS = { dimanche: 0, lundi: 1, mardi: 2, mercredi: 3, jeudi: 4, vendredi: 5, samedi: 6 };
const MONTHS = { janvier: 1, fevrier: 2, février: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, août: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12, décembre: 12 };
const VERB = /^(acheter|appeler|envoyer|payer|réviser|reviser|faire|prendre|rendre|ranger|finir|terminer|écrire|ecrire|lire|préparer|preparer|répondre|repondre|réserver|reserver|imprimer|déposer|deposer|récupérer|recuperer|nettoyer|laver|commander|contacter|demander|vérifier|verifier|renouveler|remplir|signer|penser|chercher|trouver|apprendre|travailler|mettre|aller)\b/i;

/** Analyse locale : date, heure et titre nettoyé. */
export function localParse(text, td, now = '') {
  let t = ' ' + text + ' ', date = null, time = null, day = false;
  const cut = re => { const m = t.match(re); if (m) t = t.replace(m[0], ' '); return m; };
  let m;
  if ((m = cut(/\b(?:à\s*)?(\d{1,2})\s*[h:]\s*(\d{2})?\b/i)) && +m[1] < 24) time = `${pad(+m[1])}:${m[2] || '00'}`;
  else if (cut(/\b(?:à\s*)?midi\b/i)) time = '12:00';
  if (cut(/\baujourd'?hui\b|\bce soir\b/i)) date = td;
  else if (cut(/\baprès[- ]demain\b|\bapres[- ]demain\b/i)) date = addDays(td, 2);
  else if (cut(/\bdemain\b/i)) date = addDays(td, 1);
  else if ((m = cut(/\b(?:le\s+)?(\d{1,2})[\/.](\d{1,2})(?:[\/.](\d{2,4}))?\b/))) { const y = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : td.slice(0, 4); date = `${y}-${pad(+m[2])}-${pad(+m[1])}`; if (!m[3] && date < td) date = `${+y + 1}${date.slice(4)}`; }
  else if ((m = cut(new RegExp(`\\b(?:le\\s+)?(\\d{1,2})(?:er)?\\s+(${Object.keys(MONTHS).join('|')})\\b`, 'i')))) { const y = td.slice(0, 4); date = `${y}-${pad(MONTHS[m[2].toLowerCase()])}-${pad(+m[1])}`; if (date < td) date = `${+y + 1}${date.slice(4)}`; }
  else if ((m = cut(new RegExp(`\\b(?:ce\\s+|le\\s+)?(${Object.keys(DAYS).join('|')})(\\s+prochain)?\\b`, 'i')))) {
    let k = (DAYS[m[1].toLowerCase()] - dow(td) + 7) % 7;
    if (k === 0 && (m[2] || !time || time <= now)) k = 7;
    date = addDays(td, k); day = true;
  }
  const title = t.replace(/\s+(le|la|à|a|au|pour|ce|cette)\s*$/i, ' ').replace(/^\s*(le|à)\s+/i, ' ').replace(/\s+/g, ' ').trim();
  return { date, time, day, title: title ? title[0].toUpperCase() + title.slice(1) : text, verb: VERB.test(title) };
}

/* ---------- dépenses ---------- */
const UNITS = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix'];
const MONEY = /(\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)(?:[.,](\d{1,2}))?\s*(€|euros?(?![a-zà-ÿ])|riyals?(?![a-zà-ÿ])|riyels?(?![a-zà-ÿ])|rials?(?![a-zà-ÿ])|sar(?![a-zà-ÿ]))(?:(?:\s*et)?\s*(\d{2})(?!\d)(?:\s*centimes?)?)?/i;
const BARE = /(?<![\d.,])(\d+)(?:[.,](\d{1,2}))?(?![\d.,]*\d)(?!\s*[a-zà-ÿ%])/i;
const CASH = /(?<![a-zà-ÿ])(?:en |par |payée? )?(?:espèces?|liquide|cash)(?![a-zà-ÿ])/i;
/**
 * Lit une dépense : { amount (€), title, date, sar (montant en riyals), cash, rest (la phrase sans le montant) }, ou null sans montant.
 * bare : accepte un nombre sans devise (Siri, où l'on ne parle que de dépenses). 4 riyals comptent pour 1 €.
 */
export function readExpense(text, td, bare = false) {
  let t = ' ' + String(text || '').replace(/'/g, '’').replace(/\s+/g, ' ').trim() + ' ';
  t = t.replace(/(?<![a-zà-ÿ])(un|deux|trois|quatre|cinq|six|sept|huit|neuf|dix)(?=\s+(?:euros?|riyals?|rials?)(?![a-zà-ÿ]))/gi, w => UNITS.indexOf(w.toLowerCase()));
  let m = t.match(MONEY), unit = m && m[3];
  if (!m && bare) { m = t.match(BARE); unit = '€'; }
  if (!m) return null;
  const sar = /^[rs]/i.test(unit), cents = m[2] || (unit === '€' && !m[3] ? '' : m[4]) || '0';
  const money = +m[1].replace(/\D/g, '') + +cents.padEnd(2, '0') / 100;
  if (!(money > 0)) return null;
  t = t.replace(m[0], ' '); const rest = t.trim();
  const cash = CASH.test(t); if (cash) t = t.replace(CASH, ' ');
  // Une dépense est passée : « hier », et « samedi » veut dire samedi dernier.
  let date = null; const cut = re => { const ok = re.test(t); if (ok) t = t.replace(re, ' '); return ok; };
  if (cut(/(?<![a-zà-ÿ])avant[- ]hier(?![a-zà-ÿ])/i)) date = addDays(td, -2);
  else if (cut(/(?<![a-zà-ÿ])hier(?: soir| matin| midi)?(?![a-zà-ÿ])/i)) date = addDays(td, -1);
  const last = cut(/(?<=di|dimanche)\s+dernier(?![a-zà-ÿ])/i);
  const L = localParse(t, td);
  if (!date) date = L.date || td;
  if (date > td) { const y = `${+date.slice(0, 4) - 1}${date.slice(4)}`; date = L.day ? addDays(date, -7) : y >= addDays(td, -200) ? y : td; }
  if (last && date === td) date = addDays(td, -7);
  let title = L.title.replace(/[.,;!]+(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
  title = title.replace(/^(?:ajoute[rz]?|note[rz]?|mets?|enregistre[rz]?)\s+/i, '').replace(/^(?:une\s+)?dépenses?\s*(?=\S)/i, '').replace(/^(?:j’ai\s+)?(?:dépensé|payé|acheté|pris|mangé)\s*/i, '');
  for (let i = 0; i < 4; i++) title = title.replace(/^(?:de|d’|des|du|pour|un|une|le|la|les|l’|chez|au|aux|à|en)(?:\s+|(?<=’))(?=\S)/i, '').replace(/(?:^|\s+)(?:à|a|au|le|la|pour|vers|de|du|et|en|dès|chez|un|une)$/i, '');
  title = title.trim();
  return { amount: Math.round(money * (sar ? 25 : 100)) / 100, title: title ? title[0].toUpperCase() + title.slice(1) : 'Dépense', date, sar: sar ? money : 0, cash, rest };
}
/** Catégorie : celle déjà donnée au même libellé, sinon des mots connus, sinon « Autre » (à trier). key : simplifie un libellé. */
export function expenseCategory(title, expenses, key) {
  // « Momo » retrouve aussi « Chez Momo » et « Momo Paris ».
  const k = key(title), like = x => x === k || (k.length > 3 && (x.endsWith(' ' + k) || x.startsWith(k + ' ')));
  const same = k && expenses.filter(e => !e.deleted && e.type !== 'in' && e.category && e.category !== 'Autre' && like(key(e.title))).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (same) return same.category;
  const has = words => new RegExp(`(?<![a-zà-ÿ])(?:${words})s?(?![a-zà-ÿ])`, 'i').test(title);
  return has('kebab|resto|restaurant|pizza|burger|tacos|café|sandwich|baik|al ?baik|mcdo|macdo|boulangerie|déjeuner|dîner|grec|glace|jus') ? 'Restaurants'
    : has('course|lidl|carrefour|auchan|leclerc|intermarché|supermarché|bin dawood') ? 'Courses'
      : has('taxi|uber|careem|train|métro|bus|essence|parking|navigo') ? 'Transport' : has('pharmacie|médicament|médecin|dentiste') ? 'Santé' : 'Autre';
}
