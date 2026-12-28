// Comprendre une phrase écrite ou dictée, sans réseau ni accès aux données : date, heure, montant, catégorie.
// Sert au bouton + et à Siri : supabase/functions/siri/phrase.js en est la copie exacte (vérifiée par scripts/check.mjs).
const addDays = (s, n) => new Date(Date.parse(s + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const dow = s => new Date(s + 'T00:00:00Z').getUTCDay();
const pad = n => String(n).padStart(2, '0');
const DAYS = { dimanche: 0, lundi: 1, mardi: 2, mercredi: 3, jeudi: 4, vendredi: 5, samedi: 6 };
const MONTHS = { janvier: 1, fevrier: 2, février: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, août: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12, décembre: 12 };
const VERB = /^(acheter|appeler|envoyer|payer|réviser|reviser|faire|prendre|rendre|ranger|finir|terminer|écrire|ecrire|lire|préparer|preparer|répondre|repondre|réserver|reserver|imprimer|déposer|deposer|récupérer|recuperer|nettoyer|laver|commander|contacter|demander|vérifier|verifier|renouveler|remplir|signer|penser|chercher|trouver|apprendre|travailler|mettre|aller)\b/i;

const isDate = (y, mo, d) => { const x = new Date(Date.UTC(+y, mo - 1, d)); return x.getUTCMonth() === mo - 1 && x.getUTCDate() === +d; };
/** « 12/01 » est une date ; « 1.5 l », « TP 1/2 » ou « 1/2 baguette » n'en sont pas. */
function numericDate(t, td) {
  for (const m of t.matchAll(/(?<![\d\/.,])(\b(?:le|au|du)\s+)?(\d{1,2})([\/.])(\d{1,2})(?:\3(\d{4}|\d{2}))?(?![\d\/]|[.,]\d)/gi)) {
    const [all, intro, d, sep, mo, yy] = m, sure = !!(intro || yy);
    if (sep === '.' && !sure) continue;
    if (!sure && /(?:^|\s)(?:tp|td|chapitre|chap|partie|exo|exercice|question|page|tome|version|séance|n°)\s*$/i.test(t.slice(0, m.index))) continue;
    if (!sure && /^(?:1\/[234]|2\/3|3\/4)$/.test(all)) continue;
    let y = yy ? (yy.length === 2 ? '20' + yy : yy) : td.slice(0, 4);
    if (!yy && `${y}-${pad(+mo)}-${pad(+d)}` < td) y = String(+y + 1);
    if (isDate(y, +mo, +d)) return { all, date: `${y}-${pad(+mo)}-${pad(+d)}` };
  }
  return null;
}

/** Analyse locale : date, heure et titre nettoyé. */
export function localParse(text, td, now = '') {
  let t = ' ' + text + ' ', date = null, time = null, day = false;
  const cut = re => { const m = t.match(re); if (m) t = t.replace(m[0], ' '); return m; };
  let m;
  if ((m = cut(/\b(?:à\s*)?(\d{1,2})\s*(?:heures?(?![a-zà-ÿ])|h|:)\s*(\d{2})?\b/i)) && +m[1] < 24) time = `${pad(+m[1])}:${m[2] || '00'}`;
  else if (cut(/\b(?:à\s*)?midi\b/i)) time = '12:00';
  if (cut(/\baujourd'?hui\b|\bce soir\b/i)) date = td;
  else if (cut(/\baprès[- ]demain\b|\bapres[- ]demain\b/i)) date = addDays(td, 2);
  else if (cut(/\bdemain\b/i)) date = addDays(td, 1);
  else if ((m = numericDate(t, td))) { t = t.replace(m.all, ' '); date = m.date; }
  else if ((m = cut(new RegExp(`\\b(?:le\\s+)?(\\d{1,2})(?:er)?\\s+(${Object.keys(MONTHS).join('|')})\\b`, 'i')))) { const y = td.slice(0, 4); date = `${y}-${pad(MONTHS[m[2].toLowerCase()])}-${pad(+m[1])}`; if (date < td) date = `${+y + 1}${date.slice(4)}`; }
  else if ((m = cut(new RegExp(`\\b(?:ce\\s+|le\\s+)?(${Object.keys(DAYS).join('|')})(\\s+prochain)?\\b`, 'i')))) {
    let k = (DAYS[m[1].toLowerCase()] - dow(td) + 7) % 7;
    if (k === 0 && (m[2] || !time || time <= now)) k = 7;
    date = addDays(td, k); day = true;
  }
  const title = t.replace(/\s+(le|la|à|a|au|pour|ce|cette)\s*$/i, ' ').replace(/^\s*(le|à)\s+/i, ' ').replace(/\s+/g, ' ').trim();
  return { date, time, day, title: title ? title[0].toUpperCase() + title.slice(1) : text, verb: VERB.test(title) };
}

/** Pour ce qui est déjà fait (repas, sport, dépense) : « hier », et « samedi » veut dire samedi dernier. */
const AGO = /(?<![a-zà-ÿ])(?:avant[- ]hier|hier(?: soir| matin| midi)?)(?![a-zà-ÿ])|(?<=(?:di|dimanche)\s*)\s+dernier(?![a-zà-ÿ])/gi;
export function pastDate(text, td) {
  const t = ' ' + text + ' ';
  if (/(?<![a-zà-ÿ])avant[- ]hier(?![a-zà-ÿ])/i.test(t)) return addDays(td, -2);
  if (/(?<![a-zà-ÿ])hier(?![a-zà-ÿ])/i.test(t)) return addDays(td, -1);
  const L = localParse(t, td); let date = L.date || td;
  if (date > td) { const y = `${+date.slice(0, 4) - 1}${date.slice(4)}`; date = L.day ? addDays(date, -7) : y >= addDays(td, -200) ? y : td; }
  return L.day && date === td && /di\s+dernier|dimanche dernier/i.test(t) ? addDays(td, -7) : date;
}

/* ---------- listes ---------- */
const plain = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/\b(a|au|aux|la|le|les|l|de|d|des|du|ma|mes|liste)\b/g, ' ').replace(/\b(achats?|acheter|courses?)\b/g, 'achat').replace(/\s+/g, ' ').trim();
/**
 * « ajoute du lait à ma liste », « mets siwak dans la liste Omra La Mecque » : { id, t }.
 * Le mot « liste » suivi d'un nom inconnu donne { missing }. Sinon null : ce n'est pas une phrase de liste.
 */
export function readList(text, lists) {
  const m = String(text).replace(/'/g, '’').trim().match(/^(?:r?ajoute[rz]?|mets?|note[rz]?)\s+(.+)\s+(?:à|a|dans|sur|au|aux)\s+(.+?)[ .!]*$/i);
  if (!m) return null;
  const said = /(?<![a-zà-ÿ])liste(?![a-zà-ÿ])/i.test(m[2]), k = plain(m[2]);
  const pick = k ? lists.find(l => plain(l.title) === k) || (k.length > 2 && lists.filter(l => (' ' + plain(l.title) + ' ').includes(' ' + k + ' ')).length === 1 && lists.find(l => (' ' + plain(l.title) + ' ').includes(' ' + k + ' ')))
    : said && (lists.find(l => plain(l.title) === 'achat') || lists.find(l => l.inTasks) || (lists.length === 1 && lists[0]));
  if (!pick) return said ? { missing: m[2].replace(/^(?:la |ma |mes |les )?liste (?:de |des |du |d’)?/i, '') } : null;
  const t = m[1].replace(/^(?:du|de la|de l’|des|de|d’|un|une|le|la|les|l’)(?:\s+|(?<=’))(?=\S)/i, '');
  return { id: pick.id, t: t[0].toUpperCase() + t.slice(1) };
}

/* ---------- dépenses ---------- */
const UNITS = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix'];
const MONEY = /(\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)(?:[.,](\d{1,2}))?\s*(€|euros?(?![a-zà-ÿ])|riyals?(?![a-zà-ÿ])|riyels?(?![a-zà-ÿ])|rials?(?![a-zà-ÿ])|sar(?![a-zà-ÿ]))(?:(?:\s*et)?\s*(\d{2})(?!\d)(?:\s*centimes?)?)?/i;
const CASH = /(?<![a-zà-ÿ])(?:en |par |payée? )?(?:espèces?|liquide|cash)(?![a-zà-ÿ])/i;
/**
 * Lit une dépense : { amount (€), title, date, sar (montant en riyals), cash, rest (la phrase sans le montant) }, ou null sans montant.
 * 4 riyals comptent pour 1 €.
 */
export function readExpense(text, td) {
  let t = ' ' + String(text || '').replace(/'/g, '’').replace(/\s+/g, ' ').trim() + ' ';
  t = t.replace(/(?<![a-zà-ÿ])(un|deux|trois|quatre|cinq|six|sept|huit|neuf|dix)(?=\s+(?:euros?|riyals?|rials?)(?![a-zà-ÿ]))/gi, w => UNITS.indexOf(w.toLowerCase()));
  const m = t.match(MONEY);
  if (!m) return null;
  const sar = /^[rs]/i.test(m[3]), cents = m[2] || m[4] || '0';
  const money = +m[1].replace(/\D/g, '') + +cents.padEnd(2, '0') / 100;
  if (!(money > 0)) return null;
  t = t.replace(m[0], ' '); const rest = t.trim();
  const cash = CASH.test(t); if (cash) t = t.replace(CASH, ' ');
  const date = pastDate(t, td), L = localParse(t.replace(AGO, ' '), td);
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
