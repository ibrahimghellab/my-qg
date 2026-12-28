// Questions sur la salle : séances et charges.
import { pick } from '../../domain/ask.js';
import { fmtShort, plural } from '../../domain/format.js';
import { topic } from '../../ui/ask.js';
import { durMin, hm, library, load, record, runsOf, sessions, setsTxt, weekGoal } from './model.js';

topic('charge', { d: 'charge ou record sur un exercice précis (développé couché, tirage, presse…)', re: /\b(record|charge|je (mets|pousse|souleve|porte)|max (au|a la|en))\b/, ex: 'Mon record au développé couché ?', period: 'all', answer({ text, what }) {
  const lib = library().filter(x => runsOf(x.id.replace(/^gx-/, '')).length), name = pick(`${what} ${text}`, lib.map(x => x.name));
  if (!name) return { none: lib.length ? 'Je ne trouve pas cet exercice dans tes séances.' : 'Aucune séance enregistrée.', href: '#salle', go: 'La salle' };
  const runs = runsOf(lib.find(x => x.name === name).id.replace(/^gx-/, '')), best = record(runs[0].e, runs);
  if (!best) return { none: `Pas de charge notée pour « ${name} ».`, href: '#salle', go: 'La salle' };
  return { big: load(best.e, best.w), sub: `ta meilleure charge, ${name}`, rows: [['Ce jour-là', `${setsTxt(best)}, ${fmtShort(best.s.date)}`], ['Dernière fois', `${setsTxt(runs[0])}, ${fmtShort(runs[0].s.date)}`], ['Fait', plural(runs.length, 'séance')]], href: '#salle', go: 'La salle' };
} });
topic('seances', { d: 'salle et musculation en général : nombre de séances, dernière séance', re: /\b(salle|muscu|musculation|seances?|entrainements?)\b/, past: true, ex: 'Combien de séances ce mois-ci ?', answer({ range }) {
  const all = sessions(); if (!all.length) return { none: 'Aucune séance enregistrée.', href: '#salle', go: 'La salle' };
  const l = all.filter(s => s.date >= range.from && s.date <= range.to), min = l.reduce((a, s) => a + durMin(s), 0);
  return { big: String(l.length), sub: `${l.length > 1 ? 'séances' : 'séance'}, ${range.label}`, rows: [l.length > 0 && ['Temps total', hm(min)], ['Dernière', `${all[0].title}, ${fmtShort(all[0].date)}`], ['Objectif', `${weekGoal()} par semaine`]], href: '#salle', go: 'La salle' };
} });
