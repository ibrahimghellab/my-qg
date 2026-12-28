// Ma journée : panneau de l'accueil.
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { taskRow } from '../tasks/blocks.js';
import { dayPlan } from './model.js';

/** Bloc « Mes priorités du jour » pour l'accueil (null s'il n'y a pas de plan). */
export function planPanel(td = today()) {
  const p = dayPlan(td); if (!p) return '';
  const ts = (p.ids || []).map(id => S.get(id)).filter(Boolean);
  if (!ts.length) return '';
  const done = ts.filter(t => t.done).length;
  return `<section class="panel today-panel"><div class="panel-h"><h3>Mes priorités du jour</h3><span class="n">${done}/${ts.length}</span><a class="link" href="#planifier">Refaire</a></div>
    <span class="meter"><i class="good" style="width:${done / ts.length * 100}%"></i></span><ul class="list">${ts.map(t => taskRow(t)).join('')}</ul></section>`;
}
