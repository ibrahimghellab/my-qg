// Quelles adresses le relais de calendrier accepte d'appeler : uniquement des adresses publiques.
// Sans réseau : testé par scripts/fixes.test.mjs.

const v4 = h => /^\d{1,3}(\.\d{1,3}){3}$/.test(h);
function publicV4(h) {
  const [a, b] = h.split('.').map(Number);
  return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 0 || b === 168)) || (a === 198 && (b === 18 || b === 19)));
}
/** IPv6 : seules les adresses publiques ordinaires (2000::/3), hors préfixes qui en cachent une IPv4. */
const publicV6 = h => /^[23][0-9a-f]{3}:/.test(h) && !/^(2002:|2001:0{0,4}:|2001:db8:)/.test(h);

export const publicIp = ip => ip.includes(':') ? publicV6(ip.toLowerCase()) : publicV4(ip);

export function publicUrl(url) {
  if (!/^https?:$/.test(url.protocol)) return false;
  const h = url.hostname.toLowerCase().replace(/\.+$/, '');
  if (h.startsWith('[')) return publicV6(h.slice(1, -1));
  if (v4(h)) return publicV4(h);
  return h.includes('.') && !/(^|\.)(localhost|local|internal|home\.arpa)$/.test(h);
}
