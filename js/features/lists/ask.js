// Questions sur les listes : ce qu'il reste.
import { pick, plain } from '../../domain/ask.js';
import { plural } from '../../domain/format.js';
import * as S from '../../data/store.js';
import { topic } from '../../ui/ask.js';

const words = (q, title) => plain(title).split(' ').filter(w => w.length > 2).every(w => plain(q).includes(w));
topic('listes', { d: 'listes (achats, valise, courses à faire) : ce qu’il reste à prendre ou à acheter', re: /\b(listes?|a acheter|a ramener|valise|acheter)\b/, period: 'all', ex: 'Il me reste quoi à acheter ?', answer({ text, what }) {
  const l = S.all('list').map(x => ({ x, left: (x.entries || []).filter(e => !e.d) })).sort((a, b) => b.left.length - a.left.length); if (!l.length) return { none: 'Aucune liste.' };
  const q = `${what} ${text}`, hits = l.filter(y => pick(q, [y.x.title])), full = l.filter(y => y.left.length), some = hits.length ? hits : l, best = pick(q, hits.map(y => y.x.title));
  const one = hits.length === 1 ? hits[0] : hits.length ? hits.find(y => y.x.title === best && words(q, best)) : full.length === 1 ? full[0] : null;
  if (one) return { big: String(one.left.length), sub: `à cocher dans « ${one.x.title} »`, rows: [...one.left.slice(0, 10).map(e => [e.t, e.g || '']), one.left.length > 10 && ['Et encore', plural(one.left.length - 10, 'autre')]], href: `#liste/${one.x.id}`, go: 'Ouvrir la liste' };
  return { big: String(some.reduce((a, y) => a + y.left.length, 0)), sub: `à cocher dans ${hits.length ? 'ces' : 'tes'} listes`, rows: some.filter(y => y.left.length).map(y => [y.x.title, String(y.left.length)]), href: '#listes', go: 'Mes listes' };
} });
