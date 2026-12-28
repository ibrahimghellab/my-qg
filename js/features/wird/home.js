// Wird : objet de la table.
import { plan } from '../../domain/wird.js';
import { today } from '../../data/local.js';
import { ART } from '../../ui/art.js';
import { object, rows } from '../../ui/objects.js';
import { wird, wirdStarted, wirdStreak } from './model.js';

object('wird', { order: 40, start: true, t: 'Wird', col: 'bleu', href: '#wird', ok: () => wirdStarted(), get() {
  if (!wirdStarted()) return { n: '0', s: 'commence ta série', art: ART.wird(0) };
  const p = plan(today(), wird()), s = wirdStreak();
  return { n: String(s.n), s: s.n > 1 ? 'jours d’affilée' : s.n ? 'jour d’affilée' : 'commence ta série', art: ART.wird(s.n % 33 || (s.n ? 33 : 0)), hot: false,
    more: rows([[`Partie ${p.rev.key}`, p.revDone ? 'faite aujourd’hui' : 'à réviser aujourd’hui']]), act: p.revDone ? null : ['C’est fait', 'data-action="wird-rev"'] };
} });
