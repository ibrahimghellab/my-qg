// Tâches : alertes de tâches en retard et de rappels.
import { fmtDM } from '../../domain/format.js';
import { reminderDueOn, toMin } from '../../domain/schedule.js';
import * as S from '../../data/store.js';
import { alertSource } from '../../ui/alerts.js';

alertSource(10, (td, nm, out) => {
  S.all('task').filter(t => !t.done && t.due).forEach(t => {
    if (t.due < td) out.push({ key: 'late:' + t.id + ':' + t.due, lvl: 'crit', title: t.title, sub: 'En retard depuis le ' + fmtDM(t.due), id: t.id, act: 'toggle-task' });
    else if (t.due === td && t.time && toMin(t.time) <= nm) out.push({ key: 'due:' + t.id + ':' + td, lvl: 'warn', title: t.title, sub: 'Prévu à ' + t.time, id: t.id, act: 'toggle-task' });
  });
});

alertSource(20, (td, nm, out) => {
  S.all('reminder').filter(r => reminderDueOn(r, td) && r.lastDone !== td && toMin(r.time) <= nm).forEach(r => {
    out.push({ key: 'rem:' + r.id + ':' + td, lvl: 'warn', title: r.title, sub: 'Rappel de ' + r.time, id: r.id, act: 'done-reminder' });
  });
});
