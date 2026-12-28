// Questions sur le wird.
import { plan, revTitle } from '../../domain/wird.js';
import { today } from '../../data/local.js';
import { cap, plural } from '../../domain/format.js';
import { topic } from '../../ui/ask.js';
import { wird, wirdStarted, wirdStreak } from './model.js';

topic('wird', { d: 'wird, révision et mémorisation du Coran, série de jours', re: /\b(wird|coran|quran|revision du jour|je revise|sourates?|serie)\b/, period: 'all', ex: 'Je révise quoi aujourd’hui ?', answer() {
  if (!wirdStarted()) return { none: 'Ton wird n’est pas commencé.', href: '#wird', go: 'Mon wird' };
  const s = wirdStreak(), p = plan(today(), wird());
  return { big: String(s.n), sub: s.n > 1 ? 'jours d’affilée' : 'jour d’affilée', rows: [['Aujourd’hui', `${cap(revTitle(p.rev))}${p.revDone ? ', fait' : ''}`], !p.revDone ? null : ['Ensuite', cap(revTitle(p.next))], s.catchUp > 1 && ['Pour garder ta série', plural(s.catchUp, 'partie')]], href: '#wird', go: 'Mon wird' };
} });
