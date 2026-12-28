// Prépare une version : `npm run release 2.6.0` (sans numéro : reconstruit seulement).
//   1. numéro de version dans index.html, sw.js et ROADMAP.md
//   2. copies des calculs partagés avec les fonctions Supabase
//   3. dist/app.js : tout js/ réuni en un seul fichier, le seul que le téléphone télécharge
//   4. toutes les vérifications
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';
import { print, root } from './sources.mjs';

const v = process.argv[2];
if (v && !/^\d+\.\d+\.\d+$/.test(v)) { console.error('Numéro attendu : 2.6.0'); process.exit(1); }
const edit = (f, re, to) => { const s = readFileSync(root + f, 'utf8'); if (!re.test(s)) throw new Error(`${f} : ${re} introuvable`); writeFileSync(root + f, s.replace(re, to)); };

if (v) {
  edit('sw.js', /'qg-v[\d.]+'/, `'qg-v${v}'`);
  edit('index.html', /QG_VERSION = '[\d.]+'/, `QG_VERSION = '${v}'`);
  edit('ROADMAP.md', /\(v\d+\.\d+\.\d+\)/, `(v${v})`);
}
copyFileSync(`${root}supabase/functions/assistant/gemini.ts`, `${root}supabase/functions/food/gemini.ts`);
for (const [fn, list] of Object.entries({ 'send-notifications': ['schedule.js', 'rows.js'], siri: ['schedule.js', 'phrase.js', 'rows.js'], bank: ['rows.js'], 'completude-watch': ['rows.js'], widget: ['summary.js', 'evals.js', 'finance.js', 'schedule.js', 'wird.js', 'coran.js', 'format.js', 'ramadan.js'] })) list.forEach(f => copyFileSync(`${root}js/domain/${f}`, `${root}supabase/functions/${fn}/${f}`));
await build({
  entryPoints: [root + 'js/app.js'], outfile: root + 'dist/app.js', bundle: true, format: 'esm', minify: true, charset: 'utf8', target: 'safari16.4',
  external: [root + 'vendor/*'], banner: { js: `// Fichier fabriqué par scripts/release.mjs, ne pas modifier. Code : js/ ${print()}` },
});
execFileSync('npm', ['test', '--silent'], { stdio: 'inherit', cwd: root });
console.log(v ? `Version ${v} prête à envoyer.` : 'Reconstruit.');
