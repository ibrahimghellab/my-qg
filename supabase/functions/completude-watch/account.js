// Ce qu'on retient des réponses de Complétude, sans réseau ni base : testé par scripts/fixes.test.mjs.
// Règle : une réponse en erreur ne remplace jamais ce qu'on savait déjà.

export const okay = r => !!r && r.status < 300 && !!r.body && typeof r.body === 'object';
/** La liste d'une réponse, ou null si la réponse n'en est pas une. */
export const listOf = r => !okay(r) ? null : Array.isArray(r.body) ? r.body : Array.isArray(r.body.Data) ? r.body.Data : null;

export function studentData(a, { det, syn, dec, hist }, prev, now) {
  const p = prev || {}, d = okay(det) ? det.body : null, sy = okay(syn) ? syn.body : null, h = okay(hist) ? hist.body : null;
  const declarations = listOf(dec), history = listOf(hist) ?? (h ? [] : null);
  const fromDetail = (key, value) => d ? value : p[key] ?? null;
  return {
    idAff: a.IdAffectationCm ?? a.IdAffectation,
    eleve: a.Eleve ?? d?.Eleve ?? p.eleve, classe: a.Classe ?? d?.Classe ?? p.classe, matieres: a.Matieres ?? d?.Matieres ?? p.matieres,
    etat: a.Etat ?? d?.Etat ?? p.etat, codeEtat: a.CodeEtatAffectation ?? d?.CodeEtatAffectation ?? p.codeEtat,
    ville: a.Ville ?? d?.Ville ?? p.ville, codePostal: fromDetail('codePostal', d?.CodePostal ?? null), adresse: d?.AdresseFamille ?? a.Adresse ?? p.adresse ?? null,
    telephones: d ? (Array.isArray(d.NumeroTelephone) ? d.NumeroTelephone.map(t => ({ numero: t.Numero, libelle: t.Libelle })) : []) : p.telephones ?? [],
    dureeCours: fromDetail('dureeCours', d?.DureeCours ?? null), frequence: fromDetail('frequence', d?.FrequenceCours ?? null),
    taux: fromDetail('taux', typeof d?.SalaireHoraireNetEuro === 'number' ? d.SalaireHoraireNetEuro : null),
    agence: fromDetail('agence', d?.AgenceLibelle ?? null), annee: fromDetail('annee', d?.AnneeScolaire ?? null),
    premierCours: a.DateDebutPremierCours ?? d?.DateDebutPremierCours ?? p.premierCours ?? null,
    heures: sy ? { valide: +sy.HeureValide || 0, reglees: +sy.HeureReglees || 0, avance: +sy.HeureRegleesAvance || 0, attente: +sy.HeureEnAttenteValidation || 0 }
      : p.heures ?? { valide: 0, reglees: 0, avance: 0, attente: 0 },
    heuresOk: !!sy || (!!p.heures && p.heuresOk !== false),
    nbHeuresReglees: a.NbHeuresReglees ?? d?.NbHeuresReglees ?? p.nbHeuresReglees ?? 0,
    declarations: declarations ? declarations.slice(0, 200) : p.declarations ?? [],
    historique: history ? history.slice(0, 60).map(x => ({ libelle: x.Libelle, date: x.DateSaisie, etat: x.Etat, type: x.Type })) : p.historique ?? [],
    aFaire: h ? [h.CanAddBilanPremierCours && 'Bilan du 1er cours', h.CanAddDate1erCours && 'Date du 1er cours', h.CanAddBilanProgression && 'Bilan de progression', h.CanAddDeclaration && 'Déclarer des heures'].filter(Boolean) : p.aFaire ?? [],
    active: true, firstSeen: p.firstSeen ?? now, lastSeen: now, endedAt: null,
  };
}

/** La notification à envoyer pour un élève, ou null. */
export function studentEvent(id, prev, data) {
  if (!prev) return { title: 'Nouvel élève Complétude', body: `${data.matieres} · ${data.classe} à ${data.ville}`, tag: id };
  if (prev.etat !== data.etat) return { title: `Élève : ${data.etat}`, body: `${data.eleve} · ${data.matieres}`, tag: id + '-etat' };
  const before = prev.heures?.reglees ?? 0;
  if (prev.heuresOk !== false && data.heuresOk && before < data.heures.reglees) return { title: 'Heures réglées', body: `${data.eleve} : ${String(data.heures.reglees - before).replace('.', ',')} h de plus réglées`, tag: id + '-pay' };
  return null;
}
