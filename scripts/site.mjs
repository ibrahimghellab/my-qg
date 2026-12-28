// Rassemble dans _site/ les seuls fichiers que le téléphone télécharge : c'est ce qui est mis en ligne.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { root } from './sources.mjs';

rmSync(root + '_site', { recursive: true, force: true });
mkdirSync(root + '_site');
for (const f of ['index.html', 'sw.js', 'manifest.webmanifest', '.nojekyll', 'css', 'data', 'dist', 'fonts', 'icons', 'vendor']) cpSync(root + f, `${root}_site/${f}`, { recursive: true });
