// Études : objet de la table et alerte d'examen.
import { fmtShort } from '../../domain/format.js';
import { diffDays } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { alertSource } from '../../ui/alerts.js';
import { ART } from '../../ui/art.js';
import { esc } from '../../ui/dom.js';
import { hh, object, rows } from '../../ui/objects.js';
import * as D from './model.js';

alertSource(50, (td, nm, out) => {
  S.all('exam').forEach(e => {
    const d = e.date ? diffDays(td, e.date) : -1;
    if (d === 0 || d === 1) out.push({ key: `exam:${e.id}:${td}`, lvl: 'warn', title: e.title, sub: d === 0 ? `Examen aujourd'hui${e.time ? ' à ' + e.time : ''}` : `Examen demain${e.time ? ' à ' + e.time : ''}` });
  });
});

object('exam', { order: 60, start: true, t: 'Études', col: 'violet', href: '#etudes', ok: () => D.upcoming().length > 0 || S.all('course').length > 0, get() {
  const td = today(), l = D.upcoming(), x = l[0], cards = S.all('card').filter(k => !k.due || k.due <= td).length;
  if (!x) return { n: String(cards), s: cards > 1 ? 'fiches à réviser' : 'fiche à réviser', art: ART.livre(), act: cards ? ['Réviser', 'href="#reviser/all"'] : null };
  const n = diffDays(td, x.date), p = D.prepOf(x);
  return { n: n ? `J-${n}` : 'Auj.', s: `${D.TYPE_LABEL[x.type] || 'Évaluation'} : ${x.title}`, art: ART.exam(+x.date.slice(8)),
    more: rows([['Date', `${fmtShort(x.date)}${x.time ? ' à ' + hh(x.time) : ''}`], p != null && ['Préparé', `${Math.round(p * 100)} %`], l[1] && [l[1].title, `J-${diffDays(td, l[1].date)}`]]), act: ['Préparer', `href="#eval/${esc(x.key || x.id)}"`] };
} });
