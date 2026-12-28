// Santé : « Je mange quoi ? », des repas qui remplissent ce qu'il te reste, surtout les protéines.
import { num, plural } from '../../domain/format.js';
import { mealIdeas, mealShare } from '../../domain/meals.js';
import { MEAL_ORDER, MEAL_SHARE } from '../../domain/ramadan.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, haptic, icon, toast } from '../../ui/dom.js';
import { backLink, emptyBox, hero, note, section } from '../../ui/kit.js';
import { route } from '../../ui/router.js';
import { ramadanOn } from '../ramadan/model.js';
import { mealEditor } from './meals.js';
import { dayTotals, mealLabel, mealNow, targets } from './model.js';

const PER = 3, SHORT = { petitdej: 'Matin', dejeuner: 'Midi', collation: 'Goûter', diner: 'Soir' };
let page = 0, sel = 0, type = null;

function state() {
  const td = today(), t = targets(), d = dayTotals(td); if (!t) return null;
  const left = { kcal: Math.round(t.target + d.sport - d.kcal), protein: Math.max(0, Math.round(t.protein - d.protein)) }, when = type || mealNow();
  const all = mealIdeas({ meals: S.all('meal'), dishes: S.all('dish'), td, type: when, left, share: ramadanOn() ? mealShare(when, MEAL_ORDER, MEAL_SHARE) : undefined });
  if (page * PER >= all.length) page = 0;
  return { t, d, left, when, all, ideas: all.slice(page * PER, page * PER + PER) };
}
const from = x => x.mine === 'plat' ? 'Mes plats' : x.mine ? x.n > 1 ? `${x.n} fois ces 2 mois` : 'Déjà mangé' : 'Idée simple';

function render() {
  const back = backLink('#sante', 'Santé'), s = state();
  if (!s) return back + emptyBox('Il manque ton objectif', 'Règle ta taille, ton poids et ton but : l’appli saura combien il te reste à manger.', '<a class="btn" href="#sante/profil">Régler mon objectif</a>');
  const { t, d, left, ideas } = s, x = ideas[sel] || ideas[0], over = left.kcal < 0;
  const p = Math.min(100, d.protein / t.protein * 100), add = x ? Math.min(100 - p, x.protein / t.protein * 100) : 0;
  let html = back + hero({ value: num(Math.abs(left.kcal), 0), sub: over ? 'kcal de trop aujourd’hui' : 'kcal restantes aujourd’hui' });
  html += `<section class="panel"><div class="panel-h"><h3>Protéines</h3><span class="n">${num(d.protein, 0)} sur ${t.protein} g</span></div>
    <span class="k-gauge two"><i style="width:${p.toFixed(1)}%"></i><i class="next" style="width:${add.toFixed(1)}%"></i></span>
    <p class="hint">${left.protein ? `Il t’en manque ${left.protein} g.${x ? ` La partie claire, c’est le repas choisi.` : ''}` : 'Objectif atteint pour aujourd’hui.'}</p></section>`;
  html += `<div class="k-chips" role="group" aria-label="Quel repas">${(ramadanOn() ? MEAL_ORDER.map(k => [k, mealLabel(k)]) : Object.entries(SHORT)).map(([k, l]) => `<button data-action="idea-type" data-k="${k}" aria-pressed="${k === s.when}">${l}</button>`).join('')}</div>`;
  if (!ideas.length) return html + note('fork', over || left.kcal < 80 ? 'Tu as mangé ce qu’il te fallait. Si tu as encore faim : un fruit, ou un yaourt nature.' : 'Il ne reste presque rien pour ce repas. Regarde le suivant.');
  html += section('Pour toi', `<div class="ideas">${ideas.map((i, k) => `<button data-action="idea-pick" data-i="${k}" aria-pressed="${i === x}"><span><b>${esc(i.title)}</b><small>${from(i)} · ${num(i.kcal, 0)} kcal${i.fiber ? ` · ${i.fiber} g de fibres` : ''}</small></span><em>+${num(i.protein, 0)} g</em></button>`).join('')}</div>
    <button class="btn big" data-action="idea-save">${icon('check', 18)}Noter ce repas</button>
    <div class="toolbar"><button class="btn ghost sm" data-action="idea-edit">Changer les quantités</button>${s.all.length > PER ? '<button class="btn ghost sm" data-action="idea-more">D’autres idées</button>' : ''}</div>`)
    + `<p class="hint">Les idées partent de ${plural(S.all('meal').length, 'repas noté', 'repas notés')} et de tes plats. Les calories sont des moyennes.</p>`;
  return html;
}
const current = () => { const s = state(); return s && { ...s, x: s.ideas[sel] || s.ideas[0] }; };
register({
  'idea-save': async () => {
    const s = current(); if (!s?.x) return; const { x } = s;
    const m = { kind: 'meal', source: x.mine === 'plat' ? 'plat' : 'idée', dishId: x.plus ? null : x.ref, title: x.title, mealType: s.when, date: today(), items: x.items, kcal: x.kcal, protein: x.protein, carbs: x.carbs, fat: x.fat, fiber: x.fiber };
    const dish = !x.plus && x.ref && S.get(x.ref);
    await S.saveMany([m, ...(dish ? [{ ...dish, uses: (dish.uses || 0) + 1, lastUsed: Date.now() }] : [])]);
    sel = page = 0; type = null; haptic(); toast(`${x.title} noté (${num(x.kcal, 0)} kcal)`); location.hash = '#sante';
  },
});
register({
  'idea-type': el => { type = el.dataset.k; sel = page = 0; },
  'idea-pick': el => { sel = +el.dataset.i; haptic(); },
  'idea-more': () => { page++; sel = 0; },
  'idea-edit': () => { const s = current(); if (s?.x) mealEditor({ result: { title: s.x.title, items: s.x.items }, source: 'plat', dishId: s.x.plus ? null : s.x.ref, type: s.when }); return false; },
}, { noUndo: true });
route('manger', { title: 'Je mange quoi ?', render });
