// Santé : objets « Calories » et « Eau » de la table.
import { DAYS_1, num, plural } from '../../domain/format.js';
import { addDays, dow } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { ART } from '../../ui/art.js';
import { bars, object, rows } from '../../ui/objects.js';
import { dayTotals, targets, waterGoal } from './model.js';

object('kcal', { order: 30, start: true, t: 'Calories', col: 'ambre', href: '#sante', ok: () => !!targets() || S.all('meal').length > 0, get() {
  const td = today(), t = targets(), d = dayTotals(td), goal = t ? t.target + d.sport : 0, left = goal - d.kcal;
  const wk = Array.from({ length: 7 }, (_, i) => { const x = addDays(td, i - 6); return { label: DAYS_1[dow(x)], v: Math.round(dayTotals(x).kcal) }; });
  return { n: num(goal ? Math.abs(left) : d.kcal, 0), s: !goal ? 'mangées aujourd’hui' : left < 0 ? 'de trop aujourd’hui' : `calories restantes${d.sport ? ', sport compris' : ''}`, art: ART.kcal(goal ? left / goal * 100 : 60),
    more: bars(wk, t?.target || 0), act: ['Ajouter un repas', 'data-action="quick-add"'] };
} });

object('eau', { order: 80, t: 'Eau', col: 'cyan', href: '#sante', ok: () => !!targets(), get() {
  const td = today(), ml = +(S.get(`water-${td}`)?.ml) || 0, goal = waterGoal(td), left = Math.max(0, Math.ceil((goal - ml) / 250));
  return { n: `${num(ml / 1000, 2)} L`, s: `sur ${num(goal / 1000, 1)} L aujourd’hui`, art: ART.eau(ml / goal), more: rows([['Verres bus', String(Math.round(ml / 250))], ['Il te manque', left ? plural(left, 'verre') : 'rien, bravo']]), act: ['+ 1 verre', 'data-action="table-water"'] };
} });
