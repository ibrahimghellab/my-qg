// Agenda : lignes d'un événement ou d'un cours.
import { fmtShort, isEvaluation } from '../../domain/format.js';
import { ruleLabel } from '../../domain/recurrence.js';
import { normRule, toMin } from '../../domain/schedule.js';
import { nowMin, today } from '../../data/local.js';
import { esc, icon } from '../../ui/dom.js';
import { exChip } from '../../ui/kit.js';
import { taskRow } from '../tasks/blocks.js';
import { dayEntries, evType } from './model.js';

export function entryRow(x, date) {
  const it = x.it;
  if (x.kind === 'task') return taskRow(it);
  const bar = `<span class="bar" style="background:${esc(x.color)}"></span>`;
  if (x.kind === 'event') {
    const r = normRule(it);
    const time = it.allDay ? (it.endDate ? 'Période' : 'Journée') : `${esc(it.start || '')}${it.end ? '–' + esc(it.end) : ''}`;
    return `<li class="row">${bar}<span class="time ev">${time}</span><button class="row-main" data-action="edit" data-id="${esc(it.id)}" data-date="${date}"><span class="row-title">${esc(it.title)}</span>
      <span class="row-meta">${isEvaluation(it) ? '<span class="tag eval">Examen</span>' : ''}<span class="tag">${esc(evType(it))}</span>${it.endDate ? `<span>jusqu’au ${esc(fmtShort(it.endDate))}</span>` : ''}${it.place ? `<span>${esc(it.place)}</span>` : ''}${r ? `<span>${icon('repeat', 12)} ${esc(ruleLabel(r, it.date))}</span>` : ''}${exChip(it)}</span></button></li>`;
  }
  if (x.kind === 'slot') return `<li class="row">${bar}<span class="time ev">${esc(x.s.start)}</span><a class="row-main" href="#cours/${esc(it.id)}"><span class="row-title">${esc(it.title)}</span><span class="row-meta"><span class="tag">Cours</span><span class="mono">${esc(x.s.start)}–${esc(x.s.end)}</span>${(x.s.place || it.place) ? `<span>${esc(x.s.place || it.place)}</span>` : ''}</span></a></li>`;
  if (x.kind === 'exam') return `<li class="row">${bar}<span class="time ev">${esc(it.time || 'Journée')}</span><button class="row-main" data-action="edit" data-id="${esc(it.id)}"><span class="row-title">${esc(it.title)}</span><span class="row-meta"><span class="tag eval">Examen</span>${it.place ? `<span>${esc(it.place)}</span>` : ''}</span></button></li>`;
  return `<li class="row">${bar}<span class="time ev">Limite</span><button class="row-main" data-action="edit" data-id="${esc(it.id)}"><span class="row-title">${esc(it.title)}</span><span class="row-meta"><span class="tag">Papiers</span>${it.org ? `<span>${esc(it.org)}</span>` : ''}</span></button></li>`;
}
export const agendaList = (date, opts) => { const e = dayEntries(date, opts); return e.length ? `<ul class="list">${e.map(x => entryRow(x, date)).join('')}</ul>` : ''; };

function slotRow(c, s, date) {
  let pill = '';
  if (date === today()) {
    const nm = nowMin(), st = toMin(s.start), en = toMin(s.end) ?? st + 60;
    if (nm >= st && nm < en) pill = '<span class="pill ok">En cours</span>';
    else if (st > nm && st - nm <= 120) pill = `<span class="pill warn">Dans ${st - nm < 60 ? (st - nm) + ' min' : Math.floor((st - nm) / 60) + ' h ' + String((st - nm) % 60).padStart(2, '0')}</span>`;
    else if (nm >= en) pill = '<span class="pill">Terminé</span>';
  }
  const place = s.place || c.place;
  return `<li class="row"><span class="bar" style="background:${esc(c.color)}"></span>
    <a class="row-main" href="#cours/${esc(c.id)}"><span class="row-title">${esc(c.title)}</span>
    <span class="row-meta"><span class="mono">${esc(s.start)}–${esc(s.end)}</span>${place ? `<span>${esc(place)}</span>` : ''}</span></a>${pill}</li>`;
}
