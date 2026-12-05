// L'ARBITRAGE DU RESPONSABLE SUR UN REFUS DE CONTRE-LECTURE ([[D-501]] §22) —
// pur, sans modèle, sans réseau, sans fichier.
//
// Une fiche refusée par la contre-lecture n'a pas de brouillon (tout ou rien,
// `verdictDEnsemble`). Quand le responsable juge le refus mal fondé sur une
// rubrique, son arbitrage remplace le verdict du contre-lecteur sur CETTE
// rubrique-là, et sur elle seule. Le brouillon reprend alors le texte rédigé
// tel quel, depuis le rapport de revue, sans rien réécrire.
//
// Ce que l'arbitrage NE couvre PAS, et qui refuse le rapport : un échec
// technique de la contre-lecture (ni un accord ni un refus), un DC-03 négatif
// (un identifiant ou un nombre inventé n'est pas une question de jugement), une
// rubrique refusée que l'arbitrage ne nomme pas, une rubrique nommée que la
// contre-lecture n'a pas refusée (son accord n'a pas à être arbitré).
//
// La trace : le champ `modeleContreLecture`, affiché tel quel à l'écran de
// relecture et rangé avec la version, dit le modèle ET la ou les rubriques
// tranchées par le responsable. Un dépôt arbitré ne se lit jamais comme une
// contre-lecture entière.

export class ErreurArbitrage extends Error {
  constructor(message) {
    super(message);
    this.name = 'ErreurArbitrage';
  }
}

const RE_DATE = /^\d{4}-\d{2}-\d{2}$/u;

/** La trace rangée dans `modeleContreLecture` : le modèle, puis les rubriques arbitrées. */
export function traceArbitrage(modeleContreLecture, rubriques, date) {
  // Une date du calendrier, pas seulement sa forme : la trace est affichée à
  // l'écran de relecture (PR-Agent, #2425).
  const jour = RE_DATE.test(date ?? '') ? new Date(`${date}T00:00:00Z`) : null;
  const reelle = jour !== null && !Number.isNaN(jour.getTime()) && jour.toISOString().slice(0, 10) === date;
  if (!reelle) throw new ErreurArbitrage('date de l\'arbitrage : une date AAAA-MM-JJ du calendrier est attendue.');
  return `${modeleContreLecture} ; arbitrage du responsable ${date} : ${[...rubriques].sort().join(', ')}`;
}

/**
 * Le brouillon d'une fiche refusée, rebâti depuis son rapport de revue — ou une
 * `ErreurArbitrage`. Le contrat, la structure et DC-03 restent à rejouer par
 * l'appelant sur ce brouillon.
 *
 * `rapport` : le JSON `<horodatage>-revue.json` écrit par `rediger.mjs` à
 * l'étape « contre-lecture et DC-03 ».
 */
export function brouillonArbitre(rapport, o) {
  const { ficheId, rubriquesAttendues, rubriquesArbitrees, versionConsigne, modeleRedaction, modeleContreLecture, structureSha256, date } = o;
  if (rapport?.etape !== 'contre-lecture et DC-03') {
    throw new ErreurArbitrage(`rapport : étape « ${rapport?.etape ?? '?'} », seule « contre-lecture et DC-03 » s'arbitre.`);
  }
  // La passe du rapport (consigne, modèles) doit être celle du brouillon : un
  // rapport d'une autre consigne ou d'autres modèles ne se dépose pas sous ceux
  // du jour. Un rapport récent la porte ; un rapport antérieur au §22 ne la
  // porte pas, et l'opérateur la DÉCLARE (`passeDeclaree`), champ par champ —
  // jamais déduite de l'environnement.
  for (const [cle, attendu] of [['versionConsigne', versionConsigne], ['modeleRedaction', modeleRedaction], ['modeleContreLecture', modeleContreLecture]]) {
    const vu = rapport[cle] ?? o.passeDeclaree?.[cle];
    if (vu === undefined) throw new ErreurArbitrage(`rapport : ${cle} de la passe absent, à déclarer.`);
    if (vu !== attendu) throw new ErreurArbitrage(`rapport : ${cle} de la passe différent de celui du brouillon.`);
  }
  if (rapport.ficheId !== undefined && rapport.ficheId !== ficheId) {
    throw new ErreurArbitrage('rapport : écrit pour une autre fiche.');
  }
  const exclusions = Array.isArray(rapport.exclusions) ? rapport.exclusions : [];
  if (exclusions.length === 0) throw new ErreurArbitrage('rapport : aucune exclusion, rien à arbitrer.');
  const horsJugement = exclusions.filter(x => x.motif !== 'contre_lecture');
  if (horsJugement.length > 0) {
    const motifs = [...new Set(horsJugement.map(x => `${x.id} (${x.motif})`))].join(', ');
    throw new ErreurArbitrage(`rapport : exclusion hors du jugement du contre-lecteur, non arbitrable : ${motifs}.`);
  }
  const refusees = new Set(exclusions.map(x => x.id));
  const arbitrees = new Set(rubriquesArbitrees);
  if (arbitrees.size === 0) throw new ErreurArbitrage('aucune rubrique arbitrée.');
  const nonArbitrees = [...refusees].filter(r => !arbitrees.has(r));
  if (nonArbitrees.length > 0) throw new ErreurArbitrage(`rubrique refusée que l'arbitrage ne nomme pas : ${nonArbitrees.join(', ')}.`);
  const nonRefusees = [...arbitrees].filter(r => !refusees.has(r));
  if (nonRefusees.length > 0) throw new ErreurArbitrage(`rubrique arbitrée que la contre-lecture n'a pas refusée : ${nonRefusees.join(', ')}.`);

  const redige = rapport.redige;
  if (redige === null || typeof redige !== 'object' || Array.isArray(redige)) throw new ErreurArbitrage('rapport : rubriques rédigées absentes.');
  const presentes = Object.keys(redige).sort();
  const attendues = [...rubriquesAttendues].sort();
  if (presentes.length !== attendues.length || presentes.some((r, i) => r !== attendues[i])) {
    throw new ErreurArbitrage('rapport : les rubriques rédigées ne sont pas celles de la fiche.');
  }
  return {
    ficheId,
    contenu: Object.fromEntries(rubriquesAttendues.map(r => [r, redige[r]])),
    structureSha256,
    modeleRedaction,
    modeleContreLecture: traceArbitrage(modeleContreLecture, arbitrees, date),
    versionConsigne,
  };
}
