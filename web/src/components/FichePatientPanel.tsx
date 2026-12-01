'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode, RefObject } from 'react';
import Link from 'next/link';
import { PanneauSuperpose } from '@/components/ui/PanneauSuperpose';
import {
  Activity,
  Check,
  ChevronRight,
  Circle,
  ClipboardList,
  Clock,
  FileText,
  HelpCircle,
  ListChecks,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Pill,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  Utensils,
  type LucideIcon,
} from 'lucide-react';
import type { EquilibreApiResponse, PrioriteBesoin } from '@/app/api/praticien/equilibre/route';
import type { PatientsApiResponse } from '@/app/api/praticien/patients/route';
import type { PatchAssignationResponse } from '@/app/api/praticien/assignations/route';
import type { ReponsesApiResponse, ReponseQuestionnaire } from '@/app/api/praticien/reponses/route';
import type { ResultatMomentum } from '@/lib/equilibre/types';
// Import de VALEUR depuis un module FEUILLE (il n'importe rien) : la mention
// suit la doctrine sans traîner le moteur d'équilibre dans le bundle client.
import {
  MENTION_MOYENNE_BESOINS_MESURES,
  MENTION_NATURE_INDICE_GLOBAL,
  mentionBesoinsMesures,
} from '@/lib/equilibre/natureIndiceGlobal';
import {
  MENTION_POIDS_EGAL_MOTIVE,
  MENTION_SOURCES_INDISPONIBLES,
  mentionSourcesStabilite,
} from '@/lib/praticien/mentionStabiliteMetabolique';
import {
  lignesProvenance,
  lignesProvenanceMomentum,
  MENTION_PLAFOND_APPLIQUE,
  MENTION_SOURCE_NON_ENREGISTREE,
  provenanceEtablie,
  provenanceMomentumEtablie,
} from '@/lib/praticien/provenanceChiffre';
// Même patron, même raison : `rideauT0.ts` est une feuille sans import, alors
// que `preconditionsT0.ts` — qui la ré-exporte — tire Prisma par
// `orientationService`.
import { estDuRideauT0 } from '@/lib/clinical-engine/rideauT0';
// Deux feuilles de plus, deux règles partagées et non recopiées : le prédicat
// d'annulabilité (le même que la route et le tableau des patients) et celui de
// péremption d'un envoi sans échéance.
import { estAnnulable } from '@/lib/praticien/annulabilite';
import { anciennete, envoiPerime, JOURS_PEREMPTION_ENVOI } from '@/lib/assignations/peremption';
import { MESSAGE_DOSSIER_CLOS } from '@/lib/patient/cycleDeVie';
import { AnnulationAssignationDialog } from '@/components/ui/AnnulationAssignationDialog';
import { RelanceEnvoisDialog } from '@/components/patient-cockpit/RelanceEnvoisDialog';
import { focusPerdu } from '@/components/ui/useFocusApresRelecture';
import { isDeadlineExpired } from '@/lib/patient-access';
import { AGENDA_SOMMEIL_ID } from '@/lib/agenda-sommeil/types';
import {
  MESSAGE_RELANCE_SANS_REPONSE,
  dateLimiteAffichee,
  messageResultatRelance,
  nouvelleDateLimiteRelance,
  type ResultatRelance,
} from '@/lib/praticien/relanceEcheance';
import type { AnnulationAssignationResponse } from '@/app/api/praticien/assignations/annulation/route';
import type { ScoreSubScore } from '@/lib/scoring/types';
import type { Trajectoire } from '@/lib/protocol/trajectoire';
import type { ModeVieDate } from '@/lib/equilibre/modeVie';
import type { OngletFiche, PhaseFiche } from '@/lib/praticien/ongletsFiche';
import { buildMiniSynthese } from '@/lib/scoring/miniSynthese';
import {
  descriptifsDeScores,
  getArrayField,
  syntheseSansRedondanceSousScores,
} from '@/lib/scoring/descriptifsScores';
import { ETIQUETTE_NON_INTERPRETABLE } from '@/lib/scoring/passationsNonInterpretables';
import { texteScoreNonCalcule } from '@/lib/scoring/enqueteAlimentaireIncomplete';
import { lecturesAffichees } from '@/lib/scoring/lecturesAffichees';
import { ConstatsBiomarqueursBesoin1 } from '@/components/besoins/ConstatsBiomarqueursBesoin1';
import { ScoreGauge } from '@/components/ui/ScoreGauge';
import { ScoreZones } from '@/components/ui/ScoreZones';
import { Badge, varianteInterpretation } from '@/components/ui/Badge';
import { CerclesBesoinsCockpit, MENTION_CARTE_LIEE } from '@/components/patient-cockpit/CerclesBesoinsCockpit';
import { cleBesoin, grouperBesoinsParStrate } from '@/lib/praticien/ordreBesoins';
import { DetailEcartDecision, DetailMotifNonMesure } from '@/components/patient-cockpit/DetailMotifNonMesure';
import { DetailProvenance } from '@/components/patient-cockpit/DetailProvenance';
import { LIGNE_VERSION_SCORING_NON_CONSERVEE } from '@/components/patient-cockpit/MissingDataPanel';
import { Chip } from '@/components/ui/Chip';
import { SpiraleTrajectoire } from '@/components/ui/SpiraleTrajectoire';
import { ModeConsultation } from '@/components/ui/ModeConsultation';
import { LienDecor } from '@/components/ui/LienDecor';
import { useFocusApresRelecture } from '@/components/ui/useFocusApresRelecture';
import { ChiffresMasquesProvider, useChiffresMasques, ValeurMasquee } from '@/components/patient-cockpit/ChiffresMasques';
import { PatientPreview } from '@/components/PatientPreview';
import { DetailBesoinsPanel } from '@/components/DetailBesoinsPanel';
import { PractitionerFoodObservationPanel } from '@/components/food-observation/PractitionerFoodObservationPanel';
import { CorrespondanceMedecinPanel } from '@/components/correspondance/CorrespondanceMedecinPanel';
import {
  RenseignementsPatientPanel,
  phraseEtatRenseignements,
  useRenseignementsPatient,
} from '@/components/patient-cockpit/RenseignementsPatientPanel';
import {
  ClinicalRuntimeSection,
  type EtatRuntimeClinique,
  type PhaseCycleClinique,
} from '@/components/patient-cockpit/ClinicalRuntimeSection';
import type {
  EtatPhaseApiResponse,
  EtatPhaseComprehension,
} from '@/app/api/praticien/objectifs/etat-phase/route';
import { ObjectifNegociePanel } from '@/components/patient-cockpit/ObjectifNegociePanel';
import { ComprehensionPanel } from '@/components/patient-cockpit/ComprehensionPanel';
import { DocumentsRemisPanel } from '@/components/patient-cockpit/DocumentsRemisPanel';
import { DocumentsDeposesPanel } from '@/components/patient-cockpit/DocumentsDeposesPanel';
import { TrajectoirePanel } from '@/components/patient-cockpit/TrajectoirePanel';
import { EvolutionPanel } from '@/components/patient-cockpit/EvolutionPanel';
import { ComparaisonPassationsPanel } from '@/components/patient-cockpit/ComparaisonPassationsPanel';
import type { ComparaisonsPassations } from '@/lib/scoring/comparaisonPassations';
import { EstimeMesurePanel } from '@/components/patient-cockpit/EstimeMesurePanel';
import { ConstatsParcoursPanel } from '@/components/biologie/ConstatsParcoursPanel';
import { PhysioTraitementsPanel } from '@/components/physio-traitements/PhysioTraitementsPanel';
import { DecisionsParcoursPanel } from '@/components/decisions-parcours/DecisionsParcoursPanel';
import { ConstatsBesoinPanel } from '@/components/besoins/ConstatsBesoinPanel';
import { VignetteConstatBesoin } from '@/components/besoins/VignetteConstatBesoin';
import { useVignettesConstats } from '@/components/besoins/useVignettesConstats';
import { PropositionBilanSection } from '@/components/biologie/PropositionBilanSection';
import { CeQuiComptePanel } from '@/components/patient-cockpit/CeQuiComptePanel';
import { AgendaSommeilPraticienPanel } from '@/components/agenda-sommeil/AgendaSommeilPraticienPanel';
import { AgendaAlimentairePraticienPanel } from '@/components/agenda-alimentaire/AgendaAlimentairePraticienPanel';
import { rythmeDeclareDeReponses } from '@/lib/equilibre/discordanceRythme';
import { deriverEpisodeBandeau, phaseInitiale } from '@/lib/trajectoire-partagee/contrat';
import {
  entreesPhaseDueDuDossier,
  phaseDueDuDossier,
  statutPhase as calculerStatutPhase,
  type EntreesStatutsPhases,
} from '@/lib/trajectoire-partagee/statutsPhases';
import {
  type CertificationLue,
  libelleCertificationPassation,
} from '@/lib/certification-libelles';
import type { ValidationErgoC1Fixture } from '@/lib/clinical-engine/validationErgoFixture';
import type { RelectureProtocoleSoumission } from '@/components/patient-cockpit/ProtocolMiniBuilder';
import type { ProtocolDraft } from '@/lib/clinical-engine/types';
import { FicheAdministrativePanel } from '@/components/dossier/FicheAdministrativePanel';
import { ExportDossierPanel } from '@/components/patient-cockpit/ExportDossierPanel';
import { useReplisFiche } from '@/components/patient-cockpit/replisFiche';
import { TRAIT_ICONE } from '@/components/ui/icone';
import { usePatientGestesDossier } from '@/components/dossier/usePatientGestesDossier';
import { elementsMenuDossier, type PatientRowData } from '@/components/ui/PatientRow';
import { DossierConfirmDialog } from '@/components/ui/DossierConfirmDialog';
import { MenuActions } from '@/components/ui/MenuActions';
import { texteMotifMomentumCockpit } from '@/lib/equilibre/motifsMomentum';

// Un chiffre dont la provenance n'est pas établie ne s'affiche pas
// ([[D-333]] §2 règle 1) — et ne se confond pas avec « Non mesuré ».
function SourceNonEnregistree({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 bg-surface border border-border rounded-xl p-4 h-[148px]">
      <span className="text-sm text-muted-foreground">{MENTION_SOURCE_NON_ENREGISTREE}</span>
      <span className="text-xs text-muted-foreground uppercase tracking-wide text-center">{label}</span>
    </div>
  );
}

// Mode consultation ([[D-354]] §3) : la carte reste, sans valeur — ni jauge,
// ni mention de base, ni provenance (elle date une valeur qu'on ne montre pas).
function ChiffreMasque({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 bg-surface border border-border rounded-xl p-4 h-[148px]">
      <ValeurMasquee className="text-sm" />
      <span className="text-xs text-muted-foreground uppercase tracking-wide text-center">{label}</span>
    </div>
  );
}

function ObjetGauge({
  label,
  value,
  mention,
  tolerance,
  base,
  plafond,
  provenance,
}: {
  label: string;
  value: number | null;
  /** Nature du chiffre, servie sous la jauge quand il n'est pas un score
   *  clinique (`DC-20`). Absente pour les objets qui n'en ont pas besoin. */
  mention?: string;
  /** Motif déclaré du poids égal d'un objet ([[D-333]] §3, [[D-463]] §3).
   *  Servi sous la mention. */
  tolerance?: string;
  /** Ce sur quoi le chiffre est établi (« Calculé sur 8 besoins mesurés sur
   *  12 », [[D-329]] §3). Servie sous la mention, seulement si un chiffre
   *  s'affiche. */
  base?: string;
  /** Le chiffre a été plafonné ([[D-106]]) : la mention seule (Q9). */
  plafond?: string;
  /** Lignes de provenance datée ; `null` quand elle n'est pas établie — le
   *  chiffre ne s'affiche alors pas. Obligatoire : aucun chiffre sans elle. */
  provenance: string[] | null;
}) {
  const chiffresMasques = useChiffresMasques();
  if (value === null) {
    return (
      <div className="flex flex-col items-center justify-center gap-1 bg-surface border border-border rounded-xl p-4 h-[148px]">
        <span className="text-sm text-muted-foreground">Non mesuré</span>
        <span className="text-xs text-muted-foreground uppercase tracking-wide text-center">{label}</span>
      </div>
    );
  }
  if (!provenance) return <SourceNonEnregistree label={label} />;
  if (chiffresMasques) return <ChiffreMasque label={label} />;
  return (
    <div className="flex flex-col items-center">
      <ScoreGauge value={value} label={label} />
      {mention && <span className="mt-1 text-xs text-muted-foreground text-center">{mention}</span>}
      {tolerance && <span className="text-xs text-muted-foreground text-center">{tolerance}</span>}
      {base && <span className="text-xs text-muted-foreground text-center">{base}</span>}
      {plafond && <span className="text-xs text-muted-foreground text-center">{plafond}</span>}
      <DetailProvenance objet={label} lignes={provenance} />
    </div>
  );
}

function MomentumCard({
  momentum,
  motif,
  provenance,
}: {
  momentum: ResultatMomentum | null;
  /** Le motif d'absence ([[D-397]]) déjà rédigé ; `null` : réponse antérieure au lot. */
  motif: string | null;
  provenance: string[] | null;
}) {
  const chiffresMasques = useChiffresMasques();
  if (!momentum) {
    return (
      <div className="flex flex-col items-center justify-center gap-1 bg-surface border border-border rounded-xl p-4 min-h-[148px]">
        <span className="text-sm text-muted-foreground">Non mesuré</span>
        <span className="text-xs text-muted-foreground uppercase tracking-wide">Momentum</span>
        <span className="text-xs text-muted-foreground text-center">{motif ?? 'Historique insuffisant'}</span>
      </div>
    );
  }
  if (!provenance) return <SourceNonEnregistree label="Momentum" />;
  if (chiffresMasques) return <ChiffreMasque label="Momentum" />;
  const signe = momentum.delta > 0 ? '+' : '';
  return (
    <div className="flex flex-col items-center justify-center gap-1 bg-surface border border-border rounded-xl p-4 min-h-[148px]">
      <span className="text-2xl font-bold text-foreground">
        {signe}
        {momentum.delta}
      </span>
      <span className="text-xs text-muted-foreground uppercase tracking-wide">Momentum</span>
      {/* VARIANTE NEUTRE DANS LES TROIS SENS — [[D-106]], `DC-22`.
          Ce badge portait `success` sur une hausse et `warning` sur une baisse.
          Or ce delta est la variation du TOTAL, dont l'arbitrage du 2026-08-24
          établit qu'il n'a aucune interprétation clinique : le colorer en vert
          ou en orange EST cette interprétation, servie au praticien sous forme
          de couleur au lieu de mots. C'est exactement ce que la décision retire
          au libellé patient (« En progression ») ; le laisser ici aurait
          corrigé la phrase et gardé le jugement. */}
      <Badge variant="neutral">{momentum.tendance}</Badge>
      <span className="text-3xs text-muted-foreground text-center leading-tight">
        {MENTION_NATURE_INDICE_GLOBAL}
      </span>
      <DetailProvenance objet="Momentum" lignes={provenance} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Poste de pilotage (A6-R1) — ossature
// ---------------------------------------------------------------------------

const ONGLETS: { id: OngletFiche; libelle: string }[] = [
  { id: 'cockpit', libelle: 'Poste de pilotage' },
  { id: 'besoins', libelle: 'Les 12 besoins' },
  { id: 'alimentation', libelle: 'Alimentation' },
  { id: 'trajectoire', libelle: 'Trajectoire' },
  { id: 'evolution', libelle: 'Évolution' },
  { id: 'biologie', libelle: 'Biologie' },
  { id: 'correspondance', libelle: 'Correspondance' },
];

// En mode consultation, seuls ces deux onglets restent ([[D-354]] §4) :
// Alimentation, Trajectoire, Évolution, Biologie et Correspondance sont
// masqués — l'évolution chiffrée y est refusée ([[D-560]] §2).
const ONGLETS_CONSULTATION: readonly OngletFiche[] = ['cockpit', 'besoins'];

// LA LISTE VIT DANS `lib/praticien/ongletsFiche.ts`, pas ici : la page serveur
// doit valider `?phase=` avant de le passer, et un module `'use client'` ne
// s'appelle pas côté serveur. Deux listes dériveraient, et la dérive se lirait
// comme un deep-link qui « ne marche pas » sur la phase qu'une seule connaît.
type IdPhase = PhaseFiche;
// `inconnu` : l'état réel n'a pas pu être établi (runtime en chargement ou en
// erreur) — on l'affiche tel quel plutôt que d'affirmer « à ouvrir ».
type StatutPhase = 'fait' | 'en_attente' | 'a_ouvrir' | 'inconnu';

// Colonne vertébrale = le cycle clinique 3.x. Une phase = une zone focale ;
// on navigue par phase, jamais par défilement (A6-R1).
const PHASES: { id: IdPhase; libelle: string; runtime: PhaseCycleClinique | null }[] = [
  { id: 'patient', libelle: 'Patient', runtime: null },
  { id: 'donnees', libelle: 'Données fiables', runtime: 'donnees' },
  { id: 'comprehension', libelle: 'Compréhension', runtime: 'comprehension' },
  { id: 'decision', libelle: 'Décision 21 j', runtime: 'decision' },
  { id: 'actions', libelle: 'Actions', runtime: 'actions' },
  { id: 'suivi', libelle: 'Suivi', runtime: 'suivi' },
  { id: 'reevaluation', libelle: 'Réévaluation', runtime: 'reevaluation' },
];

const LIBELLE_STATUT: Record<StatutPhase, string> = {
  fait: 'renseignée',
  en_attente: 'en attente',
  a_ouvrir: 'à ouvrir',
  inconnu: 'indéterminée',
};

/**
 * Le libellé de statut, QUALIFIÉ PAR LA PHASE pour « en attente » — le même
 * mot désignait deux situations opposées (audit du cockpit 2026-09-02) : sur
 * « Données fiables », le praticien attend une matière qui vient du patient
 * (questionnaires, scores) ; sur les autres phases, c'est à lui d'agir. Les
 * trois autres statuts restent inchangés — leurs mots ne portaient pas
 * d'ambiguïté.
 *
 * « COMPRÉHENSION » A CHANGÉ DE CAMP LE 2026-09-10, ET LE LIBELLÉ N'AVAIT PAS
 * SUIVI. La qualification l'avait rangée du côté patient parce que son statut
 * lisait alors les couvertures des douze besoins — de la matière déposée par
 * lui. `D-161` §10 a fait lire tout autre chose à ce statut : un objectif
 * ACTIF et une synthèse PUBLIÉE, deux actes du praticien dont aucun n'attend
 * un geste du patient (ni ratification, ni réponse d'étape n'y entrent). Le
 * mot désignait donc l'acteur opposé, sur une phase où c'est au praticien de
 * jouer — le défaut même que la qualification existait pour empêcher.
 * Constaté sur un dossier réel vierge d'objectif, le 2026-09-10.
 */
function libelleStatut(id: IdPhase, statut: StatutPhase): string {
  if (statut !== 'en_attente') return LIBELLE_STATUT[statut];
  // « Suivi » en attente = protocole diffusé, aucun point d'étape encore rendu
  // ([[D-255]], lot 4) : c'est le patient qui a la main.
  return id === 'donnees' || id === 'suivi' ? 'en attente du patient' : 'à traiter';
}

/**
 * « en attente depuis le 08/09 (4 j) » — LA DATE D'ABORD, les jours ensuite.
 *
 * L'ordre n'est pas cosmétique. La date est SERVIE par la route, donc exacte ;
 * le nombre de jours est calculé dans le navigateur, à son horloge, et peut
 * basculer d'une unité autour de minuit. Cet écran tient déjà cette règle pour
 * l'échéance — `isDeadlineExpired` n'y est jamais rejoué, c'est le serveur qui
 * décide (cf. `dateLimite` dans la route). Ici rien n'est décidé : le nombre de
 * jours est un repère de tri visuel, pas un verdict, et il vient après la
 * donnée qui fait foi.
 *
 * Sous un jour, on ne dit PAS « (0 j) » : un envoi du matin n'est pas une
 * attente, et l'afficher comme telle ferait chercher un retard qui n'existe pas.
 */
// Le statut n'est jamais porté par la seule couleur : icône + texte.
function IconeStatut({ statut }: { statut: StatutPhase }) {
  if (statut === 'fait') return <Check aria-hidden="true" size={14} strokeWidth={2.5} className="text-status-success" />;
  if (statut === 'en_attente') return <Clock aria-hidden="true" size={14} strokeWidth={TRAIT_ICONE} className="text-accent" />;
  if (statut === 'inconnu') return <HelpCircle aria-hidden="true" size={14} strokeWidth={TRAIT_ICONE} className="text-muted-foreground" />;
  return <Circle aria-hidden="true" size={14} strokeWidth={TRAIT_ICONE} className="text-muted-foreground" />;
}

// Instrument à tiroir — mince habillage de la primitive `PanneauSuperpose`
// (audit 2026-09-02, lot 2) : le bouton d'instrument et le sur-titre restent
// ici, la mécanique Radix (portail, thème, fermeture) vit dans la primitive.
// `onOpenChange` remonte l'ouverture pour les tiroirs à chargement paresseux.
function InstrumentTiroir({
  libelle,
  description,
  icone: Icone,
  children,
  large = false,
  onOpenChange,
  sousLibelle,
}: {
  libelle: string;
  description: string;
  icone: LucideIcon;
  children: ReactNode;
  /** Dérogation de largeur (maquette : 440px par défaut ; les tableaux
   * denses comme « Détail des réponses » gardent la pane large). */
  large?: boolean;
  onOpenChange?: (ouvert: boolean) => void;
  /** Seconde ligne du bouton, lue sans ouvrir le tiroir (« Les 12 besoins » :
   *  le compte des besoins mesurés, [[D-352]] §1). */
  sousLibelle?: string;
}) {
  return (
    <PanneauSuperpose
      variante="tiroir"
      largeur={large ? 'large' : 'focale'}
      titre={libelle}
      description={description}
      surtitre="Instrument"
      onOpenChange={onOpenChange}
      declencheur={
        <button
          type="button"
          className="flex min-h-12 w-full items-center gap-2 rounded-[11px] border border-border bg-surface px-3 py-2 text-left text-14 font-medium text-foreground shadow-card hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
        >
          <Icone aria-hidden="true" size={18} strokeWidth={TRAIT_ICONE} className="shrink-0 text-primary" />
          <span className="min-w-0 flex-1">
            {libelle}
            {sousLibelle && <span className="block text-xs font-normal text-muted-foreground">{sousLibelle}</span>}
          </span>
          <ChevronRight aria-hidden="true" size={16} strokeWidth={TRAIT_ICONE} className="shrink-0 text-muted-foreground" />
        </button>
      }
    >
      {children}
    </PanneauSuperpose>
  );
}

/**
 * Le tiroir « Synthèse IA & booklet » AFFICHE la dernière synthèse validée
 * sur place, en lecture seule (audit 2026-09-02, constat « 3 clics et un
 * changement de route pour lire un texte ») — la génération et l'édition
 * restent dans l'espace dédié. Chargement PARESSEUX : rien ne part tant que
 * le tiroir n'est pas ouvert (l'ouverture d'une fiche déclenche déjà ~30
 * requêtes — angle mort perf du contre-audit), puis une seule lecture.
 */
function TiroirSyntheseInline({ idPatient }: { idPatient: string }) {
  // [[D-354]] amendement DOC-15 (Q10) : en mode consultation, aucun lien ne
  // quitte la fiche. Le contexte des chiffres masqués est posé par la fiche
  // exactement quand le mode est actif.
  const enConsultation = useChiffresMasques();
  const [etat, setEtat] = useState<'repos' | 'chargement' | 'chargee' | 'erreur'>('repos');
  const [validee, setValidee] = useState<{
    statut: string;
    dateValidation: string | null;
    resume: string | null;
    narratif: string | null;
  } | null>(null);

  const charger = useCallback(async () => {
    setEtat('chargement');
    try {
      const r = await fetch(`/api/praticien/synthese?idPatient=${encodeURIComponent(idPatient)}`);
      const d = (await r.json()) as {
        syntheses?: { statut?: string; dateValidation?: string | null; syntheseJson?: unknown }[];
      };
      if (!r.ok) {
        setEtat('erreur');
        return;
      }
      // La plus récente VALIDÉE (le tri du serveur fait foi) ; les brouillons
      // ne se montrent pas ici — les relire est un geste d'édition, pas de
      // consultation de dossier.
      const derniere = (d.syntheses ?? []).find(
        s => s.statut === 'Validee_Praticien' || s.statut === 'Corrigee_Praticien',
      );
      if (!derniere) {
        setValidee(null);
        setEtat('chargee');
        return;
      }
      const json = derniere.syntheseJson;
      const champ = (cle: string): string | null => {
        if (typeof json !== 'object' || json === null) return null;
        const valeur = (json as Record<string, unknown>)[cle];
        return typeof valeur === 'string' && valeur.trim() ? valeur : null;
      };
      setValidee({
        statut: derniere.statut ?? '',
        dateValidation: derniere.dateValidation ?? null,
        resume: champ('resume_praticien'),
        narratif: champ('narratif_patient'),
      });
      setEtat('chargee');
    } catch {
      setEtat('erreur');
    }
  }, [idPatient]);

  return (
    <InstrumentTiroir
      libelle="Synthèse IA & booklet"
      description="Relire la dernière synthèse validée ; générer et éditer dans l’espace dédié."
      icone={Sparkles}
      onOpenChange={ouvert => {
        if (ouvert && etat === 'repos') void charger();
      }}
    >
      <div className="flex flex-col gap-3">
        {etat === 'chargement' && (
          <p role="status" className="text-sm text-muted-foreground">Chargement de la synthèse…</p>
        )}
        {etat === 'erreur' && (
          <p role="alert" className="text-sm text-status-warning">
            La synthèse n’a pas pu être lue — ce n’est pas une absence de synthèse.
          </p>
        )}
        {etat === 'chargee' && !validee && (
          <p className="text-sm text-muted-foreground">Aucune synthèse validée pour ce dossier.</p>
        )}
        {etat === 'chargee' && validee && (
          <div className="rounded-lg border border-border bg-background p-4">
            <p className="text-xs font-medium text-muted-foreground">
              {validee.statut === 'Corrigee_Praticien' ? 'Validée et corrigée' : 'Validée'}
              {validee.dateValidation
                ? ` le ${new Date(validee.dateValidation).toLocaleDateString('fr-FR')}`
                : ''}
              {' '}— lecture seule.
            </p>
            {validee.resume && (
              <>
                <h3 className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Résumé praticien
                </h3>
                <p className="mt-1 whitespace-pre-wrap text-sm text-foreground">{validee.resume}</p>
              </>
            )}
            {validee.narratif && (
              <>
                <h3 className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Narratif patient
                </h3>
                <p className="mt-1 whitespace-pre-wrap text-sm text-foreground">{validee.narratif}</p>
              </>
            )}
          </div>
        )}
        {!enConsultation && (
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/dashboard/synthese?idPatient=${encodeURIComponent(idPatient)}`}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          >
            <Sparkles aria-hidden="true" size={16} />
            Ouvrir la synthèse IA
          </Link>
          {/* Continuité vers la composition de document — la page accepte
              ?idPatient= depuis le lot 2a ; plus de re-sélection à la main. */}
          <Link
            href={`/dashboard/documents?idPatient=${encodeURIComponent(idPatient)}`}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-border px-4 text-sm font-medium text-foreground hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          >
            Composer un document
          </Link>
        </div>
        )}
      </div>
    </InstrumentTiroir>
  );
}

export function FichePatientPanel({
  idPatient,
  ongletInitial,
  phaseDemandee,
  compteRenduDemande,
  fixtureValidationErgo = null,
  lienMagiqueActif = false,
  physioTraitementsActif = false,
  decisionsParcoursActif = false,
  constatBesoinActif = false,
}: {
  idPatient: string;
  /** Onglet d'ouverture (deep-link `?onglet=`, validé par la page serveur). */
  ongletInitial?: OngletFiche;
  /**
   * Phase d'ouverture (deep-link `?phase=`, validée par la page serveur).
   *
   * Vaut une navigation du praticien : elle prime sur la règle D5 et n'est pas
   * écrasée. Voir `phaseChoisieParPraticien` plus bas.
   */
  phaseDemandee?: PhaseFiche;
  /** Compte rendu biologique à ouvrir à l'arrivée (deep-link `?compteRendu=`,
   *  validé par la page serveur — carte du Fil, [[D-268]]). */
  compteRenduDemande?: string;
  fixtureValidationErgo?: ValidationErgoC1Fixture | null;
  /** Drapeau G4, lu au serveur par la page. Sans lui, le menu du cockpit perd
   *  « Lien à usage unique (24 h) » que le rayon, lui, propose. */
  lienMagiqueActif?: boolean;
  /** Drapeau `WN_PHYSIO_TRAITEMENTS` ([[D-335]] §9), lu au serveur par la page :
   *  éteint, le tiroir des données physiologiques et des traitements n'existe pas. */
  physioTraitementsActif?: boolean;
  /** Drapeau `WN_DECISIONS_PARCOURS` ([[D-343]] §11), lu au serveur par la page :
   *  éteint, le tiroir des décisions de parcours n'existe pas. */
  decisionsParcoursActif?: boolean;
  /** Drapeau `WN_CONSTAT_BESOIN` ([[D-347]] §8), lu au serveur par la page :
   *  éteint, l'onglet « Besoins » ne porte pas le bloc des constats. */
  constatBesoinActif?: boolean;
}) {
  const [data, setData] = useState<EquilibreApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [reponses, setReponses] = useState<ReponseQuestionnaire[]>([]);
  const [comparaisons, setComparaisons] = useState<ComparaisonsPassations | null>(null);
  const [loadingReponses, setLoadingReponses] = useState(true);
  // Un échec de lecture des questionnaires reçus n'est JAMAIS rendu comme
  // « aucun questionnaire » (T-60, PRA-3b) : la route répond `reponses: []`
  // avec un statut d'erreur, que la liste vide confondait avec un dossier sans
  // réponse. La comparaison des passations se tait derrière ce message.
  const [echecReponses, setEchecReponses] = useState(false);
  const [assignationsModif, setAssignationsModif] = useState<PatientsApiResponse['assignations']>([]);
  // Un échec de lecture n'est JAMAIS rendu comme « aucune demande » : ce serait
  // la même affirmation fausse que celle corrigée ici, et elle laisserait le
  // questionnaire verrouillé côté patient sans que rien ne le signale. Même
  // discipline que `etatTrajectoire` plus bas.
  const [etatCorrections, setEtatCorrections] = useState<'chargement' | 'chargees' | 'erreur'>('chargement');
  /**
   * L'ÉTAT RÉEL DE LA PHASE 3 (`D-161` §10). Jusqu'ici son statut ne lisait que
   * les couvertures des douze besoins — ni objectif, ni ratification, ni
   * synthèse —, et un dossier sans le moindre objectif s'affichait
   * « renseignée ».
   *
   * `null` tant que la lecture n'a pas abouti, et le statut rend alors
   * « indéterminée » : même discipline que `etatCorrections` et
   * `etatTrajectoire` — un échec de lecture n'est jamais rendu comme un état
   * connu.
   */
  const [etatPhase3, setEtatPhase3] = useState<EtatPhaseComprehension | null>(null);
  const [etatPhase3Lu, setEtatPhase3Lu] = useState<'chargement' | 'lu' | 'erreur'>('chargement');
  // Vrai seulement si le serveur a confirmé avoir appliqué NOS filtres et
  // compte en base plus de lignes qu'il n'en a rendues.
  const [correctionsTronquees, setCorrectionsTronquees] = useState(false);
  // Garde de fraîcheur : la lecture se relance au changement de patient et au
  // clic de « Réessayer ». Sans elle, une réponse lente concernant le patient
  // précédent écraserait celle du patient affiché — soit les demandes de
  // correction d'un autre dossier, avec leur bouton « Débloquer ».
  const generationCorrections = useRef(0);
  /*
   * ── LE QUESTIONNAIRE JAMAIS REMPLI DONT L'ÉCHÉANCE EST PASSÉE ─────────────
   *
   * Angle mort constaté en production le 2026-09-12. Le portail refuse la
   * saisie dès que la date limite est dépassée, et n'en exempte que trois
   * statuts — dont `deverrouille`. Le geste de déblocage existe bien
   * (`PATCH /api/praticien/assignations`), mais l'écran ne l'offrait QUE sur
   * les demandes de correction : un questionnaire simplement JAMAIS REMPLI et
   * échu n'entrait dans aucune liste. Aucun bouton nulle part, et un patient
   * définitivement bloqué sans que rien ne le signale.
   *
   * Liste tenue à part de `assignationsModif`, et non fondue avec elle : les
   * deux se règlent par le MÊME geste mais ne disent pas la même chose. L'une
   * rapporte une demande DU PATIENT, l'autre un silence. Les confondre
   * enverrait le praticien chercher un commentaire qui n'existe pas.
   */
  const [assignationsEchues, setAssignationsEchues] = useState<PatientsApiResponse['assignations']>([]);
  const [etatEchues, setEtatEchues] = useState<'chargement' | 'chargees' | 'erreur'>('chargement');
  const generationEchues = useRef(0);
  // La vignette du constat du praticien sur un besoin sans score, au tiroir des 12
  // besoins ([[D-551]] §1) : lue hors du rendu, derrière `WN_CONSTAT_BESOIN` ;
  // drapeau éteint, aucune requête.
  const [relectureVignettes, setRelectureVignettes] = useState(0);
  const vignettesConstats = useVignettesConstats(idPatient, constatBesoinActif, relectureVignettes);
  /*
   * ── « 9 REÇUS » NE DISAIT PAS « SUR COMBIEN » ─────────────────────────────
   *
   * Demande propriétaire du 2026-09-12, sur un dossier réel : la phase
   * « Données fiables » annonçait le nombre de passations reçues et rien
   * d'autre. Neuf sur quoi ? Un dossier à qui il manque un questionnaire du
   * rideau T0 se lisait exactement comme un dossier complet.
   *
   * COMPTE ADMINISTRATIF, ET IL RESTE SÉPARÉ DU CLINIQUE. « 6 en attente » dit
   * qu'un envoi n'est pas revenu ; « données manquantes » (MissingDataPanel,
   * juste en dessous) dit qu'une revue clinique reste à préparer. Les fondre
   * ferait passer un retard d'envoi pour un manque clinique — ce que `DC-24`
   * interdit précisément.
   *
   * LES ANNULÉES SONT HORS DU DÉNOMINATEUR, et c'est un choix : `Annulée` est
   * le geste par lequel le praticien dit « je ne l'attends plus », et c'est
   * aussi ce que `evaluerSecondRideau` en fait. Un compte qui les garderait
   * afficherait une attente que personne n'attend. Elles sont donc dites à
   * part, jamais tues.
   */
  // LE DOSSIER ADMINISTRATIF, LU PAR SA PROPRE ROUTE (LOT-06).
  //
  // PAS depuis `/api/praticien/equilibre`, qui ne sert que quatre champs et dont
  // le DTO est CLINIQUE : l'élargir aurait mêlé l'adresse postale et le NIR aux
  // données de scoring, dans une charge que d'autres surfaces lisent aussi.
  //
  // `null` tant que la lecture n'a pas abouti, et un état d'erreur DISTINCT de
  // l'absence : un dossier illisible ne doit jamais se rendre comme un dossier
  // vide — le praticien croirait que rien n'a été saisi.
  const [dossier, setDossier] = useState<PatientsApiResponse['patients'][number] | null>(null);
  const [etatDossier, setEtatDossier] = useState<'chargement' | 'charge' | 'erreur'>('chargement');
  const [passations, setPassations] = useState<PatientsApiResponse['assignations']>([]);
  // `tronque` EST UN ÉTAT À PART ENTIÈRE, pas une variante d'erreur : la
  // lecture a réussi, mais la route plafonne à 40 lignes et ce dossier en
  // porte davantage. Un compte tiré d'une liste tronquée serait faux vers le
  // bas — exactement le défaut que les trois filtres serveur de cette route
  // ont déjà corrigé trois fois. On le dit, on ne devine pas.
  const [etatPassations, setEtatPassations] = useState<'chargement' | 'chargees' | 'tronque' | 'erreur'>('chargement');
  const generationPassations = useRef(0);
  // Annulation d'un envoi depuis la fiche — même route, même modale et même
  // prédicat que le tableau des patients (`PatientsPanel`). Rien n'est
  // réinventé ici : c'est le MÊME geste, rendu atteignable là où le praticien
  // constate l'attente.
  const [annulationCible, setAnnulationCible] = useState<
    { idAssignation: string; titre: string; emailPatient: string; nbJourneesAgenda: number | null } | null
  >(null);
  const [annulationEnCours, setAnnulationEnCours] = useState(false);
  const [erreurAnnulation, setErreurAnnulation] = useState<string | null>(null);
  // RELANCER UN ENVOI ÉCHU ([[D-562]]) : la ligne cliquée nomme l'envoi que la
  // route relit sous verrou ; le dialogue liste tous les échus que le clic
  // couvrira (§4). Le résultat s'écrit sous la ligne cliquée.
  const [relanceCible, setRelanceCible] = useState<string | null>(null);
  const [relanceEnCours, setRelanceEnCours] = useState(false);
  const [erreurRelance, setErreurRelance] = useState<string | null>(null);
  const [resultatRelance, setResultatRelance] = useState<{ idAssignation: string; message: string } | null>(null);
  // LE FOCUS APRÈS UNE RELANCE : le dialogue rend le focus au bouton
  // « Relancer », que la relecture démonte aussitôt (la ligne n'est plus
  // échue). Il retombait sur `body`. S'il est perdu, il va au message du
  // résultat, rendu focusable par programme — aucun texte neuf.
  const resultatRelanceRef = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    if (resultatRelance && resultatRelanceRef.current && focusPerdu(resultatRelanceRef.current)) {
      resultatRelanceRef.current.focus();
    }
  }, [resultatRelance]);
  const [deverrouillageId, setDeverrouillageId] = useState<string | null>(null);
  // Le refus du déblocage, tel que la route l'écrit ([[D-422]] §2) : sans lui,
  // un suivi clos ou une annulée laissaient le bouton revenir sans rien dire.
  const [refusDeblocage, setRefusDeblocage] = useState<{ idAssignation: string; message: string } | null>(null);
  // Suivi clôturé ([[D-427]]) : « Débloquer » grisé, et le refus de la route
  // écrit d'emblée sous chaque ligne — plus besoin d'un clic pour l'apprendre.
  // Tant que la fiche n'est pas lue, le bouton reste : la route refuse.
  const suiviClos = Boolean(dossier?.suiviClotureLe);
  const [modeConsultationActif, setModeConsultationActif] = useState(false);
  const [ongletActif, setOngletActifBrut] = useState<OngletFiche>(ongletInitial ?? 'cockpit');
  // MODE CONSULTATION : UN ONGLET MASQUÉ NE S'OUVRE PAS ([[D-354]] §4). Tout
  // geste qui y mène — bandeau, runtime clinique, clavier — ramène au cockpit.
  // L'activation elle-même y ramène (§8), et sans retour mémorisé : en
  // quittant le mode, le praticien reste là où il est.
  const setOngletActif = (onglet: OngletFiche) =>
    setOngletActifBrut(modeConsultationActif && !ONGLETS_CONSULTATION.includes(onglet) ? 'cockpit' : onglet);
  const ongletsVisibles = modeConsultationActif ? ONGLETS.filter(o => ONGLETS_CONSULTATION.includes(o.id)) : ONGLETS;
  const activerModeConsultation = () => {
    setModeConsultationActif(true);
    if (!ONGLETS_CONSULTATION.includes(ongletActif)) setOngletActifBrut('cockpit');
  };
  // Filet : un rappel retenu d'un rendu antérieur au mode (sa garde lisait
  // encore le mode éteint) ne laisse pas un onglet masqué ouvert.
  useEffect(() => {
    if (modeConsultationActif && !ONGLETS_CONSULTATION.includes(ongletActif)) setOngletActifBrut('cockpit');
  }, [modeConsultationActif, ongletActif]);
  // L'onglet actif se MÉMORISE comme la phase (par patient, en localStorage,
  // audit 2026-09-02) : après un aller-retour hors de la fiche, le praticien
  // retrouve l'onglet qu'il consultait. Le deep-link `?onglet=` prime
  // toujours (intention explicite) ; la mémoire ne se lit qu'à défaut, DANS
  // UN EFFET — jamais dans l'initialisateur d'état, où `window` casserait le
  // rendu serveur et désaccorderait l'hydratation.
  const clefOngletMemorise = `wn.fiche.dernier-onglet.${idPatient}`;
  const ongletRestaureRef = useRef(false);
  useEffect(() => {
    if (ongletRestaureRef.current) return;
    ongletRestaureRef.current = true;
    if (ongletInitial) return;
    try {
      const brut = window.localStorage.getItem(clefOngletMemorise);
      if (brut && ONGLETS.some(o => o.id === brut)) setOngletActifBrut(brut as OngletFiche);
    } catch {
      // Stockage local indisponible : la mémoire est un confort, jamais une
      // condition (même doctrine que la mémoire de phase).
    }
  }, [ongletInitial, clefOngletMemorise]);
  useEffect(() => {
    try {
      window.localStorage.setItem(clefOngletMemorise, ongletActif);
    } catch {
      // Idem : jamais une condition.
    }
  }, [ongletActif, clefOngletMemorise]);
  // L'ONGLET « CORRESPONDANCE » RESTE MONTÉ APRÈS SA PREMIÈRE VISITE. Il porte
  // le seul formulaire long de la fiche — une transcription de plusieurs
  // milliers de caractères — et le démontage à chaque changement d'onglet
  // jetait le brouillon sans un mot. Le conteneur porte déjà `hidden` ; il
  // suffit de cesser de démonter l'enfant. Aucune requête n'est rejouée : le
  // fil et les synthèses sont chargés par des effets dépendant du seul
  // `idPatient`.
  //
  // L'état retient LE DOSSIER visité, pas un booléen : sur un changement de
  // patient sans remontage, un simple drapeau ferait charger le fil d'un
  // dossier dont l'onglet n'a jamais été ouvert — donc écrire une ligne au
  // journal d'accès pour une lecture que personne n'a demandée.
  const [dossierCorrespondanceOuvert, setDossierCorrespondanceOuvert] = useState<string | null>(null);
  useEffect(() => {
    if (ongletActif === 'correspondance') setDossierCorrespondanceOuvert(idPatient);
  }, [ongletActif, idPatient]);
  const correspondanceMontee = dossierCorrespondanceOuvert === idPatient;
  // LA PROPOSITION DE BILAN DE L'ONGLET « BIOLOGIE » RESTE MONTÉE APRÈS SA
  // PREMIÈRE VISITE ([[D-319]]), par la même règle : le destinataire du
  // courrier, le courrier établi et le refus à trancher du document patient ne
  // se perdent pas à un changement d'onglet. Retenir LE DOSSIER, pas un
  // booléen : sa lecture journalise l'accès (`G-TRUST-04`).
  const [dossierBiologieOuvert, setDossierBiologieOuvert] = useState<string | null>(null);
  useEffect(() => {
    if (ongletActif === 'biologie') setDossierBiologieOuvert(idPatient);
  }, [ongletActif, idPatient]);
  // Demandes d'ouverture de l'arbitrage, venues de l'onglet « Biologie » :
  // un compteur, que la section clinique lit comme un geste.
  const [demandesArbitrage, setDemandesArbitrage] = useState(0);
  // Déclarations faites dans la proposition de l'onglet : la section clinique
  // relit ses dérivés (analytes sur lesquels une action peut attendre).
  const [declarationsProposition, setDeclarationsProposition] = useState(0);
  // Phase focale. Point de départ : 'patient' — la PREMIÈRE étape annoncée
  // par le rail, jamais le milieu de la séquence (audit du cockpit
  // 2026-09-02 : s'initialiser sur 'decision' faisait s'ouvrir chaque dossier
  // sur la 4e étape pendant la fenêtre transitoire). La phase réellement due
  // est ensuite calculée par la règle D5 (SP-CONV LOT-02) dès que l'état
  // runtime est établi — sauf si le praticien a déjà navigué.
  //
  // `phaseDemandee` (deep-link `?phase=`) COURT-CIRCUITE ce point de départ et,
  // plus bas, la règle D5 elle-même : un lien qui désigne une phase doit
  // l'ouvrir, sinon il ne sert à rien. La valeur vient du serveur, elle est donc
  // identique au rendu et à l'hydratation — contrairement à la mémoire locale,
  // qui ne peut être lue qu'après le montage.
  const [phaseActive, setPhaseActive] = useState<IdPhase>(phaseDemandee ?? 'patient');
  // Sous-vue de la phase Compréhension (audit 2026-09-02) — voir le bloc de
  // rendu : bascule par `hidden`, jamais par démontage.
  const [sousVueComprehension, setSousVueComprehension] = useState<'objectif' | 'comprehension'>('objectif');

  // FICHE SIGNALÉTIQUE ET ANAMNÈSE — une seule lecture pour deux lecteurs : la
  // ligne d'état de la zone focale « Patient » et l'instrument à tiroir. Elle
  // ne part PAS au montage de la fiche, qui déclenche déjà une trentaine de
  // requêtes : la phase « Patient » l'amorce (effet ci-dessous), et le tiroir
  // la déclenche s'il est ouvert depuis une autre phase.
  const renseignements = useRenseignementsPatient(idPatient);
  const { etat: etatRenseignements, charger: chargerRenseignements } = renseignements;
  const ligneRenseignementsRef = useRef<HTMLDivElement>(null);
  const relireRenseignements = useCallback(async () => {
    await chargerRenseignements();
    ligneRenseignementsRef.current?.focus();
  }, [chargerRenseignements]);
  useEffect(() => {
    if (phaseActive === 'patient' && etatRenseignements === 'repos') void chargerRenseignements();
  }, [phaseActive, etatRenseignements, chargerRenseignements]);
  // UN DEEP-LINK VAUT UNE NAVIGATION DU PRATICIEN : sans cela, la règle D5
  // s'exécuterait dès l'état runtime établi et écraserait la phase demandée par
  // celle qu'elle juge due — le lien partagé afficherait alors autre chose que
  // ce qu'il désigne, une seconde après l'ouverture.
  //
  // IL N'EST EN REVANCHE PAS MÉMORISÉ. `choisirPhase` écrit en localStorage ;
  // ici, non. Un lien reçu d'un confrère ne doit pas réécrire silencieusement la
  // phase par défaut du destinataire sur ce dossier : il ouvre une vue, il ne
  // change pas une habitude.
  const phaseChoisieParPraticien = useRef(phaseDemandee !== undefined);
  const phaseInitialiseeRef = useRef(false);
  const [trajectoire, setTrajectoire] = useState<Trajectoire | null>(null);
  // Mode de vie 7 domaines (LOT-02) — servi par la même lecture de trajectoire.
  const [modeViePresent, setModeViePresent] = useState<ModeVieDate | null>(null);
  const [modeVieT0CycleCourant, setModeVieT0CycleCourant] = useState<ModeVieDate | null>(null);
  // « inconnue » tant qu'aucune lecture n'a abouti : un échec de lecture ne
  // doit JAMAIS être présenté comme une absence d'épisode (affirmation fausse
  // sur l'historique clinique).
  const [etatTrajectoire, setEtatTrajectoire] = useState<'inconnue' | 'chargement' | 'chargee' | 'erreur'>('inconnue');
  const [erreurTrajectoire, setErreurTrajectoire] = useState<string | null>(null);
  const generationTrajectoire = useRef(0);
  const [etatRuntime, setEtatRuntime] = useState<EtatRuntimeClinique | null>(null);
  /**
   * COMPTEUR D'ASSEMBLAGES, pas un booléen (Alliance 6.0-B, LOT-03).
   *
   * Le panneau objectif est autonome ; la carte de décision, elle, n'existe que
   * dans la réponse de confirmation d'épisode que reçoit la section clinique.
   * Ce compteur est le seul lien entre les deux : la section dit « je viens de
   * demander un assemblage », le panneau relit la table.
   *
   * Un booléen ne marcherait qu'UNE FOIS. Un praticien peut confirmer un
   * épisode, écarter une proposition, puis confirmer de nouveau ; le compteur
   * change à chaque fois, un drapeau resterait à `true` et le second
   * rafraîchissement n'aurait jamais lieu.
   */
  const [assemblages, setAssemblages] = useState(0);
  /**
   * LE CHEMIN INVERSE DU PRÉCÉDENT, et il manquait. `assemblages` dit au
   * panneau objectif qu'un assemblage vient d'avoir lieu ; celui-ci dit à la
   * section clinique qu'on lui en DEMANDE un. Les deux transitent par la fiche
   * parce que ni l'un ni l'autre des panneaux ne voit son voisin — le panneau
   * objectif n'a pas la carte, la section clinique n'a pas la liste.
   */
  const [demandesAssemblage, setDemandesAssemblage] = useState(0);
  const refsPhases = useRef<(HTMLButtonElement | null)[]>([]);
  const refsOnglets = useRef<(HTMLButtonElement | null)[]>([]);
  // Replis du rail des phases et du contexte (PRA-3a, T-14, T-15) : le focus
  // suit la commande — jamais laissé sur un bouton qui vient de disparaître.
  // Il se pose APRÈS le rendu, quand la commande d'arrivée est affichée.
  const { phasesMasquees, contexteMasque, poserPhasesMasquees, poserContexteMasque } = useReplisFiche();
  const refsReplis = useRef<Record<'masquerPhases' | 'afficherPhases' | 'masquerContexte' | 'afficherContexte', HTMLButtonElement | null>>({
    masquerPhases: null,
    afficherPhases: null,
    masquerContexte: null,
    afficherContexte: null,
  });
  const [focusRepli, setFocusRepli] = useState<keyof typeof refsReplis.current | null>(null);
  useEffect(() => {
    if (!focusRepli) return;
    refsReplis.current[focusRepli]?.focus();
    setFocusRepli(null);
  }, [focusRepli, phasesMasquees, contexteMasque]);
  const replier = (geste: 'masquerPhases' | 'afficherPhases' | 'masquerContexte' | 'afficherContexte') => {
    if (geste === 'masquerPhases') poserPhasesMasquees(true);
    if (geste === 'afficherPhases') poserPhasesMasquees(false);
    if (geste === 'masquerContexte') poserContexteMasque(true);
    if (geste === 'afficherContexte') poserContexteMasque(false);
    setFocusRepli(
      geste === 'masquerPhases' ? 'afficherPhases'
        : geste === 'afficherPhases' ? 'masquerPhases'
          : geste === 'masquerContexte' ? 'afficherContexte'
            : 'masquerContexte',
    );
  };
  // Classes de largeur, littérales pour Tailwind. Sous 1 024 px, rien ne se
  // replie : colonnes empilées, sans commande (prototype validé). Contexte
  // sans choix de la session (`null`) : escamoté d'office de 1 024 à 1 279 px.
  const classesColonnePhases = phasesMasquees ? 'lg:hidden' : '';
  const classesCommandeAfficherPhases = phasesMasquees ? 'hidden lg:inline-flex' : 'hidden';
  const classesColonneContexte =
    contexteMasque === true ? 'lg:hidden' : contexteMasque === null ? 'lg:max-xl:hidden' : '';
  const classesContexteFerme =
    contexteMasque === true ? 'hidden lg:flex' : contexteMasque === null ? 'hidden lg:max-xl:flex' : 'hidden';
  const classesCommandeAfficherContexte =
    contexteMasque === true ? 'hidden lg:inline-flex' : contexteMasque === null ? 'hidden lg:max-xl:inline-flex' : 'hidden';
  // Harnais de validation ergonomique C1 (dev uniquement — voir
  // validationErgoFixture.ts) : la fixture est construite côté serveur par la
  // page et reçue en prop ; le brouillon relu (Épreuve 2) est construit par le
  // moteur via la route dev /api/dev/validation-ergo. Rien n'est sauvegardé
  // ni transmis au patient.
  const fixtureErgo = fixtureValidationErgo;
  // MÊMES CONDITIONS QU'AVANT LE DÉMÉNAGEMENT : la proposition n'existait que
  // sur un épisode T0 confirmé et hors fiche d'ergonomie (revue adverse de F57
  // PR 2, P2-2) — le déménagement ne l'ouvre pas plus tôt.
  const propositionMontee = dossierBiologieOuvert === idPatient
    && etatRuntime?.episodeConfirme === true
    && !fixtureErgo;
  const [protocolDraftErgo, setProtocolDraftErgo] = useState<ProtocolDraft | null>(null);
  const [erreurErgo, setErreurErgo] = useState<string | null>(null);

  const relectureErgo = (soumission: RelectureProtocoleSoumission) => {
    fetch('/api/dev/validation-ergo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(soumission),
    })
      .then(async r => {
        const payload = await r.json();
        if (!r.ok || !payload.protocolDraft) {
          throw new Error(typeof payload.error === 'string' ? payload.error : 'Réponse inattendue.');
        }
        setProtocolDraftErgo(payload.protocolDraft as ProtocolDraft);
        setErreurErgo(null);
      })
      .catch((error: unknown) => {
        setProtocolDraftErgo(null);
        setErreurErgo(error instanceof Error ? error.message : 'Impossible de construire le brouillon relu.');
      });
  };

  const chargerFiche = useCallback(() => {
    setLoading(true);
    return fetch(`/api/praticien/equilibre?idPatient=${encodeURIComponent(idPatient)}`)
      .then(async r => {
        const d = (await r.json()) as EquilibreApiResponse;
        // Une réponse au contrat (`unavailable`) garde son motif ; une réponse
        // hors contrat (500 `{error}` d'un autre émetteur, forme inattendue)
        // tombe dans l'état d'échec de la fiche au lieu de faire tomber la
        // page sur `data.patient` (PRA-6h2).
        if (d && typeof d === 'object' && 'unavailable' in d) return d;
        if (
          !r.ok
          || !d
          || typeof d !== 'object'
          || !('patient' in d)
          || !d.patient
          || typeof d.objetsCliniques !== 'object'
          || d.objetsCliniques === null
          || !Array.isArray(d.priorites)
        ) {
          throw new Error('Réponse hors contrat');
        }
        return d;
      })
      .then((d: EquilibreApiResponse) => setData(d))
      .catch(() => setData({ unavailable: true, reason: 'exception' }))
      .finally(() => setLoading(false));
  }, [idPatient]);
  // « Réessayer » de la fiche et du bandeau des corrections : le titre relu
  // est le nom du patient, en tête de fiche (arbitrage 20261118-2228-d).
  const relectureFiche = useFocusApresRelecture();
  const relectureCorrections = useFocusApresRelecture(relectureFiche.titreRef);
  // Échus (phase Patient) et envois (phase Données) : le titre relu est celui
  // de la zone focale, qui porte la phase affichée.
  const titreZoneFocaleRef = useRef<HTMLHeadingElement>(null);
  const relectureEchues = useFocusApresRelecture(titreZoneFocaleRef);
  const relecturePassations = useFocusApresRelecture(titreZoneFocaleRef);
  // Onglet Trajectoire : pas de titre propre, le panneau est nommé par son
  // onglet et reçoit déjà le focus quand on l'ouvre depuis la Réévaluation.
  const relectureTrajectoire = useFocusApresRelecture<HTMLDivElement>();

  useEffect(() => {
    chargerFiche();
  }, [chargerFiche]);

  useEffect(() => {
    // ROUTE À PART, ET JOURNALISÉE. La fiche appelle déjà `equilibre`, ce qui
    // aurait évité une lecture — mais `lib/equilibre` est nommément un
    // consommateur INTERDIT de « ce qui compte », et le module de compréhension
    // a interdiction de l'importer : lui faire lire les tables d'alliance irait
    // contre l'esprit de deux gardes (arbitrage du 2026-09-10).
    setEtatPhase3Lu('chargement');
    fetch(`/api/praticien/objectifs/etat-phase?idPatient=${encodeURIComponent(idPatient)}`)
      .then((r) => r.json())
      .then((d: EtatPhaseApiResponse) => {
        if (!d.ok) {
          setEtatPhase3(null);
          setEtatPhase3Lu('erreur');
          return;
        }
        setEtatPhase3(d.etat);
        setEtatPhase3Lu('lu');
      })
      .catch(() => {
        setEtatPhase3(null);
        setEtatPhase3Lu('erreur');
      });
  }, [idPatient]);

  // Les comparaisons dépendent des ancres de cycle (D-406 §3) : la liste se
  // relit aussi après un geste qui relit la trajectoire (confirmation d'une
  // ancre). Une lecture antérieure encore en vol n'écrase pas la plus récente.
  const emailReponses = data && !('unavailable' in data) ? data.patient.email : null;
  const generationReponses = useRef(0);
  const chargerReponses = useCallback(async () => {
    if (!emailReponses) return;
    const generation = ++generationReponses.current;
    setLoadingReponses(true);
    try {
      const res = await fetch(`/api/praticien/reponses?email=${encodeURIComponent(emailReponses)}`);
      if (!res.ok) throw new Error(`reponses ${res.status}`);
      const d = (await res.json()) as ReponsesApiResponse;
      if (generation !== generationReponses.current) return;
      setReponses(d.reponses ?? []);
      setComparaisons(d.comparaisons ?? null);
      setEchecReponses(false);
    } catch {
      if (generation !== generationReponses.current) return;
      setReponses([]);
      setComparaisons(null);
      setEchecReponses(true);
    } finally {
      if (generation === generationReponses.current) setLoadingReponses(false);
    }
  }, [emailReponses]);

  // `data` reste une dépendance : toute relecture du dossier relit la liste,
  // comme avant.
  useEffect(() => {
    void chargerReponses();
  }, [data, chargerReponses]);

  // « Réessayer » (T-17) relit la seule lecture des réponses, puis rend le
  // focus au contenu relu : le bouton disparaît si la lecture réussit, et le
  // focus ne doit pas retomber sur le corps de la page.
  const relireReponses = useCallback(
    async (cible: RefObject<HTMLDivElement | null>) => {
      await chargerReponses();
      cible.current?.focus();
    },
    [chargerReponses],
  );
  const carteReponsesRef = useRef<HTMLDivElement>(null);
  const tableauReponsesRef = useRef<HTMLDivElement>(null);
  const echecLectureReponses = (cible: RefObject<HTMLDivElement | null>) => (
    <div role="alert" className="flex flex-wrap items-center gap-3">
      <span className="min-w-0">
        Les questionnaires reçus n’ont pas pu être lus. Ce n’est pas un dossier sans réponse.
      </span>
      <button
        type="button"
        onClick={() => void relireReponses(cible)}
        className="ml-auto min-h-11 shrink-0 rounded-lg border border-accent px-3 py-1 text-sm font-medium text-solar-ink hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
      >
        Réessayer
      </button>
    </div>
  );

  // Demandes de correction du dossier affiché. Les deux filtres partent au
  // serveur : appliqués en mémoire, ils l'étaient APRÈS la troncature à 40 de la
  // route, et sur les assignations de TOUS les patients — une demande hors des
  // 40 assignations les plus récentes du cabinet n'apparaissait nulle part et
  // n'était donc jamais débloquée. La route trie par `dateAssignation desc` :
  // ce sont précisément les dossiers anciens, ceux qu'on corrige le plus tard,
  // qui tombaient hors fenêtre.
  //
  // Ne dépend plus de `data` : l'identifiant du patient suffit, et faire
  // attendre ce signal la lecture de l'équilibre le retardait sans raison.
  const chargerCorrections = useCallback(async () => {
    const generation = ++generationCorrections.current;
    setEtatCorrections('chargement');
    const params = new URLSearchParams({ idPatient, statutReponses: 'modification_demandee' });
    try {
      const reponse = await fetch(`/api/praticien/patients?${params.toString()}`);
      const payload = (await reponse.json()) as PatientsApiResponse;
      if (!reponse.ok || payload.unavailable) throw new Error(payload.reason ?? 'exception');
      if (generation !== generationCorrections.current) return;

      // Second passage EN DÉFENSE, pas en filtre : c'est le serveur qui
      // restreint, et c'est lui qui supprime la troncature. Celui-ci garantit
      // seulement qu'aucune ligne d'un autre dossier ne s'affiche si la requête
      // n'a pas été honorée (serveur antérieur à ces paramètres) ; il ne peut
      // rien masquer que le serveur ait correctement rendu.
      const liste = (payload.assignations ?? []).filter(
        a => a.idPatient === idPatient && a.statutReponses === 'modification_demandee',
      );
      const meta = payload.assignationsMeta;
      const filtresHonores =
        meta !== undefined
        && meta.idPatient === idPatient
        && meta.statutReponses === 'modification_demandee';
      setAssignationsModif(liste);
      setCorrectionsTronquees(filtresHonores && meta.total > liste.length);
      setEtatCorrections('chargees');
    } catch {
      if (generation !== generationCorrections.current) return;
      setAssignationsModif([]);
      setCorrectionsTronquees(false);
      setEtatCorrections('erreur');
    }
  }, [idPatient]);

  useEffect(() => {
    void chargerCorrections();
  }, [chargerCorrections]);

  /*
   * Même patron que `chargerCorrections`, et pour les mêmes raisons : garde de
   * génération contre une réponse lente du patient précédent, et second passage
   * EN DÉFENSE — pas en filtre.
   *
   * LA DÉFENSE EST ICI PLUS IMPORTANTE QU'AILLEURS. L'échéance ne se recalcule
   * PAS côté client : `isDeadlineExpired` lit une date sans fuseau, donc à
   * l'heure du navigateur, et le serveur a déjà tranché. Si l'écho
   * `echeanceDepassee` manque — serveur antérieur à ce paramètre —, la réponse
   * porte TOUTES les assignations non remplies du dossier, échues ou non.
   * Offrir « Débloquer » dessus rouvrirait des questionnaires dont l'échéance
   * court encore. On préfère alors ne RIEN afficher, et le dire.
   */
  const chargerEchues = useCallback(async () => {
    const generation = ++generationEchues.current;
    setEtatEchues('chargement');
    const params = new URLSearchParams({
      idPatient,
      statutReponses: 'non_rempli',
      echeanceDepassee: '1',
    });
    try {
      const reponse = await fetch(`/api/praticien/patients?${params.toString()}`);
      const payload = (await reponse.json()) as PatientsApiResponse;
      if (!reponse.ok || payload.unavailable) throw new Error(payload.reason ?? 'exception');
      if (generation !== generationEchues.current) return;

      const meta = payload.assignationsMeta;
      const filtresHonores =
        meta !== undefined
        && meta.idPatient === idPatient
        && meta.statutReponses === 'non_rempli'
        && meta.echeanceDepassee === true;
      const liste = filtresHonores
        ? (payload.assignations ?? []).filter(
            // Une annulée n'est pas échue ([[D-422]] §1) — en défense aussi.
            a => a.idPatient === idPatient && a.statutReponses === 'non_rempli' && a.statut !== 'Annulée',
          )
        : [];
      setAssignationsEchues(liste);
      setEtatEchues(filtresHonores ? 'chargees' : 'erreur');
    } catch {
      if (generation !== generationEchues.current) return;
      setAssignationsEchues([]);
      setEtatEchues('erreur');
    }
  }, [idPatient]);

  useEffect(() => {
    void chargerEchues();
  }, [chargerEchues]);

  /**
   * Toutes les assignations du dossier, SANS filtre de statut.
   *
   * Une seule lecture plutôt que trois (une par statut) : le compte se tire de
   * la liste, et `assignationsMeta.total` sert à vérifier qu'elle est
   * complète. Trois requêtes auraient rendu trois `total` exacts, mais aussi
   * trois chances de servir un compte dont les parties ne s'additionnent pas —
   * elles ne décrivent pas le même instant.
   *
   * L'ABSENCE DE FILTRE EST CE QUI L'IDENTIFIE. Les deux autres lectures de
   * cette route depuis cet écran portent chacune le leur
   * (`modification_demandee`, `echeanceDepassee=1`) ; celle-ci est la seule
   * dont `assignationsMeta` doit échoter `statut: null` ET
   * `statutReponses: null`. Un serveur antérieur qui ignorerait `idPatient`
   * rendrait les assignations de tout le cabinet — d'où la vérification, et
   * non la confiance.
   */

  const chargerPassations = useCallback(async () => {
    const generation = ++generationPassations.current;
    setEtatPassations('chargement');
    const params = new URLSearchParams({ idPatient });
    try {
      const reponse = await fetch(`/api/praticien/patients?${params.toString()}`);
      const payload = (await reponse.json()) as PatientsApiResponse;
      if (!reponse.ok || payload.unavailable) throw new Error(payload.reason ?? 'exception');
      if (generation !== generationPassations.current) return;

      const meta = payload.assignationsMeta;
      const filtresHonores =
        meta !== undefined
        && meta.idPatient === idPatient
        && meta.statut === null
        && (meta.statutReponses ?? null) === null
        && meta.echeanceDepassee !== true;
      if (!filtresHonores) {
        setPassations([]);
        setEtatPassations('erreur');
        // Le dossier vient de la MÊME réponse : si le serveur n'a pas honoré les
        // filtres, rien de cette charge ne fait foi.
        setDossier(null);
        setEtatDossier('erreur');
        return;
      }
      // Second passage en défense, comme les deux lectures voisines.
      const liste = (payload.assignations ?? []).filter(a => a.idPatient === idPatient);
      setPassations(liste);
      setEtatPassations(meta.total > liste.length ? 'tronque' : 'chargees');

      // LE DOSSIER VIENT DE LA MÊME RÉPONSE (LOT-06), et non d'une seconde
      // requête : celle-ci porte déjà `?idPatient=` et rien d'autre, donc une
      // lecture dédiée aurait émis la requête IDENTIQUE une seconde fois à
      // chaque ouverture du cockpit.
      //
      // Second passage en défense, comme pour les assignations : la route
      // restreint la liste des dossiers à `idPatient` depuis ce lot, mais un
      // serveur antérieur l'ignorerait et rendrait toute la patientèle. On prend
      // la ligne par son identifiant, jamais la première venue.
      const ligne = (payload.patients ?? []).find(x => x.idPatient === idPatient) ?? null;
      setDossier(ligne);
      setEtatDossier(ligne ? 'charge' : 'erreur');
    } catch {
      if (generation !== generationPassations.current) return;
      setPassations([]);
      setEtatPassations('erreur');
      setDossier(null);
      setEtatDossier('erreur');
    }
  }, [idPatient]);

  useEffect(() => {
    void chargerPassations();
  }, [chargerPassations]);

  // LE MÊME HOOK QUE LE RAYON PATIENTS (LOT-06), et jamais une seconde
  // implémentation : ces neuf actions comprennent la révocation d'accès et
  // l'effacement définitif. Deux copies auraient dérivé, et la promesse faite au
  // praticien aurait dépendu de l'écran d'où il a cliqué.
  //
  // Pas de `reprendreConsultation` ici : le cockpit ne porte aucun tiroir
  // « Nouvelle consultation », et le hook replie alors le rétablissement sur le
  // renvoi de lien — voir son commentaire.
  const gestesDossier = usePatientGestesDossier({ apresSucces: chargerPassations });

  /**
   * Les cinq refus que la route d'annulation sait rendre, en français.
   *
   * Volontairement LOCAL et borné à cette route, plutôt qu'extrait de la table
   * de `PatientsPanel` : celle-ci couvre une quinzaine de motifs venus de sept
   * routes (cycle de vie du dossier, jeton portail, création de patient…), dont
   * aucun ne peut sortir d'ici. La partager obligerait à charger tout son
   * vocabulaire — et surtout à faire vivre ensemble deux écrans qui n'ont que
   * ce bouton en commun.
   */
  const messageRefusAnnulation = (reason: string, fallback: string): string => {
    if (reason === 'unauthenticated') return 'Votre session a expiré. Déconnectez-vous puis reconnectez-vous.';
    if (reason === 'not_found') return 'Cet envoi n’existe plus. Rechargez la fiche.';
    // Le seul refus qui dit quelque chose de CLINIQUE : une passation existe.
    if (reason === 'already_filled') return 'Cet envoi porte déjà une passation : il ne s’annule plus.';
    return fallback || 'L’annulation a échoué. Réessayez.';
  };

  const confirmerAnnulation = useCallback(async () => {
    if (!annulationCible) return;
    setAnnulationEnCours(true);
    setErreurAnnulation(null);
    try {
      const reponse = await fetch('/api/praticien/assignations/annulation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idAssignation: annulationCible.idAssignation }),
      });
      const payload = (await reponse.json()) as AnnulationAssignationResponse;
      if (!payload.ok) {
        setErreurAnnulation(messageRefusAnnulation(payload.reason, payload.error));
        return;
      }
      setAnnulationCible(null);
      // La liste EST le compte : sans relecture, l'envoi annulé resterait « en
      // attente » à l'écran et le dénominateur mentirait dans l'autre sens.
      await chargerPassations();
    } catch {
      setErreurAnnulation('Erreur réseau. Réessayez.');
    } finally {
      setAnnulationEnCours(false);
    }
  }, [annulationCible, chargerPassations]);

  const confirmerRelance = useCallback(async () => {
    if (!relanceCible) return;
    setRelanceEnCours(true);
    setErreurRelance(null);
    try {
      const reponse = await fetch('/api/praticien/assignations/relance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idAssignation: relanceCible }),
      });
      const payload = (await reponse.json()) as ResultatRelance;
      // UN REFUS RESTE DANS LE DIALOGUE, tel que le serveur l'écrit : il dit
      // la raison, et rien n'est parti.
      if (!payload.ok) {
        setErreurRelance(payload.error ?? MESSAGE_RELANCE_SANS_REPONSE);
        return;
      }
      const cible = relanceCible;
      setRelanceCible(null);
      setResultatRelance(null);
      // La date a pu bouger : relire, pour que la ligne cesse de se dire échue.
      // Le message vient APRÈS la relecture, pour que le focus le trouve.
      await chargerPassations();
      setResultatRelance({ idAssignation: cible, message: messageResultatRelance(payload) });
    } catch {
      setErreurRelance(MESSAGE_RELANCE_SANS_REPONSE);
    } finally {
      setRelanceEnCours(false);
    }
  }, [relanceCible, chargerPassations]);

  /**
   * Le compte des envois, et ce qui de leur attente bloque l'ancre.
   *
   * `assignees` est `rendues + enAttente`, jamais `passations.length` : les
   * annulées ne sont pas attendues (cf. le commentaire de l'état plus haut).
   */
  const envois = useMemo(() => {
    const rendues = passations.filter(a => a.statut === 'Complété').length;
    const enAttente = passations.filter(a => a.statut === 'En attente');
    const annulees = passations.filter(a => a.statut === 'Annulée').length;
    return {
      rendues,
      enAttente,
      annulees,
      assignees: rendues + enAttente.length,
      // Les seules dont l'attente empêche de confirmer l'ancre : le rideau T0
      // est une condition DURE de `preconditionsT0`. Les autres retardent une
      // lecture, pas une décision.
      rideauEnAttente: enAttente.filter(a => estDuRideauT0(a.idQuestionnaire)),
      // EN SOUFFRANCE = ÉCHÉANCE DÉPASSÉE ([[D-562]] §2), même borne que le
      // portail et la route : le lendemain de la date limite. L'agenda du
      // sommeil se relance depuis son panneau (§5).
      //
      // ET HORS CADENCE (§2, amendement du 2026-11-25) : un envoi qu'un rappel
      // a couvert il y a moins de 3 jours, la route ne le relance pas — le
      // dialogue ne le nomme donc pas, et sa ligne ne porte pas le bouton.
      // L'instant vient du serveur (`rappelPossibleLe`, la règle de la route) ;
      // absent, d'un serveur antérieur, il ne masque rien. Il se compare à
      // l'heure de la lecture : une cadence qui expire fiche ouverte rend le
      // bouton à la lecture suivante — en retard, jamais à tort.
      relancables: enAttente.filter(a =>
        isDeadlineExpired(a.dateLimite)
        && a.idQuestionnaire !== AGENDA_SOMMEIL_ID
        && !(a.rappelPossibleLe && Date.parse(a.rappelPossibleLe) > Date.now())),
    };
  }, [passations]);

  // Onglet « Trajectoire » : lecture seule. Une erreur de lecture est
  // distinguée d'une absence d'épisode et reste rejouable (aucun verrou
  // définitif posé avant la réponse).
  //
  // GARDE DE GÉNÉRATION, comme `chargerCorrections` — revue Codex du
  // 2026-09-04, P1-2. Depuis que la confirmation d'un épisode délègue ici son
  // rafraîchissement, deux lectures peuvent se croiser : celle de l'ouverture,
  // encore en vol, et celle du geste. La seconde répond la première (elle porte
  // le nouvel épisode), puis la PREMIÈRE arrive et écrase l'état frais avec
  // l'historique d'avant. Le praticien vient de confirmer, et le bandeau, le
  // jalon dû et le résumé de réévaluation restent sur l'état antérieur — voire
  // affirment qu'aucun cycle n'est lisible, ce que `DC-24` interdit.
  const chargerTrajectoire = useCallback(async () => {
    const generation = ++generationTrajectoire.current;
    setEtatTrajectoire('chargement');
    setErreurTrajectoire(null);
    try {
      const reponse = await fetch(`/api/praticien/trajectoire?idPatient=${encodeURIComponent(idPatient)}`);
      const payload = (await reponse.json()) as {
        ok?: boolean;
        reason?: string;
        trajectoire?: Trajectoire;
        modeViePresent?: ModeVieDate | null;
        modeVieT0CycleCourant?: ModeVieDate | null;
      };
      if (generation !== generationTrajectoire.current) return;
      if (!reponse.ok || !payload?.ok) {
        setEtatTrajectoire('erreur');
        setErreurTrajectoire(
          payload?.reason === 'unauthenticated'
            ? 'Votre session a expiré. Déconnectez-vous puis reconnectez-vous pour lire la trajectoire.'
            : payload?.reason === 'patient_not_found'
              ? 'Patient introuvable : la trajectoire n’a pas pu être lue.'
              : 'La trajectoire n’a pas pu être lue (erreur technique). L’historique clinique de ce patient n’est pas affiché.',
        );
        return;
      }
      setTrajectoire(payload.trajectoire ?? null);
      setModeViePresent(payload.modeViePresent ?? null);
      setModeVieT0CycleCourant(payload.modeVieT0CycleCourant ?? null);
      setEtatTrajectoire('chargee');
    } catch {
      if (generation !== generationTrajectoire.current) return;
      setEtatTrajectoire('erreur');
      setErreurTrajectoire(
        'La trajectoire n’a pas pu être lue (erreur réseau). L’historique clinique de ce patient n’est pas affiché.',
      );
    }
  }, [idPatient]);

  // Un geste qui relit la trajectoire (confirmation d'une ancre) relit aussi
  // les comparaisons, dont le cycle en cours en dépend (D-406 §3).
  // Il rend sa promesse : le « Réessayer » de la Réévaluation, dans le runtime
  // piloté, attend la relecture avant de rendre le focus (PRA-6h2).
  const rechargerTrajectoireEtReponses = useCallback(async () => {
    await Promise.all([chargerTrajectoire(), chargerReponses()]);
  }, [chargerTrajectoire, chargerReponses]);

  // Lecture désormais engagée dès l'ouverture de la fiche (SP-CONV LOT-02) :
  // le bandeau d'épisode (« Épisode N en cours · Jour X du protocole », D-255) en a besoin au
  // niveau cockpit, pas seulement dans l'onglet Trajectoire.
  useEffect(() => {
    if (etatTrajectoire !== 'inconnue') return;
    void chargerTrajectoire();
  }, [etatTrajectoire, chargerTrajectoire]);

  // Statuts du rail — dérivés de l'état réel (réponses reçues, demandes de
  // correction, état remonté par le runtime clinique). Aucun statut inventé :
  // en l'absence d'information, la phase reste « à ouvrir » — et tant que
  // l'état réel n'est pas établi, « indéterminée ». Hissé avant les retours
  // anticipés (SP-CONV LOT-02) pour nourrir aussi la phase initiale D5.
  //
  // LE MOTEUR VIT DANS `lib/trajectoire-partagee/statutsPhases.ts` ([[D-385]]) :
  // la page des comptes du cabinet fait le même calcul, et il n'en existe
  // qu'un. La fiche n'en compose que les entrées. Les dépendances sont celles
  // de l'ancien `useCallback`, à l'identique — `reponses` compris, que le
  // moteur ne lit pas : l'extraction se fait à comportement constant.
  const entreesStatuts = useMemo<EntreesStatutsPhases>(
    () => ({
      lecturesDeBase: !data || 'unavailable' in data ? 'indisponible' : 'ok',
      corrections: { etat: etatCorrections, enAttente: assignationsModif.length },
      passations: { etat: etatPassations, assignees: envois.assignees },
      phase3: { lu: etatPhase3Lu, etat: etatPhase3 },
      runtime: etatRuntime,
    }),
    [data, assignationsModif, etatCorrections, reponses, etatRuntime, etatPhase3, etatPhase3Lu, envois, etatPassations],
  );
  const statutPhase = (id: IdPhase): StatutPhase => calculerStatutPhase(id, entreesStatuts);

  // Navigation praticien : le choix manuel prime définitivement sur la
  // sélection automatique, et la dernière phase consultée est mémorisée en
  // LOCAL uniquement (règle D5, 4e rang) — jamais en base.
  const clePhaseMemorisee = `wn.fiche.derniere-phase.${idPatient}`;
  const choisirPhase = useCallback(
    (id: IdPhase) => {
      phaseChoisieParPraticien.current = true;
      setPhaseActive(id);
      try {
        window.localStorage.setItem(clePhaseMemorisee, id);
      } catch {
        // Stockage local indisponible (navigation privée…) : la mémoire de
        // phase est un confort, jamais une condition.
      }
    },
    [clePhaseMemorisee],
  );

  // Phase initiale D5 (SP-CONV LOT-02) : premier bloqueur de sécurité >
  // première action exigible > première phase en attente > dernière phase
  // consultée. Une seule fois, jamais après une navigation du praticien, et
  // jamais tant que l'état runtime n'est pas établi (état neutre).
  useEffect(() => {
    if (phaseInitialiseeRef.current || phaseChoisieParPraticien.current) return;
    if (loading || !data || 'unavailable' in data) return;
    if (!etatRuntime || etatRuntime.chargement) return;

    let memoire: IdPhase | null = null;
    try {
      const brut = window.localStorage.getItem(clePhaseMemorisee);
      if (brut && PHASES.some(p => p.id === brut)) memoire = brut as IdPhase;
    } catch {
      memoire = null;
    }

    const cible = phaseInitiale({
      ...entreesPhaseDueDuDossier(entreesStatuts),
      dernierePhaseConsultee: memoire,
    });
    if (cible) {
      phaseInitialiseeRef.current = true;
      setPhaseActive(cible);
    }
  }, [loading, data, etatRuntime, assignationsModif, entreesStatuts, clePhaseMemorisee]);

  const onDebloquer = async (idAssignation: string) => {
    setDeverrouillageId(idAssignation);
    setRefusDeblocage(null);
    try {
      const r = await fetch('/api/praticien/assignations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idAssignation }),
      });
      const json = (await r.json()) as PatchAssignationResponse;
      if (json.success) {
        // Le même geste règle les deux listes : l'assignation passe
        // `deverrouille`, elle n'appartient plus ni à l'une ni à l'autre.
        setAssignationsModif(prev => prev.filter(a => a.idAssignation !== idAssignation));
        setAssignationsEchues(prev => prev.filter(a => a.idAssignation !== idAssignation));
      } else {
        // Mêmes mots qu'au Fil (`FilDuJour.tsx`).
        setRefusDeblocage({ idAssignation, message: json.error ?? 'Déblocage impossible.' });
      }
    } catch {
      setRefusDeblocage({ idAssignation, message: 'Déblocage impossible : le serveur n’a pas répondu.' });
    } finally {
      setDeverrouillageId(null);
    }
  };

  // Navigation clavier du rail de phases (tablist vertical).
  const onClavierRail = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    const suivant =
      event.key === 'ArrowDown' || event.key === 'ArrowRight'
        ? (index + 1) % PHASES.length
        : event.key === 'ArrowUp' || event.key === 'ArrowLeft'
          ? (index - 1 + PHASES.length) % PHASES.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? PHASES.length - 1
              : null;
    if (suivant === null) return;
    event.preventDefault();
    choisirPhase(PHASES[suivant].id);
    refsPhases.current[suivant]?.focus();
  };

  // Navigation clavier des onglets in-fiche (tablist horizontal, tabindex
  // roving) — sans quoi les onglets inactifs sortent de l'ordre de tabulation.
  const onClavierOnglets = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    const suivant =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? (index + 1) % ongletsVisibles.length
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? (index - 1 + ongletsVisibles.length) % ongletsVisibles.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? ongletsVisibles.length - 1
              : null;
    if (suivant === null) return;
    event.preventDefault();
    setOngletActif(ongletsVisibles[suivant].id);
    refsOnglets.current[suivant]?.focus();
  };

  // Tant que le dossier n'est pas affiché, le nom n'est pas connu : la page
  // garde un titre, T-95 (PRA-6o, [[D-488]] DOC-22), au style du h1 du nom.
  const titreSansDossier = (
    <h1 className="font-display text-xl font-bold tracking-[-0.02em] text-foreground">Fiche patient</h1>
  );

  if (loading) {
    // L'attente est annoncée, comme celle de la synthèse : le message en
    // `role="status"`, le bloc `aria-busy` (PRA-6p, question 20261130-1419-d).
    return (
      <div aria-busy="true" className="flex flex-col gap-3">
        {titreSansDossier}
        <div role="status" className="text-base text-muted-foreground">Chargement de la fiche patient...</div>
      </div>
    );
  }

  if (!data || 'unavailable' in data) {
    const reason = data && 'unavailable' in data ? data.reason : 'exception';
    const message =
      reason === 'patient_not_found'
        ? 'Patient introuvable.'
        : reason === 'unauthenticated'
          ? 'Votre session a expiré. Déconnectez-vous puis reconnectez-vous.'
          : null;
    if (message) {
      return (
        <div className="flex flex-col gap-3">
          {titreSansDossier}
          <div className="bg-muted border border-border rounded-xl p-4 text-base text-muted-foreground">{message}</div>
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-3">
        {titreSansDossier}
        <div role="alert" className="flex flex-wrap items-center gap-3 bg-muted border border-border rounded-xl p-4 text-base text-muted-foreground">
          <span className="min-w-0">La fiche patient n’a pas pu être lue.</span>
          <button
            ref={relectureFiche.boutonRef}
            type="button"
            onClick={() => void relectureFiche.relire(chargerFiche)}
            className="ml-auto min-h-9 shrink-0 rounded-lg border border-accent px-3 py-1 text-xs font-medium text-solar-ink hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          >
            Réessayer
          </button>
        </div>
      </div>
    );
  }

  const { patient, objetsCliniques, priorites } = data;
  // « Compléter la mesure » pose un instrument dans la file d'envoi de CE
  // patient : même garde que la Trajectoire, `data` peut porter brièvement le
  // dossier précédent après une navigation A→B.
  const emailPatientAffiche = patient.idPatient === idPatient ? patient.email : undefined;
  // Le compte des besoins mesurés ([[D-352]] §1), tel que la route l'a compté
  // (`compterBesoinsMesures`) — le même que sous l'indice global. Une réponse
  // sans l'un des deux champs : rien plutôt qu'un compte deviné.
  const mentionCompteBesoins =
    typeof objetsCliniques.besoinsMesures === 'number' && typeof objetsCliniques.besoinsTotal === 'number'
      ? mentionBesoinsMesures(objetsCliniques.besoinsMesures, objetsCliniques.besoinsTotal)
      : undefined;
  const derniereAssignationId = reponses[0]?.idAssignation || null;
  // Rythme DÉCLARÉ, lu de la dernière passation Q_ALI_01 (rawAnswers déjà
  // chargés, `reponses` trié par date décroissante) : passé au panneau agenda
  // pour la lecture de discordance (LOT-01, D-040). `null` si aucune passation
  // ou forme courte — le panneau n'affiche alors rien. L'extraction est une
  // fonction pure gardée par son propre banc.
  const rythmeDeclare = rythmeDeclareDeReponses(reponses);
  const nomComplet = `${patient.prenom} ${patient.nom}`.trim();
  const derniereReponse = reponses[0]?.dateSoumission
    ? new Date(reponses[0].dateSoumission).toLocaleDateString('fr-FR')
    : null;

  const phaseCourante = PHASES.find(p => p.id === phaseActive) ?? PHASES[0];

  // Bandeau d'épisode (SP-CONV LOT-02) — dérivé du contrat partagé sur les
  // cycles G2 persistés. Null tant que la trajectoire n'est pas lue ou sans
  // aucun cycle : le bandeau n'affirme alors rien.
  const bandeauEpisode =
    etatTrajectoire === 'chargee' && trajectoire
      ? deriverEpisodeBandeau(trajectoire.cycles, new Date())
      : null;

  // --- Contenus des instruments (tiroirs) -----------------------------------
  const tableauBesoins = (
    <div className="bg-surface border border-border rounded-xl overflow-hidden">
      <table className="min-w-full text-sm">
        <thead className="bg-muted text-muted-foreground">
          <tr>
            <th className="px-4 py-2 text-left">Besoin</th>
            <th className="px-4 py-2 text-left">Couverture</th>
          </tr>
        </thead>
        {/* Ordre fixe, B1 à B12 groupé par strate (Q1, r3_09) : jamais l'ordre
            reçu, jamais un tri sur la valeur ([[D-333]] §2 règle 4). */}
        {grouperBesoinsParStrate(priorites, p => p.besoin).map(groupe => (
          <tbody key={groupe.code}>
            <tr className="border-t border-border bg-muted/40">
              <th scope="rowgroup" colSpan={2} className="px-4 py-1.5 text-left text-xs font-semibold text-muted-foreground">
                {groupe.nom}
              </th>
            </tr>
            {groupe.besoins.map((p: PrioriteBesoin) => {
              const cle = cleBesoin(p.besoin, p.libellePraticien);
              return (
                <tr key={p.besoin} className="border-t border-border">
                  <td className="px-4 py-2">{cle}</td>
                  <td className="px-4 py-2 text-muted-foreground">
                    {p.couverture === null ? (
                      /* Le tiret reste ([[D-301]] §1) ; le motif se déplie dessous
                         (r3_08). Un ancien conteneur sans le champ : le tiret seul. */
                      <>
                        —
                        {p.motifNonMesure && p.motifNonMesure.length > 0 && (
                          <DetailMotifNonMesure
                            besoin={cle}
                            motifs={p.motifNonMesure}
                            emailPatient={emailPatientAffiche}
                          />
                        )}
                        {/* Le constat du praticien, en mots, hors total et hors
                            compte ; masqué en consultation ([[D-551]], [[D-553]]). */}
                        {vignettesConstats?.[p.besoin] && (
                          <VignetteConstatBesoin besoin={p.besoin} vignette={vignettesConstats[p.besoin]} />
                        )}
                      </>
                    ) : !provenanceEtablie(p.provenance) ? (
                      /* Sans provenance, pas de chiffre ([[D-333]] §2 règle 1) ;
                         l'écart avec la décision (r3_10), lui, n'en porte aucun. */
                      <>
                        {MENTION_SOURCE_NON_ENREGISTREE}
                        <DetailEcartDecision besoin={cle} ecarts={p.ecartDecision} />
                      </>
                    ) : modeConsultationActif ? (
                      <>
                        <ValeurMasquee />
                        <DetailEcartDecision besoin={cle} ecarts={p.ecartDecision} />
                      </>
                    ) : (
                      <>
                        {/* Piste neutre (sans zones) : la couverture n'a pas de bornes
                            de référentiel — aucun seuil n'est suggéré, le chiffre
                            reste affiché à côté du point. */}
                        <span className="flex items-center gap-2">
                          <ScoreZones
                            value={p.couverture}
                            max={100}
                            ariaLabel={`Couverture ${p.couverture} %`}
                            className="w-16"
                          />
                          {p.couverture}%
                        </span>
                        {p.carteLiee && <span className="mt-0.5 block text-xs">{MENTION_CARTE_LIEE[p.carteLiee]}</span>}
                        <DetailProvenance objet={cle} lignes={lignesProvenance(p.provenance)} aGauche />
                        {/* L'écart avec la décision (r3_10) : un ancien conteneur
                            sans le champ n'affiche rien. */}
                        <DetailEcartDecision besoin={cle} ecarts={p.ecartDecision} />
                      </>
                    )}
                    {/* Besoin 1 : l'HbA1c et l'index oméga-3, deux constats à part
                        de l'enquête, hors couverture, au cockpit seulement
                        ([[D-516]] §5.2). Masqués avec les valeurs en mode
                        consultation ([[D-354]]). */}
                    {p.besoin === 1 && !modeConsultationActif && p.constatsBiologiques && p.constatsBiologiques.length > 0 && (
                      <ConstatsBiomarqueursBesoin1 constats={p.constatsBiologiques} />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );

  // Provenance datée ([[D-333]] §2 règle 1). Le champ peut manquer d'un ancien
  // conteneur pendant un déploiement : chaque chiffre dit alors « Source non
  // enregistrée », jamais une provenance vide.
  const provenance = objetsCliniques.provenance;
  // La version du moteur courant, telle que la route d'équilibre la sert ;
  // absente d'un ancien conteneur.
  const versionCalculCourante = objetsCliniques.versionCalcul ?? null;
  const lignesDe = (p: Parameters<typeof provenanceEtablie>[0]) =>
    provenanceEtablie(p) ? lignesProvenance(p) : null;

  const cartesObjetsCliniques = (
    /* 2 colonnes fixes : la pane de tiroir fait 440px (maquette), les
       breakpoints viewport de Tailwind n'y voient rien. */
    <div className="grid grid-cols-2 gap-3">
      {/* LE SEUL ENDROIT DU DÉPÔT OÙ LE TOTAL S'AFFICHE EN CHIFFRE ([[D-106]],
          `DC-22`). Le praticien lit donc la mention de nature : le total n'a
          pas d'interprétation clinique, aucune règle ne le lit, il ne déclenche
          rien. Le patient, lui, ne reçoit pas cette mention — il ne voit aucun
          chiffre (`showValue={false}`), et démentir un score qu'il n'a jamais lu
          ne l'informerait pas. */}
      <ObjetGauge
        label="Indice global"
        value={objetsCliniques.indiceGlobal}
        mention={MENTION_NATURE_INDICE_GLOBAL}
        tolerance={MENTION_MOYENNE_BESOINS_MESURES}
        base={mentionCompteBesoins}
        plafond={objetsCliniques.plafondApplique ? MENTION_PLAFOND_APPLIQUE : undefined}
        provenance={lignesDe(provenance?.indiceGlobal)}
      />
      {/* LES TROIS AUTRES OBJETS SONT DES REPÈRES DE SUIVI ([[D-333]] §2 règle 3,
          §3 ; arbitrage du 2026-10-23) : calculés par Wellneuro, aucun n'est la
          cotation publiée d'un instrument. La stabilité porte en plus le
          motif déclaré de son poids égal ([[D-463]] §3) et ses sources
          nommées. */}
      <ObjetGauge
        label="Stabilité métabolique"
        value={objetsCliniques.stabiliteMetabolique}
        mention={MENTION_NATURE_INDICE_GLOBAL}
        tolerance={MENTION_POIDS_EGAL_MOTIVE}
        base={
          objetsCliniques.stabiliteMetaboliqueSources
            ? (mentionSourcesStabilite(objetsCliniques.stabiliteMetaboliqueSources) ?? undefined)
            : MENTION_SOURCES_INDISPONIBLES
        }
        provenance={lignesDe(provenance?.stabiliteMetabolique)}
      />
      <ObjetGauge
        label="Réserve d'adaptation"
        value={objetsCliniques.reserveAdaptation}
        mention={MENTION_NATURE_INDICE_GLOBAL}
        provenance={lignesDe(provenance?.reserveAdaptation)}
      />
      <ObjetGauge
        label="Clarté"
        value={objetsCliniques.clarte}
        mention={MENTION_NATURE_INDICE_GLOBAL}
        provenance={lignesDe(provenance?.clarte)}
      />
      <MomentumCard
        momentum={objetsCliniques.momentum}
        motif={
          objetsCliniques.motifMomentum
            ? texteMotifMomentumCockpit(objetsCliniques.motifMomentum, objetsCliniques.ancreMomentum)
            : null
        }
        provenance={
          provenanceMomentumEtablie(provenance?.momentum) ? lignesProvenanceMomentum(provenance.momentum) : null
        }
      />
    </div>
  );

  const tableauReponses = (
    <div
      ref={tableauReponsesRef}
      tabIndex={-1}
      className="bg-surface border border-border rounded-xl overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
    >
      {loadingReponses ? (
        <div className="px-4 py-4 text-base text-muted-foreground">Chargement...</div>
      ) : echecReponses ? (
        <div className="px-4 py-4 text-base text-muted-foreground">{echecLectureReponses(tableauReponsesRef)}</div>
      ) : reponses.length === 0 ? (
        <div className="px-4 py-4 text-base text-muted-foreground">Aucun questionnaire complété pour ce patient.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-muted text-muted-foreground">
              <tr>
                <th className="px-4 py-2 text-left">Date</th>
                <th className="px-4 py-2 text-left">Questionnaire</th>
                <th className="px-4 py-2 text-left">Score</th>
                <th className="px-4 py-2 text-left">Interprétation</th>
                <th className="px-4 py-2 text-left">Qualité</th>
              </tr>
            </thead>
            <tbody>
              {reponses.map(r => {
                const scores = r.scoresParsed;
                const certification = libelleCertificationPassation((scores?.certification as CertificationLue | undefined) ?? null);
                const missingIds = getArrayField(scores, 'missingIds');
                const notApplicable = getArrayField(scores, 'notApplicable');
                const note = typeof scores?.note === 'string' ? scores.note : '';
                // Enquête SiiN incomplète ([[D-517]]) : le moteur n'a rendu ni
                // total ni bande ; le dire, sinon le « — » se lit comme un incident.
                const scoreNonCalcule = texteScoreNonCalcule(scores);
                const subScores = Array.isArray(scores?.subScores)
                  ? (scores!.subScores as ScoreSubScore[])
                  : [];
                // Les dimensions DÉTAILLENT un total qui reste la mesure — elles
                // ne le remplacent pas, contrairement aux sous-scores.
                //
                // Quatre autres porteurs disent la même chose sous d'autres noms
                // — `components` (PSQI, QIF, Francis), `categories` (Berlin),
                // `parts` (IDTAS-AE), `phases` (5 mots de Dubois) — et n'étaient
                // rendus NULLE PART. Tant que leur moteur fabriquait un total,
                // la ligne affichait au moins ce total ; depuis que le total
                // tombe avec l'axe non mesuré (2026-07-29), elle n'affichait plus
                // rien : un « — » qui se lit comme un incident technique, alors
                // que les composantes RÉELLEMENT mesurées existent dans
                // `scores_json`. Relevé en revue adversariale du même lot.
                const axesDescriptifs = descriptifsDeScores(scores);
                const miniSynthese = syntheseSansRedondanceSousScores(
                  buildMiniSynthese(scores),
                  subScores.length > 0,
                );
                return (
                  <tr key={r.idReponse} className="border-t border-border align-top">
                    <td className="px-4 py-2 whitespace-nowrap text-muted-foreground">
                      {r.dateSoumission ? new Date(r.dateSoumission).toLocaleDateString('fr-FR') : '—'}
                    </td>
                    <td className="px-4 py-2 font-medium">
                      <div>{r.titre || r.idQuestionnaire || '—'}</div>
                      {/* La route a déjà vidé score et interprétation : sans
                          cette ligne, la passation s'afficherait en « — »
                          partout, ce qui se lit comme un incident technique et
                          non comme une décision clinique. Dire pourquoi est la
                          moitié du travail. */}
                      {r.nonInterpretable && (
                        <div
                          className="mt-1 max-w-md text-xs font-normal text-status-danger"
                          title={r.nonInterpretable}
                        >
                          {ETIQUETTE_NON_INTERPRETABLE} — {r.nonInterpretable}
                        </div>
                      )}
                      {scoreNonCalcule && (
                        <div className="mt-1 max-w-md text-xs font-normal text-status-warning">
                          {scoreNonCalcule}
                        </div>
                      )}
                      {/* « Résumé du score » et non « Synthèse » : la Synthèse
                          est un document distinct du dossier (onglet dédié,
                          rédigée puis diffusée). Le même mot pour les deux
                          faisait lire cette ligne comme un extrait de ce
                          document, alors qu'elle dérive des seuls scores. */}
                      {miniSynthese && (modeConsultationActif ? (
                        <div className="mt-1 text-xs font-normal text-foreground/80 max-w-md">
                          Résumé du score : <ValeurMasquee />
                        </div>
                      ) : (
                        <div className="mt-1 text-xs font-normal italic text-foreground/80 max-w-md" title={miniSynthese}>
                          Résumé du score : {miniSynthese}
                        </div>
                      ))}
                      {note && (
                        <div className="mt-1 text-xs font-normal text-muted-foreground max-w-md" title={note}>
                          {note}
                        </div>
                      )}
                      {/* Lectures publiées, grille servie nommée, population de
                          lecture ([[D-548]] §2.3 à §2.5) : un affichage, jamais
                          une règle ; aucun score n'y entre. */}
                      {lecturesAffichees(r.idQuestionnaire).map(ligne => (
                        <div
                          key={ligne.genre}
                          className="mt-1 text-xs font-normal text-muted-foreground max-w-md"
                          title={ligne.texte}
                        >
                          {ligne.texte}
                        </div>
                      ))}
                    </td>
                    <td className="px-4 py-2">
                      {/* Mode consultation ([[D-354]] §2) : score, sous-scores,
                          découpages descriptifs et leur interprétation (la
                          colonne voisine) sont masqués ensemble — un libellé
                          d'interprétation dit le score en mots. */}
                      {modeConsultationActif && (subScores.length > 0 || r.scorePrincipal !== null || axesDescriptifs.length > 0) ? (
                        /* Une valeur absente garde son « — » : « masqué » dit
                           qu'une valeur existe ([[D-354]] §3). */
                        <ValeurMasquee />
                      ) : (
                      <div className="flex flex-col gap-1">
                      {subScores.length > 0 ? (
                        <div className="flex flex-col gap-1.5">
                          {subScores.map(sub => (
                            <div key={sub.id} className="flex items-center gap-2 whitespace-nowrap">
                              <span className="text-xs text-muted-foreground w-28 truncate" title={sub.label}>
                                {sub.label}
                              </span>
                              {/* La direction, quand l'instrument la définit. Sans elle,
                                  « Fatigue 100/100 » et « Fonctionnement physique 100/100 »
                                  s'affichent à l'identique alors qu'ils disent le contraire
                                  l'un de l'autre. La consigne du modèle décrit ce champ
                                  depuis la v12 ; le praticien y a droit aussi. */}
                              {sub.sens && (
                                <span
                                  className="text-3xs px-1 rounded bg-muted text-muted-foreground"
                                  title={sub.sens === 'symptome'
                                    ? 'Score élevé = symptômes plus importants'
                                    : 'Score élevé = meilleur fonctionnement'}
                                >
                                  {sub.sens === 'symptome' ? '↑ symptômes' : '↑ mieux'}
                                </span>
                              )}
                              {typeof sub.total === 'number' && typeof sub.max === 'number' && (
                                <ScoreZones
                                  value={sub.total}
                                  max={sub.max}
                                  ranges={r.subScoreRanges?.[sub.id] ?? null}
                                  ariaLabel={`${sub.label} : ${sub.total} sur ${sub.max}${sub.interpretation?.label ? ` — ${sub.interpretation.label}` : ''}`}
                                />
                              )}
                              <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary">
                                {sub.total ?? '—'}
                                {typeof sub.max === 'number' ? `/${sub.max}` : ''}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : r.scorePrincipal !== null ? (
                        <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary self-start">
                          {r.scorePrincipal}
                        </span>
                      ) : '—'}
                      {/* Rendu HORS des branches ci-dessus, délibérément : un
                          découpage descriptif ne doit jamais dépendre de la
                          présence d'un sous-score ou d'un score principal pour
                          s'afficher. Aucun instrument n'émet aujourd'hui les
                          deux clés, mais l'oubli inverse est exactement ce qui
                          a effacé le total du MMSE avant correction. */}
                      {axesDescriptifs.length > 0 && (
                        <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                          {axesDescriptifs.map(axe => (
                            <div key={axe.id} className="flex items-baseline gap-1.5 whitespace-nowrap">
                              <span className="w-28 truncate" title={axe.label}>{axe.label}</span>
                              <span className="tabular-nums">{axe.texte}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      </div>
                      )}
                    </td>
                    <td className="px-4 py-2 text-muted-foreground max-w-xs">
                      {modeConsultationActif && (subScores.some(sub => !!sub.interpretation?.label) || !!r.interpretation) ? (
                        <ValeurMasquee />
                      ) : subScores.length > 0 ? (
                        <div className="flex flex-col gap-1">
                          {subScores.map(sub => (
                            <div key={sub.id}>
                              {sub.interpretation?.label ? (
                                <Badge variant={varianteInterpretation(sub.interpretation.color)}>
                                  {sub.interpretation.label}
                                </Badge>
                              ) : (
                                <span>—</span>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="block truncate" title={r.interpretation}>
                          {r.interpretation || '—'}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2">
                      <div className="flex flex-wrap gap-1.5">
                        {r.nonInterpretable ? (
                          <Badge variant="danger">Non interprétable</Badge>
                        ) : certification ? (
                          <Badge variant={certification.variant}>{certification.label}</Badge>
                        ) : (
                          <Badge variant="neutral">Historique</Badge>
                        )}
                        {missingIds.length > 0 && (
                          <Badge variant="warning">{missingIds.length} manquant(s)</Badge>
                        )}
                        {notApplicable.length > 0 && (
                          <Badge variant="neutral">{notApplicable.length} n/a</Badge>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  // --- Zone focale : contenu propre à la phase (hors runtime clinique) ------
  const focalLocal = () => {
    if (phaseActive === 'patient') {
      return (
        <div className="flex flex-col gap-4">
          {/* ── LA FICHE DU DOSSIER, ET NON PLUS DEUX LIGNES ────────────────
              Cette carte n'affichait qu'un nom et un e-mail. Tout le reste du
              dossier — et tous les gestes qui le pilotent — vivait sur une
              autre page, l'héritage 4.0 « Questionnaires & packs ». Le praticien
              ouvrait le cockpit d'un patient et devait en sortir pour corriger
              une date de naissance ou renvoyer un lien d'accès.

              Une lecture en ÉCHEC ne se rend jamais comme un dossier vide : le
              praticien conclurait que rien n'a été saisi. */}
          {gestesDossier.dernierGeste === 'effacement' ? (
            /* LE DOSSIER A ÉTÉ EFFACÉ, ET C'EST VOULU. Sans cette branche, la
               relecture ne trouvait plus le dossier et rendait son absence comme
               une ERREUR DE LECTURE — « la fiche n'a pas pu être lue » —, sur un
               dossier que le praticien venait délibérément de détruire, à côté
               d'un nom et d'un e-mail qui n'existent plus en base. Une absence
               voulue et une lecture en panne ne se disent pas de la même façon
               (constat de revue, 2026-09-17). */
            <div className="rounded-xl border border-border bg-surface p-4">
              <p role="status" className="text-base text-foreground">
                Dossier effacé définitivement. Il ne subsiste qu’une ligne anonyme.
              </p>
              <p className="mt-2 text-base text-muted-foreground">
                Cette page ne désigne plus aucun dossier.
                {/* [[D-354]] amendement DOC-15 (Q10) : aucun lien ne quitte la
                    fiche en mode consultation, celui-ci compris. */}
                {!modeConsultationActif && (
                  <>
                    {' '}
                    <Link href="/dashboard/patients" className="underline">
                      Revenir à la liste des patients
                    </Link>
                    .
                  </>
                )}
              </p>
            </div>
          ) : etatDossier === 'erreur' ? (
            <div className="rounded-xl border border-border bg-surface p-4">
              <p role="alert" className="text-base text-status-warning">
                La fiche administrative n’a pas pu être lue. Ce n’est pas une absence : ce dossier
                porte peut-être une adresse et un médecin traitant.
              </p>
              <p className="mt-2 text-base text-foreground">{nomComplet}</p>
              <p className="mt-1 break-all text-base text-muted-foreground">{patient.email}</p>
            </div>
          ) : etatDossier === 'charge' && dossier ? (
            <>
              <FicheAdministrativePanel
                // Même garde que dans le rayon : le panneau initialise son
                // formulaire une fois, et une navigation d'un dossier à l'autre
                // sans remontage écrirait les valeurs de l'un sur l'autre.
                key={dossier.idPatient}
                patient={dossier}
                onEnregistre={chargerPassations}
                niveauTitre="h3"
              />
              <div className="rounded-xl border border-border bg-surface p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {/* Les trois états se CUMULENT et ne se déduisent pas l'un de
                      l'autre — mêmes libellés que la ligne du rayon, pour qu'un
                      seul mot désigne le fait aux deux endroits. */}
                  <span className="text-base text-foreground">
                    {dossier.actif === 'OUI' ? 'Dossier actif' : 'Dossier inactif'}
                  </span>
                  {dossier.suiviClotureLe && (
                    <span className="text-base text-muted-foreground">· Suivi clôturé</span>
                  )}
                  {dossier.accesRevoque && (
                    <span className="text-base text-muted-foreground">· Accès révoqué</span>
                  )}
                </div>
                <MenuActions
                  libelleDeclencheur="Gérer le dossier"
                  elements={elementsMenuDossier({
                    patient: dossier as PatientRowData,
                    onAction: gestesDossier.agir,
                    actionAccesEnCours: gestesDossier.tokenAction !== null,
                    lienMagiqueActif,
                  })}
                />
              </div>
              {gestesDossier.retour && (
                <p
                  role={gestesDossier.retour.ok ? 'status' : 'alert'}
                  className={`text-base ${gestesDossier.retour.ok ? 'text-status-success' : 'text-status-danger'}`}
                >
                  {gestesDossier.retour.msg}
                </p>
              )}
              {gestesDossier.confirmation && (
                <DossierConfirmDialog
                  mode={gestesDossier.confirmation.mode}
                  nomPatient={`${gestesDossier.confirmation.patient.prenom} ${gestesDossier.confirmation.patient.nom}`.trim()}
                  accesActif={gestesDossier.confirmation.patient.actif === 'OUI'}
                  open
                  onOpenChange={ouvert => {
                    if (!ouvert && !gestesDossier.cycleEnCours) {
                      gestesDossier.fermerConfirmation();
                      gestesDossier.setErreurConfirmation(null);
                    }
                  }}
                  enCours={gestesDossier.cycleEnCours}
                  erreur={gestesDossier.erreurConfirmation}
                  onConfirm={gestesDossier.confirmer}
                />
              )}
            </>
          ) : (
            <div className="rounded-xl border border-border bg-surface p-4">
              <p role="status" className="text-base text-muted-foreground">
                Lecture de la fiche administrative...
              </p>
              <p className="mt-2 text-base text-foreground">{nomComplet}</p>
              <p className="mt-1 break-all text-base text-muted-foreground">{patient.email}</p>
            </div>
          )}
          {/* ── CE QUE LE PATIENT A DÉPOSÉ, DIT ICI MÊME ─────────────────────
              Le détail vit dans l'instrument « Renseignements du patient » —
              dix sections ne s'empilent pas dans une zone focale. Mais le
              FAIT, lui, reste visible sans ouvrir quoi que ce soit : sans
              cette ligne, un dossier sans anamnèse se lirait exactement comme
              un dossier dont personne n'a pensé à ouvrir le tiroir.

              Une lecture en échec ne dit JAMAIS « aucun renseignement » : elle
              le dit, et le dit comme une erreur. */}
          <div
            ref={ligneRenseignementsRef}
            tabIndex={-1}
            className="rounded-xl border border-border bg-surface p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          >
            {etatRenseignements === 'erreur' ? (
              <div role="alert" className="flex flex-wrap items-center gap-3">
                <p className="min-w-0 text-base text-status-warning">
                  {renseignements.erreur} Ce n’est pas une absence : ce dossier peut porter une fiche
                  signalétique et une anamnèse.
                </p>
                {/* « Réessayer » (T-17, PRA-3b) relit les seuls renseignements,
                    puis rend le focus à la ligne relue. */}
                <button
                  type="button"
                  onClick={() => void relireRenseignements()}
                  className="ml-auto min-h-11 shrink-0 rounded-lg border border-accent px-3 py-1 text-sm font-medium text-solar-ink hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                >
                  Réessayer
                </button>
              </div>
            ) : etatRenseignements === 'chargee' ? (
              <p className="text-base text-muted-foreground">
                {phraseEtatRenseignements(renseignements.consultations)}{' '}
                <span className="text-foreground">
                  Le détail s’ouvre dans l’instrument « Renseignements du patient ».
                </span>
              </p>
            ) : (
              <p role="status" className="text-base text-muted-foreground">
                Lecture des renseignements du dossier...
              </p>
            )}
          </div>
          {assignationsModif.length > 0 && (
            <section aria-label="Demandes de correction de questionnaire en attente" className="bg-surface border border-accent rounded-xl overflow-hidden">
              {assignationsModif.map(a => (
                <div key={a.idAssignation} className="px-4 py-3 border-b border-border last:border-b-0 flex items-start justify-between gap-3 bg-status-warning/10">
                  <div className="min-w-0">
                    <span className="text-base text-status-warning">
                      Demande de correction d’un questionnaire — <span className="font-medium">{a.titre || a.idQuestionnaire}</span>
                    </span>
                    {a.correctionCommentaire && (
                      <p className="text-xs text-status-warning mt-1 italic">« {a.correctionCommentaire} »</p>
                    )}
                    {suiviClos ? (
                      <p id={`motif-clos-${a.idAssignation}`} className="text-xs text-foreground mt-1">{MESSAGE_DOSSIER_CLOS}</p>
                    ) : refusDeblocage?.idAssignation === a.idAssignation && (
                      <p role="alert" className="text-xs text-foreground mt-1">{refusDeblocage.message}</p>
                    )}
                  </div>
                  <button
                    onClick={() => onDebloquer(a.idAssignation)}
                    disabled={suiviClos || deverrouillageId === a.idAssignation}
                    aria-describedby={suiviClos ? `motif-clos-${a.idAssignation}` : undefined}
                    className="min-h-11 shrink-0 px-3 py-1.5 rounded-lg text-sm font-medium border border-accent text-solar-ink hover:bg-accent/10 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                  >
                    {deverrouillageId === a.idAssignation ? 'Déblocage...' : 'Débloquer'}
                  </button>
                </div>
              ))}
            </section>
          )}
          {/* ── ÉCHU ET JAMAIS REMPLI ──────────────────────────────────────
              Bloc SÉPARÉ de celui des demandes de correction, jamais fondu
              avec lui : le geste est le même, l'histoire ne l'est pas. Là, le
              patient a DEMANDÉ qu'on rouvre ; ici, il n'a rien demandé — il a
              trouvé porte close. Un bloc commun ferait chercher un commentaire
              patient qui n'existe pas.

              L'échéance est ÉCRITE, jamais recalculée : c'est le serveur qui a
              décidé que ces lignes sont échues (`echeanceDepassee`), et la date
              n'est là que pour que le praticien sache de quand elle date. */}
          {assignationsEchues.length > 0 && (
            <section aria-label="Questionnaires jamais remplis dont l’échéance est dépassée" className="bg-surface border border-border rounded-xl overflow-hidden">
              {assignationsEchues.map(a => (
                <div key={a.idAssignation} className="px-4 py-3 border-b border-border last:border-b-0 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="text-base text-foreground">
                      Jamais rempli, échéance dépassée — <span className="font-medium">{a.titre || a.idQuestionnaire}</span>
                    </span>
                    <p className="text-xs text-muted-foreground mt-1">
                      {a.dateLimite ? `À rendre avant le ${a.dateLimite}. ` : ''}
                      Le portail refuse la saisie ; le déblocage la rouvre.
                    </p>
                    {suiviClos ? (
                      <p id={`motif-clos-${a.idAssignation}`} className="text-xs text-foreground mt-1">{MESSAGE_DOSSIER_CLOS}</p>
                    ) : refusDeblocage?.idAssignation === a.idAssignation && (
                      <p role="alert" className="text-xs text-foreground mt-1">{refusDeblocage.message}</p>
                    )}
                  </div>
                  <button
                    onClick={() => onDebloquer(a.idAssignation)}
                    disabled={suiviClos || deverrouillageId === a.idAssignation}
                    aria-describedby={suiviClos ? `motif-clos-${a.idAssignation}` : undefined}
                    className="min-h-11 shrink-0 px-3 py-1.5 rounded-lg text-sm font-medium border border-accent text-solar-ink hover:bg-accent/10 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                  >
                    {deverrouillageId === a.idAssignation ? 'Déblocage...' : 'Débloquer'}
                  </button>
                </div>
              ))}
            </section>
          )}
          {/* Un échec de lecture n'est JAMAIS rendu comme « aucun » : ce dossier
              peut porter un questionnaire bloqué que personne ne verra. Même
              discipline que le bandeau des corrections. */}
          {etatEchues === 'erreur' && (
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface px-4 py-2 text-base text-muted-foreground">
              <span className="min-w-0">
                Les questionnaires échus n’ont pas pu être lus. Ce dossier peut en compter un, jamais rempli et bloqué.
              </span>
              <button
                ref={relectureEchues.boutonRef}
                type="button"
                onClick={() => void relectureEchues.relire(chargerEchues)}
                className="ml-auto min-h-11 shrink-0 rounded-lg border border-accent px-3 py-1 text-sm font-medium text-solar-ink hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
              >
                Réessayer la lecture des questionnaires échus
              </button>
            </div>
          )}
          {/* Ce qui a été remis au patient, et sa première lecture s'il l'a
              ouvert ([[D-297]] §5). Rien sur un dossier effacé. */}
          {gestesDossier.dernierGeste !== 'effacement' && <DocumentsRemisPanel idPatient={idPatient} />}
          {/* Ce que le patient a déposé ([[D-330]]) : ouvrir, corriger la
              catégorie, retirer. Rien sur un dossier effacé. */}
          {gestesDossier.dernierGeste !== 'effacement' && <DocumentsDeposesPanel idPatient={idPatient} />}
        </div>
      );
    }

    if (phaseActive === 'donnees') {
      return (
        <div className="flex flex-col gap-3">
          <div
            ref={carteReponsesRef}
            tabIndex={-1}
            className="rounded-xl border border-border bg-surface p-4 text-base text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          >
            {loadingReponses
              ? 'Chargement des réponses...'
              : echecReponses
                ? echecLectureReponses(carteReponsesRef)
                : reponses.length === 0
                  ? 'Aucun questionnaire complété pour ce patient.'
                  : `${reponses.length} questionnaire(s) reçu(s). Le détail chiffré s’ouvre dans l’instrument « Détail des réponses ».`}
          </div>

          {/* LE COMPTE DES ENVOIS — demande propriétaire du 2026-09-12.
              Rendu SOUS la ligne des passations reçues et non fondu avec elle :
              les deux nombres viennent de deux sources (`/reponses` compte des
              passations, celle-ci des assignations) et ne se divisent pas l'un
              par l'autre. Une passation peut exister sans assignation, et une
              assignation rendue peut porter deux passations — le ratio fabriqué
              aurait été faux les deux fois. */}
          {etatPassations === 'chargement' && (
            <p role="status" className="text-sm text-muted-foreground">Lecture des envois du dossier...</p>
          )}
          {(etatPassations === 'erreur' || etatPassations === 'tronque') && (
            <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface px-4 py-2 text-sm text-muted-foreground">
              <span className="min-w-0">
                {/* Deux libellés distincts, et ils ne disent pas la même chose :
                    l'un annonce une liste incomplète, l'autre une liste
                    absente. Aucun des deux ne reprend la phrase du bandeau des
                    questionnaires échus — deux messages voisins qui se lisent
                    pareil rendent les bancs ambigus et le dépannage plus dur. */}
                {etatPassations === 'tronque'
                  ? 'Ce dossier porte plus d’envois que la liste n’en rend : le compte n’est pas affiché plutôt qu’affiché faux.'
                  : 'Le compte des envois est inconnu : la liste n’a pas pu être obtenue. Inconnu, pas nul.'}
              </span>
              <button
                ref={relecturePassations.boutonRef}
                type="button"
                onClick={() => void relecturePassations.relire(chargerPassations)}
                className="ml-auto min-h-9 shrink-0 rounded-lg border border-accent px-3 py-1 text-xs font-medium text-solar-ink hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
              >
                Réessayer la lecture des envois
              </button>
            </div>
          )}
          {etatPassations === 'chargees' && envois.assignees > 0 && (
            <div className="rounded-xl border border-border bg-surface p-4 text-base text-muted-foreground">
              <p className="text-foreground">
                Envois : <strong className="font-semibold">{envois.rendues} rendu{envois.rendues > 1 ? 's' : ''} sur {envois.assignees}</strong>
                {envois.enAttente.length > 0 && ` — ${envois.enAttente.length} en attente`}.
                {envois.annulees > 0 && ` ${envois.annulees} annulé${envois.annulees > 1 ? 's' : ''}, hors compte.`}
              </p>
              {/* CE QUI BLOQUE, AU SINGULIER. Le rideau T0 est la condition dure
                  de `preconditionsT0` : tant qu'un de ses quatre questionnaires
                  manque, l'ancre ne peut pas être confirmée. L'inverse se dit
                  aussi — un dossier dont le rideau est complet et qui attend
                  encore trois explorations n'est PAS bloqué, et le praticien ne
                  pouvait pas le savoir depuis cet écran. */}
              {envois.rideauEnAttente.length > 0 ? (
                <p className="mt-2 text-status-warning">
                  L’ancre T0 ne peut pas être confirmée : {envois.rideauEnAttente.length > 1
                    ? `${envois.rideauEnAttente.length} envois du rideau T0 manquent`
                    : 'un envoi du rideau T0 manque'}.
                </p>
              ) : envois.enAttente.length > 0 ? (
                <p className="mt-2">
                  Le rideau T0 est complet : {envois.enAttente.length > 1 ? 'ces envois' : 'cet envoi'} n’empêche{envois.enAttente.length > 1 ? 'nt' : ''} pas de confirmer l’ancre.
                </p>
              ) : null}

              {/* LA LISTE, ET LE GESTE AU BOUT DE CHAQUE LIGNE.
                  Le verdict ci-dessus compte ; ici on nomme. L'annulation est le
                  seul geste qui arrête une attente — `Annulée` est ce que
                  `evaluerSecondRideau` lit pour lever sa précondition — et elle
                  n'était atteignable que depuis le tableau des patients. Onze
                  annulations en production au 2026-09-12, toutes sur le rideau,
                  aucune sur ce qui s'accumule : le geste manquait là où le
                  praticien constate l'attente. */}
              {envois.enAttente.length > 0 && (
                <ul className="mt-3 flex flex-col gap-2">
                  {envois.enAttente.map(a => {
                    const duRideau = estDuRideauT0(a.idQuestionnaire);
                    const perime = envoiPerime({
                      statut: a.statut,
                      idQuestionnaire: a.idQuestionnaire,
                      dateAssignation: a.dateAssignation,
                      dateLimite: a.dateLimite,
                      aPassation: a.aPassation,
                    });
                    // `aPassation` ABSENT N'EST PAS `false` : un serveur qui ne
                    // publie pas ce fait ne peut pas attester l'absence de
                    // passation, et `estAnnulable` en dépend. Sans lui, pas de
                    // bouton — fail-closed, comme le prédicat lui-même.
                    const annulable = a.aPassation !== undefined && estAnnulable({
                      statut: a.statut,
                      statutReponses: a.statutReponses,
                      aPassation: a.aPassation,
                    });
                    const echu = isDeadlineExpired(a.dateLimite);
                    const relancable = envois.relancables.some(r => r.idAssignation === a.idAssignation);
                    return (
                      <li
                        key={a.idAssignation}
                        className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-surface-2 px-3 py-2"
                      >
                        <span className="min-w-0 flex-1 text-sm text-foreground">
                          {a.titre}
                          <span className="ml-2 font-mono text-xs text-muted-foreground">{a.idQuestionnaire}</span>
                        </span>
                        <span className="text-xs text-muted-foreground">{anciennete(a.dateAssignation)}</span>
                        {duRideau && <Badge variant="warning">rideau T0 — bloque l’ancre</Badge>}
                        {perime && <Badge variant="danger">sans retour au-delà de {JOURS_PEREMPTION_ENVOI} jours</Badge>}
                        {echu && a.dateLimite && (
                          <Badge variant="warning">échéance dépassée le {dateLimiteAffichee(a.dateLimite)}</Badge>
                        )}
                        {relancable && (
                          <button
                            type="button"
                            aria-label={`Relancer le patient — ${a.titre}`}
                            onClick={() => {
                              setErreurRelance(null);
                              setRelanceCible(a.idAssignation);
                            }}
                            className="min-h-9 shrink-0 rounded-lg border border-accent px-3 py-1 text-xs font-medium text-solar-ink hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                          >
                            Relancer
                          </button>
                        )}
                        {annulable && (
                          <button
                            type="button"
                            onClick={() => {
                              setErreurAnnulation(null);
                              setAnnulationCible({
                                idAssignation: a.idAssignation,
                                titre: a.titre,
                                emailPatient: a.emailPatient,
                                nbJourneesAgenda: a.nbJourneesAgenda ?? null,
                              });
                            }}
                            className="min-h-9 shrink-0 rounded-lg border border-accent px-3 py-1 text-xs font-medium text-solar-ink hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                          >
                            Annuler l’envoi
                          </button>
                        )}
                        {resultatRelance?.idAssignation === a.idAssignation && (
                          <span
                            ref={resultatRelanceRef}
                            tabIndex={-1}
                            role="status"
                            className="w-full text-xs text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                          >
                            {resultatRelance.message}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              {/* CE QUE « ANNULER » VEUT DIRE, écrit à côté du geste et non
                  laissé à la modale : la précondition du second rideau lit
                  `Annulée` comme « le praticien ne l'attend plus » et cesse
                  d'attendre cet envoi. C'est ce qui débloque une ancre, et ça
                  ne se devine pas depuis le mot « annuler ». */}
              {envois.enAttente.some(a => a.aPassation !== undefined && estAnnulable({
                statut: a.statut, statutReponses: a.statutReponses, aPassation: a.aPassation,
              })) && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Annuler un envoi, c’est dire « je ne l’attends plus » : il sort des conditions
                  de confirmation de l’ancre. Rien n’est effacé, et l’envoi reste réassignable.
                </p>
              )}
              {/* CE QUE « RELANCER » COUVRE, écrit à côté du geste ([[D-562]]
                  §4) : un clic sur une ligne relance tous les échus du dossier. */}
              {envois.relancables.length > 0 && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Relancer, c’est rappeler au patient les envois échus de ce dossier par un seul
                  e-mail, et leur donner une nouvelle date limite, 7 jours plus tard.
                </p>
              )}
            </div>
          )}
        </div>
      );
    }

    if (phaseActive === 'comprehension') {
      // SCINDÉE EN DEUX SOUS-VUES (audit 2026-09-02, constat bloquant : 13 à
      // 18 blocs empilés). Bascule par `hidden`, jamais par démontage : les
      // deux panneaux sont autonomes et leurs GET journalisent l'accès au
      // dossier (G-TRUST-04) — les démonter à chaque bascule gonflerait le
      // journal. Les deux montent donc UNE fois à l'entrée de phase, comme
      // avant ; seul l'affichage alterne.
      return (
        <div className="flex flex-col gap-4">
          <div className="bg-surface border border-border rounded-xl p-4 flex justify-center">
            <CerclesBesoinsCockpit
              besoins={priorites.map(p => ({
                id: p.besoin,
                libelle: p.libellePraticien,
                strate: p.strate,
                couverture: p.couverture,
                motifNonMesure: p.motifNonMesure ?? null,
                provenance: p.provenance ?? null,
                carteLiee: p.carteLiee ?? null,
              }))}
            />
          </div>
          <div role="group" aria-label="Sections de la phase Compréhension" className="flex flex-wrap gap-1 rounded-lg border border-border bg-surface p-1">
            {([
              ['objectif', 'Objectif négocié'],
              ['comprehension', 'Ce que j’ai compris'],
            ] as const).map(([id, libelle]) => (
              <button
                key={id}
                type="button"
                aria-pressed={sousVueComprehension === id}
                onClick={() => setSousVueComprehension(id)}
                className={`min-h-11 rounded-md px-3 py-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring ${
                  sousVueComprehension === id
                    ? 'bg-accent/15 font-semibold text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {libelle}
              </button>
            ))}
          </div>
          {/* Objectif négocié (Alliance 6.0-A, LOT-02) — HORS du runtime
              clinique : un objectif se négocie avant qu'un épisode soit
              confirmé, donc le panneau reste visible sans épisode. Vérifié
              par banc de rendu. */}
          <div hidden={sousVueComprehension !== 'objectif'}>
            <ObjectifNegociePanel
              idPatient={idPatient}
              signalAssemblage={assemblages}
              onOuvrirDecision={() => setPhaseActive('decision')}
              onDemanderAssemblage={() => setDemandesAssemblage(n => n + 1)}
            />
          </div>
          {/* « Ce que j'ai compris de vous » (Alliance 6.0-A, LOT-04) — même
              phase et même raison. Pas de 6e onglet — une sous-vue. */}
          <div hidden={sousVueComprehension !== 'comprehension'}>
            <ComprehensionPanel idPatient={idPatient} />
          </div>
        </div>
      );
    }

    // Phases branchées sur le runtime clinique. Quand aucun épisode n'est
    // confirmé, `ClinicalRuntimeSection` ne rend rien pour Suivi / Réévaluation :
    // on affiche un état vide explicite (le « pourquoi ») pour distinguer
    // « rien à voir ici » d'un chargement en échec.
    // `etatRuntime` à null = première mesure non encore remontée : le runtime
    // affiche alors son propre bandeau de chargement / d'erreur, on n'ajoute rien.
    const runtimePret = etatRuntime !== null && !etatRuntime.chargement && etatRuntime.erreur === null;

    if (phaseActive === 'suivi' && runtimePret && !etatRuntime!.episodeConfirme) {
      return (
        <div role="status" className="rounded-xl border border-border bg-surface p-4 text-base text-muted-foreground">
          Une décision de 21 jours doit d’abord être ouverte pour suivre ce patient. Les points d’étape J7/J14/J21
          apparaîtront ici une fois l’épisode confirmé.
        </div>
      );
    }

    if (phaseActive === 'reevaluation' && runtimePret && !etatRuntime!.episodeConfirme) {
      // Formulation STRUCTURELLE (non « résultat de lecture ») : sans épisode
      // confirmé, la trajectoire n'est jamais lue — on n'affirme donc pas
      // « aucun cycle disponible » (qui laisserait croire à un historique
      // consulté puis trouvé vide), on rattache l'absence de cycle à l'absence
      // d'épisode.
      return (
        <div role="status" className="rounded-xl border border-border bg-surface p-4 text-base text-muted-foreground">
          La réévaluation (jalons T0 → J21 → J42 → J90) se construit après confirmation d’un épisode. Aucun épisode
          n’étant confirmé, il n’y a pas encore de cycle daté à afficher.
        </div>
      );
    }

    return null;
  };

  // Deux instruments rendus à deux endroits : dans la colonne de contexte, et
  // dans la zone de travail quand le contexte est fermé (PRA-3a, Q3). Deux
  // instances, un seul affiché à la fois ; chacune ne lit qu'à l'ouverture.
  // Les données physiologiques et les traitements en cours, en lignes datées
  // ([[D-335]], BP-13) : sous leur drapeau seulement. Le panneau ne lit rien
  // tant que le tiroir est fermé — la primitive ne monte son contenu qu'à
  // l'ouverture.
  const instrumentPhysioTraitements = (
    <InstrumentTiroir
      libelle="Données physiologiques et traitements"
      description="Sexe et statut déclarés, grossesse, allaitement, poids, taille, traitements et compléments en cours : chaque ligne datée, avec sa source. Rien n’est déduit ni calculé."
      icone={Pill}
      large
    >
      <PhysioTraitementsPanel idPatient={idPatient} />
    </InstrumentTiroir>
  );
  const instrumentDecisionsParcours = (
    <InstrumentTiroir
      libelle="Décisions de parcours"
      description="Par version du protocole : préférences et refus du patient, début réel, interruption, reprise, arrêt, révision. Chaque ligne datée, avec sa source et son motif. Rien n’est déduit."
      icone={ListChecks}
      large
    >
      <DecisionsParcoursPanel idPatient={idPatient} />
    </InstrumentTiroir>
  );

  return (
    <ModeConsultation active={modeConsultationActif} onToggle={() => setModeConsultationActif(false)}>
    <ChiffresMasquesProvider masques={modeConsultationActif}>
    <div className="flex flex-col gap-4">
      {/* Chrome condensé (D10, SP-CONV LOT-02) : identité et actions tiennent
          sur une ligne en desktop — le cockpit prend l'espace restant de
          l'écran (calc ci-dessous : 64px de NavBar + paddings du main + cette
          ligne + les onglets ≈ 11.75rem). Zéro scroll de page en usage
          courant ; les bannières critiques, exceptionnelles, peuvent décaler. */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {/* Motif d'alliance de l'en-tête ([[D-481]] §1 bis, lot PRA-3a,
            variante A du prototype, question 20261126-2231-d) : les arcs
            suivent l'identité, dans l'espace libre seulement, sans jamais
            ajouter de hauteur. Au téléphone, la ligne d'identité est une
            rangée ; dès `sm`, `contents` rend ses deux enfants à la rangée
            de l'en-tête. L'enveloppe (`flex-1 basis-0`) ne prend que la
            place restante ; sa marge négative annule le `gap-3` qu'elle
            ajouterait. Requête de conteneur : l'ornement entier (106 px,
            plus 12 d'écart) ou rien. Cette règle venait après le
            `print:hidden` de la primitive et l'emportait : l'enveloppe
            porte son propre `print:hidden` (constat du banc E2E), gardé
            depuis que la primitive force `print:!hidden` (COM-4). */}
        <div className="flex min-w-0 items-center gap-3 sm:contents">
          <div className="min-w-0">
            {/* Le nom du dossier est le h1 de la page, comme sur les autres
                écrans praticien ; toute la cascade de la fiche part de lui
                (PRA-6e, question 20261117-1423-d). Le style ne change pas. */}
            <h1 ref={relectureFiche.titreRef} tabIndex={-1} className="font-display text-xl font-bold tracking-[-0.02em] text-foreground">{nomComplet}</h1>
            <p className="break-all text-xs text-muted-foreground">{patient.email}</p>
          </div>
          <div className="-ml-3 flex min-w-0 flex-1 basis-0 items-center [container-type:inline-size] print:hidden">
            <LienDecor
              emplacement="entete-fiche"
              element="alliance-arcs"
              className="ml-3 hidden w-[106px] shrink-0 [@container(min-width:118px)]:block"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {derniereAssignationId && (
            <PatientPreview patientId={idPatient} assignationId={derniereAssignationId} />
          )}
          {/* Jamais en mode consultation : l'écran peut être tourné vers le patient. */}
          {!modeConsultationActif && <ExportDossierPanel idPatient={idPatient} />}
          {!modeConsultationActif && (
            <button
              type="button"
              onClick={activerModeConsultation}
              className="flex min-h-11 items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              <Stethoscope size={16} strokeWidth={TRAIT_ICONE} />
              Mode consultation
            </button>
          )}
          {/* RETOUR CONTEXTUEL (audit 2026-09-02) : une entrée par
              ?onglet=trajectoire vient de la porte 5.0 (« Fiche-trajectoire »
              du rail, inbox du Fil) — la ramener vers la liste héritage
              perdait le praticien. Le paramètre d'entrée est le seul signal
              fiable dont la fiche dispose. */}
          {/* [[D-354]] amendement DOC-15 (Q10) : en mode consultation, on ne
              quitte la fiche que par « Quitter ». */}
          {modeConsultationActif ? null : ongletInitial === 'trajectoire' ? (
            <Link href="/dashboard/trajectoires" className="inline-flex min-h-11 items-center text-sm text-muted-foreground hover:text-foreground hover:underline">
              ← Retour aux fiches-trajectoires
            </Link>
          ) : (
            <Link href="/dashboard/patients" className="inline-flex min-h-11 items-center text-sm text-muted-foreground hover:text-foreground hover:underline">
              ← Retour aux patients
            </Link>
          )}
        </div>
      </div>

      {/* Onglets in-fiche : plus de sous-vue en page pleine, plus de scroll. */}
      <div role="tablist" aria-label="Vues de la fiche patient" className="flex flex-wrap gap-1 rounded-xl border border-border bg-muted p-1">
        {ongletsVisibles.map((onglet, index) => {
          const actif = ongletActif === onglet.id;
          return (
            <button
              key={onglet.id}
              ref={element => {
                refsOnglets.current[index] = element;
              }}
              type="button"
              role="tab"
              id={`onglet-${onglet.id}`}
              aria-selected={actif}
              aria-controls={`panneau-${onglet.id}`}
              tabIndex={actif ? 0 : -1}
              onClick={() => setOngletActif(onglet.id)}
              onKeyDown={event => onClavierOnglets(event, index)}
              className={`min-h-11 rounded-lg px-4 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring ${
                actif ? 'bg-surface font-semibold text-foreground shadow-card' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {onglet.libelle}
            </button>
          );
        })}
      </div>

      {fixtureErgo && (
        <div role="status" className="bg-status-warning/10 border border-accent rounded-xl px-4 py-3 text-base text-status-warning">
          Mode validation ergonomique — données fictives (fixture C1). Aucune sauvegarde, aucun envoi.
          {erreurErgo && <span className="block mt-1 font-medium">Erreur du harnais : {erreurErgo}</span>}
        </div>
      )}

      {/* Un échec de lecture ne se tait pas : sans ce bandeau, l'absence de
          signal serait indiscernable d'une absence de demande — et le
          questionnaire resterait verrouillé côté patient. Libellé de bouton
          distinct de celui de la trajectoire : deux nœuds portant le même nom
          accessible casseraient le mode strict des E2E. */}
      {etatCorrections === 'erreur' && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-accent bg-status-warning/10 px-4 py-2 text-base text-status-warning"
        >
          <ShieldAlert aria-hidden="true" size={16} strokeWidth={TRAIT_ICONE} className="shrink-0" />
          <span className="min-w-0">
            Les demandes de correction de questionnaire n’ont pas pu être lues. Ce dossier peut en compter une en attente de déblocage.
          </span>
          <button
            ref={relectureCorrections.boutonRef}
            type="button"
            onClick={() => void relectureCorrections.relire(chargerCorrections)}
            className="ml-auto min-h-9 shrink-0 rounded-lg border border-accent px-3 py-1 text-xs font-medium text-solar-ink hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          >
            Réessayer la lecture des corrections de questionnaire
          </button>
        </div>
      )}

      {/* Signal permanent (B2) : une demande de correction patient doit rester
          perceptible quel que soit l'ONGLET affiché (« Les 12 besoins »,
          « Alimentation », « Trajectoire »…) et pas seulement dans le cockpit —
          sans quoi le questionnaire reste verrouillé côté patient sans que le
          praticien le voie. Hissé au niveau de la fiche pour cette raison. Le
          déblocage lui-même reste dans la phase Patient du cockpit. */}
      {assignationsModif.length > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-accent bg-status-warning/10 px-4 py-2 text-base text-status-warning"
        >
          <Clock aria-hidden="true" size={16} strokeWidth={TRAIT_ICONE} className="shrink-0" />
          <span className="min-w-0">
            {assignationsModif.length === 1
              ? '1 demande de correction de questionnaire en attente de déblocage.'
              : `${assignationsModif.length} demandes de correction de questionnaire en attente de déblocage.`}
          </span>
          {/* Le plafond de la route s'applique désormais aux seules demandes de
              CE dossier — inatteignable en pratique (18 assignations pour le
              patient le plus fourni au 2026-07-29). S'il l'était un jour, le
              dire vaut mieux qu'afficher un compte partiel comme un total. */}
          {correctionsTronquees && (
            <span className="min-w-0 font-medium">
              Liste tronquée : ce dossier compte d’autres demandes, non affichées ici.
            </span>
          )}
          {!(ongletActif === 'cockpit' && phaseActive === 'patient') && (
            <button
              type="button"
              onClick={() => {
                setOngletActif('cockpit');
                setPhaseActive('patient');
              }}
              className="ml-auto min-h-9 shrink-0 rounded-lg border border-accent px-3 py-1 text-xs font-medium text-solar-ink hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              Ouvrir la phase Patient
            </button>
          )}
        </div>
      )}

      {/* ── LE PATIENT DEMANDE QU'ON REPRENNE SON OBJECTIF (2026-09-11) ────
          MÊME PATRON QUE LE BANDEAU CI-DESSUS, et pour la même raison : ce
          signal doit rester perceptible quel que soit l'ONGLET affiché. Un
          praticien qui travaille dans « Alimentation » ou « Trajectoire » ne
          verrait jamais une demande rangée dans la seule phase Compréhension.

          UN LIBELLÉ DISTINCT, ET C'EST LE POINT DÉLICAT. Le bandeau juste
          au-dessus parle des RÉPONSES DE QUESTIONNAIRE, et se règle par un
          DÉBLOCAGE. Celui-ci parle du TEXTE DE L'OBJECTIF, et se règle par une
          REFORMULATION. Deux bandeaux qui se ressembleraient enverraient le
          praticien au mauvais endroit faire le mauvais geste.

          LE 2026-09-12, LA DISTINCTION A ÉTÉ PORTÉE DE L'AUTRE CÔTÉ AUSSI.
          Nommer l'objet du seul bandeau neuf laissait l'ancien dire « demande
          de correction » tout court — c'est-à-dire laisser l'ambiguïté entière
          à celui des deux qui était là avant, et qu'un praticien lit depuis
          des mois comme non ambigu. Les deux nomment désormais leur objet.
          `homonymieDemandeCorrection.guard.test.ts` refuse la rechute.

          AUCUN NOMBRE (`DC-19`/`DC-20`). Le bandeau du dessus compte des
          assignations — des objets. Celui-ci parlerait d'une PAROLE : « 3
          demandes de correction » ferait de l'insistance d'un patient une
          série, et d'une série un reproche. Le rail sait combien ; l'écran ne
          le dit pas. */}
      {etatPhase3Lu === 'lu' && (etatPhase3?.demandesCorrectionEnAttente ?? 0) > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-accent bg-status-warning/10 px-4 py-2 text-base text-status-warning"
        >
          <Clock aria-hidden="true" size={16} strokeWidth={TRAIT_ICONE} className="shrink-0" />
          <span className="min-w-0">
            Votre patient demande une correction de son objectif négocié.
          </span>
          {!(ongletActif === 'cockpit' && phaseActive === 'comprehension') && (
            <button
              type="button"
              onClick={() => {
                setOngletActif('cockpit');
                setPhaseActive('comprehension');
              }}
              className="ml-auto min-h-9 shrink-0 rounded-lg border border-accent px-3 py-1 text-xs font-medium text-solar-ink hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              Ouvrir la phase Compréhension
            </button>
          )}
        </div>
      )}

      {/* UNE LECTURE EN ÉCHEC NE VAUT PAS « AUCUNE DEMANDE », et c'est le
          patron du bandeau d'erreur des corrections de questionnaire : sans
          cette branche, l'absence de signal serait indiscernable d'une absence
          de demande, et un patient attendrait une reformulation que personne
          ne sait lui devoir. Libellé de bouton distinct des deux autres : deux
          nœuds portant le même nom accessible casseraient le mode strict des
          E2E. */}
      {etatPhase3Lu === 'erreur' && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-accent bg-status-warning/10 px-4 py-2 text-base text-status-warning"
        >
          <ShieldAlert aria-hidden="true" size={16} strokeWidth={TRAIT_ICONE} className="shrink-0" />
          <span className="min-w-0">
            L’état de la phase Compréhension n’a pas pu être lu. Ce dossier peut compter une
            demande de correction de l’objectif en attente.
          </span>
        </div>
      )}

      {/* Fil conducteur GÉNÉRIQUE « prochaine étape » (audit du cockpit
          2026-09-02) : les deux bandeaux spécifiques ci-dessus et ci-dessous
          ne couvraient que deux cas ; pour tout le reste, le praticien devait
          lire lui-même les sept lignes du rail. La phase due vient de
          `phaseDue` — la même hiérarchie que la règle D5, mémoire exclue —
          et rien ne s'affiche quand rien n'est dû (`DC-24`, transposé).
          Les deux cas déjà couverts par un bandeau spécifique sont SUPPRIMÉS
          d'ici : deux bandeaux pour le même fait se liraient comme deux
          faits ; et le bandeau se tait quand la phase due est déjà affichée
          (le rail la montre sélectionnée). */}
      {(() => {
        if (!etatRuntime || etatRuntime.chargement || loading || !data || 'unavailable' in data) return null;
        const due = phaseDueDuDossier(entreesStatuts);
        if (!due) return null;
        if (due === 'patient' && assignationsModif.length > 0) return null;
        if (due === 'actions' && etatRuntime.erreur === null && etatRuntime.decisionBloquee) return null;
        if (ongletActif === 'cockpit' && phaseActive === due) return null;
        const phaseDueDef = PHASES.find(p => p.id === due);
        if (!phaseDueDef) return null;
        return (
          <div
            role="status"
            className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface px-4 py-2 text-base text-foreground"
          >
            <IconeStatut statut={statutPhase(due)} />
            <span className="min-w-0">
              Prochaine étape : {phaseDueDef.libelle} — {libelleStatut(due, statutPhase(due))}.
            </span>
            <button
              type="button"
              onClick={() => {
                setOngletActif('cockpit');
                choisirPhase(due);
              }}
              className="ml-auto min-h-11 shrink-0 rounded-lg border border-border px-3 py-1 text-xs font-medium text-foreground hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              Y aller
            </button>
          </div>
        );
      })()}

      {/* Signal permanent : un protocole bloqué (abstention non levée ou finding
          de sécurité) n'est détaillé que par ProtocolMiniBuilder, lequel vit
          dans la phase Actions — or la fiche s'ouvre sur Décision. Le praticien
          devait donc deviner qu'il fallait ouvrir un autre onglet pour
          apprendre qu'il était bloqué. Même traitement que les erreurs runtime,
          qui échappent déjà au filtre par phase : un bloqueur invisible est un
          bloqueur ignoré. Le libellé diffère volontairement de celui du panneau
          — deux nœuds portant le même texte casseraient le mode strict des E2E,
          et le panneau reste la source détaillée. */}
      {etatRuntime !== null
        && !etatRuntime.chargement
        && etatRuntime.erreur === null
        && etatRuntime.decisionBloquee && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-accent bg-status-warning/10 px-4 py-2 text-base text-status-warning"
        >
          <ShieldAlert aria-hidden="true" size={16} strokeWidth={TRAIT_ICONE} className="shrink-0" />
          <span className="min-w-0">Protocole bloqué — bloqueurs décisionnels à revoir.</span>
          {!(ongletActif === 'cockpit' && phaseActive === 'actions') && (
            <button
              type="button"
              onClick={() => {
                setOngletActif('cockpit');
                setPhaseActive('actions');
              }}
              className="ml-auto min-h-9 shrink-0 rounded-lg border border-accent px-3 py-1 text-xs font-medium text-solar-ink hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              Ouvrir la phase Actions
            </button>
          )}
        </div>
      )}

      {/* Même famille que le bandeau ci-dessus, et même motif : la cause est
          nommée dans une phase, le geste qui la lève vit dans une autre. La
          phase Actions dit « Protocole indisponible — priorité praticien non
          sélectionnée » sans dire où aller ; `SelectionPrioritePanel` est monté
          sous la phase Décision. Mesuré le 2026-09-13 : six dossiers réels sur
          sept attendaient ce geste.

          Le statut du rail suffirait presque — corrigé, il fait pointer
          « Prochaine étape » sur Décision. Presque : la mémoire de phase et un
          lien direct peuvent déposer le praticien sur Actions sans passer par
          D5, et c'est là qu'il lit le refus. Ce bandeau est la sortie, visible
          depuis n'importe quel onglet.

          Le bouton nomme le GESTE et non la destination : « Ouvrir la phase
          Décision 21 j » existe déjà dans `ObjectifNegociePanel`, et deux nœuds
          de même nom accessible cassent le mode strict des E2E. */}
      {etatRuntime !== null
        && !etatRuntime.chargement
        && etatRuntime.erreur === null
        && !etatRuntime.decisionBloquee
        && etatRuntime.selectionPrioriteDue === true && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-accent bg-status-warning/10 px-4 py-2 text-base text-status-warning"
        >
          <Clock aria-hidden="true" size={16} strokeWidth={TRAIT_ICONE} className="shrink-0" />
          <span className="min-w-0">Priorité non retenue — le protocole reste indisponible.</span>
          {!(ongletActif === 'cockpit' && phaseActive === 'decision') && (
            <button
              type="button"
              onClick={() => {
                setOngletActif('cockpit');
                setPhaseActive('decision');
              }}
              className="ml-auto min-h-9 shrink-0 rounded-lg border border-accent px-3 py-1 text-xs font-medium text-solar-ink hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              Choisir la priorité
            </button>
          )}
        </div>
      )}

      {/* ------------------------------ Poste de pilotage ------------------ */}
      <div
        role="tabpanel"
        id="panneau-cockpit"
        aria-labelledby="onglet-cockpit"
        hidden={ongletActif !== 'cockpit'}
      >
        <section
          aria-label="Poste de pilotage clinique"
          className="overflow-hidden rounded-lg border border-border bg-muted shadow-card lg:h-[calc(100dvh-11.75rem)] lg:min-h-[420px] lg:grid lg:grid-rows-[auto,1fr]"
        >
          {/* En-tête du cockpit (bandeau trajectoire) = 1re rangée. Le signal
              de correction (B2) est hissé au niveau de la fiche pour rester
              visible depuis tous les onglets, pas seulement le cockpit. */}
          <div>
          {/* Bandeau trajectoire — toujours visible. Anatomie maquette cible :
              Spirale (emblème décoratif), identité en display `text-lg` (18px, la
              maquette disait 19), position en
              mono, chip d'état à droite. */}
          <div className="flex flex-wrap items-center gap-4 border-b border-border bg-surface px-[18px] py-3.5">
            {/* Commandes de réouverture (T-14, T-15) : dans le bandeau, la
                seule rangée toujours affichée du poste de pilotage. */}
            <button
              type="button"
              ref={element => {
                refsReplis.current.afficherPhases = element;
              }}
              onClick={() => replier('afficherPhases')}
              className={`${classesCommandeAfficherPhases} min-h-11 print:hidden shrink-0 items-center gap-1.5 rounded-lg border border-control-border bg-surface px-3 py-1.5 text-sm font-medium text-foreground hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring`}
            >
              <PanelLeftOpen aria-hidden="true" size={18} strokeWidth={TRAIT_ICONE} />
              Afficher les phases
            </button>
            <SpiraleTrajectoire enCours className="shrink-0" />
            {/* Le nom du dossier n'est plus répété ici : l'en-tête de fiche,
                juste au-dessus, le porte (prototype PRA-3a validé, Q4). */}
            <div className="min-w-0">
              <p className="font-mono text-13 text-muted-foreground">
                {derniereReponse ? `Dernière réponse le ${derniereReponse}` : 'Aucune réponse reçue'}
              </p>
            </div>
            {/* Position d'épisode (SP-CONV LOT-02) — contrat partagé sur les
                cycles G2. Rien n'est affiché tant qu'aucun cycle n'existe. */}
            {bandeauEpisode && (
              <div className="min-w-0 border-l border-border pl-4">
                <p className="font-display text-sm font-semibold leading-tight text-foreground">
                  Épisode {bandeauEpisode.numeroEpisode} en cours
                </p>
                <p className="font-mono text-13 text-muted-foreground">{bandeauEpisode.positionLibelle}</p>
              </div>
            )}
            {/* Chip delta inter-tours : uniquement à version de score identique
                (A8-3) — sinon rien, jamais approximé. */}
            {/* Les deux lectures du tour précédent sont recalculées par le
                moteur COURANT (`construireTrajectoire`) : sa version est celle
                que sert la route d'équilibre, pas celle stockée sur l'ancre.
                Inconnue → pas de chiffre. */}
            {bandeauEpisode?.deltaTourPrecedent &&
              (modeConsultationActif
                && provenanceMomentumEtablie(bandeauEpisode.deltaTourPrecedent.provenance)
                && versionCalculCourante ? (
                /* Ni l'écart, ni son sens : la tendance se lit comme un chiffre
                   sur un écran partagé ([[D-354]] §2). Sans provenance, la
                   branche commune dit « Source non enregistrée », mode ou non. */
                <Chip variante="delta">
                  Au tour précédent : <ValeurMasquee />
                </Chip>
              ) : provenanceMomentumEtablie(bandeauEpisode.deltaTourPrecedent.provenance) && versionCalculCourante ? (
                <div className="flex flex-col items-start">
                  <Chip variante="delta">
                    Au tour précédent : momentum{' '}
                    {bandeauEpisode.deltaTourPrecedent.tendance === 'hausse'
                      ? 'en hausse'
                      : bandeauEpisode.deltaTourPrecedent.tendance === 'baisse'
                        ? 'en baisse'
                        : 'stable'}{' '}
                    ({bandeauEpisode.deltaTourPrecedent.delta > 0 ? '+' : ''}
                    {bandeauEpisode.deltaTourPrecedent.delta})
                  </Chip>
                  <DetailProvenance
                    objet="Au tour précédent"
                    lignes={lignesProvenanceMomentum({
                      ...bandeauEpisode.deltaTourPrecedent.provenance,
                      versionCalcul: versionCalculCourante,
                    })}
                    aGauche
                  />
                </div>
              ) : (
                /* Sans provenance, pas de chiffre ([[D-333]] §2 règle 1). */
                <Chip variante="delta">Au tour précédent : {MENTION_SOURCE_NON_ENREGISTREE}</Chip>
              ))}
            {/* La puce et « Afficher le contexte » vont ensemble, à droite :
                faute de place (1 024 à 1 279 px), ils passent à la ligne
                ensemble, sans laisser la commande seule à gauche. */}
            <div className="ml-auto flex flex-wrap items-center justify-end gap-4">
            <Chip variante="due">
              <IconeStatut statut={statutPhase(phaseCourante.id)} />
              Phase affichée : {phaseCourante.libelle} — {libelleStatut(phaseCourante.id, statutPhase(phaseCourante.id))}
            </Chip>
            <button
              type="button"
              ref={element => {
                refsReplis.current.afficherContexte = element;
              }}
              onClick={() => replier('afficherContexte')}
              className={`${classesCommandeAfficherContexte} min-h-11 print:hidden shrink-0 items-center gap-1.5 rounded-lg border border-control-border bg-surface px-3 py-1.5 text-sm font-medium text-foreground hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring`}
            >
              <PanelRightOpen aria-hidden="true" size={18} strokeWidth={TRAIT_ICONE} />
              Afficher le contexte
            </button>
            </div>
          </div>
          </div>

          {/* Trois colonnes au bureau, en flex : une colonne repliée sort du
              flux sans recalcul de grille. Replier ne démonte rien — les
              colonnes restent montées, masquées par `display: none` (hors
              page, hors clavier, hors arbre d'accessibilité). */}
          <div className="lg:flex lg:min-h-0">
            {/* Rail des 7 phases = colonne vertébrale */}
            <div
              className={`flex flex-col border-b border-border lg:w-52 lg:shrink-0 lg:border-b-0 lg:border-r ${classesColonnePhases}`}
            >
            <div
              role="tablist"
              aria-orientation="vertical"
              aria-label="Cycle clinique"
              className="flex gap-1 overflow-x-auto p-2 lg:min-h-0 lg:flex-1 lg:flex-col lg:overflow-y-auto"
            >
              <p className="hidden px-2 pb-1 text-2xs font-semibold uppercase tracking-[.07em] text-muted-foreground lg:block">
                Cycle clinique
              </p>
              {PHASES.map((phase, index) => {
                const actif = phaseActive === phase.id;
                const statut = statutPhase(phase.id);
                // Anatomie : ICÔNE de statut (les 4 statuts ont 4 formes —
                // l'audit du 2026-09-02 relevait que la puce colorée
                // confondait « à ouvrir » et « indéterminée ») + statut
                // textuel — jamais la couleur seule. La phase due (en attente)
                // porte le liseré solaire inset ; la phase affichée garde la
                // carte claire. Un seul box-shadow à la fois (ils ne se
                // composent pas entre classes Tailwind).
                const classesEtat = actif
                  ? 'bg-surface font-semibold text-foreground shadow-card'
                  : statut === 'en_attente'
                    ? 'bg-accent/10 font-semibold text-foreground shadow-[inset_3px_0_0_var(--color-accent)] hover:bg-accent/[.14]'
                    : 'text-muted-foreground hover:text-foreground';
                // Statut en encre sur le fond argile de la phase due : le gris
                // atténué y tombait à 4,5:1 sur la sauge du rail, 4,35:1 au
                // survol (PRA-6f, axe `color-contrast`) ; l'encre y tient
                // 8,9:1 et 8,6:1. Ailleurs, le gris atténué reste au-dessus
                // de 4,5:1 (4,9:1 sur sauge, 5,8:1 sur la carte active).
                const classesStatut =
                  !actif && statut === 'en_attente' ? 'text-foreground' : 'text-muted-foreground';
                return (
                  <button
                    key={phase.id}
                    ref={element => {
                      refsPhases.current[index] = element;
                    }}
                    type="button"
                    role="tab"
                    id={`phase-${phase.id}`}
                    aria-selected={actif}
                    aria-controls="zone-focale"
                    tabIndex={actif ? 0 : -1}
                    onClick={() => choisirPhase(phase.id)}
                    onKeyDown={event => onClavierRail(event, index)}
                    className={`flex min-h-11 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-[10px] px-3 py-2 text-left text-14 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring ${classesEtat}`}
                  >
                    <IconeStatut statut={statut} />
                    {/* Le rang rend la SÉQUENCE visible : sans lui, les sept
                        libellés se lisaient comme des catégories
                        indépendantes, pas comme un cycle à parcourir. */}
                    <span className="min-w-0 flex-1 truncate">{index + 1}. {phase.libelle}</span>
                    <span className={`shrink-0 text-2xs ${classesStatut}`}>{libelleStatut(phase.id, statut)}</span>
                  </button>
                );
              })}
            </div>
            {/* Hors du tablist : une commande n'est pas un onglet. */}
            <div className="hidden border-t border-border p-2 lg:block print:hidden">
              <button
                type="button"
                ref={element => {
                  refsReplis.current.masquerPhases = element;
                }}
                onClick={() => replier('masquerPhases')}
                className="flex min-h-11 w-full items-center gap-2 rounded-[10px] px-3 py-2 text-left text-14 font-medium text-muted-foreground hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
              >
                <PanelLeftClose aria-hidden="true" size={18} strokeWidth={TRAIT_ICONE} className="shrink-0" />
                Masquer les phases
              </button>
            </div>
            </div>

            {/* Zone focale unique */}
            <div
              role="tabpanel"
              id="zone-focale"
              aria-labelledby={`phase-${phaseCourante.id}`}
              tabIndex={0}
              className="flex flex-col gap-4 p-4 lg:min-h-0 lg:min-w-0 lg:flex-1 lg:overflow-y-auto"
            >
              <div>
                {/* « Phase due » quand la phase affichée est celle qui attend
                    une action (maquette LOT-02) — sinon l'eyebrow neutre. */}
                <p className="text-xs font-semibold uppercase tracking-[.06em] text-solar-ink">
                  {statutPhase(phaseCourante.id) === 'en_attente' ? 'Phase due' : 'Zone focale'}
                </p>
                <h2 ref={titreZoneFocaleRef} tabIndex={-1} className="font-display text-xl font-bold text-foreground">{phaseCourante.libelle}</h2>
              </div>
              {/* Contexte fermé : l'information critique reste dans la zone de
                  travail (prototype PRA-3a validé, Q3) — les mêmes instruments
                  « Données physiologiques et traitements » et « Décisions de
                  parcours », sous leurs drapeaux, sans intitulé neuf. Comme
                  dans la colonne, leur contenu ne se lit qu'à l'ouverture :
                  replier n'émet aucune requête. Leur contenu est de PRA-3b. */}
              {(physioTraitementsActif || decisionsParcoursActif) && (
                <div className={`${classesContexteFerme} flex-row flex-wrap gap-2 [&>*]:min-w-[16rem] [&>*]:flex-1`}>
                  {physioTraitementsActif && instrumentPhysioTraitements}
                  {decisionsParcoursActif && instrumentDecisionsParcours}
                </div>
              )}
              {focalLocal()}
              {/* Le runtime clinique reste monté en permanence : seul l'affichage
                  est filtré par phase — aucun rechargement, aucun brouillon perdu.
                  Le remontage au changement de dossier est porté PLUS HAUT, sur
                  ce composant lui-même ([[D-072]] §4, `page.tsx`) : c'est lui
                  qui détient l'état du dossier, pas seulement cette section. */}
              {/* LA FICHE EST PROPRIÉTAIRE DE LA LECTURE DE TRAJECTOIRE
                  (`trajectoirePartagee` / `onRechargerTrajectoire`). Elle la lit
                  déjà à l'ouverture — le bandeau d'épisode en a besoin — et la
                  section la relisait au montage : le MÊME GET, deux fois, pour
                  une seule ouverture de dossier. Les GET journalisant l'accès
                  (`G-TRUST-04`), le journal comptait deux accès là où le
                  praticien n'a ouvert le dossier qu'une fois. */}
              <ClinicalRuntimeSection
                idPatient={idPatient}
                fixture={fixtureErgo}
                protocolDraft={protocolDraftErgo}
                onFixtureReviewed={relectureErgo}
                phase={phaseCourante.runtime ?? 'aucune'}
                onAjusterProtocole={() => setPhaseActive('actions')}
                // Sans rappel, le runtime ne rend pas le bouton : en mode
                // consultation, la Trajectoire est un onglet masqué ([[D-354]] §4).
                onOuvrirTrajectoire={modeConsultationActif ? undefined : () => {
                  setOngletActif('trajectoire');
                  requestAnimationFrame(() => document.getElementById('panneau-trajectoire')?.focus());
                }}
                onEtatChange={setEtatRuntime}
                trajectoirePartagee={trajectoire}
                statutTrajectoirePartage={etatTrajectoire}
                onRechargerTrajectoire={rechargerTrajectoireEtReponses}
                onPropositionsAssemblees={() => setAssemblages(n => n + 1)}
                demandeAssemblage={demandesAssemblage}
                demandeSousVueBiologie={demandesArbitrage}
                demandeRelectureProposition={declarationsProposition}
              />
            </div>

            {/* Instruments à tiroir */}
            {/* `[&>*]:shrink-0` : à faible hauteur, la colonne défile ; ses
                boutons d'instrument ne s'écrasent pas sous leur contenu. */}
            <div
              className={`flex flex-col gap-2 border-t border-border p-3 lg:w-60 lg:shrink-0 lg:border-l lg:border-t-0 lg:overflow-y-auto [&>*]:shrink-0 ${classesColonneContexte}`}
            >
              <button
                type="button"
                ref={element => {
                  refsReplis.current.masquerContexte = element;
                }}
                onClick={() => replier('masquerContexte')}
                className="hidden min-h-11 w-full items-center gap-2 rounded-[10px] px-2 py-2 text-left text-14 font-medium text-muted-foreground hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring lg:flex print:hidden"
              >
                <PanelRightClose aria-hidden="true" size={18} strokeWidth={TRAIT_ICONE} className="shrink-0" />
                Masquer le contexte
              </button>
              <p className="px-1 text-2xs font-semibold uppercase tracking-[.07em] text-muted-foreground">Instruments</p>
              <InstrumentTiroir
                libelle="Les 12 besoins"
                description="Couverture descriptive, par besoin. Aucune priorité clinique n’est déduite ici."
                icone={ListChecks}
                sousLibelle={mentionCompteBesoins}
              >
                {mentionCompteBesoins && <p className="mb-3 text-sm text-muted-foreground">{mentionCompteBesoins}</p>}
                {tableauBesoins}
                <p className="mt-3 text-base text-muted-foreground">
                  Le détail complet (radar, sources) est disponible dans l’onglet « Les 12 besoins ».
                </p>
              </InstrumentTiroir>
              <InstrumentTiroir
                libelle="Objets cliniques & momentum"
                description="Cartographie neuro-fonctionnelle : les 5 objets cliniques et le momentum."
                icone={Activity}
              >
                {cartesObjetsCliniques}
              </InstrumentTiroir>
              <TiroirSyntheseInline idPatient={idPatient} />
              {/* CE QUE LE PATIENT A ÉCRIT LUI-MÊME, à l'ouverture de son
                  espace. Il l'avait déposé ; aucune surface praticien ne le
                  lisait. Large comme les tableaux denses : trois sections de
                  fiche signalétique et sept d'anamnèse.

                  `onOpenChange` ne recharge PAS ce qui est déjà là : la phase
                  « Patient » a pu déclencher la lecture pour sa ligne d'état,
                  et ouvrir l'instrument depuis une autre phase doit alors
                  suffire à la déclencher. D'où le test sur `'repos'`. */}
              <InstrumentTiroir
                libelle="Renseignements du patient"
                description="Fiche signalétique et anamnèse, telles que le patient les a déposées à l’ouverture de son espace. Rien n’est agrégé ni interprété."
                icone={ClipboardList}
                large
                onOpenChange={ouvert => {
                  if (ouvert && renseignements.etat === 'repos') void renseignements.charger();
                }}
              >
                <RenseignementsPatientPanel {...renseignements} />
              </InstrumentTiroir>
              {/* Les données physiologiques et les traitements en cours, en
                  lignes datées ([[D-335]], BP-13) : sous leur drapeau
                  seulement. Le panneau ne lit rien tant que le tiroir est
                  fermé — la primitive ne monte son contenu qu'à l'ouverture. */}
              {physioTraitementsActif && instrumentPhysioTraitements}
              {/* Les décisions de parcours, par version du protocole
                  ([[D-343]], BP-15) : sous leur drapeau seulement. */}
              {decisionsParcoursActif && instrumentDecisionsParcours}
              <InstrumentTiroir
                libelle="Agenda du sommeil"
                description="Recueil nuit par nuit (Q_SOM_09) : chronogramme, durée, efficacité, régularité."
                icone={Moon}
                large
              >
                <AgendaSommeilPraticienPanel idPatient={idPatient} />
              </InstrumentTiroir>
              <InstrumentTiroir
                libelle="Agenda alimentaire"
                description="Dossier de contrôle (Q_ALI_09) : horaires de prises, présences observées, jour par jour."
                icone={Utensils}
                large
              >
                <AgendaAlimentairePraticienPanel idPatient={idPatient} rythmeDeclare={rythmeDeclare} />
              </InstrumentTiroir>
              <InstrumentTiroir
                libelle="Détail des réponses"
                description="Détail technique des questionnaires reçus : scores, interprétations et qualité."
                icone={FileText}
                large
              >
                {!loadingReponses && comparaisons && (
                  <div className="mb-3">
                    <ComparaisonPassationsPanel comparaisons={comparaisons} />
                  </div>
                )}
                {/* T-80, [[D-561]] §2 : la version de scoring inconnue, dite une
                    fois ici au lieu d'une carte par réponse dans « Données
                    manquantes ». */}
                {!loadingReponses && !echecReponses && reponses.length > 0 && (
                  <p className="mb-3 px-1 text-sm text-muted-foreground">{LIGNE_VERSION_SCORING_NON_CONSERVEE}</p>
                )}
                {tableauReponses}
              </InstrumentTiroir>
              <p className="px-1 text-xs text-muted-foreground">
                Chaque instrument s’ouvre au clic puis se referme : la densité ne s’empile plus dans la page.
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* ------------------------------ Onglets in-fiche ------------------- */}
      <div role="tabpanel" id="panneau-besoins" aria-labelledby="onglet-besoins" hidden={ongletActif !== 'besoins'}>
        {ongletActif === 'besoins' && (
          <DetailBesoinsPanel idPatient={idPatient} enteteMasquee emailPatient={emailPatientAffiche} vignettesActives={constatBesoinActif} vignettesLues={constatBesoinActif ? vignettesConstats : undefined} />
        )}
        {/* Le panneau du constat dit le verdict, le motif et la note : un état que seul le
            praticien lit. En mode consultation, l'écran est partagé avec le patient : le
            bloc est remplacé par la mention neutre, comme la vignette ([[D-553]] §1, §3). */}
        {ongletActif === 'besoins' && constatBesoinActif && (modeConsultationActif
          ? <ValeurMasquee className="mt-4 block" />
          : <ConstatsBesoinPanel idPatient={idPatient} onActe={() => setRelectureVignettes(n => n + 1)} />)}
      </div>

      <div role="tabpanel" id="panneau-alimentation" aria-labelledby="onglet-alimentation" hidden={ongletActif !== 'alimentation'}>
        {ongletActif === 'alimentation' && <PractitionerFoodObservationPanel idPatient={idPatient} />}
      </div>

      <div
        role="tabpanel"
        id="panneau-correspondance"
        aria-labelledby="onglet-correspondance"
        hidden={ongletActif !== 'correspondance'}
      >
        {correspondanceMontee && <CorrespondanceMedecinPanel idPatient={idPatient} />}
      </div>

      {/* HAUTEUR CONTENUE, DÉFILEMENT INTERNE (audit 2026-09-02, constat
          bloquant : « la pire page de défilement du produit » — l'onglet
          n'avait ni plafond ni overflow, tout partait en flux de page). Même
          patron que le Poste de pilotage (A6-R1 : on navigue, on ne
          défile pas la page) ; sous lg, le flux normal demeure, comme le
          cockpit. */}
      <div
        ref={relectureTrajectoire.titreRef}
        role="tabpanel"
        id="panneau-trajectoire"
        aria-labelledby="onglet-trajectoire"
        hidden={ongletActif !== 'trajectoire'}
        tabIndex={0}
        className="lg:h-[calc(100dvh-11.75rem)] lg:min-h-[420px] lg:overflow-y-auto"
      >
        {/* « Ce qui compte pour le patient » (Alliance 6.0-A, LOT-03) — ajout
            ADDITIF à l'onglet existant : la trajectoire de sens vit à côté des
            passations, elle ne s'y résume jamais. Aucun onglet n'est créé
            (`lib/praticien/ongletsFiche.ts`, module pur partagé serveur/client,
            n'est pas touché), et le panneau lit sa propre route — un échec de
            sa lecture ne dégrade pas la trajectoire affichée en dessous. */}
        {ongletActif === 'trajectoire' && (
          <div className="mb-4">
            <CeQuiComptePanel idPatient={idPatient} />
          </div>
        )}
        {ongletActif === 'trajectoire' &&
          (etatTrajectoire === 'chargement' || etatTrajectoire === 'inconnue' ? (
            <div role="status" className="rounded-xl border border-border bg-surface p-4 text-base text-muted-foreground">
              Chargement de la trajectoire...
            </div>
          ) : etatTrajectoire === 'erreur' ? (
            // Un échec de lecture n'est JAMAIS présenté comme « aucun épisode » :
            // ce serait une affirmation fausse sur l'historique clinique.
            <div role="alert" className="flex flex-col gap-3 rounded-xl border border-accent bg-status-warning/10 p-4 text-base text-status-warning">
              <span>{erreurTrajectoire}</span>
              <button
                ref={relectureTrajectoire.boutonRef}
                type="button"
                onClick={() => void relectureTrajectoire.relire(chargerTrajectoire)}
                className="min-h-9 self-start rounded-lg border border-accent px-3 py-1 text-xs font-medium text-solar-ink hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
              >
                Réessayer
              </button>
            </div>
          ) : (
            <TrajectoirePanel
              trajectoire={trajectoire}
              idPatient={idPatient}
              nomComplet={nomComplet}
              // L'e-mail n'est passé que s'il désigne LE patient affiché : il
              // sert à déclencher un envoi au patient, et `data` peut porter
              // brièvement le dossier précédent après une navigation A→B.
              emailPatient={data?.patient?.idPatient === idPatient ? data.patient.email : undefined}
              modeViePresent={modeViePresent}
              modeVieT0CycleCourant={modeVieT0CycleCourant}
              needIdsPriorite={etatRuntime?.needIdsPrioriteSelectionnee}
              besoinsVisesPraticien={etatRuntime?.besoinsVisesPrioriteLibre}
            />
          ))}
      </div>

      {/* ONGLET « ÉVOLUTION » (OF-2, [[D-560]]) : passations par jalon et
          biologie à la date de prélèvement, côte à côte, sans écart. Monté à
          l'activation seulement : ses lectures journalisent l'accès. */}
      <div
        role="tabpanel"
        id="panneau-evolution"
        aria-labelledby="onglet-evolution"
        hidden={ongletActif !== 'evolution'}
        tabIndex={0}
        className="lg:h-[calc(100dvh-11.75rem)] lg:min-h-[420px] lg:overflow-y-auto"
      >
        {ongletActif === 'evolution' && <EvolutionPanel idPatient={idPatient} />}
      </div>

      {/* ONGLET « BIOLOGIE » ([[D-308]] §1, plan F57) : comptes rendus, état de
          chaque import, série par valeur. L'encart des mesures y déménage
          depuis « Trajectoire », sans doublon ; il ne dépend pas de la
          trajectoire chargée. Monté à l'activation seulement, comme les autres
          onglets : ses lectures journalisent l'accès (`G-TRUST-04`). Le
          deep-link `?compteRendu=` (carte du Fil, [[D-268]]) l'ouvre ici.
          La proposition de bilan y vit aussi depuis la PR 2 ([[D-319]]),
          gardée montée après la première visite ; l'arbitrage reste dans la
          phase Actions, l'onglet y renvoie. */}
      <div
        role="tabpanel"
        id="panneau-biologie"
        aria-labelledby="onglet-biologie"
        hidden={ongletActif !== 'biologie'}
        tabIndex={0}
        className="lg:h-[calc(100dvh-11.75rem)] lg:min-h-[420px] lg:overflow-y-auto"
      >
        {/* L'ARBITRAGE RESTE DANS LA PHASE ACTIONS ([[D-319]]) : il juge les
            actions de la version active, à côté d'elle. L'onglet dit seulement
            combien l'attendent — un compte SU (`null` sinon, rien d'affiché) —
            et y renvoie. */}
        {ongletActif === 'biologie'
          && etatRuntime?.actionsEnAttenteArbitrage != null
          && etatRuntime.actionsEnAttenteArbitrage > 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3">
            <p className="text-sm text-foreground">
              {etatRuntime.actionsEnAttenteArbitrage === 1
                ? '1 action du protocole attend un arbitrage biologique.'
                : `${etatRuntime.actionsEnAttenteArbitrage} actions du protocole attendent un arbitrage biologique.`}
            </p>
            <button
              type="button"
              onClick={() => {
                setOngletActif('cockpit');
                setPhaseActive('actions');
                setDemandesArbitrage(n => n + 1);
                // Le bouton disparaît avec son panneau : le focus suit vers la
                // zone focale, qui reçoit le focus et porte la phase Actions
                // (P2-4 ; revue CodeRabbit : le conteneur du poste de pilotage
                // n'est pas focalisable).
                requestAnimationFrame(() => document.getElementById('zone-focale')?.focus());
              }}
              className="min-h-11 shrink-0 rounded-lg border border-accent px-3 py-2 text-sm font-medium text-solar-ink hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              Ouvrir l’arbitrage
            </button>
          </div>
        )}
        {ongletActif === 'biologie' && (
          <EstimeMesurePanel idPatient={idPatient} compteRenduDemande={compteRenduDemande} />
        )}
        {/* Les constats du praticien sur les hypothèses ([[D-331]], BP-11) :
            le panneau se tait drapeau `WN_BIO_CONSTAT` éteint. */}
        {ongletActif === 'biologie' && <ConstatsParcoursPanel idPatient={idPatient} />}
        {/* La proposition de bilan ([[D-319]], plan F57 PR 2) : montée à la
            première visite, puis gardée (voir `propositionMontee`). */}
        {propositionMontee && (
          <div className="mt-6">
            <PropositionBilanSection
              idPatient={idPatient}
              onDeclaration={() => setDeclarationsProposition(n => n + 1)}
            />
          </div>
        )}
      </div>
    </div>

    {/* Montée au niveau de la fiche, hors du panneau de phase : Radix portale
        vers `document.body`, et la modale doit survivre à un changement de
        phase pendant qu'elle est ouverte. */}
    <RelanceEnvoisDialog
      open={relanceCible !== null}
      onOpenChange={ouvert => {
        if (!ouvert && !relanceEnCours) {
          setRelanceCible(null);
          setErreurRelance(null);
        }
      }}
      titres={envois.relancables.map(a => a.titre)}
      nouvelleDate={dateLimiteAffichee(nouvelleDateLimiteRelance(new Date()))}
      onConfirm={() => void confirmerRelance()}
      enCours={relanceEnCours}
      erreur={erreurRelance}
    />
    <AnnulationAssignationDialog
      titreQuestionnaire={annulationCible?.titre ?? ''}
      emailPatient={annulationCible?.emailPatient ?? ''}
      nbJourneesAgenda={annulationCible?.nbJourneesAgenda ?? null}
      open={annulationCible !== null}
      onOpenChange={ouvert => {
        if (!ouvert && !annulationEnCours) {
          setAnnulationCible(null);
          setErreurAnnulation(null);
        }
      }}
      onConfirm={() => void confirmerAnnulation()}
      enCours={annulationEnCours}
      erreur={erreurAnnulation}
    />
    </ChiffresMasquesProvider>
    </ModeConsultation>
  );
}
