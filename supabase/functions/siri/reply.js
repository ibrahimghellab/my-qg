// Phrases dites par Siri et petites aides, sans accès aux données (testées par scripts/check.mjs).
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const today = (tz, at) => { const f = z => new Intl.DateTimeFormat('en-CA', { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(at)); try { return f(tz || 'Europe/Paris'); } catch { return f('Europe/Paris'); } };
/** Libellé simplifié, comme dans la fonction bank et kinds.js. */
export const shop = t => (t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
/** 8.5 → « 8 euros 50 » : bien lu à voix haute. */
export const spoken = n => { const c = Math.round(n * 100), e = Math.floor(c / 100), r = c % 100; return !e ? `${r} centime${r > 1 ? 's' : ''}` : `${e} euro${e > 1 ? 's' : ''}${r ? ' ' + String(r).padStart(2, '0') : ''}`; };
export function reply(r, category, td) {
  const gap = Math.round((Date.parse(td) - Date.parse(r.date)) / 864e5);
  const day = gap === 0 ? '' : gap === 1 ? ', hier' : `, le ${+r.date.slice(8)} ${MONTHS[+r.date.slice(5, 7) - 1]}`;
  return `C’est noté : ${r.title}, ${r.sar ? `${String(r.sar).replace('.', ',')} riyals, soit ` : ''}${spoken(r.amount)}${r.cash ? ' en espèces' : ''}${day}, ${category === 'Autre' ? 'à ranger dans Mon QG' : 'dans ' + category}.`;
}
