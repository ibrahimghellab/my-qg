// Règles de rangement du code : `node scripts/check-architecture.mjs`
//   domain    calculs purs : ni écran, ni stockage, ni réseau, ni heure du téléphone
//   data      stockage et services extérieurs     (peut lire domain)
//   ui        briques d'affichage partagées       (peut lire domain, data)
//   features  un dossier par module               (peut lire tout ce qui précède, et des autres modules
//             seulement leurs fichiers publics : model.js, les données ; blocks.js, les morceaux d'écran)
//   app       démarrage et navigation             (peut tout lire)
// Et jamais de boucle : si A lit B, B ne lit pas A.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.argv[2] || fileURLToPath(new URL('..', import.meta.url)), bad = [];
const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(f => f.isDirectory() ? walk(join(d, f.name)) : f.name.endsWith('.js') ? [join(d, f.name)] : []);
const files = Object.fromEntries(walk(join(root, 'js')).map(f => [relative(root, f), readFileSync(f, 'utf8')]));
const exported = src => new Set([...src.matchAll(/^export (?:async )?(?:function\*?|class) ([\w$]+)/gm)].map(m => m[1])
  .concat([...src.matchAll(/^export (?:const|let) (.*)/gm)].flatMap(m => [...m[1].matchAll(/(?:^|, )([\w$]+) = /g)].map(x => x[1])), [...src.matchAll(/^export \{([^}]*)\}/gm)].flatMap(m => m[1].split(',').map(x => x.trim().split(' as ').pop()))));
const deps = {}, LAYERS = ['domain', 'data', 'ui', 'features', 'app'];
const layer = f => f === 'js/app.js' ? 'app' : f.split('/')[1], feature = f => f.split('/')[2], PUBLIC = /\/(model|blocks)\.js$/;

for (const [f, src] of Object.entries(files)) {
  if (!LAYERS.includes(layer(f))) bad.push(`${f} : à ranger dans ${LAYERS.join(', ')}`);
  deps[f] = [...src.matchAll(/^(?:import|export)\s[^;]*?['"](\.[^'"]+)['"];/gm)].map(m => join(dirname(f), m[1]));
  for (const d of deps[f]) {
    if (!files[d]) { bad.push(`${f} lit ${d}, qui n'existe pas`); continue; }
    const a = LAYERS.indexOf(layer(f)), b = LAYERS.indexOf(layer(d));
    if (b > a) bad.push(`${f} (${layer(f)}) ne doit pas lire ${d} (${layer(d)})`);
    else if (layer(f) === 'features' && layer(d) === 'features' && feature(f) !== feature(d) && !PUBLIC.test(d)) bad.push(`${f} ne doit lire de « ${feature(d)} » que model.js ou blocks.js, pas ${d}`);
  }
  // Chaque nom importé est bien exporté par le fichier lu
  for (const m of src.matchAll(/^import \{([^}]*)\} from ['"](\.[^'"]+)['"];/gm)) { const d = join(dirname(f), m[2]), ex = files[d] && exported(files[d]); if (ex) for (const n of m[1].split(',').map(x => x.trim().split(' as ')[0]).filter(Boolean)) if (!ex.has(n)) bad.push(`${f} : ${d} n'exporte pas « ${n} »`); }
  for (const m of src.matchAll(/\bimport\(['"](\.[^'"]+)['"]\)/g)) if (!existsSync(join(root, dirname(f), m[1]))) bad.push(`${f} : import('${m[1]}') ne mène à rien`);
  const code = src.replace(/(^|\s)(?:\/\*[\s\S]*?\*\/|\/\/.*$)/gm, '$1');
  if (layer(f) === 'domain') { const x = code.match(/\b(document\.|window\.|localStorage|navigator|location|fetch\()|new Date\(\)|Date\.now\(\)/); if (x) bad.push(`${f} : un calcul pur n'utilise pas « ${x[0]} » (le passer en paramètre)`); }
  if (/\/features\/[^/]+\/model\.js$/.test('/' + f) && /`\s*<[a-z]/.test(code)) bad.push(`${f} : du HTML dans un model.js (le mettre dans blocks.js ou un écran)`);
  // Noms importés jamais utilisés
  for (const m of src.matchAll(/^import \{([^}]*)\} from/gm)) for (const n of m[1].split(',').map(x => x.trim().split(' as ').pop()).filter(Boolean)) if (!new RegExp(`(?<![\\w$]|(?<!\\.\\.)\\.)${n.replaceAll('$', '\\$')}(?![\\w$])`).test(code.replace(/^import [^;]*;/gm, ''))) bad.push(`${f} : import inutile « ${n} »`);
}
const state = {}, path = [];
const visit = f => { if (state[f] === 2) return; if (state[f] === 1) { bad.push('boucle : ' + [...path.slice(path.indexOf(f)), f].join(' → ')); return; } state[f] = 1; path.push(f); (deps[f] || []).forEach(visit); path.pop(); state[f] = 2; };
Object.keys(files).forEach(visit);

if (bad.length) { console.error(bad.join('\n') + `\n\n${bad.length} problème(s) de rangement. Règles : ARCHITECTURE.md`); process.exit(1); }
console.log(`architecture ok : ${Object.keys(files).length} fichiers, aucune boucle`);
