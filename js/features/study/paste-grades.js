// « Coller mes notes » : le texte copié depuis MyEfrei (ou un relevé) est découpé en notes, à vérifier avant l'ajout.
import { num, plural } from '../../domain/format.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { esc, haptic, icon, toast } from '../../ui/dom.js';
import { closeSheet, openSheet } from '../../ui/sheet.js';

const fold = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const STOP = new Set(['de', 'des', 'du', 'la', 'le', 'les', 'et', 'en', 'a', 'au', 'aux', 'l', 'd', 'introduction', 'programmation', 'cours']);
const words = t => fold(t).split(' ').filter(w => w.length > 2 && !STOP.has(w));
const KIND = /\b(de\s?\d*|ds\s?\d*|cc\s?\d*|tp\s?\d*|td\s?\d*|partiel|examen|exam|final|projet|oral|quiz|qcm|rattrapage|controle|contrôle|devoir|soutenance|rapport)\b/i;
const toN = s => +String(s).replace(',', '.');

/** Découpe le texte collé en lignes de notes : { line, course, title, value, outOf, coef, dup }. */
function parseGrades(text) {
  const cs = S.all('course'), out = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line || /moyenne|total|rang|classement|absence/i.test(line)) continue;
    const coefM = line.match(/coef(?:ficient)?\.?\s*:?\s*(\d+(?:[.,]\d+)?)/i);
    const rest = coefM ? line.replace(coefM[0], ' ') : line;
    // Nombres isolés (pas collés à un mot comme « DE1 »).
    const nums = [...rest.matchAll(/(?:^|[\s\t;|:(])(\d{1,2}(?:[.,]\d{1,2})?)(?:\s*\/\s*(\d{1,3}))?(?=$|[\s\t;|)])/g)].map(m => ({ v: toN(m[1]), of: m[2] ? +m[2] : null, i: m.index }));
    const g = nums.find(n => n.v <= (n.of || 20) && (n.of || /[.,]/.test(String(n.v)) || n.v <= 20));
    if (!g) continue;
    let coef = coefM ? toN(coefM[1]) : null;
    if (coef == null) { const c2 = nums.find(n => n.i > g.i && n.v <= 10 && !n.of); if (c2) coef = c2.v; }
    // Cours : celui dont le plus de mots apparaissent dans la ligne.
    const lw = new Set(words(line));
    let best = null, score = 0;
    cs.forEach(c => { const cw = words(c.title); const k = cw.filter(w => lw.has(w)).length / Math.max(1, cw.length); if (k > score) { score = k; best = c; } });
    const kind = line.match(KIND);
    const title = kind ? kind[1].replace(/\s+/g, '').toUpperCase().replace(/^(PARTIEL|EXAMEN|EXAM|FINAL|PROJET|ORAL|QUIZ|QCM|RATTRAPAGE|CONTROLE|CONTRÔLE|DEVOIR|SOUTENANCE|RAPPORT)$/, m => m[0] + m.slice(1).toLowerCase()) : 'Note';
    const course = score >= 0.5 ? best : null;
    const dup = course && S.all('grade').some(x => x.courseId === course.id && Math.abs(+x.value - g.v) < 0.01 && fold(x.title) === fold(title));
    out.push({ line, course, title, value: g.v, outOf: g.of || 20, coef: coef ?? 1, dup, on: !!course && !dup });
  }
  return out;
}

export function pasteSheet() {
  let rows = [];
  const cs = S.all('course').sort((a, b) => a.title.localeCompare(b.title, 'fr'));
  const sheet = openSheet(`<form class="form pg-form" novalidate><h2>Coller mes notes</h2>
    <p class="muted">Sur MyEfrei, ouvre tes notes, sélectionne tout le tableau, copie, puis colle ici. Rien n’est envoyé : tout se passe sur ton téléphone.</p>
    <textarea id="pgText" rows="5" placeholder="Programmation Scala   DE1   15,50   coef 2"></textarea>
    <div class="acts"><button type="button" class="btn ghost" data-p="read">${icon('refresh', 16)}Analyser</button></div>
    <div class="pg-out"></div>
    <div class="sheet-foot"><span class="spacer"></span><button type="button" class="btn ghost" data-p="cancel">Annuler</button><button class="btn" type="submit" disabled>Ajouter</button></div></form>`);
  const form = sheet.querySelector('form'), outEl = form.querySelector('.pg-out'), ok = form.querySelector('[type=submit]');
  const draw = () => {
    const n = rows.filter(r => r.on && r.course).length;
    outEl.innerHTML = rows.length ? `<h4 class="group-h">L’appli a reconnu ${plural(rows.length, 'note')}</h4><ul class="list">${rows.map((r, i) => `<li class="row${r.on ? '' : ' off'}" data-i="${i}">
      <button type="button" class="check${r.on ? ' on' : ''}" data-p="tog" aria-label="Ajouter cette note">${icon('check', 14)}</button>
      <span class="row-main"><span class="row-title">${r.course ? esc(r.course.title) : '<span class="late">Cours non reconnu</span>'} · ${esc(r.title)}</span>
        <span class="row-meta">coef ${num(r.coef)}${r.dup ? ' · déjà là' : r.course ? ' · nouvelle' : ''}</span>
        ${r.course ? '' : `<select data-p="course" aria-label="Cours"><option value="">Choisir le cours…</option>${cs.map(c => `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join('')}</select>`}</span>
      <b class="mono">${num(r.value, 2)}${r.outOf !== 20 ? '/' + r.outOf : ''}</b></li>`).join('')}</ul>` : (form.querySelector('#pgText').value.trim() ? '<p class="empty">Aucune note reconnue. Vérifie que le texte contient le nom du cours et la note sur la même ligne.</p>' : '');
    ok.disabled = !n; ok.textContent = n ? `Ajouter ${plural(n, 'note')}` : 'Ajouter';
  };
  const read = () => { rows = parseGrades(form.querySelector('#pgText').value); draw(); };
  form.querySelector('#pgText').addEventListener('paste', () => setTimeout(read, 0));
  form.addEventListener('click', e => {
    const b = e.target.closest('[data-p]'); if (!b) return;
    if (b.dataset.p === 'cancel') closeSheet();
    if (b.dataset.p === 'read') read();
    if (b.dataset.p === 'tog') { const r = rows[+b.closest('[data-i]').dataset.i]; if (r.course) { r.on = !r.on; draw(); } else toast('Choisis d’abord le cours'); }
  });
  form.addEventListener('change', e => {
    if (e.target.dataset.p !== 'course') return;
    const r = rows[+e.target.closest('[data-i]').dataset.i]; r.course = S.get(e.target.value); r.on = !!r.course; draw();
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const add = rows.filter(r => r.on && r.course);
    if (!add.length) return;
    await S.saveMany(add.map(r => ({ kind: 'grade', courseId: r.course.id, title: r.title, value: r.value, outOf: r.outOf, coef: r.coef, date: today(), source: 'myefrei' })));
    haptic(); closeSheet(); toast(`${plural(add.length, 'note')} ajoutée${add.length > 1 ? 's' : ''}`);
  });
}
