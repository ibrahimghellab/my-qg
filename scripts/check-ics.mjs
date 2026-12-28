// Tests du lecteur iCal : `TZ=Europe/Paris node scripts/check-ics.mjs`
import assert from 'node:assert/strict';
import { parseIcs, toEvents, parseRRule, parseDT } from '../js/domain/ics.js';
import { eventOccursOn } from '../js/domain/schedule.js';

const ics = `BEGIN:VCALENDAR\r
VERSION:2.0\r
X-WR-CALNAME:Emploi du temps\r
BEGIN:VEVENT\r
UID:abc@ecole\r
SUMMARY:Maths \\, algèbre\r
LOCATION:Salle B2\r
DTSTART;TZID=Europe/Paris:20261201T083000\r
DTEND;TZID=Europe/Paris:20261201T100000\r
RRULE:FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20270131T235959Z\r
EXDATE;TZID=Europe/Paris:20261203T083000\r
DESCRIPTION:Ligne 1\\nLigne 2 avec une très longue phrase qui conti\r
 nue sur la ligne suivante\r
BEGIN:VALARM\r
TRIGGER:-PT15M\r
DESCRIPTION:Alarme\r
END:VALARM\r
END:VEVENT\r
BEGIN:VEVENT\r
UID:abc@ecole\r
RECURRENCE-ID;TZID=Europe/Paris:20261208T083000\r
SUMMARY:Maths (salle changée)\r
DTSTART;TZID=Europe/Paris:20261208T090000\r
DTEND;TZID=Europe/Paris:20261208T103000\r
END:VEVENT\r
BEGIN:VEVENT\r
UID:vac@ecole\r
SUMMARY:Vacances de Noël\r
DTSTART;VALUE=DATE:20261219\r
DTEND;VALUE=DATE:20270104\r
END:VEVENT\r
BEGIN:VEVENT\r
UID:utc@google\r
SUMMARY:Visio\r
DTSTART:20261202T170000Z\r
DTEND:20261202T180000Z\r
END:VEVENT\r
BEGIN:VEVENT\r
UID:old@x\r
SUMMARY:Très ancien\r
DTSTART:20200101T100000Z\r
END:VEVENT\r
BEGIN:VEVENT\r
UID:cancel@x\r
SUMMARY:Annulé\r
STATUS:CANCELLED\r
DTSTART:20261205T100000Z\r
END:VEVENT\r
BEGIN:VEVENT\r
UID:count@x\r
SUMMARY:Séances kiné\r
DTSTART;TZID=Europe/Paris:20261130T180000\r
RRULE:FREQ=WEEKLY;COUNT=3\r
END:VEVENT\r
BEGIN:VEVENT\r
UID:nth@x\r
SUMMARY:Réunion\r
DTSTART;TZID=Europe/Paris:20261210T180000\r
RRULE:FREQ=MONTHLY;BYDAY=2TH\r
END:VEVENT\r
END:VCALENDAR`;

const p = parseIcs(ics);
assert.equal(p.calName, 'Emploi du temps');
const ev = toEvents(p, { prefix: 'ics-t', source: { sub: 's1' }, color: '#123456', remind: '30', today: '2026-11-30' });
const by = t => ev.find(e => e.title === t);
assert.equal(ev.length, 6, ev.map(e => e.title).join(', '));
const maths = by('Maths , algèbre');
assert.ok(maths, 'maths');
assert.equal(maths.start, '08:30'); assert.equal(maths.end, '10:00'); assert.equal(maths.place, 'Salle B2');
assert.deepEqual(maths.rule.days, [2, 4]); assert.equal(maths.rule.until, '2027-02-01');
assert.equal(maths.notes, 'Ligne 1\nLigne 2 avec une très longue phrase qui continue sur la ligne suivante');
assert.equal(eventOccursOn(maths, '2026-12-01'), true);
assert.equal(eventOccursOn(maths, '2026-12-03'), false, 'EXDATE');
assert.equal(eventOccursOn(maths, '2026-12-08'), false, 'remplacé par RECURRENCE-ID');
assert.equal(eventOccursOn(by('Maths (salle changée)'), '2026-12-08'), true);
assert.equal(by('Maths (salle changée)').start, '09:00');
const vac = by('Vacances de Noël');
assert.equal(vac.allDay, true); assert.equal(vac.endDate, '2027-01-03');
assert.equal(eventOccursOn(vac, '2026-12-25'), true); assert.equal(eventOccursOn(vac, '2027-01-04'), false);
assert.equal(by('Visio').start, '18:00', 'UTC -> heure de Paris');
assert.equal(by('Très ancien'), undefined); assert.equal(by('Annulé'), undefined);
assert.equal(by('Séances kiné').rule.until, '2026-12-14');
assert.equal(by('Réunion').rule.by, 'weekday');
assert.equal(eventOccursOn(by('Réunion'), '2027-01-14'), true);
assert.equal(maths.color, '#123456'); assert.equal(maths.sub, 's1');
// ids stables d'un rafraîchissement à l'autre
assert.deepEqual(toEvents(parseIcs(ics), { prefix: 'ics-t', source: {}, today: '2026-11-30' }).map(e => e.id), ev.map(e => e.id));
assert.equal(new Set(ev.map(e => e.id)).size, ev.length);
assert.deepEqual(parseDT('20261201', {}), { date: '2026-12-01', time: null, allDay: true });
assert.equal(parseRRule('FREQ=MONTHLY;BYDAY=-1FR', '2026-11-27').by, 'last');
console.log('Lecteur iCal : toutes les vérifications passent.');
