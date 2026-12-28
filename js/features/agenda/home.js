// Agenda : objet « Prochain » de la table et alertes de cours et de rendez-vous.
import { cap } from '../../domain/format.js';
import { addDays, diffDays, eventOccursOn, slotsOn, toMin } from '../../domain/schedule.js';
import { nowMin, today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { alertSource } from '../../ui/alerts.js';
import { ART } from '../../ui/art.js';
import { esc } from '../../ui/dom.js';
import { dayWord, hh, object, rows } from '../../ui/objects.js';
import { dayEntries } from './model.js';

alertSource(30, (td, nm, out) => {
  slotsOn(S.all('course'), td).forEach(({ c, s }) => {
    const st = toMin(s.start), en = toMin(s.end) ?? st + 60;
    if (st - nm > 0 && st - nm <= 60) out.push({ key: `course:${c.id}:${td}:${s.start}`, lvl: 'info', title: c.title, sub: `Commence dans ${st - nm} min${(s.place || c.place) ? ' · ' + (s.place || c.place) : ''}` });
    else if (nm >= st && nm < en) out.push({ key: `now:${c.id}:${td}:${s.start}`, lvl: 'info', title: c.title, sub: `En cours jusqu'à ${s.end}` });
  });
});

alertSource(40, (td, nm, out) => {
  S.all('event').filter(e => !e.allDay && e.start && eventOccursOn(e, td)).forEach(e => {
    const st = toMin(e.start), en = toMin(e.end) ?? st + 60;
    if (st - nm > 0 && st - nm <= 60) out.push({ key: `ev:${e.id}:${td}`, lvl: 'warn', title: e.title, sub: `Dans ${st - nm} min${e.place ? ' · ' + e.place : ''}` });
    else if (nm >= st && nm < en) out.push({ key: `evnow:${e.id}:${td}`, lvl: 'info', title: e.title, sub: `En cours${e.end ? " jusqu'à " + e.end : ''}` });
  });
});

/** Prochains rendez-vous, cours et examens avec une heure, à partir de maintenant. */
function nextUp(n = 3) {
  const td = today(), nm = nowMin(), out = [];
  for (let i = 0; i < 21 && out.length < n; i++) {
    const d = addDays(td, i);
    for (const x of dayEntries(d, { tasks: false })) {
      if (x.t < 0 || (i === 0 && x.t < nm)) continue;
      const it = x.it, at = x.kind === 'slot' ? x.s.start : x.kind === 'exam' ? it.time : it.start;
      out.push({ d, at: hh(at), title: it.title, place: x.kind === 'slot' ? x.s.place || it.place || '' : it.place || '', kind: x.kind,
        go: x.kind === 'slot' ? `href="#cours/${esc(it.id)}"` : x.kind === 'exam' ? `href="#eval/${esc(it.id)}"` : `data-action="edit" data-id="${esc(it.id)}" data-date="${d}"` });
    }
  }
  return out.slice(0, n);
}

object('prochain', { order: 10, start: true, t: 'Prochain', col: 'orange', href: '#calendrier', ok: () => true, get() {
  const td = today(), l = nextUp(3), x = l[0];
  if (!x) return { n: 'Rien', s: 'de prévu ces trois prochaines semaines', art: ART.prochain(), act: ['Ajouter', 'data-action="new" data-kind="event"'] };
  return { n: x.at, s: `${x.title}, ${dayWord(x.d, td)}`, short: diffDays(td, x.d) === 0 ? '' : cap(dayWord(x.d, td)), art: ART.prochain(),
    more: rows([x.place && ['Lieu', x.place], ...l.slice(1).map(y => [y.title, `${dayWord(y.d, td)} ${y.at}`])]), act: ['Ouvrir', x.go] };
} });
