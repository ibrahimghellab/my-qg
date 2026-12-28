// Serveur pour travailler : `npm run dev`, puis http://localhost:8080. Il sert js/ directement, sans reconstruire dist/.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { root } from './sources.mjs';

const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
const port = +process.env.PORT || 8080;
createServer(async (q, r) => {
  const path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)), f = path === '/' ? '/index.html' : path;
  try {
    let body = await readFile(join(root, f));
    if (f === '/index.html') body = String(body).replace('src="dist/app.js"', 'src="js/app.js"');
    r.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(body);
  } catch { r.writeHead(404); r.end(); }
}).listen(port, 'localhost', () => console.log(`Mon QG : http://localhost:${port}`));
