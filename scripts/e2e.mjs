// Essai dans un vrai navigateur, sur le site tel qu'il sera mis en ligne (_site/), avec un faux serveur Supabase :
// tous les écrans s'ouvrent, la synchro garde les changements des deux côtés, la déconnexion prévient.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';
import { root } from './sources.mjs';

const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
const server = createServer(async (q, r) => {
  const path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname));
  try { const body = await readFile(join(root, '_site', path === '/' ? 'index.html' : path)); r.writeHead(200, { 'content-type': TYPES[extname(path)] || 'text/html' }); r.end(body); }
  catch { r.writeHead(404); r.end(); }
});
await new Promise(ok => server.listen(0, 'localhost', ok));
const url = `http://localhost:${server.address().port}/`;

/* Faux client Supabase : une table « items » en mémoire, qu'on peut couper (server.down). */
const FAKE = `(() => {
  let clock = 0;
  const db = window.__db = { rows: new Map(), down: false,
    write(r) { const row = { ...JSON.parse(JSON.stringify(r)), updated_at: new Date(Date.UTC(2030, 0, 1) + ++clock * 1000).toISOString() }; db.rows.set(row.id, row); return row; } };
  const session = { user: { id: 'u1', email: 'essai@example.org' } };
  const answer = data => db.down ? { data: null, error: { message: 'serveur coupé' } } : { data: JSON.parse(JSON.stringify(data)), error: null };
  function from() {
    let out = () => [...db.rows.values()];
    const q = {
      select: () => q, order: () => q, limit: () => q, eq: () => q, delete: () => q,
      gte: (_, v) => { const prev = out; out = () => prev().filter(r => r.updated_at >= v).sort((a, b) => a.updated_at.localeCompare(b.updated_at)); return q; },
      in: (_, ids) => { const prev = out; out = () => prev().filter(r => ids.includes(r.id)); return q; },
      upsert: rows => { const list = [].concat(rows); out = () => db.down ? [] : list.map(db.write); return q; },
      then: (ok, ko) => Promise.resolve(answer(out())).then(ok, ko),
    };
    return q;
  }
  db.write({ id: 'l1', kind: 'list', deleted: false, data: { title: 'Courses', entries: [{ t: 'Lait', d: false }] } });
  window.supabase = { createClient: () => ({ from, functions: { invoke: async () => ({ data: null, error: { message: 'absent' } }) },
    auth: { getSession: async () => ({ data: { session } }), onAuthStateChange: () => {}, signOut: async () => ({}) } }) };
})();`;

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(`${page.url()} : ${e.message}`));
  await page.route(u => !u.href.startsWith(url), r => r.abort());
  await page.route('**/vendor/supabase.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE }));
  await page.goto(url);
  const go = async h => { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(250); };
  const sync = () => page.evaluate(() => window.dispatchEvent(new Event('online')));

  for (const h of ['aujourdhui', 'calendrier', 'calendriers', 'taches', 'quotidien', 'plus', 'budget', 'abonnements', 'sante', 'salle', 'etudes', 'wird', 'omra', 'ramadan', 'offres', 'papiers', 'listes', 'reglages', 'demander']) {
    await go(h);
    assert.ok((await page.locator('#view').innerText()).trim().length > 10, `écran vide : ${h}`);
    assert.equal(await page.getByText('un problème d’affichage').count(), 0, `écran en erreur : ${h}`);
  }

  // Le téléphone coche « Lait » hors ligne pendant que Siri ajoute « Siwak » : les deux sont gardés.
  await go('liste/l1');
  await page.getByText('Lait').first().waitFor();
  await page.evaluate(() => { window.__db.down = true; });
  await page.locator('[data-action="list-toggle"]').first().click();
  await page.waitForTimeout(1200);
  await page.evaluate(() => {
    const row = window.__db.rows.get('l1');
    window.__db.write({ ...row, data: { ...row.data, entries: [...row.data.entries, { t: 'Siwak', d: false }] } });
    window.__db.down = false;
  });
  await sync();
  await page.waitForFunction(() => window.__db.rows.get('l1').data.entries.some(e => e.t === 'Lait' && e.d), null, { timeout: 5000 });
  const data = await page.evaluate(() => window.__db.rows.get('l1').data);
  assert.deepEqual(data.entries, [{ t: 'Lait', d: true }, { t: 'Siwak', d: false }]);
  assert.equal(data._s, undefined, 'les repères de synchro ne doivent pas partir sur le serveur');
  assert.equal(data._b, undefined, 'les repères de synchro ne doivent pas partir sur le serveur');
  await page.getByText('Siwak').first().waitFor();

  // Un devoir coché « Rendu » sort de la prochaine échéance et passe dans les rendus.
  await page.evaluate(() => window.__db.write({ id: 'x1', kind: 'exam', deleted: false, data: { title: 'TP essai', type: 'rendu', date: '2099-01-10' } }));
  await sync();
  await page.waitForTimeout(600);
  await go('eval/x1');
  await page.locator('[data-action="hand-in"]').click();
  await page.getByText('Pas encore rendu').waitFor();
  await page.waitForFunction(() => window.__db.rows.get('x1').data.handedIn === true, null, { timeout: 5000 });

  // Les devoirs à rendre sont dans les tâches à faire, et se cochent là.
  await page.evaluate(() => window.__db.write({ id: 'x2', kind: 'exam', deleted: false, data: { title: 'Dossier essai', type: 'rendu', date: '2099-02-10' } }));
  await sync();
  await page.waitForTimeout(600);
  await go('taches');
  await page.getByText('Dossier essai').waitFor();
  await page.locator('[data-action="hand-in"][data-id="x2"]').click();
  await page.getByText('Dossier essai').waitFor({ state: 'detached', timeout: 5000 });

  // Déconnexion avec un changement pas encore envoyé : prévenir.
  await go('liste/l1');
  await page.getByText('Lait').first().waitFor();
  await page.evaluate(() => { window.__db.down = true; });
  await page.locator('[data-action="list-toggle"]').first().click();
  await go('reglages');
  await page.locator('[data-action="auth-out"]').click();
  await page.getByText(/pas encore envoyé/).waitFor({ timeout: 5000 });

  assert.deepEqual(errors, []);
  console.log('navigateur ok : écrans, synchro et déconnexion');
} finally {
  await browser.close();
  server.close();
}
