// Questions sur les papiers.
import { fmtShort } from '../../domain/format.js';
import { diffDays } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { topic } from '../../ui/ask.js';

topic('papiers', { d: 'papiers et démarches : échéances, renouvellements', re: /\b(papiers?|demarches?|passeport|assurance|impots?|renouvel|echeances?)/, period: 'all', ex: 'Quel papier à renouveler ?', answer() {
  const l = S.all('deadline').filter(d => !d.done && d.date).sort((a, b) => a.date.localeCompare(b.date)); if (!l.length) return { none: 'Aucune échéance notée dans Papiers.', href: '#papiers', go: 'Mes papiers' };
  const n = diffDays(today(), l[0].date);
  return { big: n < 0 ? 'Dépassé' : n ? `J-${n}` : 'Auj.', sub: `${l[0].title}, ${fmtShort(l[0].date)}`, rows: l.slice(1, 6).map(d => [d.title, fmtShort(d.date)]), href: '#papiers', go: 'Mes papiers' };
} });
