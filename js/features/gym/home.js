// Salle : objet de la table.
import { fmtShort } from '../../domain/format.js';
import * as S from '../../data/store.js';
import { ART } from '../../ui/art.js';
import { esc } from '../../ui/dom.js';
import { object, rows } from '../../ui/objects.js';
import { liveSession, programs, suggestion, weekCount } from './model.js';

object('salle', { order: 50, start: true, t: 'Salle', col: 'rose', href: '#salle', ok: () => programs().length > 0, get() {
  const g = +(S.get('goal-salle')?.target) || 3, n = weekCount(), live = liveSession(), sg = suggestion();
  return { n: `${n} / ${g}`, s: live ? `séance en cours : ${live.title}` : n >= g ? 'objectif tenu cette semaine' : `séance${n > 1 ? 's' : ''} cette semaine`, art: ART.salle(), hot: !!live,
    more: rows([sg && ['Séance suggérée', sg.p.title], sg?.last && ['Dernière fois', fmtShort(sg.last.date)]]),
    act: live ? ['Reprendre', 'href="#salle/seance"'] : sg ? ['Commencer', `data-action="gym-start" data-id="${esc(sg.p.id)}"`] : null };
} });
