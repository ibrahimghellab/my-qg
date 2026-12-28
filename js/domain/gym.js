// Salle : muscles, repos, fourchettes de répétitions, temps par exercice.
/** Repos conseillé selon l'exercice : polyarticulaire lourd 2 min 30, intermédiaire 2 min, isolation 1 min 15, mollets/abdos 1 min. */
function restFor(name = '') {
  const t = name.toLowerCase();
  if (/(développé|developpe|couché|squat|soulevé|leg press|traction|tirage|rowing|hip thrust|dips)/.test(t)) return 150;
  if (/(shoulder|militaire|presse|press|fente|ischio|hamstring|leg curl)/.test(t)) return 120;
  if (/(mollet|crunch|abdo|gainage|planche)/.test(t)) return 60;
  return 75;
}
export const restOf = ex => +ex.rest || restFor(ex.name);
export const n2 = v => { const x = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(x) ? x : null; };
export const repRange = r => { const m = String(r || '').match(/(\d+)\s*[-–à]\s*(\d+)/); const one = parseInt(r, 10); return m ? [+m[1], +m[2]] : Number.isFinite(one) ? [one, one] : [8, 12]; };
/* ---------- muscles ---------- */
export const MUSCLES = [['pecs', 'Pectoraux'], ['dos', 'Dos'], ['epaules', 'Épaules'], ['biceps', 'Biceps'], ['triceps', 'Triceps'], ['jambes', 'Jambes'], ['abdos', 'Abdos']];
const fold = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Muscle principal deviné d'après le nom (modifiable dans la fiche de l'exercice). */
export function guessMuscle(name) {
  const n = fold(name), has = (...k) => k.some(x => n.includes(x));
  if (has('leg', 'squat', 'presse', 'fente', 'ischio', 'hamstring', 'adducteur', 'abducteur', 'mollet', 'hip', 'mollets', 'souleve de terre roumain')) return 'jambes';
  if (has('abdo', 'crunch', 'gainage', 'planche', 'releve de jambes')) return 'abdos';
  if (has('inverse', 'oiseau', 'face pull', 'elevation', 'lateral', 'shoulder', 'militaire', 'epaule', 'arnold')) return 'epaules';
  if (has('triceps', 'barre au front', 'dips', 'kickback', 'pushdown', 'extension')) return 'triceps';
  if (has('curl', 'biceps', 'marteau', 'spider')) return 'biceps';
  if (has('developpe', 'pec', 'ecarte', 'pompe', 'butterfly', 'chest', 'fly')) return 'pecs';
  if (has('traction', 'tirage', 'rowing', 'row', 'pull', 'lat', 'shrug', 'souleve', 'dos')) return 'dos';
  return null;
}
export const lineId = x => x.exId || x.id;
export const slug = t => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'exo';
export const targetOf = (t, reps) => { const m = String(t || '').match(/^\s*(\d+)\s*×\s*(.+)$/); return m ? { n: +m[1], range: repRange(m[2]) } : { n: 0, range: repRange(reps) }; };
export const hms = ms => { const t = Math.floor(ms / 1000), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, x = t % 60; return `${h ? h + ':' : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(x).padStart(2, '0')}`; };
export const doneSets = s => (s.ex || []).flatMap(e => (e.sets || []).filter(t => t.ok)).length;
/** Temps passé sur chaque exercice : du dernier exercice terminé (ou du début) à sa dernière série cochée. */
export function exTimes(s) {
  const out = []; let prev = s.startedAt;
  (s.ex || []).map(e => ({ e, ats: (e.sets || []).filter(t => t.ok && t.at).map(t => t.at) })).filter(x => x.ats.length)
    .sort((a, b) => Math.min(...a.ats) - Math.min(...b.ats))
    .forEach(({ e, ats }) => { const end = Math.max(...ats); out.push({ name: e.name, sec: Math.max(0, Math.round((end - prev) / 1000)), sets: ats.length }); prev = end; });
  return out;
}
/** Dernière série cochée (la plus récente). */
export const lastDone = s => { let best = null; s.ex.forEach((e, ei) => e.sets.forEach((t, si) => { if (t.ok && (!best || (t.at || 0) >= best.at)) best = { ei, si, at: t.at || 0 }; })); return best; };

/* ---------- page Exercices : progression et records ---------- */
export const better = (ex, a, b) => a > b; // charge plus haute = mieux ; l'assistance est négative, donc moins d'assistance = mieux
export const mmss = sec => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
