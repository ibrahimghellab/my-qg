// Identifiants des opérations bancaires, sans réseau ni base : testé par scripts/fixes.test.mjs.
export function hash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }

/**
 * Donne à chaque opération un identifiant stable et unique dans le lot ; renvoie [{ t, id }].
 * Avec la référence de la banque, une opération reçue deux fois n'est gardée qu'une fois.
 * Sans référence, deux paiements identiques le même jour sont deux opérations : le 2e reçoit « -2 »
 * (le 1er garde l'identifiant d'avant, les opérations déjà importées ne sont pas doublées).
 */
export function withIds(accountHash, txs) {
  const out = new Map(), seen = {};
  // Les opérations définitives d'abord : à identifiant égal, elles l'emportent sur la version « en attente ».
  for (const t of [...txs].sort((a, b) => (a.status === 'PDNG') - (b.status === 'PDNG'))) {
    const date = t.booking_date ?? t.value_date ?? t.transaction_date;
    const base = 'bk-' + hash(`${accountHash}|${t.entry_reference ?? `${date}|${t.transaction_amount?.amount}|${(t.remittance_information ?? []).join(' ')}`}`);
    let id = base;
    if (t.entry_reference == null) {
      const k = `${t.status ?? 'BOOK'}|${base}`, n = seen[k] = (seen[k] || 0) + 1;
      if (n > 1) id = `${base}-${n}`;
    }
    if (!out.has(id)) out.set(id, { t, id });
  }
  return [...out.values()];
}
