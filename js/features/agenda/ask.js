// Questions sur l'agenda : ce qui est prévu, le temps libre.
import { fmtShort, plural } from '../../domain/format.js';
import { addDays, fromMin } from '../../domain/schedule.js';
import { topic } from '../../ui/ask.js';
import { dur, freeSlots } from '../plan/model.js';
import { dayEntries } from './model.js';

topic('libre', { d: 'temps libre, disponibilités un jour donné', re: /\b(libre|dispo|disponible|trous?)\b/, period: 'today', ex: 'Je suis libre samedi ?', answer({ range }) {
  const l = freeSlots(range.from, 30), sum = l.reduce((a, [x, y]) => a + y - x, 0);
  return { big: sum ? dur(sum) : 'Rien', sub: `de libre entre 9 h et 21 h, ${range.day ? range.label : fmtShort(range.from)}`, rows: l.map(([a, b]) => [`${fromMin(a)} à ${fromMin(b)}`, dur(b - a)]), href: '#calendrier', go: 'Mon agenda' };
} });
topic('agenda', { d: 'rendez-vous, cours et événements prévus un jour ou une semaine', re: /\b(j ai quoi|quoi de prevu|prevu|agenda|planning|programme|rdv|rendez vous|quels cours|cours (demain|lundi|mardi|mercredi|jeudi|vendredi|samedi))\b/, period: 'today', ex: 'J’ai quoi jeudi ?', answer({ range }) {
  const out = [], seen = new Set(); for (let d = range.from, i = 0; d <= range.to && i < 31; d = addDays(d, 1), i++) dayEntries(d, { tasks: false }).forEach(x => { if (x.t < 0 && seen.has(x.it.id)) return; seen.add(x.it.id); out.push({ d, x }); }); // un séjour de plusieurs jours compte une fois
  const at = ({ it, s, kind }) => kind === 'slot' ? `${s.start} à ${s.end}` : it.allDay || !(it.start || it.time) ? 'Toute la journée' : `${it.start || it.time}${it.end ? ` à ${it.end}` : ''}`;
  return { big: String(out.length), sub: out.length ? `${out.length > 1 ? 'choses prévues' : 'chose prévue'}, ${range.label}` : `Rien de prévu ${range.label}.`, rows: [...out.slice(0, 8).map(({ d, x }) => [`${range.day ? '' : `${fmtShort(d)} · `}${x.it.title}`, at(x)]), out.length > 8 && ['Et encore', plural(out.length - 8, 'autre')]], href: '#calendrier', go: 'Mon agenda' };
} });
