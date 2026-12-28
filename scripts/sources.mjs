// Empreinte du code de js/ : sert à vérifier que dist/app.js correspond bien au code actuel.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('..', import.meta.url));
export const sources = () => readdirSync(root + 'js', { recursive: true }).filter(f => f.endsWith('.js')).sort();
export const print = () => { const h = createHash('sha1'); sources().forEach(f => h.update(f).update(readFileSync(root + 'js/' + f))); return h.digest('hex').slice(0, 12); };
