// Budget : objet de la table et alertes de plafond.
import { DAYS_1 } from '../../domain/format.js';
import { budgetLevels, dow } from '../../domain/schedule.js';
import * as S from '../../data/store.js';
import { alertSource } from '../../ui/alerts.js';
import { ART } from '../../ui/art.js';
import { bars, object } from '../../ui/objects.js';
import { budget, eurShort, hasFree } from './model.js';

alertSource(60, (td, nm, out) => {
  budgetLevels(S.all('expense'), S.settings(), td).forEach(b => out.push({ key: `budget:${b.cat}:${td.slice(0, 7)}:${b.thr}`, lvl: b.thr === 100 ? 'crit' : 'warn', title: `${b.cat === '_total' ? 'Budget du mois' : b.cat} : ${b.thr === 100 ? 'plafond dépassé' : '80 % du plafond'}`, sub: `${Math.round(b.spent)} € sur ${Math.round(b.cap)} €`, href: '#budget' }));
});

object('budget', { order: 20, start: true, t: 'Budget', col: 'vert', href: '#budget', ok: () => hasFree() || S.all('expense').length > 0, get() {
  const act = ['Dépense', 'data-action="new" data-kind="expense"'];
  const b = budget(), wk = bars(b.week.map(x => ({ label: DAYS_1[dow(x.d)], v: x.v })), b.today);
  if (!hasFree()) return { n: eurShort(b.spentToday), s: 'dépensés aujourd’hui', art: ART.budget(), more: wk, act };
  const left = b.today - b.spentToday;
  return { n: b.left < 0 ? eurShort(-b.left) : eurShort(Math.abs(left)), s: b.left < 0 ? 'de dépassement, jusqu’à ta paie' : left < 0 ? 'au-dessus de ton budget du jour' : b.spentToday ? `encore disponibles sur ${eurShort(b.today)} aujourd’hui` : 'à dépenser aujourd’hui', art: ART.budget(), more: wk, act };
} });
