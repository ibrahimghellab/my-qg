// « Mes calendriers » : import de fichiers .ics et abonnements à des calendriers en ligne.
import { COLORS, plural } from '../../domain/format.js';
import { parseIcs, toEvents } from '../../domain/ics.js';
import { syncCourses } from '../../data/courses-sync.js';
import { today, uid } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, icon, toast } from '../../ui/dom.js';
import { on } from '../../ui/hooks.js';
import { route } from '../../ui/router.js';
import { closeSheet, confirmSheet, openForm, openSheet } from '../../ui/sheet.js';

const REMIND = [['-1', 'Pas de notification'], ['0', "À l'heure"], ['10', '10 minutes avant'], ['30', '30 minutes avant'], ['60', '1 heure avant'], ['1440', 'La veille']];
const same = (a, b) => { const k = o => JSON.stringify(Object.keys(o).filter(x => !['_u', '_s', '_b', 'createdAt'].includes(x)).sort().map(x => [x, o[x] ?? null])); return k(a) === k(b); };

/** Remplace les événements d'une source par ceux du calendrier, sans réécrire ce qui n'a pas changé. */
async function applyEvents(events, match) {
  const existing = S.all('event').filter(match);
  const byId = new Map(existing.map(e => [e.id, e]));
  const changed = events.filter(e => { const cur = byId.get(e.id); return !cur || !same({ ...cur }, { ...e, createdAt: cur.createdAt }); });
  const keep = new Set(events.map(e => e.id));
  const gone = existing.filter(e => !keep.has(e.id)).map(e => e.id);
  if (changed.length) await S.saveMany(changed);
  if (gone.length) await S.removeMany(gone);
  return { added: changed.length, removed: gone.length };
}

async function fetchIcs(url) {
  if (!S.supa) throw new Error('Les calendriers en ligne nécessitent le serveur Supabase.');
  if (!S.session) throw new Error('Connecte-toi (Plus > Réglages) pour t’abonner à un calendrier en ligne.');
  const { data, error } = await S.supa.functions.invoke('ical-proxy', { body: { url } });
  if (error) {
    let msg = 'Impossible de récupérer ce calendrier.';
    try { const j = await error.context?.json(); if (j?.error) msg = j.error; } catch {}
    throw new Error(msg);
  }
  return data.text;
}

async function refreshSub(sub, { quiet } = {}) {
  try {
    const text = await fetchIcs(sub.url);
    const parsed = parseIcs(text);
    const events = toEvents(parsed, { prefix: 'sub-' + sub.id.slice(0, 8), source: { sub: sub.id }, color: sub.color, remind: sub.remind, today: today() });
    await applyEvents(events, e => e.sub === sub.id);
    await syncCourses();
    await S.save({ ...S.get(sub.id), lastSync: new Date().toISOString(), count: events.length, error: null });
    if (!quiet) toast(`${sub.title} : ${plural(events.length, 'événement')}`);
    return true;
  } catch (e) {
    if (S.get(sub.id)) await S.save({ ...S.get(sub.id), error: e.message });
    if (!quiet) toast(e.message);
    return false;
  }
}

let auto = false;
/** Rafraîchit en arrière-plan les abonnements vieux de plus de 6 h (au démarrage et au retour dans l'appli). */
export async function autoRefresh() {
  if (auto || !S.session) return;
  auto = true;
  try {
    const old = S.all('calsub').filter(s => !s.lastSync || Date.now() - new Date(s.lastSync).getTime() > 6 * 3600e3);
    for (const s of old) await refreshSub(s, { quiet: true });
    await syncCourses();
  } finally { auto = false; }
}

function renderCalendars() {
  const subs = S.all('calsub').sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const imports = S.all('calimport').sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const count = (k, id) => S.all('event').filter(e => e[k] === id).length;
  const ago = iso => { if (!iso) return 'jamais'; const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 1 ? "à l'instant" : m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : `il y a ${Math.round(m / 1440)} j`; };
  return `<a class="back" href="#calendrier">${icon('chev-l', 16)}Calendrier</a>
  <section class="panel"><div class="panel-h"><h3>Abonnements</h3><span class="n">mis à jour automatiquement</span></div>
    ${subs.length ? `<ul class="list">${subs.map(s => `<li class="row"><span class="bar" style="background:${esc(s.color)}"></span>
      <button class="row-main" data-action="sub-edit" data-id="${esc(s.id)}"><span class="row-title">${esc(s.title)}</span>
      <span class="row-meta">${s.error ? `<span class="late">${esc(s.error)}</span>` : `<span>${plural(count('sub', s.id), 'événement')}</span><span>mis à jour ${ago(s.lastSync)}</span>`}</span></button>
      <button class="iconbtn sm" data-action="sub-refresh" data-id="${esc(s.id)}" aria-label="Mettre à jour maintenant">${icon('repeat', 16)}</button></li>`).join('')}</ul>` : '<p class="empty">Ajoute le lien d’un calendrier existant : il restera synchronisé, et ses événements auront leurs notifications.</p>'}
    <div><button class="btn" data-action="sub-new">${icon('plus', 18)}S'abonner par lien</button></div></section>
  <section class="panel"><div class="panel-h"><h3>Fichiers importés</h3><span class="n">copie unique</span></div>
    ${imports.length ? `<ul class="list">${imports.map(i => `<li class="row"><span class="bar" style="background:${esc(i.color)}"></span><span class="row-main"><span class="row-title">${esc(i.title)}</span><span class="row-meta">${plural(count('importId', i.id), 'événement')} · importé le ${new Date(i.createdAt).toLocaleDateString('fr-FR')}</span></span>
      <button class="btn sm danger" data-action="import-delete" data-id="${esc(i.id)}">Retirer</button></li>`).join('')}</ul>` : '<p class="empty">Un fichier .ics exporté depuis une autre appli. Les événements sont copiés une fois et restent modifiables ici.</p>'}
    <div><label class="btn ghost" for="icsFile">${icon('upload', 18)}Importer un fichier .ics</label><input type="file" id="icsFile" accept=".ics,text/calendar" hidden data-change="ics-file"></div></section>
  <section class="panel"><div class="panel-h"><h3>Où trouver le lien de mon calendrier ?</h3></div>
    <details><summary>Google Agenda</summary><p class="hint">Sur ordinateur : calendar.google.com > roue dentée > Paramètres > clique sur ton agenda à gauche > « Adresse secrète au format iCal ». Copie ce lien qui finit par .ics.</p></details>
    <details><summary>iPhone / iCloud</summary><p class="hint">App Calendrier > Calendriers > touche le (i) à côté du calendrier > active « Calendrier public » > « Partager le lien ». Le lien commence par webcal://.</p></details>
    <details><summary>Outlook / Microsoft 365</summary><p class="hint">outlook.com > Paramètres > Calendrier > Calendriers partagés > « Publier un calendrier » > choisis le calendrier et « Peut afficher tous les détails » > copie le lien ICS.</p></details>
    <details><summary>Emploi du temps de l'école ou de la fac</summary><p class="hint">ADE, Hyperplanning, Pronote, Moodle, Celcat… cherche « Export iCal », « Exporter l’agenda » ou « Synchroniser » dans l’emploi du temps, puis copie le lien.</p></details>
  </section>`;
}

function subForm(sub = {}) {
  const isNew = !sub.id;
  openForm({
    title: isNew ? 'S’abonner à un calendrier' : 'Modifier l’abonnement',
    values: { color: COLORS[(S.all('calsub').length + 3) % COLORS.length], remind: '-1', ...sub },
    fields: [
      { k: 'url', label: 'Lien du calendrier (.ics ou webcal://)', required: true, full: true, placeholder: 'https://… ou webcal://…' },
      { k: 'title', label: 'Nom', optional: true, full: true, placeholder: 'Ex. Emploi du temps, Agenda Google' },
      { k: 'color', label: 'Couleur', type: 'color' },
      { k: 'remind', label: 'Notifications pour ces événements', type: 'select', options: REMIND, full: true },
      { k: 'isCourses', label: 'Emploi du temps (crée mes matières dans Études)', type: 'select', full: true, default: 'auto', options: [['auto', 'Automatique : oui si le nom évoque des cours'], ['oui', 'Oui, ce sont mes cours'], ['non', 'Non']] },
    ],
    submitLabel: isNew ? 'S’abonner' : 'Enregistrer',
    onSubmit: async v => {
      if (!/^(https?|webcals?):\/\//i.test(v.url)) return 'Le lien doit commencer par https:// ou webcal://';
      if (isNew) {
        let text;
        try { text = await fetchIcs(v.url); } catch (e) { return e.message; }
        const parsed = parseIcs(text);
        const s = await S.save({ kind: 'calsub', url: v.url, title: v.title || parsed.calName || 'Calendrier', color: v.color, remind: v.remind });
        const events = toEvents(parsed, { prefix: 'sub-' + s.id.slice(0, 8), source: { sub: s.id }, color: s.color, remind: s.remind, today: today() });
        await applyEvents(events, e => e.sub === s.id);
        await syncCourses();
        await S.save({ ...S.get(s.id), lastSync: new Date().toISOString(), count: events.length, error: null });
        toast(`${s.title} ajouté : ${plural(events.length, 'événement')}`);
      } else {
        const changed = v.url !== sub.url || v.color !== sub.color || v.remind !== sub.remind;
        const s = await S.save({ ...sub, ...v, title: v.title || sub.title });
        if (changed) await refreshSub(s);
        else toast('Modifications enregistrées');
      }
    },
    onDelete: isNew ? null : async () => {
      const ids = S.all('event').filter(e => e.sub === sub.id).map(e => e.id);
      await S.removeMany([...ids, sub.id]);
      toast('Abonnement supprimé');
    },
    deleteLabel: 'Se désabonner',
  });
}

/** Fiche en lecture seule d'un événement venant d'un abonnement. */
export function showSubEvent(ev, date) {
  const sub = S.get(ev.sub);
  openSheet(`<h2>${esc(ev.title)}</h2>
    <p class="muted">${esc(new Date((date || ev.date) + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }))}${ev.allDay ? (ev.endDate ? ' · jusqu’au ' + new Date(ev.endDate + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : ' · toute la journée') : ` · ${esc(ev.start)}${ev.end ? '–' + esc(ev.end) : ''}`}</p>
    ${ev.place ? `<p>${icon('map', 16)} ${esc(ev.place)}</p>` : ''}
    ${ev.notes ? `<p class="pre muted small">${esc(ev.notes)}</p>` : ''}
    <p class="hint">Vient de « ${esc(sub?.title || 'un calendrier')} ». Il se modifie dans l’appli d’origine et se met à jour ici automatiquement.</p>
    <div class="sheet-foot"><span class="spacer"></span><button class="btn" data-c="close">Fermer</button></div>`).addEventListener('click', e => { if (e.target.closest('[data-c]')) closeSheet(); });
}

register({
  'sub-new': () => subForm(),
  'sub-edit': el => { const s = S.get(el.dataset.id); if (s) subForm(s); },
  'sub-refresh': async el => { const s = S.get(el.dataset.id); if (s) { el.disabled = true; await refreshSub(s); } },
  'ics-file': async el => {
    const f = el.files && el.files[0]; if (!f) return;
    try {
      const parsed = parseIcs(await f.text());
      if (!parsed.events.length) throw new Error('Aucun événement trouvé dans ce fichier.');
      const imp = { id: uid(), kind: 'calimport', title: parsed.calName || f.name.replace(/\.ics$/i, ''), color: COLORS[(S.all('calimport').length + 4) % COLORS.length] };
      const events = toEvents(parsed, { prefix: 'imp-' + imp.id.slice(0, 8), source: { importId: imp.id }, color: imp.color, remind: '-1', today: today() });
      if (!events.length) throw new Error('Ce fichier ne contient que des événements passés depuis plus de 60 jours.');
      if (!(await confirmSheet(`Importer « ${imp.title} » ?`, `${plural(events.length, 'événement')} seront ajoutés à ton calendrier (ceux de plus de 60 jours sont ignorés).`, 'Importer', false))) return;
      await S.save({ ...imp, count: events.length });
      await S.saveMany(events);
      toast(`${plural(events.length, 'événement')} importé${events.length > 1 ? 's' : ''}`);
    } catch (e) { toast('Import impossible : ' + e.message); }
    el.value = '';
  },
  'import-delete': async el => {
    const imp = S.get(el.dataset.id); if (!imp) return;
    const ids = S.all('event').filter(e => e.importId === imp.id).map(e => e.id);
    if (!(await confirmSheet(`Retirer « ${imp.title} » ?`, `Les ${plural(ids.length, 'événement')} importés depuis ce fichier seront supprimés.`, 'Retirer'))) return;
    await S.removeMany([...ids, imp.id]);
    toast('Import retiré');
  },
}, { noUndo: ['import-delete'] });

route('calendriers', { title: 'Mes calendriers', tab: 'calendrier', render: renderCalendars });

on('ready', () => { syncCourses(); autoRefresh(); });
on('visible', autoRefresh);
