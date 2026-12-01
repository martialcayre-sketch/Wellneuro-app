// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { FichePatientPanel } from './FichePatientPanel';
import { compteRenduDemande, estOngletFiche, estPhaseFiche, type PhaseFiche } from '@/lib/praticien/ongletsFiche';
import { C5FeatureProvider } from './patient-cockpit/C5FeatureProvider';
import { CbFeatureProvider } from './patient-cockpit/CbFeatureProvider';
import type { DecisionCard } from '@/lib/clinical-engine/types';
import { MESSAGE_DOSSIER_CLOS } from '@/lib/patient/cycleDeVie';
import { reinitialiserReplisFiche } from './patient-cockpit/replisFiche';
import { TEXTE_ENQUETE_ALIMENTAIRE_INCOMPLETE } from '@/lib/scoring/enqueteAlimentaireIncomplete';
import { dateLimiteAffichee, nouvelleDateLimiteRelance } from '@/lib/praticien/relanceEcheance';

// La fiche MÉMORISE l'onglet et la phase en localStorage (par patient) : sans
// purge entre les cas, un test qui navigue vers « Trajectoire » ferait
// restaurer cet onglet au cas suivant, avec des fixtures qui ne le
// provisionnent pas — fuite d'état inter-tests, pas un comportement produit.
afterEach(() => {
  // Les replis de la fiche vivent pour la session (PRA-3a) : chaque cas
  // repart de l'état de début de session.
  reinitialiserReplisFiche();
  try {
    window.localStorage.clear();
  } catch {
    // jsdom sans stockage : rien à purger.
  }
});

// Patient fictif autorisé (CLAUDE.md) — aucune donnée réelle.
const EQUILIBRE = {
  patient: { idPatient: 'PAT001', prenom: 'Sophie', nom: 'Nicola', email: 'sophie.nicola@example.test' },
  objetsCliniques: {
    indiceGlobal: 62,
    besoinsMesures: 8,
    besoinsTotal: 12,
    stabiliteMetabolique: null,
    stabiliteMetaboliqueSources: [
      { idQuestionnaire: 'Q_INF_01', presente: false },
      { idQuestionnaire: 'Q_INF_02', presente: false },
    ],
    reserveAdaptation: 48,
    clarte: null,
    momentum: null as { delta: number; tendance: string } | null,
    plafondApplique: false,
    versionCalcul: 'v15' as string | undefined,
    // [[D-333]] §2 règle 1 : chaque chiffre affiché porte sa provenance datée.
    // Le panneau ne la lit que si le chiffre existe.
    provenance: {
      indiceGlobal: { sources: [{ idQuestionnaire: 'Q_NEU_11', dateReponse: '2026-10-01T10:00:00.000Z' }], versionCalcul: 'v15' },
      stabiliteMetabolique: { sources: [{ idQuestionnaire: 'Q_INF_01', dateReponse: '2026-10-02T10:00:00.000Z' }], versionCalcul: null },
      reserveAdaptation: { sources: [{ idQuestionnaire: 'Q_STR_02', dateReponse: '2026-09-12T08:00:00.000Z' }], versionCalcul: 'v15' },
      clarte: { sources: [{ idQuestionnaire: 'Q_NEU_11', dateReponse: '2026-10-01T10:00:00.000Z' }], versionCalcul: 'v15' },
      momentum: null as {
        depart: { jalon: string; date: string | null };
        arrivee: { jalon: string; date: string | null };
        versionCalcul: string | null;
      } | null,
    },
  },
  // r3_08 : un besoin mesuré porte sa provenance, un non mesuré son motif.
  priorites: [
    {
      besoin: 1,
      libellePraticien: 'Sommeil réparateur',
      strate: 'CORPS',
      couverture: 40,
      niveauPreuve: 'A',
      motifNonMesure: null,
      provenance: { sources: [{ idQuestionnaire: 'Q_ALI_01', dateReponse: '2026-10-01T10:00:00.000Z' }], versionCalcul: 'v15' },
      carteLiee: null,
    },
    {
      besoin: 2,
      libellePraticien: 'Ancrage du matin',
      strate: 'ANCRAGE',
      couverture: null,
      niveauPreuve: 'D',
      motifNonMesure: [{ motif: 'hors_score', idsQuestionnaire: [], dateDernierePassation: null }],
      provenance: null,
      carteLiee: null,
    },
  ] as Array<Record<string, unknown>>,
};

const REPONSES = {
  reponses: [
    {
      idReponse: 'REP001',
      idAssignation: 'ASG001',
      idQuestionnaire: 'NEU_03',
      titre: 'Questionnaire sommeil',
      dateSoumission: '2026-07-01T10:00:00.000Z',
      scorePrincipal: 18,
      interpretation: 'Vigilance modérée',
      scoresParsed: null,
      subScoreRanges: null,
    },
  ],
};

// DecisionCard complète et actionnable (mêmes conventions que ProtocolMiniBuilder.test).
function decisionCard(surcharges: Partial<DecisionCard> = {}): DecisionCard {
  return {
    decisionCardId: 'card-1', snapshotId: 'snapshot-1', snapshotInputHash: 'snapshot-hash',
    reviewId: 'review-1', reviewInputHash: 'review-hash', createdAt: '2026-01-01T00:00:00.000Z',
    version: 'c1-decision-card-v1', status: 'draft',
    priorityCandidates: [{ candidateId: 'p1', origin: 'engine', label: 'Priorité', rank: 1, confidence: 'à_documenter', ruleId: 'R', rationale: 'Fixture.', provenance: { responseIds: [], needIds: [], clinicalObjectCodes: [] }, limitationsRegleSignee: [], limitationsPerimetreClassement: [], limitations: [] }],
    proposedMainPriorityId: 'p1', selectedMainPriority: { candidateId: 'p1', selectedAt: '2026-01-01T00:00:00.000Z', selectedBy: 'practitioner', rationale: 'Fixture.' },
    counterfactuals: [], missingDataFindingIds: [], discordanceFindingIds: [], safetyFindingIds: [],
    abstention: { status: 'not_required', ruleIds: ['R'], limitations: [] }, limitations: [], inputHash: 'hash',
    ...surcharges,
  };
}

type Options = {
  runtime?: 'ready' | 'proposal' | 'unauthenticated' | 'unavailable';
  // Nombre de lectures `equilibre` qui échouent (`exception`) avant la
  // première réussie — de quoi éprouver le bouton « Réessayer ».
  equilibreEchecs?: number;
  // Nombre de lectures `reponses` qui échouent (500, `reponses: []`) avant la
  // première réussie — T-60 et « Réessayer » (PRA-3b).
  reponsesEchecs?: number;
  assignationsModif?: boolean;
  // Comportement de `GET /api/praticien/patients` :
  // - `erreur` : charge d'indisponibilité (session expirée) ;
  // - `tronque` : le serveur a honoré les filtres mais compte plus de lignes
  //   en base qu'il n'en rend ;
  // - `filtresIgnores` : serveur antérieur aux paramètres — il rend la ligne
  //   d'un AUTRE dossier et n'écho aucun filtre.
  patients?: 'defaut' | 'erreur' | 'tronque' | 'filtresIgnores';
  /** Le dossier administratif servi : surcharges, ou `'absent'` pour aucun. */
  dossier?: 'absent' | Partial<typeof DOSSIER_ADMINISTRATIF>;
  /** Le dossier porte un questionnaire JAMAIS REMPLI dont l'échéance est passée. */
  assignationEchue?: boolean | 'annulee';
  /** Le déblocage (`PATCH`) est refusé : 409, avec ce motif ([[D-422]] §2). */
  deblocageRefuse?: { reason: string; error: string } | 'reseau';
  /** L'indice global n'est pas calculable (aucun besoin mesuré, [[D-329]] §3). */
  indiceGlobalNul?: boolean;
  /** Sources présentes de la stabilité métabolique ([[D-333]] §3) ; absente =
   *  aucune, la tuile dit « Non mesuré ». */
  stabilite?: 'q1' | 'deux' | 'sansChamp';
  /** La clarté est mesurée (sinon nulle dans la fixture). */
  clarteMesuree?: boolean;
  /** J1-cockpit-b : réponse d'un conteneur antérieur au lot, sans provenance. */
  provenanceAbsente?: boolean;
  /** Le total a été plafonné par une fondation critique ([[D-106]], Q9). */
  plafondApplique?: boolean;
  /** Momentum mesuré, avec ou sans provenance de ses deux jalons. */
  momentum?: 'avecProvenance' | 'sansProvenance';
  // Les ENVOIS du dossier, pour le compte « rendus sur assignés » de la phase 2.
  // - `defaut` : rideau T0 complet, un envoi hors rideau en attente ;
  // - `rideauIncomplet` : `Q_ALI_01` du rideau jamais rendu — le seul cas qui
  //   empêche de confirmer l'ancre, et celui qui a motivé ce compte ;
  // - `tronque` : la route plafonne, le dossier porte plus de lignes ;
  // - `filtreIgnore` : serveur qui n'écho pas l'absence de filtre.
  envois?: 'defaut' | 'rideauIncomplet' | 'tronque' | 'filtreIgnore' | 'peremption' | 'relance' | 'relanceCadence' | 'aucun';
  // Verdict du rideau T0 servi par la checklist du cockpit, branche
  // `proposal_required` seulement. ABSENT par défaut : la route ne le
  // calcule qu'en visant une ancre, et son absence doit rester testable.
  rideau?: 'satisfait' | 'incomplet';
  // `cycleSansDiffusion` : T0 confirmé, aucun protocole diffusé ([[D-255]]).
  trajectoire?:
    | 'ok'
    | '401'
    | 'cycleT0Seul'
    | 'cycleJ21Mesure'
    | 'discordant'
    | 'enVol'
    | 'cycleSansDiffusion'
    | 'deuxCycles'
    | 'deuxCyclesSansJalons';
  /** r3_08 : les lignes du tableau des 12 besoins, telles qu'un ancien
   *  conteneur les sert — ni provenance ni motif. */
  prioritesAnciennes?: boolean;
  /** r3_08 : un ancien conteneur, sans la version du moteur courant. */
  versionCalculAbsente?: boolean;
  /** r3_08 : les besoins 9 et 10, servis aussi par deux cartes. */
  prioritesCartesLiees?: boolean;
  /** r3_11 : un besoin dont la source n'a aucune passation exploitable. */
  prioritesAucunePassation?: boolean;
  /** r3_09 : trois strates servies hors de l'ordre fixe, comme le tri
   *  « creux d'abord » d'un ancien conteneur. */
  prioritesDesordre?: boolean;
  /** r3_10 : un besoin mesuré dont la passation n'entre pas dans la décision. */
  prioritesEcartDecision?: boolean;
  /** r3_10 : le même, servi sans provenance (« Source non enregistrée »). */
  prioritesEcartSansProvenance?: boolean;
  /** r3_11 : une réponse sans le compte des besoins mesurés. */
  compteAbsent?: boolean;
  /** D-516 §5.2 : le besoin 1 porte un constat biologique (HbA1c). */
  prioritesConstatsBiologiques?: boolean;
  // Résumé des points d'étape. ABSENT par défaut : la route rend `resume: null`.
  checkins?: 'aucunPoint' | 'unPoint' | 'erreur';
  // `GET /api/praticien/orientation` (LOT-06). `actif` sert la seule branche
  // où un bouton d'assignation peut exister — donc la seule où le garde
  // d'identité du destinataire est observable.
  orientation?: 'inactif' | 'actif';
  // « bloquee » = constat de sécurité ouvert : aucun protocole proposable —
  // depuis [[D-279]], le seul cas qui ferme tout geste.
  // `recueil_incomplet` : abstention sans constat de sécurité, aucun candidat —
  // la priorité posée par le praticien reste offerte.
  // `sans_priorite` : épisode confirmé, aucune priorité retenue par le
  // praticien — l'état de six dossiers réels sur sept au 2026-09-13.
  // `sans_candidat` : la table des priorités n'est pas signée, aucun candidat —
  // depuis [[D-279]], la priorité posée reste due.
  decision?: 'actionnable' | 'bloquee' | 'recueil_incomplet' | 'sans_priorite' | 'sans_candidat';
  /** L'état de la phase 3 servi par `objectifs/etat-phase` (`D-161` §10). */
  phase3?: 'complete' | 'vide' | 'sans-synthese' | 'erreur' | 'demande-en-attente';
  reponses?:
    | 'defaut'
    /** Aucune passation rendue : la seule branche où « Données fiables » est en attente. */
    | 'aucune'
    | 'dimensions'
    | 'dimensions-degradees'
    | 'non-interpretable'
    | 'siin-incomplete'
    | 'subscores-detail'
    | 'certification';
};

// Enquête SIIN incomplète ([[D-517]]) : forme exacte que le moteur
// `seuils_points` enregistre — ni total, ni bande, ses manquants et une
// catégorie descriptive.
const REPONSES_SIIN_INCOMPLETE = {
  reponses: [
    {
      idReponse: 'REP_SIIN',
      idAssignation: 'ASG001',
      idQuestionnaire: 'Q_ALI_01',
      titre: 'Enquête alimentaire SIIN',
      dateSoumission: '2026-07-22T10:00:00.000Z',
      scorePrincipal: null,
      interpretation: null,
      scoresParsed: {
        type: 'seuils_points', scored: false, total: null, maxTotal: 90, interpretation: null,
        raisonNonScore: TEXTE_ENQUETE_ALIMENTAIRE_INCOMPLETE,
        dimensions: [{ id: 'PETIT_DEJ', label: 'Petit-déjeuner', total: 2, max: 4, repondus: 2, items: 3, interpretation: null }],
        missing: 1, missingIds: ['SIIN01'],
      },
      subScoreRanges: null,
    },
  ],
};

// Passation dont le résultat enregistré n'est pas une mesure (réservoir
// `Q_SOM_07`). Telle que la route la sert DÉSORMAIS : score, interprétation et
// bornes déjà retirés côté serveur, motif joint. Sans les deux tests plus bas,
// supprimer l'explication et le badge laissait la suite entièrement verte —
// mesuré en revue le 2026-07-27 — et la ligne redevenait « — / — /
// Historique », indiscernable d'un vieux questionnaire sans score.
const MOTIF_TEST = 'Motif de test : l’instrument servi ne correspond pas à sa source publiée.';
const REPONSES_NON_INTERPRETABLE = {
  reponses: [
    {
      idReponse: 'REP_SOM07',
      idAssignation: 'ASG001',
      idQuestionnaire: 'Q_SOM_07',
      titre: 'MFI-20 — Échelle multidimensionnelle de fatigue',
      dateSoumission: '2026-07-21T10:00:00.000Z',
      scorePrincipal: null,
      interpretation: '',
      scoresParsed: { rawAnswers: { M1: 2 } },
      subScoreRanges: null,
      nonInterpretable: MOTIF_TEST,
    },
  ],
};

// Colonne « Qualité » — les trois libellés de vérification de scoring que la
// fiche peut rendre (D-036, LOT-02). La fixture par défaut porte
// `scoresParsed: null`, donc « Historique » : sans ces trois lignes, le
// renommage de « Certifié Drive » en « Scoring vérifié (Drive) » n'était asséré
// par AUCUN rendu — seulement par le mapper, qui ne prouve pas que l'écran
// l'emploie.
const REPONSES_CERTIFICATION = {
  reponses: [
    {
      idReponse: 'REP_CERT_DRIVE',
      idAssignation: 'ASG001',
      idQuestionnaire: 'Q_SOM_01',
      titre: 'Instrument scoré sur grille Drive',
      dateSoumission: '2026-07-03T10:00:00.000Z',
      scorePrincipal: 9,
      interpretation: 'Vigilance modérée',
      scoresParsed: { type: 'sum', total: 9, certification: { source: 'drive', status: 'certifie' } },
      subScoreRanges: null,
    },
    {
      idReponse: 'REP_CERT_EORTC',
      idAssignation: 'ASG001',
      idQuestionnaire: 'Q_ONC_01',
      titre: 'Instrument scoré sur le manuel officiel',
      dateSoumission: '2026-07-04T10:00:00.000Z',
      scorePrincipal: 70,
      interpretation: 'Fonctionnement conservé',
      scoresParsed: {
        type: 'subscore',
        total: 70,
        certification: { source: 'manuel_eortc', status: 'certifie' },
      },
      subScoreRanges: null,
    },
    {
      idReponse: 'REP_CERT_INCONNU',
      idAssignation: 'ASG001',
      idQuestionnaire: 'Q_TEST_C',
      titre: 'Instrument dont la règle scorée n’est pas vérifiée',
      dateSoumission: '2026-07-05T10:00:00.000Z',
      scorePrincipal: 4,
      interpretation: 'Sans particularité',
      // `historique` est un membre DÉCLARÉ de `CertificationSource`
      // (`lib/scoring/types.ts:5`) qu'aucun moteur n'écrit — la vraie forme
      // d'une passation ancienne est l'absence de clé `certification`, qui rend
      // « Historique » et non ce badge. Une première rédaction employait
      // `source: 'cabinet'`, qui n'appartient même pas à l'union : le contrôle
      // négatif prouvait alors le défaut sur une entrée impossible.
      scoresParsed: { type: 'sum', total: 4, certification: { source: 'historique' } },
      subScoreRanges: null,
    },
  ],
};

// Réponse portant un découpage DESCRIPTIF (scoring `sum` + `dimensions`) : le
// total et son interprétation restent la mesure, les dimensions la détaillent.
// Calquée sur le MMSE (Q_GEO_04), premier instrument à en déclarer.
const REPONSES_A_DIMENSIONS = {
  reponses: [
    {
      idReponse: 'REP002',
      idAssignation: 'ASG001',
      idQuestionnaire: 'Q_GEO_04',
      titre: 'MMSE GRECO',
      dateSoumission: '2026-07-02T10:00:00.000Z',
      scorePrincipal: 18,
      interpretation: 'Démence modérée',
      scoresParsed: {
        type: 'sum',
        total: 18,
        maxTotal: 30,
        interpretation: { label: 'Démence modérée', color: 'warning' },
        dimensions: [
          { id: 'ORI', label: 'Orientation', total: 6, max: 10, interpretation: null },
          { id: 'RAP', label: 'Rappel', total: 0, max: 3, interpretation: null },
        ],
      },
      subScoreRanges: null,
    },
  ],
};

// Deux formes qu'AUCUN instrument n'émet aujourd'hui — vérifié sur les 64 —
// mais que rien n'interdit à un futur moteur : des dimensions accompagnées de
// sous-scores, et des dimensions sans score principal. Avant correction, la
// cellule perdait le profil dans les deux cas, silencieusement. C'est la même
// classe de défaut que celle qui a effacé le total du MMSE, déplacée d'un cran.
const REPONSES_A_DIMENSIONS_DEGRADEES = {
  reponses: [
    {
      idReponse: 'REP003',
      idAssignation: 'ASG001',
      idQuestionnaire: 'Q_TEST_A',
      titre: 'Instrument à sous-scores ET dimensions',
      dateSoumission: '2026-07-03T10:00:00.000Z',
      scorePrincipal: 12,
      interpretation: 'Modéré',
      scoresParsed: {
        type: 'subscore',
        total: 12,
        subScores: [{ id: 'S1', label: 'Sous-échelle', total: 12, max: 20, interpretation: { label: 'Modéré', color: 'warning' } }],
        dimensions: [{ id: 'DIM_A', label: 'Dimension A', total: 5, max: 8, interpretation: null }],
      },
      subScoreRanges: null,
    },
    {
      idReponse: 'REP004',
      idAssignation: 'ASG001',
      idQuestionnaire: 'Q_TEST_B',
      titre: 'Instrument à dimensions sans total',
      dateSoumission: '2026-07-04T10:00:00.000Z',
      scorePrincipal: null,
      interpretation: null,
      scoresParsed: {
        type: 'sum',
        total: null,
        dimensions: [{ id: 'DIM_B', label: 'Dimension B', total: 3, max: 4, interpretation: null }],
      },
      subScoreRanges: null,
    },
  ],
};

const REPONSES_A_SUBSCORES_AVEC_DETAIL = {
  reponses: [
    {
      idReponse: 'REP005',
      idAssignation: 'ASG001',
      idQuestionnaire: 'Q_TEST_C',
      titre: 'Instrument à sous-scores avec détail global',
      dateSoumission: '2026-07-05T10:00:00.000Z',
      scorePrincipal: 14,
      interpretation: 'Perturbation modérée',
      scoresParsed: {
        type: 'subscore',
        interpretation: { label: 'Perturbation modérée', color: 'warning' },
        subScores: [
          { id: 'S1', label: 'Axe 1', total: 8, max: 10, interpretation: { label: 'Perturbation modérée', color: 'warning' } },
          { id: 'S2', label: 'Axe 2', total: 6, max: 10, interpretation: { label: 'Perturbation légère', color: 'warning' } },
        ],
      },
      subScoreRanges: null,
    },
    {
      idReponse: 'REP006',
      idAssignation: 'ASG001',
      idQuestionnaire: 'Q_TEST_D',
      titre: 'Instrument à sous-scores avec rubriques à noter',
      dateSoumission: '2026-07-06T10:00:00.000Z',
      scorePrincipal: 16,
      interpretation: 'Perturbation modérée',
      scoresParsed: {
        type: 'subscore',
        interpretation: { label: 'Perturbation modérée', color: 'warning' },
        subScores: [
          { id: 'S1', label: 'Axe alpha', total: 9, max: 10, interpretation: { label: 'Perturbation majeure', color: 'danger' } },
          { id: 'S2', label: 'Axe beta', total: 7, max: 10, interpretation: { label: 'Perturbation légère', color: 'warning' } },
        ],
      },
      subScoreRanges: null,
    },
  ],
};

// Cycle de trajectoire : T0 toujours mesuré (l'ancre), J21 selon le scénario.
// Un T0 confirmé seul ne constitue PAS une réévaluation (A8-2).
function cycleTrajectoire(j21Mesure: boolean, jourZero: string | null = '2026-06-01T00:00:00.000Z') {
  return {
    cycleId: 'ep_T0',
    ancre: 'T0',
    dateAncre: '2026-06-01T00:00:00.000Z', jourZero,
    versionScore: 'v1',
    jalons: [
      { jalon: 'T0', mesure: true, valeur: 40, date: '2026-06-01T00:00:00.000Z' },
      { jalon: 'J21', mesure: j21Mesure, valeur: j21Mesure ? 55 : null, date: j21Mesure ? '2026-06-22T00:00:00.000Z' : null },
      { jalon: 'J42', mesure: false, valeur: null, date: null },
      { jalon: 'J90', mesure: false, valeur: null, date: null },
    ],
    momentum: null,
    momentumParBesoin: [],
  };
}

// Demande de correction du patient fictif Sophie Nicola. `idPatient` est la clé
// sur laquelle la fiche restreint désormais — côté serveur, et en défense côté
// client : sans lui, la ligne d'un autre dossier passerait.
// Jamais remplie, échéance passée : le portail refuse la saisie, et aucune
// demande de correction n'existe — le patient n'a rien demandé, il a trouvé
// porte close. C'est le cas que l'écran ne voyait pas.
const ASSIGNATION_ECHUE = {
  idAssignation: 'ASG_ECHUE',
  idPatient: 'PAT001',
  emailPatient: 'sophie.nicola@example.test',
  statutReponses: 'non_rempli',
  titre: 'Échelle de Bristol — Type de selles',
  idQuestionnaire: 'Q_GAS_03',
  dateLimite: '2026-08-01',
  correctionCommentaire: null,
};

const ASSIGNATION_MODIF = {
  idAssignation: 'ASG001',
  idPatient: 'PAT001',
  emailPatient: 'sophie.nicola@example.test',
  statutReponses: 'modification_demandee',
  titre: 'Questionnaire sommeil',
  idQuestionnaire: 'NEU_03',
  correctionCommentaire: 'Je me suis trompée sur une question.',
};

/**
 * Un envoi du dossier, tel que `GET /api/praticien/patients` le sert.
 *
 * La DATE est calculée depuis maintenant, et non écrite en dur : le compte de
 * jours affiché par l'écran est relatif, et une date fixe rendrait l'assertion
 * fausse dès le lendemain de l'écriture du banc.
 */
function envoi(
  idQuestionnaire: string,
  statut: 'Complété' | 'En attente' | 'Annulée',
  joursDepuisPose: number,
  titre: string,
  // `aPassation` et `dateLimite` décident du bouton d'annulation et de la
  // péremption : ils sont surchargeables cas par cas, jamais devinés.
  surcharges: { aPassation?: boolean; dateLimite?: string | null } = {},
) {
  return {
    idAssignation: `ASG_${idQuestionnaire}_${statut}`,
    idPatient: 'PAT001',
    emailPatient: 'sophie.nicola@example.test',
    statut,
    statutReponses: statut === 'Complété' ? 'verrouille' : 'non_rempli',
    titre,
    idQuestionnaire,
    dateAssignation: new Date(Date.now() - joursDepuisPose * 86_400_000).toISOString(),
    correctionCommentaire: null,
    // Défauts de l'envoi ORDINAIRE en attente : aucune passation, aucune
    // échéance — c'est ce que porte le second rideau en production, drapeau
    // `WN_ECHEANCE_OBLIGATOIRE` éteint.
    aPassation: false,
    dateLimite: null as string | null,
    nbJourneesAgenda: null as number | null,
    ...surcharges,
  };
}

/** Rideau T0 complet, et un envoi hors rideau qui attend : rien ne bloque l'ancre. */
const ENVOIS_RIDEAU_COMPLET = [
  envoi('Q_MOD_03', 'Complété', 4, 'Mes plaintes actuelles'),
  envoi('Q_MOD_01', 'Complété', 4, 'Questionnaire contextuel de mode de vie SIIN'),
  envoi('Q_INF_03', 'Complété', 4, 'DNST SIIN'),
  envoi('Q_ALI_01', 'Complété', 4, 'Enquête alimentaire SIIN'),
  envoi('Q_SOM_09', 'En attente', 4, 'Agenda du sommeil — 21 nuits'),
];

/** `Q_ALI_01` du rideau jamais rendu : l'ancre T0 est inconfirmable. */
const ENVOIS_RIDEAU_INCOMPLET = [
  envoi('Q_MOD_03', 'Complété', 4, 'Mes plaintes actuelles'),
  envoi('Q_MOD_01', 'Complété', 4, 'Questionnaire contextuel de mode de vie SIIN'),
  envoi('Q_INF_03', 'Complété', 4, 'DNST SIIN'),
  envoi('Q_ALI_01', 'En attente', 4, 'Enquête alimentaire SIIN'),
  envoi('Q_STR_05', 'Annulée', 2, 'BMS-10'),
];

/**
 * Les quatre cas de la péremption, dans un seul dossier.
 *
 * Chaque ligne existe pour prouver un terme du prédicat, et l'écart de jours
 * est choisi de part et d'autre du seuil — 24 et 30 contre 21 : un banc qui
 * n'éprouverait que le franchissement laisserait passer une règle qui signale
 * tout.
 */
const ENVOIS_PEREMPTION = [
  // Sans échéance, 24 jours : périmé. Le cas que la règle existe pour voir.
  envoi('Q_NEU_11', 'En attente', 24, 'HAD — Anxiété et dépression'),
  // Sans échéance, 5 jours : trop tôt.
  envoi('Q_STR_03', 'En attente', 5, 'Questionnaire de stress de Cungi'),
  // AVEC échéance, 30 jours : le Fil du jour en fait déjà une carte de retard
  // et le portail a fermé la saisie. Deux horloges diraient deux nombres.
  envoi('Q_GAS_03', 'En attente', 30, 'Échelle de Bristol', { dateLimite: '2026-08-01' }),
  // Agenda, 30 jours : sa fenêtre EST de 21 jours. Le signaler périmé le
  // marquerait pile à sa clôture normale.
  envoi('Q_SOM_09', 'En attente', 30, 'Agenda du sommeil — 21 nuits'),
  // Une passation existe déjà : l'envoi ne s'annule plus (`estAnnulable`).
  envoi('Q_SOM_02', 'En attente', 24, 'Échelle de somnolence d’Epworth', { aPassation: true }),
];

/**
 * RELANCER ([[D-562]]) : deux envois échus du rideau, un agenda du sommeil
 * échu (pas de bouton, §5), un envoi dont l'échéance est à venir (pas de
 * bouton, §2) et un envoi sans échéance (jamais en souffrance).
 */
const ENVOIS_RELANCE = [
  envoi('Q_INF_03', 'En attente', 30, 'DNST SIIN', { dateLimite: '2026-01-01' }),
  envoi('Q_ALI_01', 'En attente', 30, 'Enquête alimentaire SIIN', { dateLimite: '2026-01-01' }),
  envoi('Q_SOM_09', 'En attente', 30, 'Agenda du sommeil — 21 nuits', { dateLimite: '2026-01-01' }),
  envoi('Q_STR_03', 'En attente', 5, 'Questionnaire de stress de Cungi', { dateLimite: '2099-01-01' }),
  envoi('Q_NEU_11', 'En attente', 5, 'HAD — Anxiété et dépression'),
];

/**
 * SOUS CADENCE ([[D-562]] §2, amendement du 2026-11-25) : les mêmes envois,
 * mais un rappel parti il y a moins de 3 jours couvre le DNST — la route ne
 * le relancerait pas. L'enquête porte une cadence échue, qui ne masque rien.
 */
const ENVOIS_RELANCE_CADENCE = ENVOIS_RELANCE.map(e =>
  e.idQuestionnaire === 'Q_INF_03'
    ? { ...e, rappelPossibleLe: '2099-01-01T00:00:00.000Z' }
    : e.idQuestionnaire === 'Q_ALI_01'
      ? { ...e, rappelPossibleLe: '2026-01-04T00:00:00.000Z' }
      : e,
);

/**
 * LE DOSSIER ADMINISTRATIF servi par `GET /api/praticien/patients?idPatient=`.
 *
 * SANS LUI, LES BANCS VALIDAIENT UN ÉCRAN D'ERREUR (constat du 2026-09-17). La
 * phase « Patient » du cockpit lit ce dossier depuis ce lot ; le stub ne posait
 * pas `patients`, donc l'écran rendait « la fiche administrative n'a pas pu être
 * lue » — et les 97 bancs passaient quand même, parce qu'ils n'assertent que le
 * nom et l'e-mail, présents dans les trois états.
 */
const DOSSIER_ADMINISTRATIF = {
  idPatient: 'PAT001',
  prenom: 'Sophie',
  nom: 'Nicola',
  email: 'sophie.nicola@example.test',
  telephone: '0600000000',
  actif: 'OUI',
  suiviClotureLe: null as string | null,
  accesRevoque: false,
  dateNaissance: '1984-01-17',
  adresse: '12 rue des Fictifs, 75000 Paris',
  medecinTraitantNom: 'Dr Martin',
  medecinTraitantCoordonnees: '01 02 03 04 05',
};

function stubFetch(options: Options = {}) {
  const runtime = options.runtime ?? 'unavailable';
  const assignationsModif = options.assignationsModif ?? false;
  const assignationEchue = options.assignationEchue ?? false;
  const trajectoire = options.trajectoire ?? 'ok';
  const carte =
    options.decision === 'bloquee'
      ? decisionCard({
        abstention: { status: 'required', ruleIds: ['R'], limitations: [] },
        selectedMainPriority: null, priorityCandidates: [], proposedMainPriorityId: null,
        safetyFindingIds: ['SAFETY_1'],
      })
      : options.decision === 'recueil_incomplet'
        ? decisionCard({
          abstention: { status: 'required', ruleIds: ['R'], limitations: [] },
          selectedMainPriority: null, priorityCandidates: [], proposedMainPriorityId: null,
        })
      : options.decision === 'sans_priorite'
        ? decisionCard({ selectedMainPriority: null })
        : options.decision === 'sans_candidat'
          ? decisionCard({ selectedMainPriority: null, priorityCandidates: [], proposedMainPriorityId: null })
          : decisionCard();

  let equilibreEchecs = options.equilibreEchecs ?? 0;
  let reponsesEchecs = options.reponsesEchecs ?? 0;
  const fetchMock = vi.fn((input: unknown) => {
    const url = String(input);
    const ok = (payload: unknown, status = 200) =>
      Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(payload) });

    if (url.includes('/api/praticien/equilibre')) {
      if (equilibreEchecs > 0) {
        equilibreEchecs -= 1;
        return ok({ unavailable: true, reason: 'exception' }, 500);
      }
      if (options.clarteMesuree) {
        return ok({ ...EQUILIBRE, objetsCliniques: { ...EQUILIBRE.objetsCliniques, clarte: 57 } });
      }
      if (options.versionCalculAbsente) {
        return ok({ ...EQUILIBRE, objetsCliniques: { ...EQUILIBRE.objetsCliniques, versionCalcul: undefined } });
      }
      if (options.prioritesAnciennes) {
        return ok({
          ...EQUILIBRE,
          priorites: EQUILIBRE.priorites.map(({ motifNonMesure: _m, provenance: _p, carteLiee: _c, ...p }) => p),
        });
      }
      if (options.compteAbsent) {
        const { besoinsMesures: _m, besoinsTotal: _t, ...objets } = EQUILIBRE.objetsCliniques;
        return ok({ ...EQUILIBRE, objetsCliniques: objets });
      }
      if (options.prioritesDesordre) {
        return ok({
          ...EQUILIBRE,
          priorites: [
            { ...EQUILIBRE.priorites[0], besoin: 10, libellePraticien: 'Pensées stables', strate: 'ESPRIT', couverture: 20 },
            EQUILIBRE.priorites[0],
            EQUILIBRE.priorites[1],
          ],
        });
      }
      if (options.prioritesAucunePassation) {
        return ok({
          ...EQUILIBRE,
          priorites: [
            ...EQUILIBRE.priorites,
            {
              ...EQUILIBRE.priorites[1],
              besoin: 9,
              libellePraticien: 'Stress',
              motifNonMesure: [{ motif: 'aucune_passation', idsQuestionnaire: ['Q_STR_01'], dateDernierePassation: null }],
            },
          ],
        });
      }
      if (options.prioritesEcartDecision || options.prioritesEcartSansProvenance) {
        return ok({
          ...EQUILIBRE,
          priorites: [
            {
              ...EQUILIBRE.priorites[0],
              ...(options.prioritesEcartSansProvenance ? { provenance: null } : {}),
              ecartDecision: [{ idQuestionnaire: 'Q_NEU_11', dateDernierePassation: '2026-10-12T08:00:00.000Z' }],
            },
            EQUILIBRE.priorites[1],
          ],
        });
      }
      if (options.prioritesConstatsBiologiques) {
        return ok({
          ...EQUILIBRE,
          priorites: [
            {
              ...EQUILIBRE.priorites[0],
              constatsBiologiques: [
                {
                  analyteCode: 'BIO_HBA1C',
                  libelle: 'HbA1c',
                  valeur: '5.4',
                  unite: '%',
                  preleveLe: '2026-11-10T08:00:00.000Z',
                  reference: 6.5,
                  lecture: 'sous_reference',
                  lignes: ['ligne de lecture fictive'],
                  claims: ['WN-CL-0654-001'],
                },
              ],
            },
            EQUILIBRE.priorites[1],
          ],
        });
      }
      if (options.prioritesCartesLiees) {
        const ligne = (besoin: number, libellePraticien: string, carteLiee: string) => ({
          ...EQUILIBRE.priorites[0],
          besoin,
          libellePraticien,
          strate: besoin === 9 ? 'ANCRAGE' : 'ESPRIT',
          couverture: 48,
          carteLiee,
        });
        return ok({
          ...EQUILIBRE,
          priorites: [ligne(9, 'Stress', 'reserveAdaptation'), ligne(10, 'Pensées', 'clarte')],
        });
      }
      if (options.provenanceAbsente) {
        const { provenance: _absente, ...objets } = EQUILIBRE.objetsCliniques;
        return ok({ ...EQUILIBRE, objetsCliniques: objets });
      }
      if (options.plafondApplique) {
        return ok({ ...EQUILIBRE, objetsCliniques: { ...EQUILIBRE.objetsCliniques, plafondApplique: true } });
      }
      if (options.momentum) {
        return ok({
          ...EQUILIBRE,
          objetsCliniques: {
            ...EQUILIBRE.objetsCliniques,
            momentum: { delta: 4, tendance: 'hausse' },
            provenance: {
              ...EQUILIBRE.objetsCliniques.provenance,
              momentum:
                options.momentum === 'avecProvenance'
                  ? {
                      depart: { jalon: 'T0', date: '2026-08-01T10:00:00.000Z' },
                      arrivee: { jalon: 'J21', date: '2026-08-22T10:00:00.000Z' },
                      versionCalcul: 'v15',
                    }
                  : null,
            },
          },
        });
      }
      if (options.stabilite === 'sansChamp') {
        // Réponse d'un conteneur antérieur au lot : la valeur, sans le champ.
        const { stabiliteMetaboliqueSources: _absent, ...objets } = EQUILIBRE.objetsCliniques;
        return ok({ ...EQUILIBRE, objetsCliniques: { ...objets, stabiliteMetabolique: 75 } });
      }
      if (options.stabilite) {
        return ok({
          ...EQUILIBRE,
          objetsCliniques: {
            ...EQUILIBRE.objetsCliniques,
            stabiliteMetabolique: options.stabilite === 'deux' ? 63 : 75,
            stabiliteMetaboliqueSources: [
              { idQuestionnaire: 'Q_INF_01', presente: true },
              { idQuestionnaire: 'Q_INF_02', presente: options.stabilite === 'deux' },
            ],
          },
        });
      }
      return ok(
        options.indiceGlobalNul
          ? { ...EQUILIBRE, objetsCliniques: { ...EQUILIBRE.objetsCliniques, indiceGlobal: null, besoinsMesures: 0 } }
          : EQUILIBRE,
      );
    }
    // L'ÉTAT DE LA PHASE 3 (`D-161` §10). Par défaut : un objectif actif et une
    // synthèse publiée — la phase est faite. `options.phase3` permet de dire le
    // contraire, et l'ABSENCE de réponse fait rendre « indéterminée » au rail,
    // ce qu'un banc éprouve pour lui-même.
    if (url.includes('/api/praticien/objectifs/etat-phase')) {
      if (options.phase3 === 'erreur') return ok({ ok: false, reason: 'server_error', error: 'x' }, 500);
      if (options.phase3 === 'vide') {
        return ok({ ok: true, etat: { objectifsActifs: 0, synthesePubliee: false, demandesCorrectionEnAttente: 0 } });
      }
      if (options.phase3 === 'sans-synthese') {
        return ok({ ok: true, etat: { objectifsActifs: 1, synthesePubliee: false, demandesCorrectionEnAttente: 0 } });
      }
      // TOUT EST FAIT, SAUF QU'UNE DEMANDE ATTEND : c'est le seul état où les
      // deux premières conditions passent et la troisième non.
      if (options.phase3 === 'demande-en-attente') {
        return ok({ ok: true, etat: { objectifsActifs: 1, synthesePubliee: true, demandesCorrectionEnAttente: 1 } });
      }
      return ok({ ok: true, etat: { objectifsActifs: 1, synthesePubliee: true, demandesCorrectionEnAttente: 0 } });
    }
    if (url.includes('/api/praticien/besoins')) {
      return ok({
        patient: EQUILIBRE.patient,
        besoins: EQUILIBRE.priorites.map(p => ({ ...p, id: p.besoin, sources: [] })),
      });
    }
    if (url.includes('/api/praticien/reponses')) {
      if (reponsesEchecs > 0) {
        reponsesEchecs -= 1;
        return ok({ reponses: [], error: 'Erreur technique.' }, 500);
      }
      if (options.reponses === 'aucune') return ok({ reponses: [] });
      if (options.reponses === 'dimensions') return ok(REPONSES_A_DIMENSIONS);
      if (options.reponses === 'dimensions-degradees') return ok(REPONSES_A_DIMENSIONS_DEGRADEES);
      if (options.reponses === 'non-interpretable') return ok(REPONSES_NON_INTERPRETABLE);
      if (options.reponses === 'siin-incomplete') return ok(REPONSES_SIIN_INCOMPLETE);
      if (options.reponses === 'subscores-detail') return ok(REPONSES_A_SUBSCORES_AVEC_DETAIL);
      if (options.reponses === 'certification') return ok(REPONSES_CERTIFICATION);
      return ok(REPONSES);
    }
    // Le cycle de vie du dossier, atteignable depuis le cockpit depuis le
    // LOT-06. Sans cette branche, l'effacement retombait sur le fourre-tout et
    // le banc du cas positif ne pouvait pas voir la confirmation aboutir.
    // PLACÉE AVANT la branche `/api/praticien/patients`, dont l'URL est un
    // préfixe de celle-ci.
    if (url.includes('/api/praticien/patients/cycle-de-vie')) {
      return ok({ success: true, action: 'effacement', lignesSupprimees: 7 });
    }
    // La route d'annulation, sans laquelle une réponse vide se lirait comme un
    // refus — et la relecture qui suit n'aurait jamais lieu.
    if (url.includes('/api/praticien/assignations/annulation')) {
      return ok({ ok: true });
    }
    // La route de relance ([[D-562]]) : un e-mail parti, deux envois couverts.
    if (url.includes('/api/praticien/assignations/relance')) {
      return ok({ ok: true, statut: 'Envoye', questionnaires: 2, nouvelleDateLimite: '2026-12-20' });
    }
    if (url.includes('/api/praticien/patients')) {
      const scenario = options.patients ?? 'defaut';
      if (scenario === 'erreur') {
        return ok({ patients: [], assignations: [], unavailable: true, reason: 'unauthenticated' }, 401);
      }
      // Serveur antérieur aux paramètres : il rend la ligne d'un AUTRE dossier
      // et n'écho aucun filtre. Rien de tout cela ne doit atteindre l'écran.
      if (scenario === 'filtresIgnores') {
        return ok({ assignations: [{ ...ASSIGNATION_MODIF, idPatient: 'PAT999' }] });
      }
      // Deux lectures passent par ce point d'entrée, et elles se distinguent
      // par leurs paramètres — jamais par leur ordre d'arrivée.
      const recherche = new URL(url, 'http://test.local').searchParams;
      if (recherche.get('echeanceDepassee') === '1') {
        const echues =
          assignationEchue === 'annulee'
            ? [{ ...ASSIGNATION_ECHUE, statut: 'Annulée' }]
            : assignationEchue ? [ASSIGNATION_ECHUE] : [];
        return ok({
          assignations: echues,
          assignationsMeta: {
            total: echues.length,
            plafond: 40,
            statut: null,
            statutReponses: 'non_rempli',
            echeanceDepassee: true,
            idPatient: 'PAT001',
          },
        });
      }
      // LA LECTURE DES ENVOIS : la seule des trois qui ne porte AUCUN filtre.
      // C'est cette absence qui l'identifie, jamais son rang d'arrivée.
      if (recherche.get('statutReponses') === null && recherche.get('echeanceDepassee') === null) {
        const scenarioEnvois = options.envois ?? 'defaut';
        const liste = scenarioEnvois === 'rideauIncomplet'
          ? ENVOIS_RIDEAU_INCOMPLET
          : scenarioEnvois === 'peremption'
            ? ENVOIS_PEREMPTION
            : scenarioEnvois === 'relance'
              ? ENVOIS_RELANCE
            : scenarioEnvois === 'relanceCadence'
              ? ENVOIS_RELANCE_CADENCE
            : scenarioEnvois === 'aucun'
              ? []
              : ENVOIS_RIDEAU_COMPLET;
        return ok({
          // Le dossier vient de CETTE réponse : le cockpit ne fait pas de
          // seconde requête, celle-ci porte déjà `?idPatient=` et rien d'autre.
          patients: options.dossier === 'absent' ? [] : [
            { ...DOSSIER_ADMINISTRATIF, ...(options.dossier ?? {}) },
          ],
          assignations: liste,
          assignationsMeta: {
            total: scenarioEnvois === 'tronque' ? liste.length + 3 : liste.length,
            plafond: 40,
            statut: null,
            // Serveur qui n'écho pas l'absence de filtre : il prétend avoir
            // restreint sur un statut de réponse que personne n'a demandé.
            statutReponses: scenarioEnvois === 'filtreIgnore' ? 'modification_demandee' : null,
            echeanceDepassee: false,
            idPatient: 'PAT001',
          },
        });
      }
      const assignations = assignationsModif ? [ASSIGNATION_MODIF] : [];
      return ok({
        assignations,
        assignationsMeta: {
          // `total` > lignes rendues = plafond atteint, d'autres demandes
          // existent en base pour ce dossier.
          total: scenario === 'tronque' ? assignations.length + 3 : assignations.length,
          plafond: 40,
          statut: null,
          statutReponses: 'modification_demandee',
          idPatient: 'PAT001',
        },
      });
    }
    if (url.includes('/api/praticien/trajectoire')) {
      // Requête volontairement laissée EN VOL : simule la fenêtre transitoire
      // pendant laquelle la lecture n'a pas encore abouti.
      if (trajectoire === 'enVol') return new Promise(() => {});
      if (trajectoire === '401') {
        return ok({ ok: false, reason: 'unauthenticated', error: 'Authentification requise.' }, 401);
      }
      const cycles =
        trajectoire === 'deuxCycles' || trajectoire === 'deuxCyclesSansJalons'
          ? [
              {
                ...cycleTrajectoire(true),
                momentum: { tendance: 'hausse', delta: 4 },
                jalons: trajectoire === 'deuxCycles' ? cycleTrajectoire(true).jalons : [],
              },
              { ...cycleTrajectoire(false), cycleId: 'ep_T1', ancre: 'T1', dateAncre: '2026-09-01T00:00:00.000Z' },
            ]
          : trajectoire === 'cycleT0Seul'
          ? [cycleTrajectoire(false)]
          : trajectoire === 'cycleSansDiffusion'
            ? [cycleTrajectoire(false, null)]
          : trajectoire === 'cycleJ21Mesure' || trajectoire === 'discordant'
            ? [cycleTrajectoire(true)]
            : [];
      // Index navigable RÉALISTE : un repère daté par jalon effectivement
      // mesuré (T0 toujours, J21 selon le scénario), à l'image de
      // `construireTrajectoire` qui projette les repères confirmés — jamais
      // un `[]` en dur alors que des cycles existent.
      const index = cycles.flatMap(cycle =>
        cycle.jalons
          .filter(jalon => jalon.mesure && jalon.date)
          .map(jalon => ({ milestone: jalon.jalon, date: jalon.date })),
      );
      return ok({
        ok: true,
        trajectoire: {
          index,
          cycles,
          comparaison: { disponible: false, raison: cycles.length > 0 ? 'un_seul_cycle' : 'aucun_cycle' },
          // `DC-30` : la discordance rang↔dates est un SIGNAL servi par la
          // route — le résumé de Réévaluation doit le rendre, pas le trancher.
          discordanceOrdreCycles: trajectoire === 'discordant',
        },
      });
    }
    // Runtime clinique C1.
    if (url.includes('/api/praticien/cockpit')) {
      if (runtime === 'ready') return ok({ status: 'ready', snapshot: {}, review: { missingData: null, discordances: null }, decisionCard: carte });
      if (runtime === 'proposal') {
        const rideau = options.rideau;
        return ok({
          status: 'proposal_required',
          proposal: { assessmentEpisodeId: 'ep1', milestone: 'T0', inWindowResponseIds: [], candidateResponses: [] },
          proposalHash: 'h',
          // La checklist n'est servie que si le scénario la demande : son
          // ABSENCE est un état à part entière, que le statut doit rendre
          // « indéterminée » plutôt que d'affirmer.
          ...(rideau
            ? {
                preconditions: {
                  dures: [
                    {
                      id: 'rideau_t0',
                      libelle: 'Premier rideau renseigné et cotable',
                      satisfaite: rideau === 'satisfait',
                      detail: rideau === 'satisfait' ? null : 'Premier rideau incomplet — non renseigné : Q_ALI_01.',
                    },
                  ],
                  souples: [],
                  bloquant: rideau !== 'satisfait',
                  contournementsRequis: [],
                },
              }
            : {}),
        });
      }
      if (runtime === 'unauthenticated') return ok({ status: 'unavailable', reason: 'unauthenticated', error: 'Authentification requise.' }, 401);
      return ok({ status: 'unavailable', reason: 'exception', error: 'Indisponible.' });
    }
    if (url.includes('/api/praticien/orientation')) {
      if ((options.orientation ?? 'inactif') === 'inactif') {
        return ok({ ok: true, actif: false, version: 'v1', message: 'Orientation en cours de constitution.' });
      }
      return ok({
        ok: true,
        actif: true,
        version: 'v1',
        sha256: 'sha-test',
        recommandations: [
          {
            cible: { type: 'questionnaire', questionnaireId: 'Q_SOM_01' },
            idPackBase: null,
            priorite: 1,
            niveau: 'approfondissement',
            objectifs: [],
            needIds: [],
            dejaAssigne: false,
            dejaRepondu: false,
            motifs: [{ regleId: 'R-SOM-01', conditions: ['PSQI élevé'], claims: [] }],
          },
        ],
      });
    }
    if (url.includes('/api/praticien/protocoles/versions')) return ok({ ok: true, active: null, history: [] });
    if (url.includes('/api/praticien/protocoles/diffusion')) return ok({ ok: true, approval: null, stale: false });
    if (url.includes('/api/praticien/protocoles/checkins')) {
      if (!options.checkins) return ok({ ok: true, resume: null });
      if (options.checkins === 'erreur') return ok({ ok: false, reason: 'exception', error: 'Erreur technique.' }, 500);
      const unPoint = options.checkins === 'unPoint';
      return ok({
        ok: true,
        checkins: [],
        resume: {
          score: null,
          points: [
            {
              pointEtape: 'J7',
              renseigne: unPoint,
              reponses: unPoint ? { adhesion: 'plupart_des_jours', tolerance: 'bien', energie: 'stable', sommeil: 'mieux' } : null,
            },
            { pointEtape: 'J14', renseigne: false, reponses: null },
            { pointEtape: 'J21', renseigne: false, reponses: null },
          ],
          pointsRenseignes: unPoint ? 1 : 0,
        },
      });
    }
    if (url.includes('/api/praticien/correspondance-medecin')) {
      // `accorde` DEPUIS LE 2026-09-17 : le silence ferme la consignation
      // ([[D-219]] §3 amendé), donc le formulaire de transcription ne s'offre
      // plus. Ce cas éprouve la survie d'un BROUILLON, pas la garde.
      return ok({ ok: true, correspondances: [], accepteConsignation: true, partageMedecinTraitant: 'accorde' });
    }
    // Objectif négocié (Alliance 6.0-A LOT-02) — dossier vierge : aucun
    // objectif posé, aucune consultation validée. C'est l'état de tous les
    // dossiers à l'arrivée du lot.
    if (url.includes('/api/praticien/objectifs')) {
      return ok({
        ok: true,
        objectifs: [],
        trajectoires: [],
        ancrage: {
          consultationValidee: false,
          motifPrincipal: null,
          objectifPrioritaire: null,
          attentes: [],
        },
        ratifications: {},
      });
    }
    // Déblocage d'une assignation (`PATCH`). Sans cette branche, la réponse
    // par défaut ne porte pas `success` et l'écran ne retire jamais la ligne :
    // le test du geste ne prouverait rien.
    if (url.includes('/api/praticien/assignations')) {
      if (options.deblocageRefuse === 'reseau') return Promise.reject(new TypeError('Failed to fetch'));
      if (options.deblocageRefuse) return ok({ success: false, ...options.deblocageRefuse }, 409);
      return ok({ success: true });
    }
    return ok({});
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

async function rendreFiche(options: Options & { phaseDemandee?: PhaseFiche } = {}) {
  const fetchMock = stubFetch(options);
  render(
    <C5FeatureProvider enabled={false}>
      <FichePatientPanel idPatient="PAT001" phaseDemandee={options.phaseDemandee} />
    </C5FeatureProvider>,
  );
  await waitFor(() => expect(screen.getAllByText('Sophie Nicola').length).toBeGreaterThan(0));
  return fetchMock;
}

/** URLs demandées à `GET /api/praticien/patients`, dans l'ordre d'appel. */
function urlsPatients(fetchMock: ReturnType<typeof stubFetch>): string[] {
  return fetchMock.mock.calls
    .map(appel => String(appel[0]))
    .filter(url => url.includes('/api/praticien/patients'));
}

describe('FichePatientPanel — poste de pilotage (A6-R1)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('rend le rail des 7 phases numérotées, ouvert sur la PREMIÈRE étape', async () => {
    await rendreFiche();

    const rail = screen.getByRole('tablist', { name: 'Cycle clinique' });
    expect(rail.getAttribute('aria-orientation')).toBe('vertical');

    const phases = ['Patient', 'Données fiables', 'Compréhension', 'Décision 21 j', 'Actions', 'Suivi', 'Réévaluation'];
    for (const libelle of phases) {
      expect(screen.getByRole('tab', { name: new RegExp(`^\\d\\. ${libelle}`, 'i') })).toBeTruthy();
    }
    // Le rang rend la séquence visible (audit du cockpit 2026-09-02).
    expect(screen.getByRole('tab', { name: /1\. Patient/i })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /7\. Réévaluation/i })).toBeTruthy();

    // Le cockpit s'ouvre sur la PREMIÈRE étape annoncée, plus jamais au
    // milieu de sa propre séquence (audit 2026-09-02) — ici le runtime est
    // indisponible, donc la règle D5 ne corrige rien : 'patient' reste.
    const patient = screen.getByRole('tab', { name: /1\. Patient/i });
    expect(patient.getAttribute('aria-selected')).toBe('true');

    const decision = screen.getByRole('tab', { name: /Décision 21 j/i });
    expect(decision.getAttribute('aria-selected')).toBe('false');
    // Statut jamais porté par la seule couleur : un libellé texte accompagne
    // l'icône. Runtime indisponible ici → l'état réel n'est pas établi, donc
    // « indéterminée » (jamais une affirmation par défaut « à ouvrir »).
    expect(decision.textContent).toContain('indéterminée');
    expect(decision.textContent).not.toContain('à ouvrir');
  });

  // ── Fil conducteur « Prochaine étape » (audit du cockpit 2026-09-02) ─────

  it('un fil « Prochaine étape » désigne la phase due quand elle n’est pas affichée', async () => {
    // runtime 'proposal' : aucun épisode confirmé → décision exigible (D5).
    // La fiche s'ouvre donc sur Décision ; on navigue ailleurs pour vérifier
    // que le fil apparaît et ramène à la phase due.
    await rendreFiche({ runtime: 'proposal' });

    await waitFor(() =>
      expect(screen.getByRole('tab', { name: /Décision 21 j/i }).getAttribute('aria-selected')).toBe('true'),
    );
    // Phase due affichée → le fil se tait (le rail la montre déjà).
    expect(screen.queryByText(/Prochaine étape/)).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: /Suivi/i }));
    await waitFor(() => expect(screen.getByText(/Prochaine étape : Décision 21 j/)).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Y aller' }));
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: /Décision 21 j/i }).getAttribute('aria-selected')).toBe('true'),
    );
    expect(screen.queryByText(/Prochaine étape/)).toBeNull();
  });

  it('le fil se tait quand le runtime n’est pas établi — jamais une étape inventée', async () => {
    await rendreFiche();
    expect(screen.queryByText(/Prochaine étape/)).toBeNull();
  });

  it('navigue de phase en phase au clic et au clavier, sans quitter la page', async () => {
    await rendreFiche();

    fireEvent.click(screen.getByRole('tab', { name: /^1\. Patient/i }));
    const patient = screen.getByRole('tab', { name: /^1\. Patient/i });
    expect(patient.getAttribute('aria-selected')).toBe('true');
    // La carte d'identité de la phase Patient : e-mail visible ici seulement.
    // La date de dernière réponse vit dans le bandeau permanent, plus ici
    // (dédoublonnage, audit 2026-09-02).
    expect(screen.getAllByText('sophie.nicola@example.test').length).toBeGreaterThan(0);
    expect(screen.queryByText(/Dernière réponse reçue le/i)).toBeNull();

    // Flèche bas → phase suivante du cycle.
    fireEvent.keyDown(patient, { key: 'ArrowDown' });
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: /Données fiables/i }).getAttribute('aria-selected')).toBe('true'),
    );
    expect(screen.getByText(/1 questionnaire\(s\) reçu\(s\)/i)).toBeTruthy();
  });

  // Alliance 6.0-A LOT-02 — banc de RENDU, pas de lecture : le panneau des
  // objectifs vit hors du runtime clinique, donc il doit rester visible SANS
  // épisode confirmé (`runtime: 'unavailable'`, le défaut de ce harnais). La
  // lecture du code ne le prouve pas — le montage, si.
  it('LE RAIL NE DIT PLUS « renseignée » SUR UN DOSSIER SANS OBJECTIF (D-161 §10)', async () => {
    // Il ne lisait que les couvertures des douze besoins — un objet du cercle,
    // affiché en tête de phase, qui ne dit RIEN de l'objectif ni de la
    // compréhension. La fixture porte des couvertures ; sans objectif, la phase
    // doit pourtant rester en attente.
    await rendreFiche({ phase3: 'vide' });
    const onglet = screen.getByRole('tab', { name: /Compréhension/i });
    expect(onglet.textContent).not.toMatch(/renseignée/i);
    // Le mot est « à traiter » depuis le 2026-09-10, et non plus « en attente
    // du patient » : ce banc disait `/en attente/` quand la phase était encore
    // rangée du côté patient. Voir le banc d'acteur ci-dessous.
    expect(onglet.textContent).toMatch(/à traiter/i);
  });

  // LE LIBELLÉ NOMME LE PRATICIEN, PAS LE PATIENT — et rien ne l'épinglait
  // jusqu'ici, ce qui est la raison pour laquelle la suite est restée verte
  // quand `D-161` §10 a changé l'acteur sous le mot. La qualification (2026-09-02)
  // rangeait « Compréhension » du côté patient parce que le statut lisait alors
  // les couvertures des douze besoins ; il lit désormais un objectif ACTIF et
  // une synthèse PUBLIÉE, deux actes du praticien. Sur un dossier vierge, dire
  // « en attente du patient » désigne l'acteur opposé.
  it('LE RAIL NE MET JAMAIS L’ATTENTE DE LA PHASE 3 SUR LE DOS DU PATIENT', async () => {
    await rendreFiche({ phase3: 'vide' });
    const onglet = screen.getByRole('tab', { name: /Compréhension/i });
    expect(onglet.textContent).not.toMatch(/en attente du patient/i);
  });

  it('UN OBJECTIF POSÉ SANS SYNTHÈSE N’EST PAS DAVANTAGE UNE ATTENTE DU PATIENT', async () => {
    // La seconde branche d'attente : la ratification n'entre pas dans le
    // statut, donc rien ici ne dépend d'un geste du patient non plus.
    await rendreFiche({ phase3: 'sans-synthese' });
    const onglet = screen.getByRole('tab', { name: /Compréhension/i });
    expect(onglet.textContent).not.toMatch(/en attente du patient/i);
    expect(onglet.textContent).toMatch(/à traiter/i);
  });

  // La contrepartie : « Données fiables » attend BIEN une matière du patient,
  // et la qualification doit y survivre. Sans ce banc, supprimer la fonction
  // entière passerait au vert sur le seul banc ci-dessus.
  it('« Données fiables » garde « en attente du patient » — la qualification n’est pas retirée', async () => {
    // Le critère a changé le 2026-09-13 (rideau T0 complet et cotable, et non
    // plus « au moins une passation ») ; la QUALIFICATION, elle, doit survivre.
    // C'est bien cette phase qui attend une matière du patient.
    await rendreFiche({ runtime: 'proposal', rideau: 'incomplet' });
    const onglet = screen.getByRole('tab', { name: /Données fiables/i });
    expect(onglet.textContent).toMatch(/en attente du patient/i);
  });

  it('UNE SYNTHÈSE MANQUANTE SUFFIT À TENIR LA PHASE EN ATTENTE — elle porte les deux', async () => {
    // Un objectif posé sans qu'on ait dit au patient ce qu'on a compris de lui
    // n'est pas une phase faite : la phase a deux sous-vues, son statut a deux
    // conditions.
    await rendreFiche({ phase3: 'sans-synthese' });
    const onglet = screen.getByRole('tab', { name: /Compréhension/i });
    expect(onglet.textContent).not.toMatch(/renseignée/i);
  });

  it('avec un objectif actif ET une synthèse publiée, la phase est renseignée', async () => {
    await rendreFiche({ phase3: 'complete' });
    const onglet = screen.getByRole('tab', { name: /Compréhension/i });
    expect(onglet.textContent).toMatch(/renseignée/i);
  });

  // PRA-6f (axe `color-contrast`) : sur le fond argile de la phase due, posé
  // sur la sauge du rail, le gris atténué tombait à 4,5:1 (4,35:1 au survol).
  // Le statut y passe en encre ; ailleurs il garde le gris atténué.
  it('LE STATUT D’UNE PHASE EN ATTENTE EST EN ENCRE, PAS EN GRIS ATTÉNUÉ', async () => {
    await rendreFiche({ phase3: 'vide' });
    // Les statuts arrivent après le nom du patient, et la phase initiale est la
    // première phase due (D5) : choisir la phase 1 laisse « Compréhension » due
    // et NON affichée — l'état qui porte le fond argile.
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: /Compréhension/i }).textContent).toMatch(/à traiter/i),
    );
    fireEvent.click(screen.getAllByRole('tab', { name: /^1\./ })[0]);
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: /Compréhension/i }).className).toContain('bg-accent/10'),
    );
    const onglets = screen.getAllByRole('tab', { name: /^\d\./ });
    const statutDe = (onglet: HTMLElement) => onglet.lastElementChild as HTMLElement;
    const dues = onglets.filter(
      onglet => onglet.getAttribute('aria-selected') !== 'true' && onglet.className.includes('bg-accent/10'),
    );
    expect(dues.length).toBeGreaterThan(0);
    for (const onglet of dues) {
      expect(statutDe(onglet).className).toContain('text-foreground');
      expect(statutDe(onglet).className).not.toContain('text-muted-foreground');
    }
    for (const onglet of onglets.filter(o => !dues.includes(o))) {
      expect(statutDe(onglet).className).toContain('text-muted-foreground');
    }
  });

  it('UNE LECTURE EN ÉCHEC REND « indéterminée », jamais un état par défaut', async () => {
    // Même discipline que les phases du runtime : un échec de lecture ne vaut
    // pas « rien en attente », et surtout pas « fait ».
    await rendreFiche({ phase3: 'erreur' });
    const onglet = screen.getByRole('tab', { name: /Compréhension/i });
    expect(onglet.textContent).toMatch(/indéterminée/i);
  });

  it('la phase « Compréhension » porte l’objectif négocié, même sans épisode confirmé', async () => {
    await rendreFiche();

    fireEvent.click(screen.getByRole('tab', { name: /Compréhension/i }));
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: /Compréhension/i }).getAttribute('aria-selected')).toBe('true'),
    );

    // L'ajout est ADDITIF : les cercles concentriques restent en place.
    expect(screen.getByRole('img', { name: /Cercles concentriques des 12 besoins/i })).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Objectif négocié' })).toBeTruthy());
    expect(screen.getByText(/Aucun objectif négocié pour ce dossier/)).toBeTruthy();

    // SOUS-VUES (audit 2026-09-02) : les deux panneaux sont MONTÉS (leurs GET
    // journalisent une seule fois), un seul est EXPOSÉ à la fois — bascule par
    // `hidden`, jamais par démontage. `getByRole` par défaut ne voit pas un
    // sous-arbre hidden ; `hidden: true` prouve le montage.
    expect(screen.queryByRole('heading', { name: 'Ce que j’ai compris de vous' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Ce que j’ai compris de vous', hidden: true })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Ce que j’ai compris' }));
    expect(screen.getByRole('heading', { name: 'Ce que j’ai compris de vous' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Objectif négocié' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Objectif négocié', hidden: true })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Objectif négocié' }));
    expect(screen.getByRole('heading', { name: 'Objectif négocié' })).toBeTruthy();
  });

  it('ouvre puis referme un instrument à tiroir (au clic, jamais au survol)', async () => {
    await rendreFiche();

    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Les 12 besoins/i }));
    const tiroir = await screen.findByRole('dialog');
    expect(tiroir.textContent).toContain('Sommeil réparateur');

    fireEvent.click(screen.getByRole('button', { name: /Fermer Les 12 besoins/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('tiroir des 12 besoins : la couverture reste, le niveau de preuve A–D n’est plus affiché ([[D-332]])', async () => {
    await rendreFiche();

    fireEvent.click(screen.getByRole('button', { name: /Les 12 besoins/i }));
    const tiroir = await screen.findByRole('dialog');
    expect(tiroir.textContent).toContain('40%');
    expect(tiroir.textContent).not.toMatch(/Niveau [ABCD]\b/);
    expect(tiroir.textContent).not.toMatch(/niveaux? de preuve/i);
    expect(within(tiroir).queryByRole('columnheader', { name: /preuve/i })).toBeNull();
  });

  // r3_08 (Q3) : le tiret reste, le motif se déplie dessous d'un geste ; et la
  // couverture affichée ouvre sa provenance (dette nommée par J1-cockpit).
  it('tiroir des 12 besoins : le tiret garde son motif dépliable, le chiffre sa provenance', async () => {
    await rendreFiche();

    fireEvent.click(screen.getByRole('button', { name: /Les 12 besoins/i }));
    const tiroir = await screen.findByRole('dialog');
    const motif = within(tiroir).getByText('Motif', { selector: 'summary' });
    expect(motif.getAttribute('aria-label')).toBe('Motif — B2 · Ancrage du matin');
    expect(motif.closest('details')?.hasAttribute('open')).toBe(false);
    expect(tiroir.textContent).toContain('Non mesuré · hors score (D-122)');
    expect(within(tiroir).getByRole('cell', { name: /^—/ })).toBeTruthy();

    const source = within(tiroir).getByText('Source', { selector: 'summary' });
    expect(source.getAttribute('aria-label')).toBe('Source — B1 · Sommeil réparateur');
    expect(tiroir.textContent).toContain('Questionnaire : Q_ALI_01 (réponse du 01/10/2026)');
    expect(tiroir.textContent).toContain('Version du calcul : v15');
  });

  it('tiroir des 12 besoins : un ancien conteneur sans provenance ne montre pas le chiffre, ni de motif vide', async () => {
    await rendreFiche({ prioritesAnciennes: true });

    fireEvent.click(screen.getByRole('button', { name: /Les 12 besoins/i }));
    const tiroir = await screen.findByRole('dialog');
    expect(tiroir.textContent).not.toContain('40%');
    expect(tiroir.textContent).toContain('Source non enregistrée');
    expect(within(tiroir).queryByText('Motif', { selector: 'summary' })).toBeNull();
    expect(within(tiroir).getByRole('cell', { name: '—' })).toBeTruthy();
  });

  // r3_11 ([[D-352]] §1) : le compte se lit sur le bouton, sans ouvrir, et en
  // tête du tiroir — le même que sous l'indice global.
  it('tiroir des 12 besoins : le compte des besoins mesurés sur le bouton et en tête', async () => {
    await rendreFiche();

    const bouton = screen.getByRole('button', { name: /Les 12 besoins/i });
    expect(bouton.textContent).toContain('Calculé sur 8 besoins mesurés sur 12');
    fireEvent.click(bouton);
    const tiroir = await screen.findByRole('dialog');
    expect(tiroir.textContent).toContain('Calculé sur 8 besoins mesurés sur 12');
  });

  it('tiroir des 12 besoins : aucun besoin mesuré, le bouton et la tête le disent (D-352 §4)', async () => {
    await rendreFiche({ indiceGlobalNul: true });

    const bouton = screen.getByRole('button', { name: /Les 12 besoins/i });
    expect(bouton.textContent).toContain('Non calculé : aucun besoin mesuré');
    fireEvent.click(bouton);
    const tiroir = await screen.findByRole('dialog');
    expect(tiroir.textContent).toContain('Non calculé : aucun besoin mesuré');
    expect(tiroir.textContent).not.toContain('Calculé sur 0');
  });

  it('tiroir des 12 besoins : une réponse sans le compte n’affiche aucun compte deviné', async () => {
    await rendreFiche({ compteAbsent: true });

    const bouton = screen.getByRole('button', { name: /Les 12 besoins/i });
    expect(bouton.textContent).not.toContain('Calculé sur');
    fireEvent.click(bouton);
    const tiroir = await screen.findByRole('dialog');
    expect(tiroir.textContent).not.toContain('Calculé sur');
    expect(tiroir.textContent).not.toContain('undefined');
  });

  // r3_11 ([[D-352]] §2) : « Compléter la mesure » dans le motif déplié, pour
  // « aucune passation exploitable » seulement ; hors score, rien.
  it('tiroir des 12 besoins : « Compléter la mesure » sous la seule ligne « aucune passation exploitable »', async () => {
    await rendreFiche({ prioritesAucunePassation: true });

    fireEvent.click(screen.getByRole('button', { name: /Les 12 besoins/i }));
    const tiroir = await screen.findByRole('dialog');
    const stress = within(tiroir).getByLabelText('Motif — B9 · Stress').closest('details') as HTMLElement;
    expect(stress.hasAttribute('open')).toBe(false);
    expect(within(stress).getByText('Compléter la mesure')).toBeTruthy();
    expect(within(stress).getByRole('button', { name: 'Ajouter à la file d’envoi' })).toBeTruthy();
    const ancrage = within(tiroir).getByLabelText('Motif — B2 · Ancrage du matin').closest('details') as HTMLElement;
    expect(within(ancrage).queryByText('Compléter la mesure')).toBeNull();
    expect(within(tiroir).getAllByRole('button', { name: 'Ajouter à la file d’envoi' })).toHaveLength(1);
  });

  // r3_09 (Q1) : ordre fixe, B1 à B12 groupé par strate, clé « Bn · libellé » —
  // jamais l'ordre reçu, jamais un tri sur la valeur ([[D-333]] §2 règle 4).
  it('tiroir des 12 besoins : l’ordre reçu n’est pas cru, B1 à B12 groupés sous le nom de leur strate', async () => {
    await rendreFiche({ prioritesDesordre: true });

    fireEvent.click(screen.getByRole('button', { name: /Les 12 besoins/i }));
    const tiroir = await screen.findByRole('dialog');
    const lignes = within(tiroir).getAllByRole('row').slice(1).map(r => r.querySelector('th, td')?.textContent);
    expect(lignes).toEqual([
      'Corps',
      'B1 · Sommeil réparateur',
      'Ancrage',
      'B2 · Ancrage du matin',
      'Esprit',
      'B10 · Pensées stables',
    ]);
    expect(tiroir.textContent).toContain('Aucune priorité clinique n’est déduite ici.');
  });

  it('tiroir des 12 besoins : B9 et B10 disent servir la même valeur que leur carte (un seul nom par objet)', async () => {
    await rendreFiche({ prioritesCartesLiees: true });

    fireEvent.click(screen.getByRole('button', { name: /Les 12 besoins/i }));
    const tiroir = await screen.findByRole('dialog');
    expect(tiroir.textContent).toContain('Même valeur que la carte « Réserve d\'adaptation » (repère de suivi)');
    expect(tiroir.textContent).toContain('Même valeur que la carte « Clarté » (repère de suivi)');
  });

  // r3_10 (Q5) : l'écart avec la décision, sous la valeur, sur son propre repli.
  it('tiroir des 12 besoins : l’écart avec la décision se déplie sous la valeur, au mot près', async () => {
    await rendreFiche({ prioritesEcartDecision: true });

    fireEvent.click(screen.getByRole('button', { name: /Les 12 besoins/i }));
    const tiroir = await screen.findByRole('dialog');
    const ecart = within(tiroir).getByLabelText('Écart avec la décision — B1 · Sommeil réparateur').closest('details') as HTMLElement;
    expect(ecart.hasAttribute('open')).toBe(false);
    expect(within(ecart).getByRole('listitem').textContent).toBe(
      'N’entre pas dans la décision · passation incomplète hors des items lus, du 12/10/2026 (Q_NEU_11)'
    );
    expect((ecart.closest('td') as HTMLElement).textContent).toContain('40%');
    // Le non mesuré garde son motif, sans écart.
    expect(within(tiroir).queryByLabelText('Écart avec la décision — B2 · Ancrage du matin')).toBeNull();
  });

  it('tiroir des 12 besoins : sans provenance, « Source non enregistrée » garde l’écart, sans chiffre', async () => {
    await rendreFiche({ prioritesEcartSansProvenance: true });

    fireEvent.click(screen.getByRole('button', { name: /Les 12 besoins/i }));
    const tiroir = await screen.findByRole('dialog');
    const cellule = within(tiroir).getByLabelText('Écart avec la décision — B1 · Sommeil réparateur').closest('td') as HTMLElement;
    expect(cellule.textContent).toContain('Source non enregistrée');
    expect(cellule.textContent).not.toContain('40%');
  });

  it('tiroir des 12 besoins : un ancien conteneur sans le champ d’écart n’affiche aucun geste', async () => {
    await rendreFiche();

    fireEvent.click(screen.getByRole('button', { name: /Les 12 besoins/i }));
    const tiroir = await screen.findByRole('dialog');
    expect(within(tiroir).queryByText('Écart avec la décision')).toBeNull();
  });

  it('bandeau : le chip « Au tour précédent » ouvre sa provenance datée', async () => {
    await rendreFiche({ trajectoire: 'deuxCycles' });

    const chip = await screen.findByText(/Au tour précédent : momentum en hausse/);
    expect(chip.textContent).toContain('(+4)');
    const source = screen
      .getAllByText('Source', { selector: 'summary' })
      .find(s => s.getAttribute('aria-label') === 'Source — Au tour précédent');
    expect(source).toBeTruthy();
    expect(document.body.textContent).toContain(
      "Écart de l'indice global entre l'état au T0 (01/06/2026) et l'état au J21 (22/06/2026)"
    );
    // La version du moteur COURANT (servie par la route d'équilibre), pas
    // celle stockée sur l'ancre du tour (`v1`).
    expect(document.body.textContent).toContain('Version du calcul : v15');
  });

  it('bandeau : sans version courante connue, le chip ne montre pas le chiffre', async () => {
    await rendreFiche({ trajectoire: 'deuxCycles', versionCalculAbsente: true });

    const chip = await screen.findByText(/Au tour précédent : Source non enregistrée/);
    expect(chip.textContent).not.toMatch(/\+4|hausse/);
  });

  it('bandeau : sans lectures datées du tour précédent, le chip ne montre pas le chiffre', async () => {
    await rendreFiche({ trajectoire: 'deuxCyclesSansJalons' });

    const chip = await screen.findByText(/Au tour précédent : Source non enregistrée/);
    expect(chip.textContent).not.toMatch(/\+4|hausse/);
  });

  it('poste de pilotage : propose les outils de synthèse IA avec le patient présélectionné', async () => {
    await rendreFiche();

    fireEvent.click(screen.getByRole('button', { name: /Synthèse IA & booklet/i }));
    const lien = await screen.findByRole('link', { name: /Ouvrir la synthèse IA/i });
    expect(lien.getAttribute('href')).toBe('/dashboard/synthese?idPatient=PAT001');
  });

  it('onglets in-fiche : navigation clavier (flèches) et bascule vers la trajectoire', async () => {
    await rendreFiche();

    const onglets = screen.getByRole('tablist', { name: 'Vues de la fiche patient' });
    const cockpitTab = within(onglets).getByRole('tab', { name: 'Poste de pilotage' });
    expect(cockpitTab.getAttribute('aria-selected')).toBe('true');

    // B1 : les flèches doivent déplacer la sélection (tabindex roving).
    fireEvent.keyDown(cockpitTab, { key: 'ArrowRight' });
    await waitFor(() =>
      expect(within(onglets).getByRole('tab', { name: 'Les 12 besoins' }).getAttribute('aria-selected')).toBe('true'),
    );

    fireEvent.click(within(onglets).getByRole('tab', { name: 'Trajectoire' }));
    await waitFor(() => expect(screen.getByText(/Fiche-trajectoire/i)).toBeTruthy());
    // Le poste de pilotage est masqué, jamais démonté d'un scroll de page.
    expect(document.getElementById('panneau-cockpit')?.hasAttribute('hidden')).toBe(true);
  });

  it('onglets in-fiche : « Biologie » monte l’encart des mesures, que « Trajectoire » ne porte plus (D-308 §1, F57)', async () => {
    await rendreFiche();

    const onglets = screen.getByRole('tablist', { name: 'Vues de la fiche patient' });
    fireEvent.click(within(onglets).getByRole('tab', { name: 'Trajectoire' }));
    await waitFor(() => expect(screen.getByText(/Fiche-trajectoire/i)).toBeTruthy());
    // Sans doublon : l'encart a quitté la trajectoire.
    expect(screen.queryByRole('region', { name: 'Estimé et mesuré' })).toBeNull();

    fireEvent.click(within(onglets).getByRole('tab', { name: 'Biologie' }));
    await waitFor(() => expect(screen.getByRole('region', { name: 'Estimé et mesuré' })).toBeTruthy());
    expect(document.getElementById('panneau-trajectoire')?.hasAttribute('hidden')).toBe(true);
  });

  it('onglets in-fiche : « Correspondance » existe et monte le fil médecin (C3 LOT-06)', async () => {
    await rendreFiche();

    const onglets = screen.getByRole('tablist', { name: 'Vues de la fiche patient' });
    fireEvent.click(within(onglets).getByRole('tab', { name: 'Correspondance' }));
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Correspondance avec le médecin traitant' })).toBeTruthy(),
    );
  });

  it('le brouillon de transcription survit à un aller-retour d’onglet, sans rejouer le GET', async () => {
    // LE COMPORTEMENT QUE D-212 INTRODUIT, ET QUI N'ÉTAIT GARDÉ PAR RIEN.
    // Constat de revue de la PR #1151, retenu : le banc voisin ne vérifiait que
    // l'apparition du panneau au premier clic. Or c'est le DÉMONTAGE qui perdait
    // le brouillon — une transcription de plusieurs milliers de caractères
    // disparaissait sans un mot dès qu'on allait vérifier une synthèse.
    //
    // Le comptage des requêtes fait partie de l'attendu : garder le panneau
    // monté ne doit pas se payer d'une seconde lecture du dossier, qui écrirait
    // une ligne de plus au journal d'accès (`G-TRUST-04`).
    const fetchMock = await rendreFiche();
    const lecturesDuFil = () =>
      fetchMock.mock.calls.filter(appel =>
        String(appel[0]).startsWith('/api/praticien/correspondance-medecin?'),
      ).length;

    const onglets = screen.getByRole('tablist', { name: 'Vues de la fiche patient' });
    fireEvent.click(within(onglets).getByRole('tab', { name: 'Correspondance' }));
    await waitFor(() => expect(screen.getByLabelText(/Texte de l’échange/)).toBeTruthy());
    expect(lecturesDuFil()).toBe(1);

    const brouillon = 'Le médecin confirme la conduite à tenir, transcription en cours';
    fireEvent.change(screen.getByLabelText(/Texte de l’échange/), { target: { value: brouillon } });

    fireEvent.click(within(onglets).getByRole('tab', { name: 'Poste de pilotage' }));
    await waitFor(() =>
      expect(document.getElementById('panneau-correspondance')?.hasAttribute('hidden')).toBe(true),
    );

    fireEvent.click(within(onglets).getByRole('tab', { name: 'Correspondance' }));
    await waitFor(() =>
      expect(document.getElementById('panneau-correspondance')?.hasAttribute('hidden')).toBe(false),
    );

    // La saisie est intacte, et le dossier n'a été lu qu'une fois.
    expect((screen.getByLabelText(/Texte de l’échange/) as HTMLTextAreaElement).value).toBe(brouillon);
    expect(lecturesDuFil()).toBe(1);
  });

  it('onglets in-fiche : le focus suit la sélection, Origine/Fin et le bouclage (B1)', async () => {
    await rendreFiche();

    const onglets = screen.getByRole('tablist', { name: 'Vues de la fiche patient' });
    const cockpit = within(onglets).getByRole('tab', { name: 'Poste de pilotage' });
    const besoins = within(onglets).getByRole('tab', { name: 'Les 12 besoins' });
    // Le DERNIER onglet, quel que soit son nom — c'est la sémantique de Fin et
    // du bouclage que ce test vérifie, pas la composition de la liste.
    const tousLesOnglets = within(onglets).getAllByRole('tab');
    const dernier = tousLesOnglets[tousLesOnglets.length - 1];

    // Seul l'onglet actif est dans l'ordre de tabulation (tabindex roving).
    cockpit.focus();
    expect(document.activeElement).toBe(cockpit);
    expect(cockpit.getAttribute('tabindex')).toBe('0');
    expect(besoins.getAttribute('tabindex')).toBe('-1');

    // Flèche droite : la sélection ET le focus avancent d'un cran.
    fireEvent.keyDown(cockpit, { key: 'ArrowRight' });
    await waitFor(() => expect(document.activeElement).toBe(besoins));
    expect(besoins.getAttribute('aria-selected')).toBe('true');
    expect(besoins.getAttribute('tabindex')).toBe('0');
    expect(cockpit.getAttribute('tabindex')).toBe('-1');

    // Fin → dernier onglet ; Origine → premier onglet.
    fireEvent.keyDown(besoins, { key: 'End' });
    await waitFor(() => expect(document.activeElement).toBe(dernier));
    expect(dernier.getAttribute('aria-selected')).toBe('true');

    fireEvent.keyDown(dernier, { key: 'Home' });
    await waitFor(() => expect(document.activeElement).toBe(cockpit));
    expect(cockpit.getAttribute('aria-selected')).toBe('true');

    // Bouclage : flèche gauche depuis le premier → dernier onglet.
    fireEvent.keyDown(cockpit, { key: 'ArrowLeft' });
    await waitFor(() => expect(document.activeElement).toBe(dernier));
    expect(dernier.getAttribute('aria-selected')).toBe('true');

    // Bouclage : flèche droite depuis le dernier → premier onglet.
    fireEvent.keyDown(dernier, { key: 'ArrowRight' });
    await waitFor(() => expect(document.activeElement).toBe(cockpit));
    expect(cockpit.getAttribute('aria-selected')).toBe('true');
  });

  it('préserve le brouillon de protocole en changeant de phase (hidden, pas démontage)', async () => {
    await rendreFiche({ runtime: 'ready' });

    // Passe en phase Actions et saisit une raison d'être.
    fireEvent.click(screen.getByRole('tab', { name: /Actions/i }));
    const raison = await screen.findByLabelText('Raison d’être');
    fireEvent.change(raison, { target: { value: 'Soutenir le sommeil' } });
    expect((raison as HTMLTextAreaElement).value).toBe('Soutenir le sommeil');

    // Détour par Suivi puis retour : le champ conserve sa valeur.
    fireEvent.click(screen.getByRole('tab', { name: /Suivi/i }));
    fireEvent.click(screen.getByRole('tab', { name: /Actions/i }));
    expect((screen.getByLabelText('Raison d’être') as HTMLTextAreaElement).value).toBe('Soutenir le sommeil');
  });

  it('demande de correction : la fiche s’ouvre sur la phase Patient (D5) et le signal reste visible (B2)', async () => {
    await rendreFiche({ assignationsModif: true });

    // Règle D5 (SP-CONV LOT-02) : une correction en attente est la première
    // action exigible — la fiche atterrit dessus au lieu de l'ignorer. C'était
    // le reproche central de l'audit du 2026-07-22.
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: /^1\. Patient/i }).getAttribute('aria-selected')).toBe('true'),
    );
    // Le signal B2 reste hissé au niveau fiche, visible quelle que soit la vue.
    await waitFor(() => expect(screen.getByText(/1 demande de correction de questionnaire en attente/i)).toBeTruthy());
    // Et le rail signale la phase Patient « à traiter » — c'est au praticien
    // d'agir (débloquer), jamais « renseignée » ni un « en attente » ambigu
    // qui laisserait croire qu'on attend le patient (audit 2026-09-02).
    expect(screen.getByRole('tab', { name: /^1\. Patient/i }).textContent).toContain('à traiter');
    expect(screen.getByRole('tab', { name: /^1\. Patient/i }).textContent).not.toContain('renseignée');
  });

  it('affiche un état vide explicite en Suivi et Réévaluation sans épisode confirmé (M3)', async () => {
    await rendreFiche({ runtime: 'proposal' });

    fireEvent.click(screen.getByRole('tab', { name: /Suivi/i }));
    await waitFor(() => expect(screen.getByText(/doit d’abord être ouverte pour suivre/i)).toBeTruthy());

    fireEvent.click(screen.getByRole('tab', { name: /Réévaluation/i }));
    await waitFor(() => expect(screen.getByText(/se construit après confirmation d’un épisode/i)).toBeTruthy());
    // Formulation STRUCTURELLE : l'absence de cycle est rattachée à l'absence
    // d'épisode, jamais présentée comme un « résultat de lecture » (la
    // trajectoire n'est pas lue tant qu'aucun épisode n'est confirmé).
    expect(screen.getByText(/pas encore de cycle daté à afficher/i)).toBeTruthy();
    expect(screen.queryByText(/n’est disponible pour l’instant/i)).toBeNull();
  });

  it('affiche l’erreur de session runtime même hors phase Décision (M1)', async () => {
    await rendreFiche({ runtime: 'unauthenticated' });

    fireEvent.click(screen.getByRole('tab', { name: /Actions/i }));
    await waitFor(() => expect(screen.getByText(/Votre session a expiré/i)).toBeTruthy());
  });

  it('n’affiche pas « aucun épisode » quand la trajectoire échoue (M2)', async () => {
    await rendreFiche({ trajectoire: '401' });

    fireEvent.click(screen.getByRole('tab', { name: 'Trajectoire' }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.getByText(/session a expiré/i)).toBeTruthy();
    expect(screen.queryByText(/Aucun épisode confirmé/i)).toBeNull();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeTruthy();
  });

  it('phase Réévaluation : un échec de lecture de la trajectoire n’est pas « aucun épisode » (M2, chemin cockpit)', async () => {
    await rendreFiche({ runtime: 'ready', trajectoire: '401' });

    fireEvent.click(screen.getByRole('tab', { name: /Réévaluation/i }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.getByText(/n'a pas pu être lue/i)).toBeTruthy();
    expect(screen.queryByText(/Aucun épisode confirmé/i)).toBeNull();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeTruthy();
    // Le rail ne prétend rien : statut « indéterminée », jamais « à ouvrir ».
    expect(screen.getByRole('tab', { name: /Réévaluation/i }).textContent).toContain('indéterminée');
  });

  it('phase Réévaluation : pendant la lecture de la trajectoire, affiche « chargement » et pas « aucun épisode » (chemin cockpit)', async () => {
    await rendreFiche({ runtime: 'ready', trajectoire: 'enVol' });

    fireEvent.click(screen.getByRole('tab', { name: /Réévaluation/i }));
    // Requête en vol : état « chargement » explicite, jamais une affirmation
    // d'absence d'épisode, et le rail reste « indéterminée », pas « à ouvrir ».
    expect(await screen.findByText(/Chargement de la trajectoire/i)).toBeTruthy();
    expect(screen.queryByText(/Aucun épisode confirmé/i)).toBeNull();
    const onglet = screen.getByRole('tab', { name: /Réévaluation/i });
    expect(onglet.textContent).toContain('indéterminée');
    expect(onglet.textContent).not.toContain('à ouvrir');
  });

  // ── Le statut de « Décision 21 j » suit SON geste, pas l'ancre ──────────
  // Trou de couverture qui a laissé passer le défaut : la fixture pose toujours
  // une priorité sélectionnée, donc aucun banc n'éprouvait le cas majoritaire
  // en production.

  it('statut Décision : « renseignée » quand une priorité est retenue', async () => {
    await rendreFiche({ runtime: 'ready' });

    const onglet = screen.getByRole('tab', { name: /Décision 21 j/i });
    await waitFor(() => expect(onglet.textContent).toContain('renseignée'));
  });

  it('LE RAIL NE DIT PLUS « renseignée » SUR UN ÉPISODE CONFIRMÉ SANS PRIORITÉ RETENUE', async () => {
    await rendreFiche({ runtime: 'ready', decision: 'sans_priorite' });

    const onglet = screen.getByRole('tab', { name: /Décision 21 j/i });
    await waitFor(() => expect(onglet.textContent).toContain('à traiter'));
    expect(onglet.textContent).not.toContain('renseignée');
    // Et la phase due redevient Décision : elle précède Actions dans le cycle,
    // donc la fiche s'ouvre sur le geste au lieu du refus qui en découle.
    expect(screen.getByRole('tab', { name: /Décision 21 j/i }).getAttribute('aria-selected')).toBe('true');
  });

  it('priorité non retenue : un bandeau permanent offre la sortie, et s’efface une fois sur place', async () => {
    await rendreFiche({ runtime: 'ready', decision: 'sans_priorite' });

    expect(await screen.findByText(/Priorité non retenue/i)).toBeTruthy();
    // La fiche s'ouvre DÉJÀ sur Décision (D5) : le raccourci se tait, comme le
    // bandeau bloqueur le fait sur sa propre phase.
    expect(screen.queryByRole('button', { name: 'Choisir la priorité' })).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: /Suivi/i }));
    const raccourci = screen.getByRole('button', { name: 'Choisir la priorité' });
    fireEvent.click(raccourci);
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: /Décision 21 j/i }).getAttribute('aria-selected')).toBe('true'));
  });

  it('statut Décision : une décision bloquée ne réclame pas un geste que l’écran n’offre pas', async () => {
    await rendreFiche({ runtime: 'ready', decision: 'bloquee' });

    const onglet = screen.getByRole('tab', { name: /Décision 21 j/i });
    await waitFor(() => expect(onglet.textContent).toContain('renseignée'));
    // Un seul bandeau parle, et c'est celui du bloqueur : deux annonceraient
    // deux prochaines étapes contradictoires.
    expect(screen.queryByText(/Priorité non retenue/i)).toBeNull();
    expect(screen.getByText(/Protocole bloqué/i)).toBeTruthy();
  });

  // D-279 : SANS CANDIDAT, OU SOUS RECUEIL INCOMPLET, LA PRIORITÉ POSÉE EST
  // DUE. Avant, le rail disait « renseignée » et la fiche « Protocole bloqué » :
  // le dossier restait sans protocole, sans geste pour en sortir.
  it.each(['sans_candidat', 'recueil_incomplet'] as const)(
    'statut Décision : %s — la priorité à poser est due, rien n’est « bloqué »',
    async (decision) => {
      await rendreFiche({ runtime: 'ready', decision });

      const onglet = screen.getByRole('tab', { name: /Décision 21 j/i });
      await waitFor(() => expect(onglet.textContent).toContain('à traiter'));
      expect(await screen.findByText(/Priorité non retenue/i)).toBeTruthy();
      expect(screen.queryByText(/Protocole bloqué/i)).toBeNull();
    },
  );

  it('statut Réévaluation : un T0 confirmé sans jalon mesuré ne vaut pas « renseignée »', async () => {
    await rendreFiche({ runtime: 'ready', trajectoire: 'cycleT0Seul' });

    const onglet = screen.getByRole('tab', { name: /Réévaluation/i });
    await waitFor(() => expect(onglet.textContent).toContain('à ouvrir'));
    expect(onglet.textContent).not.toContain('renseignée');
  });

  // ── « Suivi » part de la diffusion ([[D-255]], lot 4) ───────────────────
  // La route des check-ins rend un résumé sur tout dossier : le rail disait
  // « renseignée » sur un suivi qui n'avait jamais commencé.

  it('statut Suivi : sans diffusion, « à ouvrir » — et le panneau J21 dit pourquoi', async () => {
    await rendreFiche({ runtime: 'ready', trajectoire: 'cycleSansDiffusion', checkins: 'aucunPoint' });

    const onglet = screen.getByRole('tab', { name: /Suivi/i });
    await waitFor(() => expect(onglet.textContent).toContain('à ouvrir'));
    expect(onglet.textContent).not.toContain('renseignée');

    fireEvent.click(onglet);
    expect(await screen.findByText(/les points d’étape J7, J14 et J21 ne courent pas encore/i)).toBeTruthy();
    expect(screen.queryByText(/en attente du patient/i, { selector: 'li' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pivoter' })).toBeNull();
  });

  it('statut Suivi : protocole diffusé, aucun point rendu — « en attente du patient », pas « renseignée »', async () => {
    await rendreFiche({ runtime: 'ready', trajectoire: 'cycleT0Seul', checkins: 'aucunPoint' });

    const onglet = screen.getByRole('tab', { name: /Suivi/i });
    await waitFor(() => expect(onglet.textContent).toContain('en attente du patient'));
    expect(onglet.textContent).not.toContain('renseignée');
  });

  it('statut Suivi : « renseignée » dès qu’un point d’étape est rendu', async () => {
    await rendreFiche({ runtime: 'ready', trajectoire: 'cycleT0Seul', checkins: 'unPoint' });

    const onglet = screen.getByRole('tab', { name: /Suivi/i });
    await waitFor(() => expect(onglet.textContent).toContain('renseignée'));
  });

  it('statut Suivi : check-ins illisibles — « indéterminée », jamais « en attente du patient »', async () => {
    await rendreFiche({ runtime: 'ready', trajectoire: 'cycleT0Seul', checkins: 'erreur' });

    const onglet = screen.getByRole('tab', { name: /Suivi/i });
    await waitFor(() => expect(onglet.textContent).toContain('indéterminée'));
    expect(onglet.textContent).not.toContain('en attente du patient');
  });

  it('statut Suivi : trajectoire en lecture — « indéterminée », jamais « à ouvrir »', async () => {
    await rendreFiche({ runtime: 'ready', trajectoire: 'enVol', checkins: 'unPoint' });

    const onglet = screen.getByRole('tab', { name: /Suivi/i });
    await waitFor(() => expect(onglet.textContent).toContain('indéterminée'));
    expect(onglet.textContent).not.toContain('à ouvrir');
  });

  it('statut Réévaluation : « renseignée » quand un jalon post-T0 est réellement mesuré', async () => {
    await rendreFiche({ runtime: 'ready', trajectoire: 'cycleJ21Mesure' });

    const onglet = screen.getByRole('tab', { name: /Réévaluation/i });
    await waitFor(() => expect(onglet.textContent).toContain('renseignée'));
  });

  // ── Le résumé de la phase Réévaluation (audit 2026-09-02, lot 3) ─────────

  it('résumé de Réévaluation : un jalon non mesuré se dit « non mesuré » — jamais zéro, jamais une date', async () => {
    await rendreFiche({ runtime: 'ready', trajectoire: 'cycleT0Seul' });

    fireEvent.click(screen.getByRole('tab', { name: /Réévaluation/i }));
    const resume = await screen.findByRole('region', { name: 'Réévaluation — résumé du cycle' });
    expect(resume.textContent).toContain('Cycle T0');
    expect(resume.textContent).toContain('J21 — non mesuré');
    expect(resume.textContent).toContain('J42 — non mesuré');
    // DC-24 : l'absence n'est ni un zéro ni une valeur — et AUCUNE tendance
    // du momentum n'est restituée ici (le mot n'apparaît que dans le renvoi
    // vers l'onglet ; une surface qui restituerait la tendance devrait se
    // déclarer au garde D-106, elle n'a pas à exister).
    expect(resume.textContent).not.toMatch(/momentum (en )?(hausse|baisse|stable)/i);
    expect(resume.textContent).not.toMatch(/J21 — 0/);
    // Le renvoi vers le détail existe et ramène à l'onglet Trajectoire.
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir l’onglet Trajectoire' }));
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Trajectoire' }).getAttribute('aria-selected')).toBe('true'),
    );
  });

  it('résumé de Réévaluation : un jalon mesuré porte sa date, la discordance d’ordre se dit (DC-30)', async () => {
    await rendreFiche({ runtime: 'ready', trajectoire: 'discordant' });

    fireEvent.click(screen.getByRole('tab', { name: /Réévaluation/i }));
    const resume = await screen.findByRole('region', { name: 'Réévaluation — résumé du cycle' });
    expect(resume.textContent).toContain('J21 — mesuré le 22/06/2026');
    // Le doute se dit, il ne se tranche pas : la bannière DC-30 est rendue
    // mot pour mot comme dans TrajectoirePanel.
    expect(resume.textContent).toContain('Ordre des cycles à vérifier');
  });

  it('Réévaluation sous erreur runtime : aucun état vide affirmé, l’erreur prime (M3)', async () => {
    await rendreFiche({ runtime: 'unauthenticated' });

    fireEvent.click(screen.getByRole('tab', { name: /Réévaluation/i }));
    // L'erreur de session s'affiche (hors filtre de phase, M1) et l'on n'affirme
    // JAMAIS « pas d'épisode » quand l'état réel n'a pas pu être établi.
    await waitFor(() => expect(screen.getByText(/Votre session a expiré/i)).toBeTruthy());
    expect(screen.queryByText(/se construit après confirmation d’un épisode/i)).toBeNull();
    expect(screen.queryByText(/pas encore de cycle daté à afficher/i)).toBeNull();
    // Rail : statut « indéterminée », jamais « à ouvrir ».
    const onglet = screen.getByRole('tab', { name: /Réévaluation/i });
    expect(onglet.textContent).toContain('indéterminée');
    expect(onglet.textContent).not.toContain('à ouvrir');
  });

  it('demande de correction : le signal reste visible depuis un onglet non-cockpit (B2)', async () => {
    await rendreFiche({ assignationsModif: true });

    // Visible sur l'onglet cockpit par défaut…
    await waitFor(() => expect(screen.getByText(/1 demande de correction de questionnaire en attente/i)).toBeTruthy());

    // …et TOUJOURS visible une fois basculé sur « Les 12 besoins » (cockpit masqué).
    fireEvent.click(screen.getByRole('tab', { name: 'Les 12 besoins' }));
    await waitFor(() => expect(document.getElementById('panneau-cockpit')?.hasAttribute('hidden')).toBe(true));
    expect(screen.getByText(/1 demande de correction de questionnaire en attente/i)).toBeTruthy();

    // Le raccourci ramène au cockpit sur la phase Patient.
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir la phase Patient' }));
    await waitFor(() => expect(document.getElementById('panneau-cockpit')?.hasAttribute('hidden')).toBe(false));
    expect(screen.getByRole('tab', { name: /^1\. Patient/i }).getAttribute('aria-selected')).toBe('true');
  });

  // Le détail du blocage vit dans ProtocolMiniBuilder, phase Actions — or la
  // fiche s'ouvre sur Décision. Sans ce signal, le praticien ne peut pas savoir
  // qu'il est bloqué sans changer d'onglet au hasard.
  it('bloqueurs décisionnels : la fiche s’ouvre sur Actions (D5, bloqueur de sécurité) et le signal reste', async () => {
    await rendreFiche({ runtime: 'ready', decision: 'bloquee' });

    await waitFor(() => expect(screen.getByText(/Protocole bloqué — bloqueurs décisionnels à revoir/i)).toBeTruthy());
    // Règle D5, rang 1 : un bloqueur de sécurité prime sur tout — la fiche
    // atterrit directement sur la phase Actions qui le détaille.
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: /Actions/i }).getAttribute('aria-selected')).toBe('true'),
    );
    // Déjà sur place : le raccourci du bandeau n'a plus d'objet, le signal reste.
    expect(screen.queryByRole('button', { name: 'Ouvrir la phase Actions' })).toBeNull();
  });

  it('bloqueurs décisionnels : depuis un autre onglet, le raccourci ramène à la phase Actions', async () => {
    await rendreFiche({ runtime: 'ready', decision: 'bloquee' });
    await waitFor(() => expect(screen.getByText(/Protocole bloqué/i)).toBeTruthy());

    // Le praticien part consulter les besoins : le signal reste, avec son
    // raccourci — puis le raccourci s'efface une fois revenu sur Actions.
    fireEvent.click(screen.getByRole('tab', { name: 'Les 12 besoins' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir la phase Actions' }));
    expect(screen.getByRole('tab', { name: /Actions/i }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByRole('button', { name: 'Ouvrir la phase Actions' })).toBeNull();
    expect(screen.getByText(/Protocole bloqué/i)).toBeTruthy();
  });

  it('bloqueurs décisionnels : aucun signal quand la décision est actionnable', async () => {
    await rendreFiche({ runtime: 'ready', decision: 'actionnable' });

    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Cycle clinique' })).toBeTruthy());
    expect(screen.queryByText(/Protocole bloqué/i)).toBeNull();
  });

  // Même discipline que le rail des phases : tant que le runtime n'a pas
  // abouti, on n'affirme rien — ni « bloqué », ni « pas bloqué ».
  it('bloqueurs décisionnels : rien n’est affirmé quand le runtime est en erreur', async () => {
    await rendreFiche({ runtime: 'unauthenticated' });

    await waitFor(() => expect(screen.getByText(/Votre session a expiré/i)).toBeTruthy());
    expect(screen.queryByText(/Protocole bloqué/i)).toBeNull();
  });
});

describe('FichePatientPanel — deep-link ?onglet= (Fiche-trajectoire 5.0)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('`ongletInitial="trajectoire"` ouvre la fiche directement sur la trajectoire', async () => {
    stubFetch();
    render(
      <C5FeatureProvider enabled={false}>
        <FichePatientPanel idPatient="PAT001" ongletInitial="trajectoire" />
      </C5FeatureProvider>,
    );
    await waitFor(() => expect(screen.getAllByText('Sophie Nicola').length).toBeGreaterThan(0));

    const onglets = screen.getByRole('tablist', { name: 'Vues de la fiche patient' });
    expect(within(onglets).getByRole('tab', { name: 'Trajectoire' }).getAttribute('aria-selected')).toBe('true');
    // Le cockpit est masqué, le panneau trajectoire est monté.
    expect(document.getElementById('panneau-cockpit')?.hasAttribute('hidden')).toBe(true);
    await waitFor(() => expect(screen.getByText(/Fiche-trajectoire · identité patient durable/)).toBeTruthy());
    // Et le retour suit le point d'entrée : entré par la porte trajectoire,
    // on repart vers elle — plus jamais vers la liste héritage (audit
    // 2026-09-02).
    expect(screen.getByRole('link', { name: /Retour aux fiches-trajectoires/ })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Retour aux patients/ })).toBeNull();
  });

  it('l’onglet consulté se mémorise par patient et se restaure sans deep-link', async () => {
    stubFetch();
    const { unmount } = render(
      <C5FeatureProvider enabled={false}>
        <FichePatientPanel idPatient="PAT001" />
      </C5FeatureProvider>,
    );
    await waitFor(() => expect(screen.getAllByText('Sophie Nicola').length).toBeGreaterThan(0));

    fireEvent.click(screen.getByRole('tab', { name: 'Correspondance' }));
    unmount();

    render(
      <C5FeatureProvider enabled={false}>
        <FichePatientPanel idPatient="PAT001" />
      </C5FeatureProvider>,
    );
    await waitFor(() => expect(screen.getAllByText('Sophie Nicola').length).toBeGreaterThan(0));
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Correspondance' }).getAttribute('aria-selected')).toBe('true'),
    );
  });

  // T-60 (PRA-3b, D-488) : la route répond `reponses: []` avec un statut
  // d'erreur ; la liste vide le lisait comme un dossier sans réponse.
  it('ÉCHEC DE LECTURE DES RÉPONSES : T-60 et « Réessayer », jamais « Aucun questionnaire complété »', async () => {
    await rendreFiche({ reponsesEchecs: 1, phaseDemandee: 'donnees' });
    expect(
      await screen.findByText('Les questionnaires reçus n’ont pas pu être lus. Ce n’est pas un dossier sans réponse.'),
    ).toBeTruthy();
    expect(screen.queryByText('Aucun questionnaire complété pour ce patient.')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    const carte = await screen.findByText(/questionnaire\(s\) reçu\(s\)/);
    expect(screen.queryByText(/n’ont pas pu être lus\. Ce n’est pas un dossier sans réponse/)).toBeNull();
    // Le focus revient au contenu relu, pas au corps de la page.
    await waitFor(() => expect(document.activeElement).toBe(carte));
  });

  it('ÉCHEC DE LECTURE DES RÉPONSES : T-60 en tête du tiroir, la comparaison se tait', async () => {
    await rendreFiche({ reponsesEchecs: 1 });
    fireEvent.click(screen.getByRole('button', { name: /Détail des réponses/i }));
    const tiroir = await screen.findByRole('dialog');
    await waitFor(() =>
      expect(
        within(tiroir).getByText('Les questionnaires reçus n’ont pas pu être lus. Ce n’est pas un dossier sans réponse.'),
      ).toBeTruthy(),
    );
    expect(within(tiroir).queryByText('Aucun questionnaire complété pour ce patient.')).toBeNull();
    expect(within(tiroir).queryByRole('heading', { name: 'Deux passations comparées' })).toBeNull();
    expect(within(tiroir).getByRole('button', { name: 'Réessayer' })).toBeTruthy();
  });

  it('dimensions descriptives : le total et son interprétation restent affichés, détaillés et non remplacés', async () => {
    await rendreFiche({ reponses: 'dimensions' });
    fireEvent.click(screen.getByRole('button', { name: /Détail des réponses/i }));

    const ligne = (await screen.findByText('MMSE GRECO')).closest('tr')!;
    // Le total /30 et l'interprétation clinique sont la mesure : les dimensions
    // les détaillent, elles ne prennent jamais leur place. C'est exactement ce
    // que la clé `subScores` aurait cassé — six tirets à la place de
    // « Démence modérée », et plus de total nulle part.
    expect(within(ligne).getByText('18')).toBeTruthy();
    expect(within(ligne).getByText('Démence modérée')).toBeTruthy();
    // Sur la cellule entière, et non par match exact : un `queryByText('—')`
    // ne voit pas le tiret quand il est collé à un maximum (`—/10`).
    const celluleScore = ligne.querySelectorAll('td')[2];
    expect(celluleScore.textContent).toContain('18');
    expect(celluleScore.textContent).not.toContain('—');
    // Et le profil est bien lisible : un 18/30 par effondrement du rappel
    // n'oriente pas vers le même bilan qu'un 18/30 par désorientation.
    expect(within(ligne).getByText('Orientation')).toBeTruthy();
    expect(within(ligne).getByText('6/10')).toBeTruthy();
    expect(within(ligne).getByText('Rappel')).toBeTruthy();
    expect(within(ligne).getByText('0/3')).toBeTruthy();
  });

  it('dimensions : le profil survit aux deux formes dégradées — avec sous-scores, et sans score principal', async () => {
    await rendreFiche({ reponses: 'dimensions-degradees' });
    fireEvent.click(screen.getByRole('button', { name: /Détail des réponses/i }));

    // Co-présence avec des sous-scores : les deux découpages s'affichent.
    const ligneMixte = (await screen.findByText('Instrument à sous-scores ET dimensions')).closest('tr')!;
    expect(within(ligneMixte).getByText('Sous-échelle')).toBeTruthy();
    expect(within(ligneMixte).getByText('Dimension A')).toBeTruthy();
    expect(within(ligneMixte).getByText('5/8')).toBeTruthy();

    // Score principal absent : le tiret reste, les dimensions ne disparaissent pas avec lui.
    const ligneSansTotal = screen.getByText('Instrument à dimensions sans total').closest('tr')!;
    expect(within(ligneSansTotal).getByText('Dimension B')).toBeTruthy();
    expect(within(ligneSansTotal).getByText('3/4')).toBeTruthy();
  });

  it('sous-scores : la synthèse n’affiche pas la clause de détail déjà visible en colonnes', async () => {
    await rendreFiche({ reponses: 'subscores-detail' });
    fireEvent.click(screen.getByRole('button', { name: /Détail des réponses/i }));

    const ligneDetail = (await screen.findByText('Instrument à sous-scores avec détail global')).closest('tr')!;
    expect(ligneDetail.textContent).toContain('Résumé du score : Perturbation modérée');
    expect(ligneDetail.textContent).not.toContain('Détail —');
    expect(within(ligneDetail).getByText('Axe 1')).toBeTruthy();
    expect(within(ligneDetail).getByText('8/10')).toBeTruthy();

    const ligneRubriques = (await screen.findByText('Instrument à sous-scores avec rubriques à noter')).closest('tr')!;
    expect(ligneRubriques.textContent).toContain('Résumé du score : Perturbation modérée');
    expect(ligneRubriques.textContent).not.toContain('Rubriques à noter —');
    expect(within(ligneRubriques).getByText('Axe alpha')).toBeTruthy();
    expect(within(ligneRubriques).getByText('9/10')).toBeTruthy();
  });

  it('passation non interprétable : la ligne DIT pourquoi, au lieu de trois tirets muets', async () => {
    await rendreFiche({ reponses: 'non-interpretable' });
    fireEvent.click(screen.getByRole('button', { name: /Détail des réponses/i }));

    const ligne = (await screen.findByText('MFI-20 — Échelle multidimensionnelle de fatigue')).closest('tr')!;
    expect(ligne.textContent).toContain('Interprétation retirée');
    expect(ligne.textContent).toContain(MOTIF_TEST);
    // Le badge qualité doit porter la décision, PAS retomber sur « Historique »
    // — c'est le libellé que la ligne prendrait si l'on retirait le marquage,
    // et il ferait passer une passation invalide pour une passation ancienne.
    expect(within(ligne).getByText('Non interprétable')).toBeTruthy();
    expect(ligne.textContent).not.toContain('Historique');
  });

  it('enquête SIIN incomplète : le texte validé, ni score ni bande, catégories et manquants gardés ([[D-517]])', async () => {
    await rendreFiche({ reponses: 'siin-incomplete' });
    fireEvent.click(screen.getByRole('button', { name: /Détail des réponses/i }));

    const ligne = (await screen.findByText('Enquête alimentaire SIIN')).closest('tr')!;
    expect(within(ligne).getByText(TEXTE_ENQUETE_ALIMENTAIRE_INCOMPLETE)).toBeTruthy();
    expect(within(ligne).getByText('Petit-déjeuner')).toBeTruthy();
    expect(within(ligne).getByText('1 manquant(s)')).toBeTruthy();
    expect(ligne.textContent).not.toContain('/90');
  });

  it('contrôle négatif — un instrument courant ne gagne ni motif ni badge', async () => {
    // Sans lui, marquer inconditionnellement ferait passer le test ci-dessus au
    // vert.
    await rendreFiche({ reponses: 'dimensions' });
    fireEvent.click(screen.getByRole('button', { name: /Détail des réponses/i }));

    const ligne = (await screen.findByText('MMSE GRECO')).closest('tr')!;
    expect(ligne.textContent).not.toContain('Interprétation retirée');
    expect(ligne.textContent).not.toContain('Non interprétable');
    expect(within(ligne).getByText('Démence modérée')).toBeTruthy();
  });

  it('colonne Qualité : le badge dit que le SCORING est vérifié, jamais que l’instrument est validé', async () => {
    // D-036 (LOT-02) : « Certifié » se lisait comme une validation
    // psychométrique, que WellNeuro ne revendique pas (D-034). Le mapper est
    // gardé à part (`lib/certificationLibelles.guard.test.ts`) ; ce test-ci
    // prouve que l'ÉCRAN l'emploie — un mapper renommé qu'un composant
    // n'appellerait pas laisserait l'ancien libellé à l'affichage.
    await rendreFiche({ reponses: 'certification' });
    fireEvent.click(screen.getByRole('button', { name: /Détail des réponses/i }));

    const ligneDrive = (await screen.findByText('Instrument scoré sur grille Drive')).closest('tr')!;
    const badgeDrive = within(ligneDrive).getByText('Scoring vérifié (Drive)');
    expect(badgeDrive).toBeTruthy();
    // La COULEUR autant que le mot : un `variant` codé en dur ferait passer
    // « Scoring non vérifié » en vert sur une fiche patient sans que le libellé
    // change. Relevé en revue adversariale.
    expect(badgeDrive.getAttribute('data-variant')).toBe('success');

    // La source de la règle scorée reste nommée : le moteur EORTC suit le manuel
    // officiel, pas la grille Drive. Les deux libellés doivent différer à
    // l'écran, sinon la fiche cesse de dire d'où vient ce qui a été vérifié.
    const ligneEortc = screen.getByText('Instrument scoré sur le manuel officiel').closest('tr')!;
    expect(within(ligneEortc).getByText('Scoring vérifié (manuel EORTC)')).toBeTruthy();

    // Contrôle négatif : une source sans statut vérifié ne doit PAS hériter du
    // badge vert. Ce qu'il attrape, précisément, c'est un mapper dont la branche
    // par défaut aurait basculé côté `success` — les deux assertions ci-dessus
    // ne le verraient pas, puisqu'elles cherchent un texte exact et le
    // trouveraient encore.
    const ligneInconnu = screen
      .getByText('Instrument dont la règle scorée n’est pas vérifiée')
      .closest('tr')!;
    const badgeInconnu = within(ligneInconnu).getByText('Scoring non vérifié');
    expect(badgeInconnu).toBeTruthy();
    expect(badgeInconnu.getAttribute('data-variant')).toBe('neutral');
    expect(ligneInconnu.textContent).not.toContain('Scoring vérifié');
  });

  it('estOngletFiche : garde stricte du deep-link — toute valeur inconnue est refusée', () => {
    for (const valide of ['cockpit', 'besoins', 'alimentation', 'trajectoire', 'biologie', 'correspondance']) {
      expect(estOngletFiche(valide)).toBe(true);
    }
    expect(estOngletFiche('inconnu')).toBe(false);
    expect(estOngletFiche(undefined)).toBe(false);
    expect(estOngletFiche(42)).toBe(false);
  });

  it('estPhaseFiche : même garde stricte pour `?phase=`', () => {
    for (const valide of ['patient', 'donnees', 'comprehension', 'decision', 'actions', 'suivi', 'reevaluation']) {
      expect(estPhaseFiche(valide)).toBe(true);
    }
    expect(estPhaseFiche('cockpit')).toBe(false); // un onglet n'est pas une phase
    expect(estPhaseFiche(undefined)).toBe(false);
    expect(estPhaseFiche(42)).toBe(false);
  });

  it('compteRenduDemande : identifiant de la forme des routes biologie, sinon ignoré', () => {
    expect(compteRenduDemande('cmg1abc_DEF-2')).toBe('cmg1abc_DEF-2');
    expect(compteRenduDemande(['cr_1', 'cr_2'])).toBe('cr_1');
    expect(compteRenduDemande('')).toBeUndefined();
    expect(compteRenduDemande('cr 1')).toBeUndefined();
    expect(compteRenduDemande('../cr')).toBeUndefined();
    expect(compteRenduDemande('x'.repeat(65))).toBeUndefined();
    expect(compteRenduDemande(undefined)).toBeUndefined();
    expect(compteRenduDemande(42)).toBeUndefined();
  });
});

// Deep-link `?phase=` — un lien partageable vers une phase précise du rail.
// UNE OUVERTURE DE DOSSIER = UNE LECTURE DE TRAJECTOIRE. Les GET journalisent
// l'accès (`G-TRUST-04`) : deux lectures pour une ouverture inscrivaient deux
// accès au journal du dossier, là où le praticien n'a ouvert qu'une fois.
describe('FichePatientPanel — la trajectoire n’est lue qu’une fois', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it.each(['proposal', 'ready'] as const)(
    'la fiche lit la trajectoire une fois quand le runtime répond %s',
    async runtime => {
      const fetchMock = await rendreFiche({ runtime });

      if (runtime === 'proposal') {
        await screen.findByRole('heading', { name: 'Confirmation de l’épisode T0' });
      } else {
        // La route versions est appelée par le même effet que les ressources
        // annexes d'une carte `ready`. L'attendre prouve que cet effet a tourné,
        // sans temporisation arbitraire.
        await waitFor(() => expect(fetchMock.mock.calls.some(
          appel => String(appel[0]).includes('/api/praticien/protocoles/versions'),
        )).toBe(true));
      }

      const lectures = fetchMock.mock.calls
        .map(appel => String(appel[0]))
        .filter(url => url.includes('/api/praticien/trajectoire'));
      expect(lectures).toHaveLength(1);
    },
  );
});

describe('FichePatientPanel — phase demandée par lien', () => {
  // `cleanup` est enregistré PAR BLOC dans ce fichier, pas globalement (seul le
  // vidage de `localStorage` l'est) : sans ce rappel, la fiche du cas précédent
  // reste montée et `getByRole('tab')` en trouve deux.
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('la phase demandée PRIME sur la règle D5, qui en aurait choisi une autre', async () => {
    // `runtime: 'proposal'` = aucun épisode confirmé, donc décision exigible :
    // D5 ouvrirait la fiche sur « Décision 21 j ». Le lien demande « Suivi ».
    // Sans priorité, la phase demandée s'afficherait puis serait écrasée une
    // seconde plus tard, à l'établissement de l'état runtime — un lien partagé
    // montrerait alors autre chose que ce qu'il désigne.
    await rendreFiche({ runtime: 'proposal', phaseDemandee: 'suivi' });

    await waitFor(() =>
      expect(screen.getByRole('tab', { name: /Décision 21 j/i }).getAttribute('aria-selected')).toBe('false'),
    );
    expect(screen.getByRole('tab', { name: /Suivi/i }).getAttribute('aria-selected')).toBe('true');
  });

  it('la phase demandée n’est PAS mémorisée — un lien reçu ne réécrit pas l’habitude', async () => {
    // `choisirPhase` mémorise ; l'arrivée par lien, non. Un lien envoyé par un
    // confrère ouvre une vue, il ne change pas la phase par défaut du
    // destinataire sur ce dossier.
    await rendreFiche({ runtime: 'proposal', phaseDemandee: 'suivi' });
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: /Suivi/i }).getAttribute('aria-selected')).toBe('true'),
    );

    expect(window.localStorage.getItem('wn.fiche.derniere-phase.PAT001')).toBeNull();
  });

  it('une phase inconnue est ignorée : la règle D5 reprend la main', async () => {
    // La garde serveur ne passe jamais une valeur hors liste ; ce cas vérifie
    // le comportement du composant quand rien ne lui est demandé.
    await rendreFiche({ runtime: 'proposal' });

    await waitFor(() =>
      expect(screen.getByRole('tab', { name: /Décision 21 j/i }).getAttribute('aria-selected')).toBe('true'),
    );
  });
});

// Les demandes de correction étaient filtrées EN MÉMOIRE (dossier + statut de
// réponse) après la troncature à 40 de `GET /api/praticien/patients`, sur les
// assignations de tous les patients. Une demande hors des 40 assignations les
// plus récentes du cabinet n'apparaissait nulle part et n'était donc jamais
// débloquée — le questionnaire restait verrouillé côté patient, sans signal.
describe('FichePatientPanel — la demande de correction de l’OBJECTIF (2026-09-11)', () => {
  // `cleanup` PAR BLOC, convention de ce fichier : sans ce rappel, la fiche du
  // cas précédent reste montée et `getByRole('tab')` en trouve deux. Oublié à
  // l'écriture, retrouvé par neuf rouges d'un coup.
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const BANDEAU = /demande une correction de son objectif négocié/i;

  it('LE BANDEAU EST LÀ quand une demande attend', async () => {
    await rendreFiche({ phase3: 'demande-en-attente' });
    expect(await screen.findByText(BANDEAU)).toBeTruthy();
  });

  it('IL EST ABSENT quand rien n’attend — un cadre vide se lirait comme un signal', async () => {
    await rendreFiche({ phase3: 'complete' });
    await waitFor(() => expect(screen.getByRole('tab', { name: /^3\. Compréhension/i })).toBeTruthy());
    expect(screen.queryByText(BANDEAU)).toBeNull();
  });

  it('IL RESTE VISIBLE DEPUIS UN AUTRE ONGLET — sinon il n’est qu’un encart de plus', async () => {
    // C'est TOUT le point du bandeau hissé au niveau de la fiche : un praticien
    // qui travaille dans « Les 12 besoins » ne verrait jamais une demande
    // rangée dans la seule phase Compréhension.
    await rendreFiche({ phase3: 'demande-en-attente' });
    expect(await screen.findByText(BANDEAU)).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /^1\. Patient/i }));
    expect(screen.getByText(BANDEAU)).toBeTruthy();
  });

  it('IL MÈNE À LA PHASE COMPRÉHENSION, pas à la phase Patient', async () => {
    // L'homonyme du dessus — les réponses de questionnaire — mène à la phase
    // Patient et se règle par un DÉBLOCAGE. Confondre les deux enverrait le
    // praticien au mauvais endroit faire le mauvais geste.
    await rendreFiche({ phase3: 'demande-en-attente', phaseDemandee: 'patient' });
    expect(await screen.findByText(BANDEAU)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir la phase Compréhension' }));
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: /^3\. Compréhension/i }).getAttribute('aria-selected')).toBe('true'),
    );
  });

  it('SON LIBELLÉ EST DISTINCT DE L’HOMONYME — deux bandeaux jumeaux égareraient', async () => {
    await rendreFiche({ phase3: 'demande-en-attente', assignationsModif: true });
    expect(await screen.findByText(BANDEAU)).toBeTruthy();
    // Celui des questionnaires parle de DÉBLOCAGE ; celui-ci n'en parle pas.
    expect(screen.getByText(/en attente de déblocage/i)).toBeTruthy();
    const bandeau = screen.getByText(BANDEAU).textContent ?? '';
    expect(bandeau).not.toMatch(/déblocage/i);
  });

  it('AUCUN NOMBRE : une parole ne se compte pas', async () => {
    await rendreFiche({ phase3: 'demande-en-attente' });
    const bandeau = (await screen.findByText(BANDEAU)).textContent ?? '';
    for (const interdit of ['1 demande', '2 demandes', '(1)']) {
      expect(bandeau).not.toContain(interdit);
    }
  });

  it('LE RAIL NE DIT PLUS « renseignée » tant qu’une demande attend', async () => {
    await rendreFiche({ phase3: 'demande-en-attente' });
    const phase = await screen.findByRole('tab', { name: /^3\. Compréhension/i });
    expect(phase.textContent).not.toMatch(/renseignée/i);
  });

  it('et il la dit de nouveau dès que la demande est refermée', async () => {
    await rendreFiche({ phase3: 'complete' });
    const phase = await screen.findByRole('tab', { name: /^3\. Compréhension/i });
    await waitFor(() => expect(phase.textContent).toMatch(/renseignée/i));
  });

  it('UNE LECTURE EN ÉCHEC NE VAUT PAS « AUCUNE DEMANDE » — elle le dit', async () => {
    // Sans cette branche, l'absence de signal serait indiscernable d'une
    // absence de demande, et un patient attendrait une reformulation que
    // personne ne sait lui devoir.
    await rendreFiche({ phase3: 'erreur' });
    expect(await screen.findByText(/n’a pas pu être lu/i)).toBeTruthy();
    // Et le rail n'affirme rien.
    const phase = screen.getByRole('tab', { name: /^3\. Compréhension/i });
    expect(phase.textContent).toContain('indéterminée');
  });
});

describe('FichePatientPanel — demandes de correction (filtre serveur)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('les deux filtres partent au serveur, jamais après la troncature', async () => {
    const fetchMock = await rendreFiche({ assignationsModif: true });
    await waitFor(() => expect(screen.getByText(/1 demande de correction de questionnaire en attente/i)).toBeTruthy());

    const urls = urlsPatients(fetchMock);
    expect(urls.length).toBeGreaterThan(0);
    // La fiche lit DEUX listes par ce même point d'entrée : les demandes de
    // correction, et les questionnaires jamais remplis dont l'échéance est
    // passée. Les deux sont filtrées au serveur — c'est ce que ce test tient.
    const parStatut = new Map<string, URLSearchParams>();
    for (const url of urls) {
      const params = new URL(url, 'http://test.local').searchParams;
      expect(params.get('idPatient')).toBe('PAT001');
      parStatut.set(params.get('statutReponses') ?? '', params);
    }
    expect(parStatut.has('modification_demandee')).toBe(true);
    const echues = parStatut.get('non_rempli');
    expect(echues).toBeDefined();
    // L'échéance ne se recalcule pas dans l'écran : le filtre part au serveur.
    expect(echues!.get('echeanceDepassee')).toBe('1');
  });

  it('un échec de lecture n’est pas « aucune demande » — il le dit, et le rail n’affirme rien', async () => {
    await rendreFiche({ patients: 'erreur' });

    expect(await screen.findByText(/n’ont pas pu être lues/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Réessayer la lecture des corrections de questionnaire' })).toBeTruthy();
    // Sans cette discipline, le rail afficherait « renseignée » : une affirmation
    // d'absence alors que l'état réel n'a pas pu être établi.
    const patient = screen.getByRole('tab', { name: /^1\. Patient/i });
    expect(patient.textContent).toContain('indéterminée');
    expect(patient.textContent).not.toContain('renseignée');
  });

  it('« Réessayer » relance la lecture et lève le bandeau d’échec', async () => {
    const base = stubFetch({ assignationsModif: true });
    let appels = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: unknown) => {
        const url = String(input);
        if (url.includes('/api/praticien/patients')) {
          appels += 1;
          if (appels === 1) return Promise.reject(new Error('coupure réseau'));
        }
        return base(input);
      }),
    );

    render(
      <C5FeatureProvider enabled={false}>
        <FichePatientPanel idPatient="PAT001" />
      </C5FeatureProvider>,
    );
    expect(await screen.findByText(/n’ont pas pu être lues/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Réessayer la lecture des corrections de questionnaire' }));
    await waitFor(() => expect(screen.getByText(/1 demande de correction de questionnaire en attente/i)).toBeTruthy());
    expect(screen.queryByText(/n’ont pas pu être lues/i)).toBeNull();
  });

  it('une réponse tardive concernant l’autre dossier n’écrase pas celui affiché', async () => {
    // La garde de fraîcheur est seule à couvrir ce cas : le second filtrage
    // client se referme sur l'idPatient de SA requête, donc la réponse périmée
    // passe son propre filtre sans difficulté.
    const base = stubFetch();
    let appels = 0;
    let libererPremiere: (() => void) | null = null;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown) => {
        const url = String(input);
        if (!url.includes('/api/praticien/patients')) return base(input);
        const recherche = new URL(url, 'http://test.local').searchParams;
        // La fiche lit aussi les questionnaires échus par ce point d'entrée.
        // Ce test porte sur la garde de fraîcheur des CORRECTIONS : on ne
        // compte et ne retient que celles-là, sinon le compteur mesurerait les
        // deux lectures et le blocage tomberait sur la mauvaise.
        if (recherche.get('statutReponses') !== 'modification_demandee') return base(input);
        appels += 1;
        if (appels === 1) await new Promise<void>(resolve => { libererPremiere = resolve; });
        const cible = recherche.get('idPatient');
        const assignations = cible === 'PAT001' ? [ASSIGNATION_MODIF] : [];
        return {
          ok: true,
          status: 200,
          json: async () => ({
            assignations,
            assignationsMeta: {
              total: assignations.length,
              plafond: 40,
              statut: null,
              statutReponses: 'modification_demandee',
              idPatient: cible,
            },
          }),
        };
      }),
    );

    const { rerender } = render(
      <C5FeatureProvider enabled={false}>
        <FichePatientPanel idPatient="PAT001" />
      </C5FeatureProvider>,
    );
    await waitFor(() => expect(appels).toBe(1));

    // Le praticien ouvre un autre dossier avant que la première lecture aboutisse.
    rerender(
      <C5FeatureProvider enabled={false}>
        <FichePatientPanel idPatient="PAT002" />
      </C5FeatureProvider>,
    );
    await waitFor(() => expect(appels).toBe(2));
    expect(screen.queryByText(/demande de correction de questionnaire en attente/i)).toBeNull();

    // …puis la réponse du premier dossier arrive. Elle ne doit rien afficher :
    // ce serait la demande de correction d'un patient sur la fiche d'un autre,
    // avec son bouton « Débloquer ».
    await act(async () => {
      libererPremiere!();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.queryByText(/demande de correction de questionnaire en attente/i)).toBeNull();
  });

  it('la troncature est dite au lieu d’être tue', async () => {
    await rendreFiche({ assignationsModif: true, patients: 'tronque' });

    await waitFor(() => expect(screen.getByText(/1 demande de correction de questionnaire en attente/i)).toBeTruthy());
    expect(screen.getByText(/Liste tronquée/i)).toBeTruthy();
  });

  it('contrôle négatif — rien n’est dit d’une troncature quand le compte correspond', async () => {
    // Sans lui, afficher la mention inconditionnellement passerait au vert.
    await rendreFiche({ assignationsModif: true });

    await waitFor(() => expect(screen.getByText(/1 demande de correction de questionnaire en attente/i)).toBeTruthy());
    expect(screen.queryByText(/Liste tronquée/i)).toBeNull();
  });

  it('serveur qui ignore les paramètres : la ligne d’un autre dossier n’atteint pas l’écran', async () => {
    await rendreFiche({ assignationsModif: true, patients: 'filtresIgnores' });

    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Cycle clinique' })).toBeTruthy());
    expect(screen.queryByText(/demande de correction de questionnaire en attente/i)).toBeNull();
    // Et l'on n'affirme rien sur la troncature : les filtres n'ayant pas été
    // honorés, le `total` rendu ne parle pas du même ensemble que la liste.
    expect(screen.queryByText(/Liste tronquée/i)).toBeNull();
  });
});

// Garde d'identité du destinataire (LOT-06, relevé à la relecture de clôture).
//
// Le panneau d'orientation calcule ses recommandations sur `idPatient` ; le seul
// point d'écriture, lui, identifie le patient par son EMAIL. Les deux
// viennent de deux sources, et rien ne vérifiait qu'elles désignent le même
// dossier. Sur une navigation A→B, une réponse `equilibre` en retard laisse
// `data` sur A pendant que `idPatient` vaut déjà B : le questionnaire serait
// posé dans la file du patient précédent.
//
// LA GARDE RESTE, ET SON ENJEU A BAISSÉ (2026-08-06, LOT-02). Le geste
// n'envoie plus d'e-mail : il pose un brouillon, rattrapable depuis la
// Bibliothèque. Écrire dans le dossier du mauvais patient reste néanmoins une
// écriture dans le mauvais dossier — la garde ne se relâche pas pour autant.
describe('FichePatientPanel — destinataire de l’ajout à la file depuis l’orientation', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('propose l’ajout à la file quand le dossier chargé EST le patient affiché', async () => {
    stubFetch({ orientation: 'actif' });
    render(
      <C5FeatureProvider enabled={false}>
        <FichePatientPanel idPatient="PAT001" ongletInitial="trajectoire" />
      </C5FeatureProvider>,
    );

    expect(await screen.findByRole('button', { name: /ajouter à la file d’envoi/i })).toBeTruthy();
  });

  it('retire le bouton quand le dossier chargé n’est PAS le patient affiché', async () => {
    // Le stub rend toujours PAT001 : rendre la fiche de PAT002 simule exactement
    // la fenêtre où `data` porte encore le dossier précédent.
    stubFetch({ orientation: 'actif' });
    render(
      <C5FeatureProvider enabled={false}>
        <FichePatientPanel idPatient="PAT002" ongletInitial="trajectoire" />
      </C5FeatureProvider>,
    );

    // La recommandation s'affiche — elle est en lecture seule et sans danger.
    await screen.findByRole('region', { name: 'Orientation des explorations' });
    // Le geste sortant, lui, disparaît plutôt que de viser le mauvais patient.
    expect(screen.queryByRole('button', { name: /ajouter à la file d’envoi/i })).toBeNull();
  });
});

// LE RENDU, PAS SEULEMENT L'ATTRIBUT — [[D-106]], `DC-22`, LOT-07.
//
// `natureIndiceGlobal.guard.test.ts` garde que la mention est PASSÉE à la jauge
// du total. Il lit du texte : il ne peut pas savoir si `ObjetGauge` la rend.
// Sans les cas ci-dessous, supprimer le `<span>` qui l'affiche laisserait tout
// au vert — la doctrine serait déclarée dans le code et absente de l'écran.
describe('FichePatientPanel — le total dit sa nature à l’écran', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  /** La grille des objets vit dans un tiroir Radix : son contenu n'existe dans
   *  le DOM qu'une fois le déclencheur ouvert. */
  async function ouvrirTiroirObjets() {
    await rendreFiche();
    fireEvent.click(screen.getByRole('button', { name: /Objets cliniques & momentum/i }));
    await screen.findByText('Indice global');
  }

  it('affiche la mention de nature à côté de l’indice global', async () => {
    await ouvrirTiroirObjets();

    // La valeur de la fixture (62) et sa nature coexistent : c'est tout l'objet
    // de l'arbitrage — le chiffre reste, il ne passe plus pour un score.
    expect(screen.getByText('62')).toBeTruthy();
    expect(screen.getAllByText('Repère de suivi, pas un score clinique').length).toBeGreaterThan(0);
  });

  it('dit sur combien de besoins l’indice global est établi ([[D-329]] §3)', async () => {
    await ouvrirTiroirObjets();
    // Borné au tiroir : le bouton « Les 12 besoins » porte le même compte ([[D-352]] §1).
    expect(within(screen.getByRole('dialog')).getByText('Calculé sur 8 besoins mesurés sur 12')).toBeTruthy();
  });

  it('indice global non calculable : ni chiffre ni base, la tuile dit « Non mesuré »', async () => {
    await rendreFiche({ indiceGlobalNul: true });
    fireEvent.click(screen.getByRole('button', { name: /Objets cliniques & momentum/i }));
    await screen.findByText('Indice global');
    expect(within(screen.getByRole('dialog')).queryByText(/^Calculé sur/)).toBeNull();
    // Le libellé à zéro ([[D-352]] §4) ne commence pas par « Calculé » : il est
    // exclu à part, la jauge sans total n'affiche aucune base.
    expect(within(screen.getByRole('dialog')).queryByText('Non calculé : aucun besoin mesuré')).toBeNull();
    expect(screen.getByText('Indice global').parentElement?.textContent).toContain('Non mesuré');
  });

  it('ne rend aucune mention sur un objet non mesuré', async () => {
    await ouvrirTiroirObjets();

    // `stabiliteMetabolique` et `clarte` valent `null` dans la fixture : leur
    // tuile dit « Non mesuré » et n'a aucune nature à démentir.
    const nonMesures = screen.getAllByText('Non mesuré');
    expect(nonMesures.length).toBeGreaterThan(0);
    for (const tuile of nonMesures) {
      expect(tuile.parentElement?.textContent).not.toContain('pas un score clinique');
    }
  });
});

// [[D-333]] §3, J1-cockpit-a : les trois autres objets disent leur nature à
// l'écran, et la stabilité sa tolérance — le garde de nature lit les attributs,
// ces cas lisent le rendu.
describe('FichePatientPanel — stabilité, réserve et clarté disent leur nature', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  async function ouvrirTiroir(options: Options = {}) {
    await rendreFiche(options);
    fireEvent.click(screen.getByRole('button', { name: /Objets cliniques & momentum/i }));
    await screen.findByText('Indice global');
  }

  it('la réserve d’adaptation affichée porte la mention de nature', async () => {
    await ouvrirTiroir();
    // Indice global (62) et réserve (48) : deux chiffres, deux mentions ; la
    // stabilité et la clarté, non mesurées, n'en portent aucune.
    expect(screen.getByText('48')).toBeTruthy();
    expect(screen.getAllByText('Repère de suivi, pas un score clinique')).toHaveLength(2);
  });

  it('la clarté affichée porte la mention de nature', async () => {
    await ouvrirTiroir({ clarteMesuree: true });
    expect(screen.getByText('57')).toBeTruthy();
    // Indice global, réserve et clarté : trois chiffres, trois mentions.
    expect(screen.getAllByText('Repère de suivi, pas un score clinique')).toHaveLength(3);
  });

  it('stabilité non mesurée : ni motif ni sources', async () => {
    await ouvrirTiroir();
    expect(screen.queryByText('Poids égal : motif déclaré, sans source (D-463)')).toBeNull();
    expect(screen.queryByText(/Q_INF_0/)).toBeNull();
  });

  it('une source présente : le motif, la source présente et celle qui manque', async () => {
    await ouvrirTiroir({ stabilite: 'q1' });
    expect(screen.getByText('75')).toBeTruthy();
    expect(screen.getAllByText('Repère de suivi, pas un score clinique')).toHaveLength(3);
    expect(screen.getByText('Poids égal : motif déclaré, sans source (D-463)')).toBeTruthy();
    expect(
      screen.getByText('Sur Hyperexcitabilité SIIN (Q_INF_01) seule ; manque Magnésium / spasmophilie SIIN (Q_INF_02)'),
    ).toBeTruthy();
    expect(screen.queryByText(/deux instruments/i)).toBeNull();
  });

  it('champ des sources absent : dit « Sources indisponibles », jamais une liste vide', async () => {
    await ouvrirTiroir({ stabilite: 'sansChamp' });
    expect(screen.getByText('75')).toBeTruthy();
    expect(screen.getByText('Poids égal : motif déclaré, sans source (D-463)')).toBeTruthy();
    expect(screen.getByText('Sources indisponibles')).toBeTruthy();
  });

  it('deux sources présentes : le motif et la moyenne à poids égal nommée', async () => {
    await ouvrirTiroir({ stabilite: 'deux' });
    expect(screen.getByText('63')).toBeTruthy();
    expect(screen.getByText('Poids égal : motif déclaré, sans source (D-463)')).toBeTruthy();
    expect(
      screen.getByText(
        'Moyenne à poids égal : Hyperexcitabilité SIIN (Q_INF_01) et Magnésium / spasmophilie SIIN (Q_INF_02)',
      ),
    ).toBeTruthy();
  });
});

// [[D-333]] §2 règle 1, J1-cockpit-b : chaque chiffre ouvre sa provenance
// datée d'un geste ; sans elle, il ne s'affiche pas. Q9 : le plafond se dit
// sans besoin ni valeur avant plafond.
describe('FichePatientPanel — provenance datée de chaque chiffre', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  async function ouvrirTiroir(options: Options = {}) {
    await rendreFiche(options);
    fireEvent.click(screen.getByRole('button', { name: /Objets cliniques & momentum/i }));
    await screen.findByText('Indice global');
  }

  it('un geste « Source » par chiffre affiché, et seulement par chiffre affiché', async () => {
    await ouvrirTiroir();
    // Indice global (62) et réserve (48) : deux chiffres, deux gestes ; la
    // stabilité, la clarté et le momentum, non mesurés, n'en ont pas.
    expect(screen.getAllByText('Source')).toHaveLength(2);
  });

  it('le geste ouvre les questionnaires lus, leur date et la version du calcul', async () => {
    await ouvrirTiroir();
    const geste = screen.getAllByText('Source')[0];
    expect(geste.tagName).toBe('SUMMARY');
    // Le nom accessible dit de quel chiffre il s'agit.
    expect(geste.getAttribute('aria-label')).toBe('Source — Indice global');
    const detail = geste.closest('details');
    expect(detail?.textContent).toContain('Questionnaire : Q_NEU_11 (réponse du 01/10/2026)');
    expect(detail?.textContent).toContain('Version du calcul : v15');
  });

  it('une formule sans version le dit, sans en emprunter une', async () => {
    await ouvrirTiroir({ stabilite: 'q1' });
    expect(screen.getByText('Questionnaire : Q_INF_01 (réponse du 02/10/2026)')).toBeTruthy();
    expect(screen.getByText('Formule non versionnée')).toBeTruthy();
  });

  it('sans provenance (ancien conteneur) : aucun chiffre, « Source non enregistrée » à sa place', async () => {
    await ouvrirTiroir({ provenanceAbsente: true });
    expect(screen.queryByText('62')).toBeNull();
    expect(screen.queryByText('48')).toBeNull();
    expect(screen.getAllByText('Source non enregistrée')).toHaveLength(2);
    // Ce qui n'est pas mesuré le reste : les deux états ne se confondent pas.
    expect(screen.getAllByText('Non mesuré').length).toBeGreaterThan(0);
    expect(screen.queryByText('Source')).toBeNull();
  });

  it('plafond appliqué : la mention seule, sous l’indice global (Q9)', async () => {
    await ouvrirTiroir({ plafondApplique: true });
    const mention = screen.getByText('Plafond appliqué (règle des fondations critiques, D-106)');
    expect(mention.parentElement?.textContent).toContain('Indice global');
  });

  it('plafond non appliqué : aucune mention', async () => {
    await ouvrirTiroir();
    expect(screen.queryByText(/Plafond appliqué/)).toBeNull();
  });

  it('momentum : l’écart et ses deux jalons datés', async () => {
    await ouvrirTiroir({ momentum: 'avecProvenance' });
    expect(screen.getByText('Momentum').parentElement?.textContent).toContain('+4');
    expect(
      screen.getByText("Écart de l'indice global entre l'état au T0 (01/08/2026) et l'état au J21 (22/08/2026)"),
    ).toBeTruthy();
  });

  it('momentum sans provenance : ni écart ni tendance, « Source non enregistrée »', async () => {
    await ouvrirTiroir({ momentum: 'sansProvenance' });
    expect(screen.getByText('Momentum').parentElement?.textContent).toContain('Source non enregistrée');
    expect(screen.queryByText('hausse')).toBeNull();
  });
});

describe('FichePatientPanel — jamais rempli, échéance dépassée', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  /*
   * L'ANGLE MORT QUE CE LOT FERME. Le portail refuse la saisie dès l'échéance
   * passée, et n'en exempte que trois statuts dont `deverrouille`. Le geste de
   * déblocage existait déjà côté API ; l'écran ne l'offrait qu'aux demandes de
   * CORRECTION. Un questionnaire simplement jamais rempli et échu n'entrait
   * dans aucune liste : aucun bouton nulle part, et un patient bloqué sans que
   * rien ne le signale. Constaté en production le 2026-09-12.
   */
  it('le questionnaire échu apparaît, avec sa date et son bouton', async () => {
    await rendreFiche({ assignationEchue: true, phaseDemandee: 'patient' });

    const ligne = await screen.findByText(/Jamais rempli, échéance dépassée/i);
    expect(ligne.textContent).toContain('Échelle de Bristol');
    // La date est ÉCRITE, pas recalculée : c'est le serveur qui a jugé.
    expect(screen.getByText(/À rendre avant le 2026-08-01/i)).toBeTruthy();
    const section = screen.getByRole('region', {
      name: /Questionnaires jamais remplis dont l’échéance est dépassée/i,
    });
    expect(within(section).getByRole('button', { name: 'Débloquer' })).toBeTruthy();
  });

  it('débloquer retire la ligne — le même geste que pour une correction', async () => {
    await rendreFiche({ assignationEchue: true, phaseDemandee: 'patient' });
    const section = await screen.findByRole('region', {
      name: /Questionnaires jamais remplis dont l’échéance est dépassée/i,
    });

    fireEvent.click(within(section).getByRole('button', { name: 'Débloquer' }));
    await waitFor(() =>
      expect(screen.queryByText(/Jamais rempli, échéance dépassée/i)).toBeNull(),
    );
  });

  // [[D-422]] §2 : le refus de la route s'affiche tel qu'elle l'écrit, et la
  // ligne reste — sans lui, le bouton revenait sans rien dire.
  it('un déblocage refusé laisse la ligne et dit le motif de la route', async () => {
    const motif =
      'Le suivi de ce dossier est clôturé : aucun questionnaire ne peut être assigné, aucun document de suivi envoyé. Rouvrez le suivi pour reprendre.';
    await rendreFiche({
      assignationEchue: true,
      phaseDemandee: 'patient',
      deblocageRefuse: { reason: 'dossier_cloture', error: motif },
    });
    const section = await screen.findByRole('region', {
      name: /Questionnaires jamais remplis dont l’échéance est dépassée/i,
    });

    fireEvent.click(within(section).getByRole('button', { name: 'Débloquer' }));
    const alerte = await within(section).findByRole('alert');
    expect(alerte.textContent).toBe(motif);
    expect(within(section).getByText(/Jamais rempli, échéance dépassée/i)).toBeTruthy();
    expect(within(section).getByRole('button', { name: 'Débloquer' })).toBeTruthy();
  });

  // L'enjeu accepté de [[D-422]] §2 : sur un suivi clos, une demande de
  // correction ne se débloque plus — le dossier le dit.
  it('une demande de correction refusée dit le motif sous sa ligne', async () => {
    await rendreFiche({
      assignationsModif: true,
      phaseDemandee: 'patient',
      deblocageRefuse: { reason: 'dossier_cloture', error: 'Motif de la route.' },
    });
    const section = await screen.findByRole('region', {
      name: /Demandes de correction de questionnaire en attente/i,
    });
    fireEvent.click(within(section).getByRole('button', { name: 'Débloquer' }));
    expect((await within(section).findByRole('alert')).textContent).toBe('Motif de la route.');
  });

  it('un serveur muet : « le serveur n’a pas répondu »', async () => {
    await rendreFiche({ assignationEchue: true, phaseDemandee: 'patient', deblocageRefuse: 'reseau' });
    const section = await screen.findByRole('region', {
      name: /Questionnaires jamais remplis dont l’échéance est dépassée/i,
    });
    fireEvent.click(within(section).getByRole('button', { name: 'Débloquer' }));
    expect((await within(section).findByRole('alert')).textContent).toBe(
      'Déblocage impossible : le serveur n’a pas répondu.',
    );
  });

  it('contrôle négatif — un déblocage réussi n’affiche aucun refus', async () => {
    await rendreFiche({ assignationEchue: true, phaseDemandee: 'patient' });
    const section = await screen.findByRole('region', {
      name: /Questionnaires jamais remplis dont l’échéance est dépassée/i,
    });
    fireEvent.click(within(section).getByRole('button', { name: 'Débloquer' }));
    await waitFor(() =>
      expect(screen.queryByText(/Jamais rempli, échéance dépassée/i)).toBeNull(),
    );
    expect(screen.queryByText(/Déblocage impossible/i)).toBeNull();
  });

  // [[D-427]] : sur un suivi clôturé, « Débloquer » est grisé et le refus est
  // écrit d'emblée sous la ligne, sans clic — dans les deux blocs.
  const SUIVI_CLOS = { suiviClotureLe: '2026-10-01T10:00:00.000Z' };
  const BLOCS = [
    { nom: 'échues', options: { assignationEchue: true }, region: /Questionnaires jamais remplis dont l’échéance est dépassée/i },
    { nom: 'corrections', options: { assignationsModif: true }, region: /Demandes de correction de questionnaire en attente/i },
  ] as const;

  for (const bloc of BLOCS) {
    it(`suivi clôturé, bloc ${bloc.nom} : bouton grisé et motif écrit d’emblée`, async () => {
      const fetchMock = await rendreFiche({ ...bloc.options, dossier: SUIVI_CLOS, phaseDemandee: 'patient' });
      const section = await screen.findByRole('region', { name: bloc.region });
      const motif = await within(section).findByText(MESSAGE_DOSSIER_CLOS);
      const bouton = within(section).getByRole('button', { name: 'Débloquer' }) as HTMLButtonElement;
      expect(bouton.disabled).toBe(true);
      expect(bouton.getAttribute('aria-describedby')).toBe(motif.id);
      // Aucun déblocage ne part : le bouton grisé n'appelle pas la route.
      fireEvent.click(bouton);
      expect(
        fetchMock.mock.calls.some(appel => ((appel as unknown[])[1] as RequestInit | undefined)?.method === 'PATCH'),
      ).toBe(false);
    });

    it(`contrôle négatif — suivi ouvert, bloc ${bloc.nom} : bouton actif, aucun motif`, async () => {
      await rendreFiche({ ...bloc.options, phaseDemandee: 'patient' });
      const section = await screen.findByRole('region', { name: bloc.region });
      const bouton = within(section).getByRole('button', { name: 'Débloquer' }) as HTMLButtonElement;
      expect(bouton.disabled).toBe(false);
      expect(bouton.getAttribute('aria-describedby')).toBeNull();
      expect(within(section).queryByText(MESSAGE_DOSSIER_CLOS)).toBeNull();
    });
  }

  // [[D-427]] §2 : seul le suivi clôturé grise le bouton. Un dossier désactivé
  // non clos, ou une fiche pas encore lue, le gardent offert — la route refuse.
  it('dossier désactivé non clos : bouton actif, aucun motif d’emblée', async () => {
    await rendreFiche({ assignationEchue: true, dossier: { actif: 'NON', suiviClotureLe: null }, phaseDemandee: 'patient' });
    await screen.findByText(/dossier inactif/i);
    const section = screen.getByRole('region', { name: BLOCS[0].region });
    const bouton = within(section).getByRole('button', { name: 'Débloquer' }) as HTMLButtonElement;
    expect(bouton.disabled).toBe(false);
    expect(within(section).queryByText(MESSAGE_DOSSIER_CLOS)).toBeNull();
  });

  it('fiche du dossier illisible : bouton offert, aucun motif d’emblée', async () => {
    await rendreFiche({ assignationEchue: true, dossier: 'absent', phaseDemandee: 'patient' });
    const section = await screen.findByRole('region', { name: BLOCS[0].region });
    await waitFor(() =>
      expect(screen.getAllByRole('alert').some(a => /n’a pas pu être lue/i.test(a.textContent ?? ''))).toBe(true),
    );
    const bouton = within(section).getByRole('button', { name: 'Débloquer' }) as HTMLButtonElement;
    expect(bouton.disabled).toBe(false);
    expect(within(section).queryByText(MESSAGE_DOSSIER_CLOS)).toBeNull();
  });

  // [[D-422]] §1, en défense : un serveur antérieur au lot servirait encore
  // l'annulée ; l'écran ne l'offre pas au déblocage.
  it('une annulée servie par le serveur n’entre pas au bloc des échues', async () => {
    await rendreFiche({ assignationEchue: 'annulee', phaseDemandee: 'patient' });
    await waitFor(() => expect(screen.getAllByText('Sophie Nicola').length).toBeGreaterThan(0));
    expect(screen.queryByText(/Jamais rempli, échéance dépassée/i)).toBeNull();
  });

  it('contrôle négatif — rien ne s’affiche quand le dossier n’a aucun échu', async () => {
    // Sans lui, afficher le bloc inconditionnellement passerait au vert.
    await rendreFiche({ phaseDemandee: 'patient' });
    await waitFor(() => expect(screen.getAllByText('Sophie Nicola').length).toBeGreaterThan(0));
    expect(screen.queryByText(/Jamais rempli, échéance dépassée/i)).toBeNull();
  });

  it('un serveur qui n’écho PAS le filtre : on n’affiche rien, et on le dit', async () => {
    // LE cas dangereux. Sans écho, la réponse porte TOUTES les assignations non
    // remplies du dossier, échues ou non — offrir « Débloquer » dessus
    // rouvrirait des questionnaires dont l'échéance court encore. L'écran ne
    // peut pas trancher lui-même : `isDeadlineExpired` lit une date sans
    // fuseau, donc à l'heure du NAVIGATEUR, et le serveur a déjà tranché
    // autrement. On préfère ne rien afficher.
    // `stubFetch` pose LUI-MÊME le global : l'appeler dans le repli le
    // réinstallerait au premier appel non intercepté, et cette surcharge
    // disparaîtrait avant d'avoir servi. On le construit une fois, avant.
    const base = stubFetch();
    vi.stubGlobal(
      'fetch',
      vi.fn((input: unknown) => {
        const url = String(input);
        if (url.includes('/api/praticien/patients') && url.includes('echeanceDepassee=1')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () =>
              Promise.resolve({
                assignations: [ASSIGNATION_ECHUE],
                // Serveur antérieur au SEUL paramètre d'échéance : il écho
                // bien le dossier et le statut — c'est `echeanceDepassee` qui
                // manque, et lui seul. Un stub qui n'échoerait RIEN laisserait
                // passer une régression sur cette vérification-là : les autres
                // clés suffiraient à faire échouer le contrôle.
                assignationsMeta: {
                  total: 1,
                  plafond: 40,
                  statut: null,
                  statutReponses: 'non_rempli',
                  idPatient: 'PAT001',
                },
              }),
          });
        }
        return base(input);
      }),
    );
    render(
      <C5FeatureProvider enabled={false}>
        <FichePatientPanel idPatient="PAT001" phaseDemandee="patient" />
      </C5FeatureProvider>,
    );

    expect(await screen.findByText(/n’ont pas pu être lus/i)).toBeTruthy();
    expect(screen.queryByText(/Jamais rempli, échéance dépassée/i)).toBeNull();
  });

  it('une lecture en échec n’est jamais rendue comme « aucun »', async () => {
    await rendreFiche({ patients: 'erreur', phaseDemandee: 'patient' });
    // Le message des questionnaires échus, et non celui de l'encart « Documents
    // remis » ([[D-297]] §5), qui partage la même phase.
    expect(await screen.findByText(/questionnaires échus n’ont pas pu être lus/i)).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Réessayer la lecture des questionnaires échus' }),
    ).toBeTruthy();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// LE COMPTE DES ENVOIS EN PHASE « DONNÉES FIABLES » — demande propriétaire du
// 2026-09-12, sur un dossier réel.
//
// L'écran annonçait « 9 questionnaire(s) reçu(s) » et rien d'autre. Neuf sur
// combien ? Un dossier à qui il manquait un questionnaire du rideau T0 — donc
// dont l'ancre était inconfirmable — se lisait exactement comme un dossier
// complet. Les bancs ci-dessous tiennent les quatre états : rideau complet,
// rideau incomplet, liste tronquée, liste absente.
// ─────────────────────────────────────────────────────────────────────────────
describe('FichePatientPanel — le compte des envois', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('compte les rendus sur les assignés, et dit que le rideau T0 est complet', async () => {
    await rendreFiche({ phaseDemandee: 'donnees' });

    expect(await screen.findByText(/4 rendus sur 5/)).toBeTruthy();
    expect(screen.getByText(/1 en attente/)).toBeTruthy();
    // L'inverse se dit AUSSI, et c'est la moitié de la demande : un envoi qui
    // attend sans bloquer l'ancre doit se lire comme tel, sinon le praticien
    // suppose un blocage et attend pour rien.
    expect(screen.getByText(/rideau T0 est complet/)).toBeTruthy();
    expect(screen.queryByText(/ancre T0 ne peut pas être confirmée/)).toBeNull();
  });

  it('nomme l’envoi du rideau T0 qui empêche de confirmer l’ancre, avec son âge', async () => {
    await rendreFiche({ phaseDemandee: 'donnees', envois: 'rideauIncomplet' });

    expect(await screen.findByText(/ancre T0 ne peut pas être confirmée/)).toBeTruthy();
    // L'identifiant et l'âge vivent sur la LIGNE de l'envoi depuis que la liste
    // existe (2026-09-13) : le verdict compte, la liste nomme, et c'est sur
    // cette ligne que se trouve le bouton d'annulation.
    const ligne = screen.getByText('Q_ALI_01').closest('li');
    expect(ligne).not.toBeNull();
    // La date d'abord, le nombre de jours ensuite — et le nombre n'est pas
    // arrondi à zéro : quatre jours d'attente doivent se voir.
    expect(ligne?.textContent).toContain('(4 j)');
    // L'annulée sort du dénominateur — 3 rendus sur 4, pas sur 5 — et elle est
    // dite à part plutôt que passée sous silence.
    expect(screen.getByText(/3 rendus sur 4/)).toBeTruthy();
    expect(screen.getByText(/1 annulé, hors compte/)).toBeTruthy();
  });

  it('une liste tronquée ne produit AUCUN compte, et le dit', async () => {
    // Un compte tiré d'une liste plafonnée serait faux vers le bas : c'est le
    // défaut que les trois filtres serveur de cette route ont déjà corrigé
    // trois fois. On ne le reproduit pas d'un quatrième côté.
    await rendreFiche({ phaseDemandee: 'donnees', envois: 'tronque' });

    expect(await screen.findByText(/plus d’envois que la liste n’en rend/)).toBeTruthy();
    expect(screen.queryByText(/rendus sur/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Réessayer la lecture des envois' })).toBeTruthy();
  });

  it('un serveur qui n’écho pas l’absence de filtre : aucun compte, et on le dit', async () => {
    await rendreFiche({ phaseDemandee: 'donnees', envois: 'filtreIgnore' });

    expect(await screen.findByText(/compte des envois est inconnu/)).toBeTruthy();
    expect(screen.queryByText(/rendus sur/)).toBeNull();
  });

  it('une lecture en échec ne rend jamais un compte de zéro', async () => {
    await rendreFiche({ phaseDemandee: 'donnees', patients: 'erreur' });

    expect(await screen.findByText(/compte des envois est inconnu/)).toBeTruthy();
    expect(screen.queryByText(/rendus sur/)).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// LE STATUT DE LA PHASE 2 SUIT LE RIDEAU T0 — arbitrage praticien du
// 2026-09-13.
//
// Le rail marquait « renseignée » dès qu'une passation existait. Un dossier à
// qui il manquait un questionnaire du rideau — donc dont l'ancre était
// inconfirmable — portait la même pastille verte qu'un dossier complet, à trois
// centimètres d'un compte qui disait l'inverse. Le critère est désormais celui
// de `preconditionsT0`, remonté du serveur et jamais recalculé ici.
// ─────────────────────────────────────────────────────────────────────────────
describe('FichePatientPanel — le statut de « Données fiables »', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const ongletDonnees = () => screen.getByRole('tab', { name: /Données fiables/i });

  it('rideau complet et cotable : « renseignée »', async () => {
    await rendreFiche({ runtime: 'proposal', rideau: 'satisfait' });
    expect(ongletDonnees().textContent).toMatch(/renseignée/i);
  });

  it('rideau incomplet : « en attente du patient », même avec des passations reçues', async () => {
    // LE CAS QUI A MOTIVÉ L'ARBITRAGE. Les fixtures servent quatre passations
    // rendues : l'ancien critère aurait dit « renseignée ».
    await rendreFiche({ runtime: 'proposal', rideau: 'incomplet' });
    expect(ongletDonnees().textContent).toMatch(/en attente du patient/i);
    expect(ongletDonnees().textContent).not.toMatch(/renseignée/i);
  });

  it('aucun envoi jamais posé : « à ouvrir », et surtout pas « en attente du patient »', async () => {
    // Cinq dossiers sur douze en production au 2026-09-12 : créés, zéro
    // assignation. Le geste attendu est PRATICIEN — reprocher l'attente au
    // patient nommerait l'acteur opposé, le défaut même que la
    // requalification de « Compréhension » a corrigé le 2026-09-10.
    await rendreFiche({ runtime: 'proposal', rideau: 'incomplet', envois: 'aucun' });
    expect(ongletDonnees().textContent).toMatch(/à ouvrir/i);
    expect(ongletDonnees().textContent).not.toMatch(/en attente du patient/i);
  });

  it('rideau satisfait SANS aucune assignation : « renseignée », pas « à ouvrir »', async () => {
    // L'ORDRE DES TESTS EST LE SUJET. « Rien d'envoyé » ne se demande qu'APRÈS
    // le verdict : sinon un dossier dont le rideau est pourtant satisfait
    // s'afficherait « à ouvrir ». La production ne fabrique pas cet état — les
    // fixtures si, en semant des passations sans assignation.
    await rendreFiche({ runtime: 'proposal', rideau: 'satisfait', envois: 'aucun' });
    expect(ongletDonnees().textContent).toMatch(/renseignée/i);
    expect(ongletDonnees().textContent).not.toMatch(/à ouvrir/i);
  });

  it('checklist absente : « indéterminée », jamais un verdict inventé', async () => {
    // La route ne calcule les préconditions qu'en visant une ancre. Sans
    // elles, le rideau n'est pas incomplet : il est inconnu (`DC-24`).
    await rendreFiche({ runtime: 'proposal' });
    expect(ongletDonnees().textContent).toMatch(/indéterminée/i);
  });

  it('lecture des envois en échec : « indéterminée » plutôt qu’un statut affirmé', async () => {
    await rendreFiche({ runtime: 'proposal', rideau: 'satisfait', patients: 'erreur' });
    expect(ongletDonnees().textContent).toMatch(/indéterminée/i);
  });

  it('épisode confirmé : « renseignée », alors que la route ne sert plus de checklist', async () => {
    // Le rideau complet est une condition DURE de la confirmation : un épisode
    // confirmé ne peut pas coexister avec un rideau incomplet au moment où il a
    // été posé. Sans cette branche, tout dossier ancré retomberait en
    // « indéterminée » — la route cesse de calculer ce qu'elle n'a plus à
    // autoriser.
    await rendreFiche({ runtime: 'ready' });
    expect(ongletDonnees().textContent).toMatch(/renseignée/i);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// ANNULER DEPUIS LA FICHE, ET LA PÉREMPTION À 21 JOURS — arbitrage praticien du
// 2026-09-13.
//
// L'annulation est le seul geste qui arrête une attente : `evaluerSecondRideau`
// lit `Annulée` comme « je ne l'attends plus » et lève sa précondition. Elle
// n'était atteignable que depuis le tableau des patients — onze annulations en
// production au 2026-09-12, toutes sur le rideau, aucune sur la cascade qui
// s'accumule. Le geste manquait là où le praticien constate l'attente.
// ─────────────────────────────────────────────────────────────────────────────
describe('FichePatientPanel — annuler un envoi, et le signaler périmé', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('signale périmé le seul envoi qu’aucune autre horloge ne regarde', async () => {
    await rendreFiche({ phaseDemandee: 'donnees', envois: 'peremption' });

    const badges = await screen.findAllByText(/sans retour au-delà de 21 jours/);
    // UN seul badge sur cinq envois en attente : c'est la valeur du test.
    // Q_STR_03 est trop récent ; Q_GAS_03 porte une échéance, donc le Fil du
    // jour et le portail s'en chargent ; Q_SOM_09 est un agenda, sa fenêtre EST
    // de 21 jours ; Q_SOM_02 est vieux mais porte une passation.
    expect(badges).toHaveLength(1);
    const ligne = badges[0].closest('li');
    expect(ligne?.textContent).toContain('Q_NEU_11');
  });

  it('n’offre le bouton qu’aux envois réellement annulables', async () => {
    await rendreFiche({ phaseDemandee: 'donnees', envois: 'peremption' });

    const boutons = await screen.findAllByRole('button', { name: 'Annuler l’envoi' });
    // Quatre des cinq : `Q_SOM_02` porte une passation, `estAnnulable` la refuse.
    expect(boutons).toHaveLength(4);
    const lignes = boutons.map(b => b.closest('li')?.textContent ?? '');
    expect(lignes.some(t => t.includes('Q_SOM_02'))).toBe(false);
  });

  it('dit ce qu’annuler veut dire, à côté du geste', async () => {
    // Sans cette phrase, « annuler » se lit comme « supprimer ». C'est
    // l'inverse : rien n'est effacé, et c'est ce qui débloque une ancre.
    await rendreFiche({ phaseDemandee: 'donnees', envois: 'peremption' });

    expect(await screen.findByText(/je ne l’attends plus/)).toBeTruthy();
    expect(screen.getByText(/reste réassignable/)).toBeTruthy();
  });

  it('confirme, poste l’annulation, puis relit la liste', async () => {
    const fetchMock = await rendreFiche({ phaseDemandee: 'donnees', envois: 'peremption' });
    const avant = urlsPatients(fetchMock).length;

    const boutons = await screen.findAllByRole('button', { name: 'Annuler l’envoi' });
    fireEvent.click(boutons[0]);
    fireEvent.click(await screen.findByRole('button', { name: /Annuler l’assignation|Confirmer/ }));

    await waitFor(() => {
      const appels = fetchMock.mock.calls.map(c => String(c[0]));
      expect(appels.some(u => u.includes('/api/praticien/assignations/annulation'))).toBe(true);
    });
    // LA RELECTURE EST LE POINT : sans elle, l'envoi annulé resterait « en
    // attente » à l'écran et le dénominateur mentirait dans l'autre sens.
    await waitFor(() => expect(urlsPatients(fetchMock).length).toBeGreaterThan(avant));
  });

  it('un refus de la route s’affiche dans la modale, et n’annule rien à l’écran', async () => {
    const base = stubFetch({ envois: 'peremption' });
    vi.stubGlobal(
      'fetch',
      vi.fn((input: unknown) => {
        const url = String(input);
        if (url.includes('/api/praticien/assignations/annulation')) {
          return Promise.resolve({
            ok: false,
            status: 409,
            json: () => Promise.resolve({ ok: false, reason: 'already_filled', error: 'Déjà remplie.' }),
          });
        }
        return base(input);
      }),
    );
    render(
      <C5FeatureProvider enabled={false}>
        <FichePatientPanel idPatient="PAT001" phaseDemandee="donnees" />
      </C5FeatureProvider>,
    );
    await waitFor(() => expect(screen.getAllByText('Sophie Nicola').length).toBeGreaterThan(0));

    const boutons = await screen.findAllByRole('button', { name: 'Annuler l’envoi' });
    fireEvent.click(boutons[0]);
    fireEvent.click(await screen.findByRole('button', { name: /Annuler l’assignation|Confirmer/ }));

    expect(await screen.findByText(/porte déjà une passation/)).toBeTruthy();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// RELANCER UN ENVOI ÉCHU DEPUIS LA FICHE ([[D-562]], textes T-81 à T-90 de
// [[D-488]] DOC-20).
// ─────────────────────────────────────────────────────────────────────────────
describe('FichePatientPanel — relancer un envoi échu', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('n’offre « Relancer » qu’aux envois échus, hors agenda du sommeil', async () => {
    await rendreFiche({ phaseDemandee: 'donnees', envois: 'relance' });

    const boutons = await screen.findAllByRole('button', { name: /^Relancer le patient — / });
    const lignes = boutons.map(b => b.closest('li')?.textContent ?? '');
    expect(lignes).toHaveLength(2);
    expect(lignes[0]).toContain('Q_INF_03');
    expect(lignes[1]).toContain('Q_ALI_01');
    expect(boutons[0].getAttribute('aria-label')).toBe('Relancer le patient — DNST SIIN');
    expect(boutons[0].textContent).toBe('Relancer');
    // Le badge dit pourquoi : les trois échus, agenda compris ; ni l'échéance
    // à venir ni l'envoi sans échéance.
    expect(screen.getAllByText('échéance dépassée le 01/01/2026')).toHaveLength(3);
    expect(screen.getByText(/Relancer, c’est rappeler au patient les envois échus de ce dossier par un seul/))
      .toBeTruthy();
  });

  // Q1 A et Q2 A du 2026-11-25 : la ligne sous cadence garde son badge et
  // perd le bouton ; le dialogue ne nomme que ce que la route relancera.
  it('sous cadence : la ligne garde son badge, perd le bouton, et le dialogue ne la nomme pas', async () => {
    await rendreFiche({ phaseDemandee: 'donnees', envois: 'relanceCadence' });

    const boutons = await screen.findAllByRole('button', { name: /^Relancer le patient — / });
    expect(boutons.map(b => b.getAttribute('aria-label'))).toEqual(['Relancer le patient — Enquête alimentaire SIIN']);
    expect(screen.getAllByText('échéance dépassée le 01/01/2026')).toHaveLength(3);

    fireEvent.click(boutons[0]);
    const dialogue = await screen.findByRole('dialog');
    expect(within(dialogue).getAllByRole('listitem').map(li => li.textContent)).toEqual(['Enquête alimentaire SIIN']);
  });

  it('aucun envoi échu : ni bouton ni phrase', async () => {
    await rendreFiche({ phaseDemandee: 'donnees', envois: 'rideauIncomplet' });

    await screen.findAllByRole('button', { name: 'Annuler l’envoi' });
    expect(screen.queryByRole('button', { name: /^Relancer le patient/ })).toBeNull();
    expect(screen.queryByText(/Relancer, c’est rappeler/)).toBeNull();
  });

  it('confirme en listant les envois couverts, poste la relance, dit le résultat et relit', async () => {
    const fetchMock = await rendreFiche({ phaseDemandee: 'donnees', envois: 'relance' });
    const avant = urlsPatients(fetchMock).length;

    fireEvent.click((await screen.findAllByRole('button', { name: /^Relancer le patient — / }))[1]);
    const dialogue = await screen.findByRole('dialog');
    expect(within(dialogue).getByText('Relancer le patient ?')).toBeTruthy();
    expect(within(dialogue).getByText(
      `Un e-mail de rappel part au patient. La date limite de ces envois passe au ${dateLimiteAffichee(nouvelleDateLimiteRelance(new Date()))} :`,
    )).toBeTruthy();
    expect(within(dialogue).getAllByRole('listitem').map(li => li.textContent))
      .toEqual(['DNST SIIN', 'Enquête alimentaire SIIN']);
    expect(within(dialogue).getByText(/L’e-mail ne nomme pas les questionnaires/)).toBeTruthy();
    fireEvent.click(within(dialogue).getByRole('button', { name: 'Relancer' }));

    await waitFor(() => {
      const appel = (fetchMock.mock.calls as unknown[][]).find(c => String(c[0]).includes('/api/praticien/assignations/relance'));
      expect(JSON.parse(String((appel?.[1] as { body?: string } | undefined)?.body))).toEqual({ idAssignation: 'ASG_Q_ALI_01_En attente' });
    });
    expect(await screen.findByText(
      'Relance envoyée. Elle couvre les 2 envois échus de ce dossier ; nouvelle date limite : 20/12/2026.',
    )).toBeTruthy();
    await waitFor(() => expect(urlsPatients(fetchMock).length).toBeGreaterThan(avant));
  });

  // La relecture démonte le bouton « Relancer » (la ligne n'est plus échue) :
  // le focus, rendu par le dialogue à ce bouton, irait à `body`. Il va au
  // message du résultat.
  it('après la relecture, le focus va au message du résultat', async () => {
    const base = stubFetch({ envois: 'relance' });
    let relancee = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown, init?: unknown) => {
        const reponse = await (base as (i: unknown, n?: unknown) => Promise<{ json: () => Promise<unknown> }>)(input, init);
        if (String(input).includes('/api/praticien/assignations/relance')) {
          relancee = true;
          return reponse;
        }
        if (!relancee) return reponse;
        const corps = (await reponse.json()) as { assignations?: { dateLimite?: string | null }[] };
        const decale = Array.isArray(corps.assignations)
          ? { ...corps, assignations: corps.assignations.map(a => (a.dateLimite ? { ...a, dateLimite: '2099-12-31' } : a)) }
          : corps;
        return { ...reponse, json: () => Promise.resolve(decale) };
      }),
    );
    render(
      <C5FeatureProvider enabled={false}>
        <FichePatientPanel idPatient="PAT001" phaseDemandee="donnees" />
      </C5FeatureProvider>,
    );

    fireEvent.click((await screen.findAllByRole('button', { name: /^Relancer le patient — / }))[0]);
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Relancer' }));

    const message = await screen.findByText(/^Relance envoyée\./);
    await waitFor(() => expect(screen.queryAllByRole('button', { name: /^Relancer le patient — / })).toHaveLength(0));
    await waitFor(() => expect(document.activeElement).toBe(message));
  });

  it('un refus de la route s’affiche dans le dialogue, tel quel', async () => {
    const base = stubFetch({ envois: 'relance' });
    vi.stubGlobal(
      'fetch',
      vi.fn((input: unknown) => {
        if (String(input).includes('/api/praticien/assignations/relance')) {
          return Promise.resolve({
            ok: false,
            status: 429,
            json: () => Promise.resolve({ ok: false, reason: 'cadence', error: 'Un rappel est déjà parti il y a moins de 3 jours.' }),
          });
        }
        return base(input);
      }),
    );
    render(
      <C5FeatureProvider enabled={false}>
        <FichePatientPanel idPatient="PAT001" phaseDemandee="donnees" />
      </C5FeatureProvider>,
    );

    fireEvent.click((await screen.findAllByRole('button', { name: /^Relancer le patient — / }))[0]);
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Relancer' }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('Un rappel est déjà parti il y a moins de 3 jours.')).toBeTruthy();
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// LE COCKPIT PORTE LE DOSSIER — LOT-06
//
// LA DEMANDE D'ORIGINE, MOT POUR MOT : « je veux sur cette page du cockpit
// patient avoir la gestion de la fiche patient avec toutes les fonctionnalités
// de la gestion des patients de la page legacy de 4 questionnaires et packs ».
//
// Ce que la phase « 1. Patient » affichait avant ce lot : un nom, un e-mail.
// Deux lignes. Tout le reste — l'identité complète, les neuf gestes du dossier,
// l'accès au portail, la fin de parcours — vivait sur une page d'héritage 4.0
// que le praticien devait rejoindre en quittant le cockpit de son patient.
// ═══════════════════════════════════════════════════════════════════════════

describe('Cockpit — phase Patient : la fiche du dossier', () => {
  // PURGE DU DOM ENTRE LES CAS, et elle n'est pas facultative ici. L'`afterEach`
  // global de ce fichier ne vide que `localStorage` : sans `cleanup`, les rendus
  // s'empilent et `screen` interroge l'union de tous les écrans précédents. Ces
  // bancs-ci sont tombés exactement là — verts un par un, rouges en suite.
  afterEach(cleanup);

  it('★ affiche les renseignements que le cockpit ne montrait NULLE PART', async () => {
    await rendreFiche({ phaseDemandee: 'patient' });
    // Les champs ouverts par la migration, et la date de naissance, qui
    // était saisie à la création et invisible ensuite.
    expect((await screen.findByLabelText(/adresse postale/i) as HTMLInputElement).value).toBe(
      '12 rue des Fictifs, 75000 Paris',
    );
    // D-284 §2 : le NIR n'est plus proposé.
    expect(screen.queryByLabelText(/numéro de sécurité sociale/i)).toBeNull();
    expect((screen.getByLabelText(/nom du médecin/i) as HTMLInputElement).value).toBe('Dr Martin');
    expect((screen.getByLabelText(/date de naissance/i) as HTMLInputElement).value).toBe(
      '1984-01-17',
    );
  });

  it('★ porte « Gérer le dossier » — les gestes ne sont plus sur une autre page', async () => {
    await rendreFiche({ phaseDemandee: 'patient' });
    expect(
      await screen.findByRole('button', { name: /gérer le dossier/i }),
    ).toBeTruthy();
  });

  it('dit l’état du dossier, et les trois états se cumulent', async () => {
    await rendreFiche({
      phaseDemandee: 'patient',
      dossier: { actif: 'NON', suiviClotureLe: '2026-09-01T00:00:00.000Z', accesRevoque: true },
    });
    expect(await screen.findByText(/dossier inactif/i)).toBeTruthy();
    expect(screen.getByText(/suivi clôturé/i)).toBeTruthy();
    expect(screen.getByText(/accès révoqué/i)).toBeTruthy();
  });

  it('★ une lecture en échec n’est JAMAIS rendue comme un dossier vide', async () => {
    // Le piège que ce banc garde : rendre des champs vides sur une lecture qui a
    // échoué ferait conclure au praticien que rien n'a été saisi — et il
    // ressaisirait par-dessus, ou écrirait un courrier sans adresse.
    await rendreFiche({ phaseDemandee: 'patient', dossier: 'absent' });
    const alertes = await screen.findAllByRole('alert');
    expect(alertes.some(a => /n’a pas pu être lue/i.test(a.textContent ?? ''))).toBe(true);
    // Et surtout : aucun champ vide proposé à la saisie.
    expect(screen.queryByLabelText(/adresse postale/i)).toBeNull();
  });

  it('le nom et l’e-mail restent lisibles même quand la fiche ne se lit pas', async () => {
    // L'identité minimale vient d'`equilibre`, une autre lecture : elle ne doit
    // pas disparaître parce que la fiche administrative a échoué.
    await rendreFiche({ phaseDemandee: 'patient', dossier: 'absent' });
    expect(screen.getAllByText('Sophie Nicola').length).toBeGreaterThan(0);
  });
});

describe('Cockpit — les gestes du dossier passent par leur confirmation', () => {
  // PURGE DU DOM ENTRE LES CAS, et elle n'est pas facultative ici. L'`afterEach`
  // global de ce fichier ne vide que `localStorage` : sans `cleanup`, les rendus
  // s'empilent et `screen` interroge l'union de tous les écrans précédents. Ces
  // bancs-ci sont tombés exactement là — verts un par un, rouges en suite.
  afterEach(cleanup);

  it('★ « Effacer définitivement » ouvre le dialogue, et n’efface pas au clic', async () => {
    // LE GESTE LE PLUS GRAVE DE L'APPLICATION. Il est désormais atteignable
    // depuis deux écrans ; s'il perdait sa confirmation sur l'un des deux, la
    // promesse faite au praticien dépendrait de l'endroit où il a cliqué. C'est
    // la raison d'être du hook partagé, et ce banc en est la preuve côté cockpit.
    const fetchMock = await rendreFiche({ phaseDemandee: 'patient' });
    fireEvent.click(await screen.findByRole('button', { name: /gérer le dossier/i }));
    fireEvent.click(await screen.findByText(/effacer définitivement/i));

    expect(await screen.findByRole('dialog')).toBeTruthy();
    const appelsCycle = fetchMock.mock.calls.filter(a =>
      String(a[0]).includes('/api/praticien/patients/cycle-de-vie'),
    );
    expect(appelsCycle).toHaveLength(0);
  });

  it('les actions d’accès sont grisées sur un dossier désactivé', async () => {
    // Même règle que dans le rayon, et pour la même raison : le serveur les
    // refuse en « Patient introuvable. » sur un dossier que le praticien a sous
    // les yeux. Un bouton qui ment est pire qu'un bouton grisé.
    await rendreFiche({ phaseDemandee: 'patient', dossier: { actif: 'NON' } });
    fireEvent.click(await screen.findByRole('button', { name: /gérer le dossier/i }));
    const renvoyer = await screen.findByText(/renvoyer le lien/i);
    expect(renvoyer.getAttribute('aria-disabled')).toBe('true');
  });
});

// ═══ SUITE DE LA REVUE DU 2026-09-17 (PR #1170) ═══════════════════════════
describe('Cockpit — les quatre constats de revue', () => {
  afterEach(cleanup);

  it('★ l’EFFACEMENT ne se rend pas comme une erreur de lecture', async () => {
    // Après un effacement, le dossier n'existe plus : la relecture ne le trouve
    // pas, et cette absence ATTENDUE s'affichait « la fiche n'a pas pu être
    // lue » — sur un dossier que le praticien venait délibérément de détruire,
    // à côté d'un nom et d'un e-mail qui n'existent plus en base.
    stubFetch({ dossier: 'absent' });
    render(
      <C5FeatureProvider enabled={false}>
        <FichePatientPanel idPatient="PAT001" phaseDemandee="patient" />
      </C5FeatureProvider>,
    );
    // Sans geste d'effacement, l'absence reste bien une erreur.
    const alertes = await screen.findAllByRole('alert');
    expect(alertes.some(a => /n’a pas pu être lue/i.test(a.textContent ?? ''))).toBe(true);
    expect(screen.queryByText(/effacé définitivement/i)).toBeNull();
  });

  it('★ ET LE CAS POSITIF : un effacement mené à son terme se DIT effacé', async () => {
    // Le banc précédent prouve qu'une absence SANS effacement reste une erreur.
    // Celui-ci prouve l'autre moitié — sans quoi la branche pourrait ne jamais
    // s'afficher et les deux bancs resteraient verts.
    const fetchMock = stubFetch();
    render(
      <C5FeatureProvider enabled={false}>
        <FichePatientPanel idPatient="PAT001" phaseDemandee="patient" />
      </C5FeatureProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /gérer le dossier/i }));
    fireEvent.click(await screen.findByText(/effacer définitivement/i));

    const champ = await screen.findByLabelText(/saisissez/i);
    fireEvent.change(champ, { target: { value: 'EFFACER' } });
    fireEvent.click(screen.getByRole('button', { name: /^effacer définitivement$/i }));

    expect(await screen.findByText(/effacé définitivement/i)).toBeTruthy();
    expect(screen.getByRole('link', { name: /revenir à la liste des patients/i })).toBeTruthy();
    // Et surtout : plus aucun champ à saisir sur un dossier qui n'existe plus.
    expect(screen.queryByLabelText(/adresse postale/i)).toBeNull();
    expect(
      fetchMock.mock.calls.some(a => String(a[0]).includes('cycle-de-vie')),
    ).toBe(true);
  });

  it('★ le menu porte « Lien à usage unique » quand le drapeau est levé', async () => {
    // La PR promettait « les mêmes neuf gestes » ; sans le drapeau, le cockpit
    // n'en offrait que huit, là où le rayon en offre neuf.
    stubFetch();
    render(
      <C5FeatureProvider enabled={false}>
        <FichePatientPanel idPatient="PAT001" phaseDemandee="patient" lienMagiqueActif />
      </C5FeatureProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /gérer le dossier/i }));
    expect(await screen.findByText(/lien à usage unique/i)).toBeTruthy();
  });

  it('drapeau baissé : la neuvième action n’apparaît pas', async () => {
    stubFetch();
    render(
      <C5FeatureProvider enabled={false}>
        <FichePatientPanel idPatient="PAT001" phaseDemandee="patient" />
      </C5FeatureProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /gérer le dossier/i }));
    expect(screen.queryByText(/lien à usage unique/i)).toBeNull();
  });

  it('★ aucun bouton inerte : le cockpit propose « Réinitialiser », pas « Annuler »', async () => {
    // « Annuler » dans le cockpit ne refermait rien — le panneau EST le contenu
    // de la phase. Un contrôle visible qui ne fait rien est pire qu'absent.
    await rendreFiche({ phaseDemandee: 'patient' });
    expect(await screen.findByRole('button', { name: /^réinitialiser$/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^annuler$/i })).toBeNull();
  });

  it('« Réinitialiser » rend au formulaire les valeurs du dossier', async () => {
    await rendreFiche({ phaseDemandee: 'patient' });
    const champ = (await screen.findByLabelText(/adresse postale/i)) as HTMLInputElement;
    fireEvent.change(champ, { target: { value: 'saisie par erreur' } });
    expect(champ.value).toBe('saisie par erreur');
    fireEvent.click(screen.getByRole('button', { name: /^réinitialiser$/i }));
    expect((screen.getByLabelText(/adresse postale/i) as HTMLInputElement).value).toBe(
      '12 rue des Fictifs, 75000 Paris',
    );
  });
});

// Textes faux des instruments (F9b, N1) : l'échec de lecture de la fiche
// s'adressait au développeur (« Vérifiez le terminal Next.js. »). Il parle
// désormais au praticien et offre de relancer la lecture.
describe('FichePatientPanel — échec de lecture de la fiche', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('dit l’échec au praticien, sans renvoyer au terminal, et « Réessayer » relance la lecture', async () => {
    const fetchMock = stubFetch({ equilibreEchecs: 1 });
    render(
      <C5FeatureProvider enabled={false}>
        <FichePatientPanel idPatient="PAT001" />
      </C5FeatureProvider>,
    );

    const alerte = await screen.findByRole('alert');
    expect(alerte.textContent).toContain('La fiche patient n’a pas pu être lue.');
    expect(document.body.textContent).not.toMatch(/terminal|Next\.js/);

    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    await waitFor(() => expect(screen.getAllByText('Sophie Nicola').length).toBeGreaterThan(0));
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes('/api/praticien/equilibre'))).toHaveLength(2);
  });
});

// [[D-354]] (t43) : le mode consultation est un écran partagé avec le patient,
// sous la règle du portail — aucun chiffre. Chaque cas prouve le chiffre
// présent hors du mode (sinon son absence ne prouverait rien), puis absent
// dans le mode, remplacé par la mention distincte de « Non mesuré ».
describe('FichePatientPanel — mode consultation sans chiffre (D-354)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const MENTION = 'masqué en mode consultation';
  const activer = () => fireEvent.click(screen.getByRole('button', { name: 'Mode consultation' }));
  const quitter = () => fireEvent.click(screen.getByRole('button', { name: 'Quitter' }));
  const onglets = () => screen.getByRole('tablist', { name: 'Vues de la fiche patient' });

  // Sept onglets depuis « Évolution » (OF-2), masqué lui aussi ([[D-560]] §2).
  it('seuls le cockpit et les 12 besoins restent ; quitter rend les sept onglets (§4)', async () => {
    await rendreFiche();
    expect(within(onglets()).getAllByRole('tab')).toHaveLength(7);
    activer();
    expect(within(onglets()).getAllByRole('tab').map(t => t.textContent)).toEqual(['Poste de pilotage', 'Les 12 besoins']);
    quitter();
    expect(within(onglets()).getAllByRole('tab')).toHaveLength(7);
  });

  it('activé depuis un onglet masqué, ramène au cockpit et n’y retourne pas en quittant (§8)', async () => {
    await rendreFiche();
    fireEvent.click(within(onglets()).getByRole('tab', { name: 'Trajectoire' }));
    activer();
    expect(within(onglets()).getByRole('tab', { name: 'Poste de pilotage' }).getAttribute('aria-selected')).toBe('true');
    quitter();
    expect(within(onglets()).getByRole('tab', { name: 'Poste de pilotage' }).getAttribute('aria-selected')).toBe('true');
  });

  it('activé depuis « Les 12 besoins », y reste', async () => {
    await rendreFiche();
    fireEvent.click(within(onglets()).getByRole('tab', { name: 'Les 12 besoins' }));
    activer();
    expect(within(onglets()).getByRole('tab', { name: 'Les 12 besoins' }).getAttribute('aria-selected')).toBe('true');
  });

  it('tiroir des 12 besoins : le pourcentage masqué, le tiret du non mesuré reste (§2, §3)', async () => {
    await rendreFiche();
    activer();
    fireEvent.click(screen.getByRole('button', { name: /Les 12 besoins/i }));
    const tiroir = await screen.findByRole('dialog');
    expect(tiroir.textContent).not.toContain('40%');
    expect(within(tiroir).queryByRole('img', { name: /Couverture/ })).toBeNull();
    expect(within(tiroir).getAllByText(MENTION)).toHaveLength(1);
    // Le non mesuré garde son tiret et son motif : « masqué » n'est pas « non mesuré ».
    expect(within(tiroir).getByRole('cell', { name: /^—/ })).toBeTruthy();
  });

  // D-516 §5.2 : les constats biologiques du besoin 1 (HbA1c, indice oméga-3) sont
  // des lectures de valeurs du cockpit ; l'écran partagé n'en porte aucune.
  it('tiroir des 12 besoins : les constats biologiques du besoin 1 visibles hors mode, absents en consultation', async () => {
    await rendreFiche({ prioritesConstatsBiologiques: true });
    // Contrôle positif : hors du mode, le constat et sa valeur sont servis.
    fireEvent.click(screen.getByRole('button', { name: /Les 12 besoins/i }));
    const ouvert = await screen.findByRole('dialog');
    expect(within(ouvert).getByText(/HbA1c : 5,4 %/)).toBeTruthy();
    expect(within(ouvert).getByLabelText('Constats biologiques du besoin 1, hors couverture')).toBeTruthy();
    fireEvent.click(within(ouvert).getByRole('button', { name: /fermer/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // Dans le mode : ni la section, ni la valeur, ni le prélèvement.
    activer();
    fireEvent.click(screen.getByRole('button', { name: /Les 12 besoins/i }));
    const tiroir = await screen.findByRole('dialog');
    expect(within(tiroir).queryByLabelText('Constats biologiques du besoin 1, hors couverture')).toBeNull();
    expect(tiroir.textContent).not.toContain('HbA1c');
    expect(tiroir.textContent).not.toContain('5,4');
    expect(tiroir.textContent).not.toContain('WN-CL-0654-001');
  });

  // La vignette du constat du praticien ([[D-551]]) : le drapeau `WN_CONSTAT_BESOIN`
  // est FORCÉ ALLUMÉ ICI, en test seulement (`constatBesoinActif`, D-551 §2). Sous le
  // mode consultation, un verdict du praticien est une lecture que l'écran partagé ne
  // sert pas (D-553 §2) : la mention neutre prend sa place.
  const NOTE_CONSTAT = 'Note sentinelle du constat';
  const CONSTATS_DU_DOSSIER = {
    ok: true,
    offerts: [{ besoin: 2, libelle: 'Ancrage du matin', avecScore: false }],
    aujourdhui: '2026-11-25',
    besoins: [{
      besoin: 2,
      tete: {
        id: 'c1', acte: 'pose', besoin: 2, verdict: 'a_soutenir', motif: null, note: NOTE_CONSTAT, aRevoirLe: null,
        praticienEmail: 'praticien@wellneuro.fr', acteLe: '2026-11-20T09:00:00.000Z', pieces: [],
      },
      aRelire: [],
      historique: [],
    }],
    citables: [],
  };

  async function rendreFicheAvecVignette() {
    const base = stubFetch({});
    vi.stubGlobal('fetch', vi.fn((input: unknown, init?: unknown) => {
      if (String(input).includes('/api/praticien/besoins/constats')) {
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(CONSTATS_DU_DOSSIER) });
      }
      if (String(input).includes('/api/praticien/besoins/vignettes')) {
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, vignettes: { 2: { verdict: 'a_soutenir', aRelire: false } } }) });
      }
      return (base as unknown as (i: unknown, n?: unknown) => unknown)(input, init);
    }));
    render(
      <C5FeatureProvider enabled={false}>
        <FichePatientPanel idPatient="PAT001" constatBesoinActif />
      </C5FeatureProvider>,
    );
    await waitFor(() => expect(screen.getAllByText('Sophie Nicola').length).toBeGreaterThan(0));
  }

  it('vignette du constat (D-551) : hors consultation, le verdict se lit sous le tiret du besoin sans score, et le besoin reste non mesuré', async () => {
    await rendreFicheAvecVignette();
    fireEvent.click(screen.getByRole('button', { name: /Les 12 besoins/i }));
    const tiroir = await screen.findByRole('dialog');
    const vignette = await within(tiroir).findByText('constat du praticien : à soutenir');
    expect(vignette.closest('tr')?.textContent).toContain('B2 · Ancrage du matin');
    expect(within(tiroir).getByRole('cell', { name: /^—/ })).toBeTruthy();
    expect(tiroir.textContent).toContain('40%');
  });

  it('vignette du constat : la fiche lit les vignettes UNE fois, onglet et tiroir confondus (un seul accès journalisé)', async () => {
    await rendreFicheAvecVignette();
    fireEvent.click(within(onglets()).getByRole('tab', { name: 'Les 12 besoins' }));
    expect(await screen.findByText('constat du praticien : à soutenir')).toBeTruthy();
    const appels = (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls
      .filter(([u]) => String(u).includes('/api/praticien/besoins/vignettes'));
    expect(appels).toHaveLength(1);
  });

  it('vignette du constat (D-551, D-553) : en consultation, la mention neutre à la place du verdict', async () => {
    await rendreFicheAvecVignette();
    activer();
    fireEvent.click(screen.getByRole('button', { name: /Les 12 besoins/i }));
    const tiroir = await screen.findByRole('dialog');
    await waitFor(() => expect(tiroir.querySelector('[data-vignette-constat-besoin="2"]')).not.toBeNull());
    expect(tiroir.querySelector('[data-vignette-constat-besoin="2"]')?.textContent).toBe(MENTION);
    expect(tiroir.textContent).not.toContain('à soutenir');
    expect(tiroir.textContent).not.toContain('constat du praticien');
    // Le pourcentage du besoin mesuré reste masqué, comme avant la vignette.
    expect(tiroir.textContent).not.toContain('40%');
  });

  // Le panneau du constat dit le verdict, le motif et la note : un état que seul le
  // praticien lit, sous l'onglet « Les 12 besoins » qui reste ouvert en consultation.
  it('panneau du constat (D-347 §6, D-553) : visible hors consultation, remplacé par la mention en consultation', async () => {
    await rendreFicheAvecVignette();
    fireEvent.click(within(onglets()).getByRole('tab', { name: 'Les 12 besoins' }));
    // Contrôle positif : hors du mode, la note et le verdict du constat sont à l'écran.
    expect(await screen.findByText(NOTE_CONSTAT)).toBeTruthy();
    expect(screen.getByText('à soutenir', { selector: 'span' })).toBeTruthy();

    activer();
    const panneau = document.getElementById('panneau-besoins') as HTMLElement;
    await waitFor(() => expect(screen.queryByText(NOTE_CONSTAT)).toBeNull());
    expect(panneau.textContent).not.toContain(NOTE_CONSTAT);
    expect(panneau.textContent).not.toContain('praticien@wellneuro.fr');
    expect(within(panneau).queryByRole('button', { name: /Retirer le constat|Remplacer le constat|Poser un constat/ })).toBeNull();
    expect(within(panneau).getAllByText(MENTION).length).toBeGreaterThan(0);
  });

  it('vignette du constat (D-551 §2) : drapeau éteint, aucune requête vers la route et aucune vignette', async () => {
    const fetchMock = await rendreFiche();
    fireEvent.click(screen.getByRole('button', { name: /Les 12 besoins/i }));
    const tiroir = await screen.findByRole('dialog');
    expect(tiroir.textContent).not.toContain('constat du praticien');
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/api/praticien/besoins/vignettes'))).toBe(false);
  });

  it('objets cliniques : indice global, réserve et momentum masqués, « Non mesuré » intact (§2)', async () => {
    await rendreFiche({ momentum: 'avecProvenance' });
    activer();
    fireEvent.click(screen.getByRole('button', { name: /Objets cliniques & momentum/i }));
    const tiroir = await screen.findByRole('dialog');
    await within(tiroir).findByText('Indice global');
    expect(within(tiroir).queryByText('62')).toBeNull();
    expect(within(tiroir).queryByText('48')).toBeNull();
    expect(tiroir.textContent).not.toContain('+4');
    expect(tiroir.textContent).not.toContain('hausse');
    // Indice global, réserve d'adaptation, momentum.
    expect(within(tiroir).getAllByText(MENTION)).toHaveLength(3);
    expect(within(tiroir).getAllByText('Non mesuré').length).toBeGreaterThan(0);
    // Ni la provenance d'une valeur qu'on ne montre pas.
    expect(within(tiroir).queryByText('Source', { selector: 'summary' })).toBeNull();
  });

  it('bandeau : le chip « Au tour précédent » ne dit ni l’écart ni son sens (§2)', async () => {
    await rendreFiche({ trajectoire: 'deuxCycles' });
    await screen.findByText(/Au tour précédent : momentum en hausse/);
    activer();
    const chip = await screen.findByText(/Au tour précédent :/);
    expect(chip.textContent).not.toContain('+4');
    expect(chip.textContent).not.toContain('hausse');
    expect(chip.textContent).toContain(MENTION);
  });

  it('détail des réponses : score et interprétation masqués, date et titre restent (§2)', async () => {
    await rendreFiche();
    activer();
    fireEvent.click(screen.getByRole('button', { name: /Détail des réponses/i }));
    const tiroir = await screen.findByRole('dialog');
    await within(tiroir).findByText('Questionnaire sommeil');
    expect(within(tiroir).queryByText('18')).toBeNull();
    expect(tiroir.textContent).not.toContain('Vigilance modérée');
    expect(within(tiroir).getAllByText(MENTION)).toHaveLength(2);
    expect(tiroir.textContent).toContain(new Date('2026-07-01T10:00:00.000Z').toLocaleDateString('fr-FR'));
  });

  it('les bandeaux de sécurité restent visibles (§6)', async () => {
    await rendreFiche({ assignationsModif: true });
    activer();
    expect(screen.getByText(/1 demande de correction de questionnaire en attente/i)).toBeTruthy();
  });

  it('quitter rend les chiffres', async () => {
    await rendreFiche();
    activer();
    quitter();
    fireEvent.click(screen.getByRole('button', { name: /Les 12 besoins/i }));
    const tiroir = await screen.findByRole('dialog');
    expect(tiroir.textContent).toContain('40%');
    expect(within(tiroir).queryByText(MENTION)).toBeNull();
  });
});

// [[D-354]] §3, revue CodeRabbit de #1686 : « masqué » dit qu'une valeur
// existe. Une valeur absente garde son « — », une valeur sans provenance sa
// « Source non enregistrée » — mode ou non.
describe('FichePatientPanel — mode consultation : masqué ≠ absent (D-354 §3)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const MENTION = 'masqué en mode consultation';
  const activer = () => fireEvent.click(screen.getByRole('button', { name: 'Mode consultation' }));

  it('détail des réponses : sans score ni interprétation, la ligne garde ses « — »', async () => {
    await rendreFiche({ reponses: 'non-interpretable' });
    activer();
    fireEvent.click(screen.getByRole('button', { name: /Détail des réponses/i }));
    const tiroir = await screen.findByRole('dialog');
    await within(tiroir).findByText(/MFI-20/);
    expect(within(tiroir).queryByText(MENTION)).toBeNull();
    expect(within(tiroir).getAllByText('—').length).toBeGreaterThanOrEqual(2);
  });

  it('tiroir des 12 besoins : l’écart avec la décision, sans chiffre, reste lisible sous la valeur masquée (r3_10)', async () => {
    await rendreFiche({ prioritesEcartDecision: true });
    activer();
    fireEvent.click(screen.getByRole('button', { name: /Les 12 besoins/i }));
    const tiroir = await screen.findByRole('dialog');
    const cellule = within(tiroir).getByLabelText('Écart avec la décision — B1 · Sommeil réparateur').closest('td') as HTMLElement;
    expect(cellule.textContent).toContain(MENTION);
    expect(cellule.textContent).not.toContain('40%');
    expect(cellule.textContent).toContain('N’entre pas dans la décision');
  });

  it('bandeau : sans provenance établie, le chip dit « Source non enregistrée », pas « masqué »', async () => {
    await rendreFiche({ trajectoire: 'deuxCycles', versionCalculAbsente: true });
    await screen.findByText(/Au tour précédent : Source non enregistrée/);
    activer();
    const chip = await screen.findByText(/Au tour précédent :/);
    expect(chip.textContent).toContain('Source non enregistrée');
    expect(chip.textContent).not.toContain(MENTION);
  });
});

// PRA-3a — structure de la fiche ([[D-486]] §3, T-14, T-15 ; prototype de
// l'étape 3 validé le 2026-11-12). jsdom n'applique pas les classes : on lit
// la classe qui masque au bureau, le focus et le contenu monté.
describe('FichePatientPanel — replis des phases et du contexte (PRA-3a)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  function colonnePhases() {
    return screen.getByRole('tablist', { name: 'Cycle clinique' }).parentElement as HTMLElement;
  }
  function colonneContexte() {
    return screen.getByRole('button', { name: 'Masquer le contexte' }).parentElement as HTMLElement;
  }

  it('« Masquer les phases » replie le rail sans le démonter ; le focus passe à « Afficher les phases », puis revient', async () => {
    await rendreFiche({ runtime: 'ready' });
    fireEvent.click(screen.getByRole('tab', { name: /Actions/i }));
    const raison = await screen.findByLabelText('Raison d’être');
    fireEvent.change(raison, { target: { value: 'Soutenir le sommeil' } });

    expect(colonnePhases().className).not.toContain('lg:hidden');
    fireEvent.click(screen.getByRole('button', { name: 'Masquer les phases' }));

    expect(colonnePhases().className).toContain('lg:hidden');
    const afficher = screen.getByRole('button', { name: 'Afficher les phases' });
    await waitFor(() => expect(document.activeElement).toBe(afficher));
    expect(afficher.className).toContain('lg:inline-flex');
    // Le rail reste monté, et le brouillon de P15 garde sa saisie.
    expect(screen.getAllByRole('tab', { name: /\d\. / })).toHaveLength(7);
    expect((screen.getByLabelText('Raison d’être') as HTMLTextAreaElement).value).toBe('Soutenir le sommeil');

    fireEvent.click(afficher);
    expect(colonnePhases().className).not.toContain('lg:hidden');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Masquer les phases' })));
    expect(screen.getByRole('button', { name: 'Afficher les phases' }).className).not.toContain('lg:inline-flex');
  });

  it('les quatre commandes de repli ne s’impriment pas ; les colonnes, contenu, restent (X06, PRA-5)', async () => {
    await rendreFiche({ runtime: 'ready' });
    const imprimeCache = /(^|\s)print:hidden(\s|$)/;
    expect(screen.getByRole('button', { name: 'Afficher les phases' }).className).toMatch(imprimeCache);
    expect(screen.getByRole('button', { name: 'Afficher le contexte' }).className).toMatch(imprimeCache);
    expect(screen.getByRole('button', { name: 'Masquer le contexte' }).className).toMatch(imprimeCache);
    // « Masquer les phases » vit seule dans son pied bordé : c'est le pied qui part.
    expect(screen.getByRole('button', { name: 'Masquer les phases' }).parentElement?.className).toMatch(imprimeCache);
    expect(colonnePhases().className).not.toMatch(/print:hidden/);
    expect(colonneContexte().className).not.toMatch(/print:hidden/);
  });

  it('contexte : escamoté d’office de 1 024 à 1 279 px tant que rien n’est choisi, puis suit la commande', async () => {
    await rendreFiche({ runtime: 'ready' });
    expect(colonneContexte().className).toContain('lg:max-xl:hidden');
    expect(screen.getByRole('button', { name: 'Afficher le contexte' }).className).toContain('lg:max-xl:inline-flex');

    fireEvent.click(screen.getByRole('button', { name: 'Masquer le contexte' }));
    expect(colonneContexte().className).toContain('lg:hidden');
    expect(colonneContexte().className).not.toContain('lg:max-xl:hidden');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Afficher le contexte' })));

    fireEvent.click(screen.getByRole('button', { name: 'Afficher le contexte' }));
    expect(colonneContexte().className).not.toMatch(/lg:(max-xl:)?hidden/);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Masquer le contexte' })));
  });

  it('contexte fermé : traitements et décisions de parcours restent dans la zone de travail, sans lecture de plus', async () => {
    const fetchMock = stubFetch({ runtime: 'ready' });
    render(
      <C5FeatureProvider enabled={false}>
        <FichePatientPanel idPatient="PAT001" physioTraitementsActif decisionsParcoursActif />
      </C5FeatureProvider>,
    );
    await waitFor(() => expect(screen.getAllByText('Sophie Nicola').length).toBeGreaterThan(0));
    const zone = document.getElementById('zone-focale') as HTMLElement;
    const encart = within(zone).getByRole('button', { name: /Données physiologiques et traitements/ }).parentElement as HTMLElement;
    expect(within(encart).getByRole('button', { name: /Décisions de parcours/ })).toBeTruthy();
    // Affiché au bureau seulement quand le contexte est fermé.
    expect(encart.className).toContain('lg:max-xl:flex');
    fireEvent.click(screen.getByRole('button', { name: 'Afficher le contexte' }));
    expect(encart.className).not.toMatch(/lg:(max-xl:)?flex/);

    const appelsAvant = fetchMock.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Masquer le contexte' }));
    expect(encart.className).toContain('lg:flex');
    fireEvent.click(screen.getByRole('button', { name: 'Masquer les phases' }));
    fireEvent.click(screen.getByRole('button', { name: 'Afficher les phases' }));
    // Replier n'émet aucune requête : aucune lecture de plus au journal d'accès.
    expect(fetchMock.mock.calls.length).toBe(appelsAvant);
  });

  it('sans les drapeaux des deux instruments, la zone de travail n’en montre aucun', async () => {
    await rendreFiche({ runtime: 'ready' });
    const zone = document.getElementById('zone-focale') as HTMLElement;
    expect(within(zone).queryByRole('button', { name: /Données physiologiques et traitements/ })).toBeNull();
    expect(within(zone).queryByRole('button', { name: /Décisions de parcours/ })).toBeNull();
  });

  it('les replis passent d’un dossier à l’autre pendant la session, sans rien écrire sur l’appareil', async () => {
    const ecritures = vi.spyOn(Storage.prototype, 'setItem');
    try {
      await rendreFiche({ runtime: 'ready' });
      fireEvent.click(screen.getByRole('button', { name: 'Masquer les phases' }));
      fireEvent.click(screen.getByRole('button', { name: 'Masquer le contexte' }));
      const clesRepli = ecritures.mock.calls.map(appel => String(appel[0])).filter(cle => /repli|phases|contexte/i.test(cle));
      expect(clesRepli).toEqual([]);
      cleanup();

      // Dossier suivant : la fiche est remontée (clé du dossier), les replis restent.
      await rendreFiche({ runtime: 'ready' });
      expect(colonnePhases().className).toContain('lg:hidden');
      expect(colonneContexte().className).toContain('lg:hidden');
    } finally {
      ecritures.mockRestore();
    }
    // Deux montages complets de la fiche : sous charge, au-delà des 5 s par défaut.
  }, 20_000);

  it('le bandeau du poste de pilotage ne répète plus le nom du dossier, porté par l’en-tête de fiche', async () => {
    await rendreFiche({ runtime: 'ready' });
    expect(screen.getByRole('heading', { level: 1, name: 'Sophie Nicola' })).toBeTruthy();
    const poste = screen.getByRole('region', { name: 'Poste de pilotage clinique' });
    expect(within(poste).queryByText('Sophie Nicola')).toBeNull();
  });
});

describe('FichePatientPanel — PRA-3b, PR 1 : phase Patient (P05-P07, P31)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('P06 : « Réessayer » (T-17) relit les seuls renseignements et rend le focus à la ligne', async () => {
    // Le bouchon par défaut sert `{}` à la route des consultations : une
    // réponse sans le tableau promis, donc un échec de lecture.
    const base = stubFetch();
    let lectures = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: unknown) => {
        const url = String(input);
        if (url.includes('/api/praticien/consultations')) {
          lectures += 1;
          if (lectures > 1) {
            return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ consultations: [] }) });
          }
        }
        return base(input);
      }),
    );
    render(
      <C5FeatureProvider enabled={false}>
        <FichePatientPanel idPatient="PAT001" phaseDemandee="patient" />
      </C5FeatureProvider>,
    );

    const echec = await screen.findByText(/La fiche signalétique et l’anamnèse n’ont pas pu être lues/);
    const alerte = echec.closest('[role="alert"]') as HTMLElement;
    const avant = base.mock.calls.length;
    fireEvent.click(within(alerte).getByRole('button', { name: 'Réessayer' }));

    const ligne = await screen.findByText(/Aucun renseignement déposé : ni fiche signalétique, ni anamnèse/);
    expect(lectures).toBe(2);
    // Seule la lecture en échec repart : aucune autre route n'est relue.
    expect(base.mock.calls.length).toBe(avant);
    await waitFor(() => expect(document.activeElement?.contains(ligne)).toBe(true));
  });

  it('P05 : la fiche administrative est un h3 sous la phase h2 (Q2 a), ses boutons à 44 px avec focus (Q8 a)', async () => {
    await rendreFiche({ phaseDemandee: 'patient' });
    const titre = await screen.findByRole('heading', { level: 3, name: /Fiche administrative/ });
    const fiche = titre.closest('section') as HTMLElement;
    for (const bouton of within(fiche).getAllByRole('button')) {
      expect(bouton.className).toContain('min-h-11');
      expect(bouton.className).toContain('focus-visible:ring-2');
    }
    for (const champ of within(fiche).getAllByRole('textbox')) {
      expect(champ.className).toContain('min-h-11');
    }
  });

  it('« Débloquer » est bordé (Q3 a), à 44 px, sur une demande de correction comme sur un échu', async () => {
    await rendreFiche({ assignationsModif: true, assignationEchue: true, phaseDemandee: 'patient' });
    const corrections = await screen.findByRole('region', { name: /Demandes de correction de questionnaire en attente/i });
    const echus = screen.getByRole('region', { name: /Questionnaires jamais remplis dont l’échéance est dépassée/i });
    for (const bouton of [
      ...within(corrections).getAllByRole('button', { name: 'Débloquer' }),
      ...within(echus).getAllByRole('button', { name: 'Débloquer' }),
    ]) {
      expect(bouton.className).toContain('border-accent');
      expect(bouton.className).not.toContain('bg-status-warning');
      expect(bouton.className).toContain('min-h-11');
    }
  });
});

// PRA-6h2 : la fiche face à une réponse hors contrat (500 `{error}` d'un autre
// émetteur), et le focus après ses « Réessayer » (arbitrage 20261118-2228-d) —
// au bouton si la relecture échoue encore, au titre du panneau relu sinon.
describe('FichePatientPanel — PRA-6h2 : lecture hors contrat et focus après « Réessayer »', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  /** Sert `reponse` aux `n` premiers appels qui satisfont `cible`, puis le harnais. */
  function intercepter(
    options: Options,
    cible: (url: string) => boolean,
    reponse: () => Promise<unknown>,
    n = 1,
  ) {
    const base = stubFetch(options);
    let restants = n;
    const fetchMock = vi.fn((input: unknown) => {
      if (restants > 0 && cible(String(input))) {
        restants -= 1;
        return reponse();
      }
      return base(input);
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }
  const horsContrat = () =>
    Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({ error: 'Erreur interne' }) });
  const coupure = () => Promise.reject(new Error('coupure réseau'));
  /** Un vrai clic pose le focus sur le bouton ; `fireEvent.click` non. */
  const cliquer = (bouton: HTMLElement) => {
    bouton.focus();
    fireEvent.click(bouton);
  };
  const rendre = (props: Partial<Parameters<typeof FichePatientPanel>[0]> = {}) =>
    render(
      <C5FeatureProvider enabled={false}>
        <FichePatientPanel idPatient="PAT001" {...props} />
      </C5FeatureProvider>,
    );

  it('un 500 `{error}` hors contrat tombe dans l’état d’échec de la fiche, sans faire tomber la page', async () => {
    intercepter({}, url => url.includes('/api/praticien/equilibre'), horsContrat);
    rendre();

    const alerte = await screen.findByRole('alert');
    expect(alerte.textContent).toContain('La fiche patient n’a pas pu être lue.');
    expect(document.body.textContent).not.toContain('Erreur interne');
    expect(within(alerte).getByRole('button', { name: 'Réessayer' })).toBeTruthy();
  });

  it('une réponse 200 sans la forme promise tombe aussi dans l’état d’échec', async () => {
    intercepter(
      {},
      url => url.includes('/api/praticien/equilibre'),
      () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ patient: null }) }),
    );
    rendre();
    const alerte = await screen.findByRole('alert');
    expect(alerte.textContent).toContain('La fiche patient n’a pas pu être lue.');
  });

  it('fiche : « Réessayer » réussi rend le focus au nom du patient, en tête de fiche', async () => {
    intercepter({}, url => url.includes('/api/praticien/equilibre'), horsContrat);
    rendre();
    const alerte = await screen.findByRole('alert');
    cliquer(within(alerte).getByRole('button', { name: 'Réessayer' }));

    const titre = await screen.findByRole('heading', { level: 1, name: 'Sophie Nicola' });
    await waitFor(() => expect(document.activeElement).toBe(titre));
  });

  it('fiche : « Réessayer » encore en échec rend le focus au bouton', async () => {
    stubFetch({ equilibreEchecs: 2 });
    rendre();
    const alerte = await screen.findByRole('alert');
    cliquer(within(alerte).getByRole('button', { name: 'Réessayer' }));

    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Réessayer' })),
    );
    expect(screen.getByText('La fiche patient n’a pas pu être lue.')).toBeTruthy();
  });

  it('corrections : « Réessayer » réussi rend le focus au nom du patient', async () => {
    intercepter(
      { assignationsModif: true },
      url => url.includes('/api/praticien/patients') && url.includes('modification_demandee'),
      coupure,
    );
    rendre();
    const bouton = await screen.findByRole('button', { name: 'Réessayer la lecture des corrections de questionnaire' });
    cliquer(bouton);

    await waitFor(() => expect(screen.getByText(/1 demande de correction de questionnaire en attente/i)).toBeTruthy());
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Sophie Nicola' })),
    );
  });

  it('envois (phase Données) : « Réessayer » réussi rend le focus au titre de la zone focale', async () => {
    intercepter(
      {},
      url => url.includes('/api/praticien/patients') && url.endsWith('?idPatient=PAT001'),
      coupure,
    );
    rendre({ phaseDemandee: 'donnees' });
    const bouton = await screen.findByRole('button', { name: 'Réessayer la lecture des envois' });
    cliquer(bouton);

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Réessayer la lecture des envois' })).toBeNull());
    expect(screen.getByText(/^Envois :/)).toBeTruthy();
    const zone = document.getElementById('zone-focale') as HTMLElement;
    await waitFor(() => expect(document.activeElement).toBe(within(zone).getByRole('heading', { level: 2 })));
  });

  it('onglet Trajectoire : « Réessayer » réussi rend le focus au panneau, nommé par son onglet', async () => {
    intercepter({}, url => url.includes('/api/praticien/trajectoire'), horsContrat);
    rendre({ ongletInitial: 'trajectoire' });
    await waitFor(() => expect(document.getElementById('panneau-trajectoire')).toBeTruthy());
    const panneau = document.getElementById('panneau-trajectoire') as HTMLElement;
    const bouton = await within(panneau).findByRole('button', { name: 'Réessayer' });
    cliquer(bouton);

    await waitFor(() => expect(within(panneau).queryByRole('button', { name: 'Réessayer' })).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(panneau));
  });
});

// ── PRA-6n : banc structurel de la hiérarchie des titres ───────────────────
// Le `h1` de la fiche est le nom du dossier (PRA-6e) ; sous lui, aucun saut de
// niveau, onglet par onglet et phase par phase. C'est l'absence de ce banc qui
// avait laissé passer le saut h3 → h5 d'`OptionsAuCockpitBloc` sous
// `ConstatsParcoursPanel` (revue de PRA-6e). Les dialogues ont leur racine
// propre (`Dialog.Title` en h2) et se jugent à part.

/** Titres exposés à l'arbre d'accessibilité, dans l'ordre du document. */
function titresExposes(racine: ParentNode = document.body): { niveau: number; texte: string }[] {
  return Array.from(racine.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6, [role="heading"]'))
    .filter(el => !el.closest('[hidden]'))
    .filter(el => {
      const details = el.closest('details');
      return !details || details.open || Boolean(el.closest('summary'));
    })
    .map(el => ({
      niveau: el.getAttribute('aria-level') ? Number(el.getAttribute('aria-level')) : Number(el.tagName.slice(1)),
      texte: (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
    }));
}

/** Les sauts : un titre plus profond de plus d'un niveau que celui qui le précède. */
function sautsDeNiveau(titres: { niveau: number; texte: string }[], racine: number): string[] {
  const sauts: string[] = [];
  let precedent = racine - 1;
  for (const titre of titres) {
    if (titre.niveau > precedent + 1) sauts.push(`h${precedent} → h${titre.niveau} « ${titre.texte} »`);
    precedent = titre.niveau;
  }
  return sauts;
}

describe('FichePatientPanel — hiérarchie des titres, sans saut (PRA-6n)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  // Synthétiques : aucun code d'hypothèse ni d'option réel.
  const TETE_CONFIRMEE = {
    id: 'c1', ordre: '1', acte: 'pose', hypotheseCode: 'HYP_TEST_A', verdict: 'confirmee', motif: null,
    note: null, aRevoirLe: null, idConstatRemplace: null, praticienEmail: 'praticien@wellneuro.fr',
    acteLe: '2026-10-10T09:00:00.000Z', pieces: [],
  };
  const CONSTATS = {
    ok: true,
    structureSignee: true,
    offertes: [{ hypotheseCode: 'HYP_TEST_A', libelle: 'Hypothèse de test' }],
    aujourdhui: '2026-10-20',
    hypotheses: [{ hypotheseCode: 'HYP_TEST_A', tete: TETE_CONFIRMEE, aRelire: [], historique: [TETE_CONFIRMEE] }],
    citables: [],
    optionsBibliotheque: {
      lecture: 'ok',
      etatStructure: 'signee',
      hypotheses: [{
        hypotheseCode: 'HYP_TEST_A',
        options: [{
          id: 'OPT_BANC_A',
          populations: ['POP_BANC'],
          rubriques: [{ rubrique: 'dose', renvois: ['information_manquante'], etat: 'validee', texte: 'Texte validé synthétique.', valideLe: '2026-11-13T10:00:00.000Z' }],
        }],
      }],
    },
  };
  const SYNTHESES = {
    syntheses: [{
      statut: 'Validee_Praticien',
      dateValidation: '2026-11-01T10:00:00.000Z',
      syntheseJson: { resume_praticien: 'Résumé synthétique.', narratif_patient: 'Narratif synthétique.' },
    }],
  };

  async function rendreFicheComplete() {
    const base = stubFetch({ runtime: 'ready', trajectoire: 'cycleJ21Mesure', checkins: 'unPoint' });
    const reponse = (payload: unknown) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(payload) });
    vi.stubGlobal('fetch', vi.fn((input: unknown, init?: unknown) => {
      const url = String(input);
      if (url.includes('/api/praticien/biologie/constats')) return reponse(CONSTATS);
      if (url.includes('/api/praticien/synthese')) return reponse(SYNTHESES);
      return (base as unknown as (i: unknown, n?: unknown) => unknown)(input, init);
    }));
    render(
      <C5FeatureProvider enabled={false}>
        <CbFeatureProvider enabled={false} bioConstatEnabled>
          <FichePatientPanel idPatient="PAT001" />
        </CbFeatureProvider>
      </C5FeatureProvider>,
    );
    await waitFor(() => expect(screen.getAllByText('Sophie Nicola').length).toBeGreaterThan(0));
  }

  it('chaque phase du poste de pilotage : un h1, aucun saut, et le titre de phase seul en h2 dans la zone focale', async () => {
    await rendreFicheComplete();
    const rail = screen.getByRole('tablist', { name: 'Cycle clinique' });
    const phases = ['Patient', 'Données fiables', 'Compréhension', 'Décision 21 j', 'Actions', 'Suivi', 'Réévaluation'];
    for (const libelle of phases) {
      fireEvent.click(within(rail).getByRole('tab', { name: new RegExp(`^\\d\\. ${libelle}`) }));
      const zone = document.getElementById('zone-focale') as HTMLElement;
      await waitFor(() => expect(within(zone).getAllByRole('heading', { level: 2 })[0]?.textContent).toBe(libelle));
      // Le panneau de la phase Actions est bien rendu : le banc le juge.
      if (libelle === 'Actions') await screen.findByRole('heading', { name: 'Protocole 21 jours' });

      const titres = titresExposes();
      expect(titres[0]?.niveau, `phase ${libelle}`).toBe(1);
      expect(sautsDeNiveau(titres, 1), `phase ${libelle}`).toEqual([]);
      const h2DeZone = titresExposes(zone).filter(t => t.niveau <= 2).map(t => t.texte);
      expect(h2DeZone, `phase ${libelle}`).toEqual([libelle]);
    }
  });

  it('chaque onglet de la fiche : un h1, aucun saut — Biologie compris, avec les options sous un constat confirmé', async () => {
    await rendreFicheComplete();
    const onglets = screen.getByRole('tablist', { name: 'Vues de la fiche patient' });
    for (const libelle of ['Poste de pilotage', 'Les 12 besoins', 'Alimentation', 'Trajectoire', 'Biologie', 'Correspondance']) {
      fireEvent.click(within(onglets).getByRole('tab', { name: libelle }));
      await waitFor(() =>
        expect(within(onglets).getByRole('tab', { name: libelle }).getAttribute('aria-selected')).toBe('true'),
      );
      // Le cas qui a échappé à PRA-6e : le bloc des options, rendu sous le h3
      // de l'hypothèse confirmée de `ConstatsParcoursPanel`.
      if (libelle === 'Biologie') await screen.findByRole('region', { name: 'Bibliothèque des options' });

      const titres = titresExposes();
      expect(titres[0]?.niveau, `onglet ${libelle}`).toBe(1);
      expect(sautsDeNiveau(titres, 1), `onglet ${libelle}`).toEqual([]);
    }
  });

  it('tiroir de synthèse : ses intertitres en h3 sous le h2 du dialogue, aucun saut', async () => {
    await rendreFicheComplete();
    fireEvent.click(screen.getByRole('button', { name: /Synthèse IA & booklet/i }));
    const dialogue = await screen.findByRole('dialog');
    await within(dialogue).findByText('Résumé synthétique.');

    const titres = titresExposes(dialogue);
    expect(titres[0]?.niveau).toBe(2);
    expect(sautsDeNiveau(titres, 2)).toEqual([]);
    expect(within(dialogue).getByRole('heading', { level: 3, name: 'Résumé praticien' })).toBeTruthy();
    expect(within(dialogue).getByRole('heading', { level: 3, name: 'Narratif patient' })).toBeTruthy();
  });
});

// PRA-6o ([[D-488]] DOC-22, T-95) : tant que le dossier n'est pas affiché, le
// nom n'est pas connu ; la page garde un titre, « Fiche patient », au-dessus
// du message, qui ne change pas. Une fois la fiche lue, le titre est le nom.
describe('FichePatientPanel — titre des états sans dossier (PRA-6o)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  /** Sert `reponse` à la lecture de la fiche (`/api/praticien/equilibre`), le harnais au reste. */
  function servirFiche(reponse: () => Promise<unknown>) {
    const base = stubFetch({});
    vi.stubGlobal('fetch', vi.fn((input: unknown) =>
      String(input).includes('/api/praticien/equilibre') ? reponse() : base(input),
    ));
  }
  const contrat = (payload: unknown, status: number) =>
    () => Promise.resolve({ ok: false, status, json: () => Promise.resolve(payload) });
  const rendre = () =>
    render(
      <C5FeatureProvider enabled={false}>
        <FichePatientPanel idPatient="PAT001" />
      </C5FeatureProvider>,
    );
  /** Un seul h1, « Fiche patient », en tête, avant le message. */
  function attendreTitreSansDossier(message: string) {
    const titres = screen.getAllByRole('heading', { level: 1 });
    expect(titres.map(t => t.textContent)).toEqual(['Fiche patient']);
    const corps = screen.getByText(message);
    expect(titres[0].compareDocumentPosition(corps) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }

  it('pendant le chargement', () => {
    servirFiche(() => new Promise(() => {}));
    rendre();
    attendreTitreSansDossier('Chargement de la fiche patient...');
  });

  // PRA-6p (question 20261130-1419-d) : l'attente est annoncée — le message
  // est un `status`, son bloc (titre compris) est `aria-busy` ; l'état
  // « occupé » tombe dès que la lecture aboutit.
  it('pendant le chargement, l’attente est annoncée et le bloc occupé', () => {
    servirFiche(() => new Promise(() => {}));
    const { container } = rendre();
    const statut = screen.getByRole('status');
    expect(statut.textContent).toBe('Chargement de la fiche patient...');
    const bloc = screen.getByRole('heading', { level: 1, name: 'Fiche patient' }).closest('[aria-busy]');
    expect(bloc?.getAttribute('aria-busy')).toBe('true');
    expect(bloc?.contains(statut)).toBe(true);
    expect(container.querySelectorAll('[aria-busy="true"]')).toHaveLength(1);
  });

  it('la lecture aboutie, plus rien n’est occupé', async () => {
    servirFiche(contrat({ unavailable: true, reason: 'patient_not_found' }, 404));
    const { container } = rendre();
    await screen.findByText('Patient introuvable.');
    expect(container.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('patient introuvable', async () => {
    servirFiche(contrat({ unavailable: true, reason: 'patient_not_found' }, 404));
    rendre();
    await screen.findByText('Patient introuvable.');
    attendreTitreSansDossier('Patient introuvable.');
  });

  it('session expirée', async () => {
    servirFiche(contrat({ unavailable: true, reason: 'unauthenticated' }, 401));
    rendre();
    const message = 'Votre session a expiré. Déconnectez-vous puis reconnectez-vous.';
    await screen.findByText(message);
    attendreTitreSansDossier(message);
  });

  it('échec de lecture : le titre reste hors de l’alerte, puis laisse la place au nom', async () => {
    stubFetch({ equilibreEchecs: 1 });
    rendre();
    const alerte = await screen.findByRole('alert');
    attendreTitreSansDossier('La fiche patient n’a pas pu être lue.');
    expect(within(alerte).queryByRole('heading')).toBeNull();

    fireEvent.click(within(alerte).getByRole('button', { name: 'Réessayer' }));
    await screen.findByRole('heading', { level: 1, name: 'Sophie Nicola' });
    expect(screen.queryByRole('heading', { level: 1, name: 'Fiche patient' })).toBeNull();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });
});

// PRA-3a ([[D-481]] §1 bis, variante A du prototype, question
// 20261126-2231-d) : les arcs d'alliance suivent l'identité dans l'en-tête,
// par `LienDecor`, hors de l'accessibilité ; ni texte, ni titre en plus. La
// géométrie (aucune hauteur ajoutée, tout ou rien) se reçoit en E2E
// (`e2e/fiche-entete-decor.spec.ts`) : jsdom ne calcule pas la mise en page.
describe('FichePatientPanel — motif d’alliance de l’en-tête (PRA-3a)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const rendre = () =>
    render(
      <C5FeatureProvider enabled={false}>
        <FichePatientPanel idPatient="PAT001" />
      </C5FeatureProvider>,
    );

  it('un seul motif, les arcs, posé après l’identité et avant les actions', async () => {
    stubFetch({});
    const { container } = rendre();
    const titre = await screen.findByRole('heading', { level: 1, name: 'Sophie Nicola' });
    const motifs = container.querySelectorAll('[data-lien-decor]');
    expect(motifs).toHaveLength(1);
    const motif = motifs[0] as HTMLElement;
    expect(motif.dataset.lienDecor).toBe('entete-fiche');
    expect(motif.dataset.element).toBe('alliance-arcs');
    expect(motif.getAttribute('aria-hidden')).toBe('true');
    expect(motif.textContent).toBe('');
    expect(titre.compareDocumentPosition(motif) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const action = screen.getByRole('button', { name: 'Mode consultation' });
    expect(motif.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Tout ou rien : masqué par défaut, rendu entier par la requête de
    // conteneur de son enveloppe, qui ne prend que l'espace libre.
    expect(motif.className.split(/\s+/)).toEqual(
      expect.arrayContaining(['hidden', 'w-[106px]', 'shrink-0', '[@container(min-width:118px)]:block', 'print:!hidden']),
    );
    const enveloppe = motif.parentElement as HTMLElement;
    expect(enveloppe.className.split(/\s+/)).toEqual(
      expect.arrayContaining(['-ml-3', 'flex-1', 'basis-0', 'min-w-0', '[container-type:inline-size]']),
    );
    // La règle de conteneur passait après le `print:hidden` de la primitive :
    // l'enveloppe se masque elle-même à l'impression (constat du banc E2E),
    // gardée depuis que la primitive force `print:!hidden` (COM-4).
    expect(enveloppe.className.split(/\s+/)).toContain('print:hidden');
  });

  it('ne change pas les titres de la fiche : un seul h1, le nom', async () => {
    stubFetch({});
    rendre();
    await screen.findByRole('heading', { level: 1, name: 'Sophie Nicola' });
    expect(screen.getAllByRole('heading', { level: 1 }).map(t => t.textContent)).toEqual(['Sophie Nicola']);
  });

  it('aucun motif tant que le dossier n’est pas affiché', () => {
    const base = stubFetch({});
    vi.stubGlobal('fetch', vi.fn((input: unknown) =>
      String(input).includes('/api/praticien/equilibre') ? new Promise(() => {}) : base(input),
    ));
    const { container } = rendre();
    screen.getByText('Chargement de la fiche patient...');
    expect(container.querySelector('[data-lien-decor]')).toBeNull();
  });
});
