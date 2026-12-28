// Répétitions écrites en français (« toutes les 2 semaines, le lundi »).
import { DAYS_S, WEEK_ORDER, fmtDM } from './format.js';
import { dow } from './schedule.js';

const NTH = ['', '1er', '2e', '3e', '4e', '5e'];
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const DAYS_F = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
/** Texte lisible d'une règle de répétition : « toutes les 2 semaines (lun., jeu.) ». */
export function ruleLabel(rule, anchor) {
  if (!rule) return '';
  const n = Math.max(1, +rule.interval || 1);
  let t = '';
  switch (rule.freq) {
    case 'daily': t = n === 1 ? 'chaque jour' : `tous les ${n} jours`; break;
    case 'weekly': {
      const days = (rule.days && rule.days.length ? rule.days : anchor ? [dow(anchor)] : []).slice().sort((a, b) => WEEK_ORDER.indexOf(a) - WEEK_ORDER.indexOf(b));
      t = (n === 1 ? 'chaque semaine' : `toutes les ${n} semaines`) + (days.length ? ` (${days.map(d => DAYS_S[d]).join(' ')})` : '');
      break;
    }
    case 'monthly': {
      t = n === 1 ? 'chaque mois' : `tous les ${n} mois`;
      if (anchor) {
        if (rule.by === 'last') t += `, le dernier ${DAYS_F[dow(anchor)]}`;
        else if (rule.by === 'weekday') { const k = Math.ceil(+anchor.slice(8) / 7); t += k >= 5 ? `, le dernier ${DAYS_F[dow(anchor)]}` : `, le ${NTH[k]} ${DAYS_F[dow(anchor)]}`; }
        else t += `, le ${+anchor.slice(8) === 1 ? '1er' : +anchor.slice(8)}`;
      }
      break;
    }
    case 'yearly': t = (n === 1 ? 'chaque année' : `tous les ${n} ans`) + (anchor ? `, le ${+anchor.slice(8) === 1 ? '1er' : +anchor.slice(8)} ${MONTHS[+anchor.slice(5, 7) - 1]}` : ''); break;
  }
  if (rule.until) t += ` jusqu'au ${fmtDM(rule.until)}`;
  return t;
}
