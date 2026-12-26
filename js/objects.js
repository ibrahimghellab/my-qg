// Les objets posés sur la table : chacun lit tes données et donne son chiffre, sa phrase, son détail et son geste.
import * as S from './store.js';
import { esc, today, eur, num, plural, fmtShort, fmtLong, DAYS_1, nowMin, ls, cap } from './util.js';
import { addDays, diffDays, toMin, dow } from './schedule.js';
import { ART } from './art.js';
import * as D from './study-data.js';
import { dayEntries } from './views/calendar.js';
import { budget, hasFree, eurShort } from './views/money.js';
import { targets, dayTotals, waterGoal } from './views/health.js';
import { wirdStarted, plan, wirdStreak } from './views/wird.js';
import { programs, weekCount, suggestion, liveSession } from './views/gym.js';
import { activeOffers, newOffers, bestKm, fitOf } from './views/offers.js';
import { omraLists } from './views/lists.js';
import { modules } from './router.js';

const km = v => String(Math.round(v * 10) / 10).replace('.', ',') + ' km';
const hh = t => t.replace(/^0/, '');
export const dur = m => m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''}` : `${m} min`;
const mod = id => modules.find(m => m.id === id);
const dayWord = (d, td) => { const n = diffDays(td, d); return n === 0 ? 'aujourd’hui' : n === 1 ? 'demain' : n < 7 ? fmtLong(d).split(' ')[0] : fmtShort(d); };
/** Barres des 7 derniers jours : [{ label, v }], le dernier jour est aujourd'hui. */
export const bars = (xs, limit = 0) => { const mx = Math.max(1, limit, ...xs.map(x => x.v)); return `<div class="br" aria-hidden="true">${xs.map((x, i) => `<div>${x.v ? num(x.v, 0) : ''}<u class="${i === xs.length - 1 ? 'td' : ''}" style="height:${(x.v / mx * 74).toFixed(1)}%"></u>${esc(x.label)}</div>`).join('')}</div>`; };
export const rows = xs => xs.filter(Boolean).map(([a, b]) => `<div class="ln"><span>${esc(a)}</span><b>${esc(b)}</b></div>`).join('');

/** Prochains rendez-vous, cours et examens avec une heure, à partir de maintenant. */
export function nextUp(n = 3) {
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
const nextPapers = () => S.all('deadline').filter(d => !d.done && d.date).sort((a, b) => a.date.localeCompare(b.date));
const openLists = () => { const o = omraLists(); return S.all('list').filter(l => !o.includes(l)); };

/* t titre, col couleur, art dessin, href écran complet, n grand chiffre, s phrase, more détail en HTML,
   act geste [libellé, attributs HTML], hot point rouge. ok() : l'objet a quelque chose à montrer. */
export const OBJ = {
  prochain: { t: 'Prochain', col: 'orange', href: '#calendrier', ok: () => true, get() {
    const td = today(), l = nextUp(3), x = l[0];
    if (!x) return { n: 'Rien', s: 'de prévu ces trois prochaines semaines', art: ART.prochain(), act: ['Ajouter', 'data-action="new" data-kind="event"'] };
    return { n: x.at, s: `${x.title}, ${dayWord(x.d, td)}`, short: diffDays(td, x.d) === 0 ? '' : cap(dayWord(x.d, td)), art: ART.prochain(),
      more: rows([x.place && ['Lieu', x.place], ...l.slice(1).map(y => [y.title, `${dayWord(y.d, td)} ${y.at}`])]), act: ['Ouvrir', x.go] };
  } },
  budget: { t: 'Budget', col: 'vert', href: '#budget', ok: () => hasFree() || S.all('expense').length > 0, get() {
    const act = ['Dépense', 'data-action="new" data-kind="expense"'];
    const b = budget(), wk = bars(b.week.map(x => ({ label: DAYS_1[dow(x.d)], v: x.v })), b.today);
    if (!hasFree()) return { n: eurShort(b.spentToday), s: 'dépensés aujourd’hui', art: ART.budget(), more: wk, act };
    const left = b.today - b.spentToday;
    return { n: b.left < 0 ? eurShort(-b.left) : eurShort(Math.abs(left)), s: b.left < 0 ? 'de dépassement, jusqu’à ta paie' : left < 0 ? 'au-dessus de ton budget du jour' : b.spentToday ? `encore disponibles sur ${eurShort(b.today)} aujourd’hui` : 'à dépenser aujourd’hui', art: ART.budget(), more: wk, act };
  } },
  kcal: { t: 'Calories', col: 'ambre', href: '#sante', ok: () => !!targets() || S.all('meal').length > 0, get() {
    const td = today(), t = targets(), d = dayTotals(td), goal = t ? t.target + d.sport : 0, left = goal - d.kcal;
    const wk = Array.from({ length: 7 }, (_, i) => { const x = addDays(td, i - 6); return { label: DAYS_1[dow(x)], v: Math.round(dayTotals(x).kcal) }; });
    return { n: num(goal ? Math.abs(left) : d.kcal, 0), s: !goal ? 'mangées aujourd’hui' : left < 0 ? 'de trop aujourd’hui' : `calories restantes${d.sport ? ', sport compris' : ''}`, art: ART.kcal(goal ? left / goal * 100 : 60),
      more: bars(wk, t?.target || 0), act: ['Ajouter un repas', 'data-action="quick-add"'] };
  } },
  wird: { t: 'Wird', col: 'bleu', href: '#wird', ok: () => wirdStarted(), get() {
    if (!wirdStarted()) return { n: '0', s: 'commence ta série', art: ART.wird(0) };
    const p = plan(today()), s = wirdStreak();
    return { n: String(s.n), s: s.n > 1 ? 'jours d’affilée' : s.n ? 'jour d’affilée' : 'commence ta série', art: ART.wird(s.n % 33 || (s.n ? 33 : 0)), hot: false,
      more: rows([[`Partie ${p.rev.key}`, p.revDone ? 'faite aujourd’hui' : 'à réviser aujourd’hui']]), act: p.revDone ? null : ['C’est fait', 'data-action="wird-rev"'] };
  } },
  salle: { t: 'Salle', col: 'rose', href: '#salle', ok: () => programs().length > 0, get() {
    const g = +(S.get('goal-salle')?.target) || 3, n = weekCount(), live = liveSession(), sg = suggestion();
    return { n: `${n} / ${g}`, s: live ? `séance en cours : ${live.title}` : n >= g ? 'objectif tenu cette semaine' : `séance${n > 1 ? 's' : ''} cette semaine`, art: ART.salle(), hot: !!live,
      more: rows([sg && ['Séance suggérée', sg.p.title], sg?.last && ['Dernière fois', fmtShort(sg.last.date)]]),
      act: live ? ['Reprendre', 'href="#salle/seance"'] : sg ? ['Commencer', `data-action="gym-start" data-id="${esc(sg.p.id)}"`] : null };
  } },
  exam: { t: 'Études', col: 'violet', href: '#etudes', ok: () => D.upcoming().length > 0 || S.all('course').length > 0, get() {
    const td = today(), l = D.upcoming(), x = l[0], cards = S.all('card').filter(k => !k.due || k.due <= td).length;
    if (!x) return { n: String(cards), s: cards > 1 ? 'fiches à réviser' : 'fiche à réviser', art: ART.livre(), act: cards ? ['Réviser', 'href="#reviser/all"'] : null };
    const n = diffDays(td, x.date), p = D.prepOf(x);
    return { n: n ? `J-${n}` : 'Auj.', s: `${D.TYPE_LABEL[x.type] || 'Évaluation'} : ${x.title}`, art: ART.exam(+x.date.slice(8)),
      more: rows([['Date', `${fmtShort(x.date)}${x.time ? ' à ' + hh(x.time) : ''}`], p != null && ['Préparé', `${Math.round(p * 100)} %`], l[1] && [l[1].title, `J-${diffDays(td, l[1].date)}`]]), act: ['Préparer', `href="#eval/${esc(x.key || x.id)}"`] };
  } },
  offres: { t: 'Complétude', col: 'gris', href: '#offres', ok: () => mod('offres').show(), get() {
    const all = activeOffers(), nw = newOffers(), near = [...all].sort((a, b) => bestKm(a) - bestKm(b))[0], f = near && fitOf(near).first;
    return { n: String(nw.length || all.length), s: nw.length ? `nouvelle${nw.length > 1 ? 's' : ''} offre${nw.length > 1 ? 's' : ''} de cours` : all.length > 1 ? 'offres de cours' : all.length ? 'offre de cours' : 'offre pour l’instant', art: ART.offres(), hot: nw.length > 0,
      more: near ? rows([['La plus proche', isFinite(bestKm(near)) ? km(bestKm(near)) : near.ville], [near.matiere, near.niveau], f && ['Dans ton agenda', `${dayWord(f.d, today())} ${D.hhmm(f.at).replace(/^0/, '')}`]]) : '', act: all.length ? ['Voir la carte', 'data-action="table-map"'] : null };
  } },
  eau: { t: 'Eau', col: 'cyan', href: '#sante', ok: () => !!targets(), get() {
    const td = today(), ml = +(S.get(`water-${td}`)?.ml) || 0, goal = waterGoal(td), left = Math.max(0, Math.ceil((goal - ml) / 250));
    return { n: `${num(ml / 1000, 2)} L`, s: `sur ${num(goal / 1000, 1)} L aujourd’hui`, art: ART.eau(ml / goal), more: rows([['Verres bus', String(Math.round(ml / 250))], ['Il te manque', left ? plural(left, 'verre') : 'rien, bravo']]), act: ['+ 1 verre', 'data-action="table-water"'] };
  } },
  listes: { t: 'Listes', col: 'orange', href: '#listes', ok: () => openLists().length > 0, get() {
    const l = openLists(), left = x => (x.entries || []).filter(e => !e.d).length;
    return { n: String(l.length), s: l.length > 1 ? 'listes en cours' : 'liste en cours', art: ART.listes(), more: l.slice(0, 3).map(x => `<a class="ln" href="#liste/${encodeURIComponent(x.id)}"><span>${esc(x.title)}</span><b>${left(x) || 'vide'}</b></a>`).join(''), act: ['Nouvelle liste', 'data-action="new" data-kind="list"'] };
  } },
  papiers: { t: 'Papiers', col: 'bleu', href: '#papiers', ok: () => nextPapers().length > 0, get() {
    const td = today(), l = nextPapers(), k = l.filter(d => diffDays(td, d.date) <= 30).length;
    return { n: String(k), s: 'à faire dans les 30 jours', art: ART.papiers(), hot: l.some(d => d.date < td), more: rows(l.slice(0, 3).map(d => [d.title, d.date < td ? 'dépassé' : fmtShort(d.date)])), act: ['Ajouter', 'data-action="new" data-kind="deadline"'] };
  } },
  omra: { t: 'Omra', col: 'jaune', href: '#omra', ok: () => mod('omra').show(), get() {
    const x = S.get('omra') || {}, v = mod('omra').value();
    return { n: v, s: x.done ? 'tes douas et tes achats' : `étape : ${mod('omra').sub()}`, art: ART.omra(), more: rows(omraLists().slice(0, 3).map(l => { const e = l.entries || []; return [l.title.replace(/\s*[–-]\s*omra|omra\s*[–-]\s*/i, ''), l.noCheck ? `${e.length} à lire` : `${e.filter(y => !y.d).length} à cocher`]; })), act: ['Mes douas', 'href="#omra"'] };
  } },
};
export const read = id => { const o = OBJ[id]; return { id, ...o, ...o.get() }; };
export const ALL = Object.keys(OBJ);
const START = ['prochain', 'budget', 'kcal', 'wird', 'salle', 'exam', 'offres'];
/** Objets posés sur la table, dans ton ordre (gardé sur cet appareil). */
export function order() {
  const cfg = ls.get('qg-table-objets', null);
  if (cfg) return cfg.filter(k => OBJ[k]);
  const l = START.filter(k => OBJ[k].ok());
  if (OBJ.omra.ok() && !S.get('omra')?.done) l.splice(1, 0, 'omra');
  return l.length > 1 ? l : ['prochain', 'budget', 'kcal'];
}
export const setOrder = l => ls.set('qg-table-objets', l);
/** Un lien ou un bouton selon les attributs donnés. */
export const tap = (cls, attrs, html) => attrs.startsWith('href') ? `<a class="${cls}" ${attrs}>${html}</a>` : `<button class="${cls}" ${attrs}>${html}</button>`;
