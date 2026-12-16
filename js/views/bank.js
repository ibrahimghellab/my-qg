// Connexion bancaire (Enable Banking, lecture seule) : comptes, soldes, synchronisation.
import * as S from '../store.js';
import { esc, icon, eur, plural, toast } from '../util.js';
import { openSheet, closeSheet } from '../ui.js';
import { register } from '../actions.js';

/** Total en euros sur les comptes connectés (null si aucun compte). */
export function bankBalance() {
  const accs = S.all('bankconn').flatMap(c => c.accounts || []).filter(a => a.balance && a.balance.currency === 'EUR');
  return accs.length ? accs.reduce((s, a) => s + a.balance.amount, 0) : null;
}
export function bankPanel() {
  const conns = S.all('bankconn'), st = S.get('bank-status');
  const total = conns.flatMap(c => c.accounts || []).filter(a => a.balance && a.balance.currency === 'EUR').reduce((s, a) => s + a.balance.amount, 0);
  const days = c => Math.ceil((new Date(c.validUntil) - Date.now()) / 864e5);
  const ago = iso => { if (!iso) return 'jamais'; const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : `il y a ${Math.round(m / 1440)} j`; };
  return `<section class="panel"><div class="panel-h"><h3>Mes comptes</h3>${conns.length ? `<span class="n">${eur(total)}</span>` : ''}</div>
    ${st && st.error && Date.now() - new Date(st.at) < 864e5 ? `<p class="err">${esc(st.error)}</p>` : ''}
    ${conns.length ? `<ul class="list">${conns.flatMap(c => (c.accounts || []).map(a => `<li class="row"><span class="mi-ic sm">${icon('wallet', 16)}</span><span class="row-main"><span class="row-title">${esc(c.aspsp?.name || 'Banque')} · ${esc(a.label)}</span>
      <span class="row-meta">${a.error ? `<span class="late">${esc(a.error)}</span>` : `<span>mis à jour ${esc(ago(c.lastSync))}</span>`}${days(c) <= 14 ? `<span class="late">accord à renouveler ${days(c) <= 0 ? 'maintenant' : `dans ${days(c)} j`}</span>` : ''}</span></span>
      <b class="mono amount">${a.balance ? eur(a.balance.amount) : '—'}</b></li>`)).join('')}</ul>` : '<p class="empty">Connecte ta Caisse d’Épargne et ton Revolut : tes opérations arrivent ici toutes seules, rangées par catégorie. Lecture seule, aucun virement possible.</p>'}
    <div class="acts"><button class="btn sm" data-action="bank-connect">${icon('plus', 14)}${conns.length ? 'Ajouter / renouveler une banque' : 'Connecter une banque'}</button>${conns.length ? `<button class="btn sm ghost" data-action="bank-sync">Synchroniser</button><button class="btn sm ghost" data-action="bank-manage">Gérer</button>` : ''}</div></section>`;
}
async function bankCall(body) {
  if (!S.supa || !S.session) throw new Error('Connecte-toi (Plus > Réglages) pour utiliser la connexion bancaire.');
  const { data, error } = await S.supa.functions.invoke('bank', { body });
  if (error) { let m = 'La connexion bancaire ne répond pas.'; try { const j = await error.context?.json(); if (j?.error) m = j.error; } catch {} throw new Error(m); }
  return data;
}

register({
  'bank-connect': async el => {
    el.disabled = true; el.textContent = 'Chargement des banques…';
    let list;
    try { list = (await bankCall({ action: 'aspsps' })).aspsps; } catch (e) { toast(e.message); return; }
    const top = list.filter(a => /caisse d.?[ée]pargne|revolut/i.test(a.name));
    const sheet = openSheet(`<h2>Connecter une banque</h2><p class="muted">Tu vas être redirigé vers ta banque pour donner ton accord (lecture seule). Ensuite, reviens dans Mon QG.</p>
      <div class="field"><label for="bankSearch">Rechercher</label><input id="bankSearch" placeholder="Caisse d'Épargne, Revolut…" autocomplete="off"></div>
      <ul class="list bank-list" id="bankList"></ul><div class="sheet-foot"><span class="spacer"></span><button class="btn ghost" data-c="close">Fermer</button></div>`);
    const draw = q => { const f = (q ? list.filter(a => a.name.toLowerCase().includes(q.toLowerCase())) : [...top, ...list.filter(a => !top.includes(a))]).slice(0, 40);
      sheet.querySelector('#bankList').innerHTML = f.map(a => `<li class="row"><button class="row-main bank-pick" data-name="${esc(a.name)}"><span class="row-title">${esc(a.name)}</span><span class="row-meta">accord valable ${Math.min(180, a.days)} jours${a.beta ? ' · bêta' : ''}</span></button></li>`).join('') || '<p class="empty">Aucune banque trouvée.</p>'; };
    draw('');
    sheet.querySelector('#bankSearch').addEventListener('input', e => draw(e.target.value.trim()));
    sheet.addEventListener('click', async e => {
      if (e.target.closest('[data-c]')) return closeSheet();
      const b = e.target.closest('.bank-pick'); if (!b) return;
      b.disabled = true; b.querySelector('.row-meta').textContent = 'Ouverture de ta banque…';
      try { const { url } = await bankCall({ action: 'start', aspsp: b.dataset.name }); location.href = url; }
      catch (err) { toast(err.message); b.disabled = false; }
    });
  },
  'bank-sync': async el => {
    el.disabled = true; el.textContent = 'Synchronisation…';
    try { const r = await bankCall({ action: 'sync' }); toast(r.added ? `${plural(r.added, 'nouvelle opération')}` : 'Tout est à jour'); await S.sync(); }
    catch (e) { toast(e.message); }
  },
  'bank-manage': () => {
    const conns = S.all('bankconn');
    const sheet = openSheet(`<h2>Mes banques connectées</h2><ul class="list">${conns.map(c => `<li class="row"><span class="row-main"><span class="row-title">${esc(c.aspsp?.name || 'Banque')}</span><span class="row-meta">${plural((c.accounts || []).length, 'compte')} · accord jusqu’au ${esc(new Date(c.validUntil).toLocaleDateString('fr-FR'))}</span></span><button class="btn sm danger" data-disc="${esc(c.id)}">Déconnecter</button></li>`).join('')}</ul>
      <div><button class="btn sm ghost" data-hist="1">Récupérer l’historique le plus ancien possible</button></div>
      <p class="hint">Déconnecter révoque l’accès chez Enable Banking. Les opérations déjà importées restent dans ton budget. L’historique disponible dépend de ta banque (souvent plus long juste après avoir donné ton accord).</p><div class="sheet-foot"><span class="spacer"></span><button class="btn ghost" data-c="close">Fermer</button></div>`);
    sheet.addEventListener('click', async e => {
      if (e.target.closest('[data-c]')) return closeSheet();
      const h = e.target.closest('[data-hist]');
      if (h) {
        h.disabled = true; h.textContent = 'Récupération… (jusqu’à une minute)';
        try { const r = await bankCall({ action: 'history' }); const parts = Object.entries(r).map(([n, x]) => `${n} : +${x.added}${x.oldest ? `, depuis le ${new Date(x.oldest + 'T12:00').toLocaleDateString('fr-FR')}` : ''}`); toast(parts.join(' · ') || 'Rien de plus'); await S.sync(); }
        catch (err) { toast(err.message); }
        h.disabled = false; h.textContent = 'Récupérer l’historique le plus ancien possible'; return;
      }
      const b = e.target.closest('[data-disc]'); if (!b) return;
      if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = 'Confirmer'; return; }
      try { await bankCall({ action: 'disconnect', id: b.dataset.disc }); closeSheet(); toast('Banque déconnectée'); await S.sync(); } catch (err) { toast(err.message); }
    });
  },
});
