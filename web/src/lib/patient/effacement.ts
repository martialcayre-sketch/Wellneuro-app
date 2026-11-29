import { prisma } from '@/lib/prisma';
import { residuEffacement } from './cycleDeVie';

// Effacement d'un dossier patient — campagne IDP2, LOT-01a.
//
// L'application PROMET l'effacement au patient
// (`lib/trust/contenus/registre.ts`) et le canal de demande existe depuis TRUST
// (`api/portail/trust/signalement`, type `effacement`). Jusqu'ici rien ne
// l'exécutait : le seul bouton nommé « suppression » écrivait `actif: false`.
//
// TOUT OU RIEN. La suppression et l'écriture du résidu se font dans une seule
// transaction : un effacement à moitié fait laisserait des lignes orphelines
// portant encore de la donnée patient, ce qui est exactement ce qu'on vient
// détruire.
//
// LE PIÈGE, ET LA RAISON DE L'ORDRE EXPLICITE : `audit_syntheses` et
// `booklet_envois` portent un `id_patient` SANS clé étrangère vers `patients`
// — ils référencent `SyntheseIA`. Une suppression qui se fierait aux seules
// contraintes les laisserait en place, avec l'identifiant du patient et, pour
// `booklet_envois`, une adresse e-mail masquée. Ils sont donc supprimés
// nommément, par `id_patient`, avant tout le reste.

export type ResultatEffacement = {
  /** Nombre de lignes supprimées, par table. Aucune donnée patient. */
  supprimees: Record<string, number>;
  residu: { anneeNaissance: number | null; initialesNom: string };
};

/**
 * Efface définitivement un dossier et tout ce qui s'y rattache.
 *
 * Ne vérifie NI l'authentification NI l'appartenance : c'est le rôle de la
 * route appelante, qui dispose de la session. Cette fonction ne fait qu'une
 * chose, et la fait entièrement.
 *
 * @throws si le patient n'existe pas — la transaction est alors annulée.
 */
export async function effacerDossier(idPatient: string): Promise<ResultatEffacement> {
  return prisma.$transaction(async (tx) => {
    // LA LIGNE DU DOSSIER EST VERROUILLÉE EN PREMIER, avant toute suppression.
    // Un écrivain concurrent qui la verrouille en partage avant d'écrire un
    // enfant (dépôt du patient, diffusion des fiches) attend alors la fin de
    // l'effacement, puis ne trouve plus le dossier. Sans ce verrou, l'ordre
    // « enfants puis patient » croisait l'ordre « patient puis enfant » de ces
    // écrivains : interblocage, ou effacement en échec sur une ligne insérée
    // après le passage de sa table (revue Copilot de la PR #1385).
    await tx.$queryRaw`SELECT 1 FROM patients WHERE id_patient = ${idPatient} FOR UPDATE`;
    const patient = await tx.patient.findUnique({
      where: { idPatient },
      select: { nom: true, dateNaissance: true },
    });
    if (!patient) throw new Error(`Dossier introuvable : ${idPatient}`);

    // Le résidu est calculé AVANT toute suppression : après, la matière a
    // disparu. Il ne retient que l'année et trois lettres — ni prénom, ni
    // e-mail, ni identifiant (voir `cycleDeVie.residuEffacement`).
    const residu = residuEffacement(patient);

    const supprimees: Record<string, number> = {};
    const par = { idPatient };

    // 1. Les deux tables SANS clé étrangère vers `patients`. En premier, parce
    //    que rien dans la base ne les protégerait d'un oubli.
    supprimees.auditSyntheses = (await tx.auditSynthese.deleteMany({ where: par })).count;
    supprimees.bookletEnvois = (await tx.bookletEnvoi.deleteMany({ where: par })).count;

    // 2. Petits-enfants : ce qui dépend d'un brouillon de protocole.
    supprimees.protocolCheckins = (await tx.protocolCheckin.deleteMany({ where: par })).count;
    // Nuits d'agenda du sommeil (Q_SOM_09) : FK RESTRICT vers patients ET
    // assignations — supprimées avant les assignations (ligne plus bas), sinon
    // l'effacement échouerait sur la contrainte.
    supprimees.agendaSommeilNuits = (await tx.agendaSommeilNuit.deleteMany({ where: par })).count;
    // Journées d'agenda alimentaire (Q_ALI_09) : mêmes FK RESTRICT que le
    // sommeil, vers patients ET assignations — même position, même raison.
    supprimees.agendaAlimentaireJours = (
      await tx.agendaAlimentaireJour.deleteMany({ where: par })
    ).count;
    // Les fiches d'assiette remises ([[D-251]], M2) : FK RESTRICT vers patients
    // ET vers l'approbation qui les a remises — supprimées avant les
    // approbations, sinon l'effacement échouerait sur la contrainte. La table
    // refuse UPDATE et TRUNCATE, pas DELETE : c'est pour ce geste-ci.
    supprimees.fichesAssietteRemises = (
      await tx.ficheAssietteRemise.deleteMany({ where: par })
    ).count;
    // Lettres d'adressage remises au patient ([[D-262]]) : FK RESTRICT vers
    // patients, l'approbation ET la lettre consignée — supprimées avant les
    // approbations et les correspondances qu'elles désignent.
    supprimees.lettresAdressageRemises = (
      await tx.lettreAdressageRemise.deleteMany({ where: par })
    ).count;
    // Courriers complément remis au patient ([[D-345]], J3-12h lot 2) : même
    // patron — FK RESTRICT vers patients, l'approbation ET le courrier
    // consigné, supprimés avant eux. Puis la liste retenue à la consignation
    // de chaque courrier (FK RESTRICT vers patients et le courrier).
    supprimees.courriersComplementRemises = (
      await tx.courrierComplementRemise.deleteMany({ where: par })
    ).count;
    supprimees.courriersComplementListes = (
      await tx.courrierComplementListe.deleteMany({ where: par })
    ).count;
    supprimees.protocolDiffusionApprovals = (
      await tx.protocolDiffusionApproval.deleteMany({ where: par })
    ).count;
    // Arbitrages biologiques (D-059) : FK RESTRICT vers protocol_drafts ET
    // patients — supprimés avant les brouillons, sinon l'effacement échouerait
    // sur la contrainte.
    supprimees.arbitragesBiologiques = (
      await tx.arbitrageBiologique.deleteMany({ where: par })
    ).count;
    // Décisions de parcours ([[D-343]], BP-15) : FK RESTRICT vers
    // protocol_drafts (version et version suivante) ET patients — supprimées
    // en une instruction (remplacements et retraits ensemble), avant les
    // versions. La base refuse leur suppression si le dossier survit à la
    // transaction (contrat `decisions_parcours_v1_negatif.sql`).
    supprimees.decisionsParcours = (
      await tx.decisionParcours.deleteMany({ where: par })
    ).count;
    // Panels documentés hors outil (LOT-06) : FK RESTRICT vers patients ET
    // biology_panels — la déclaration est une pièce du dossier, elle part avec
    // lui. Le catalogue, lui, n'est pas touché : c'est du référentiel.
    supprimees.panelsBiologieDocumentes = (
      await tx.panelBiologieDocumente.deleteMany({ where: par })
    ).count;
    supprimees.protocolDrafts = (await tx.protocolDraft.deleteMany({ where: par })).count;
    supprimees.assessmentEpisodes = (await tx.assessmentEpisode.deleteMany({ where: par })).count;
    // Sélections praticien de priorité ([[D-127]]) : la seule clé étrangère va
    // vers `patients`, l'ordre est donc libre — la ligne est ici pour que la
    // chaîne C1 se lise d'un bloc. « Ce praticien a retenu cette priorité pour
    // ce patient, et voici pourquoi » part avec le dossier.
    supprimees.decisionPrioritySelections = (
      await tx.decisionPrioritySelection.deleteMany({ where: par })
    ).count;
    // Écartements de propositions d'orientation : même nature que la sélection
    // ci-dessus — un geste praticien MOTIVÉ sur un dossier nommé. « Ce
    // praticien a écarté cette exploration pour ce patient, et voici pourquoi »
    // est une donnée de santé nominative, et elle part avec le dossier. FK
    // RESTRICT vers `patients` seule, l'ordre est libre.
    supprimees.ecartementsPropositions = (
      await tx.ecartementProposition.deleteMany({ where: par })
    ).count;
    // Constats de critères ([[D-138]]) : FK RESTRICT vers patients ET
    // clinical_criteria. Le vocabulaire n'est pas touché — c'est du
    // référentiel ; ce qui part, c'est « le praticien a constaté ce critère
    // sur CE dossier », qui est une donnée de santé nominative.
    supprimees.criteresDossierConstates = (
      await tx.critereDossierConstate.deleteMany({ where: par })
    ).count;
    // Adressages sur signal d'alerte ([[D-257]], LOT-02) : la couverture
    // d'une lettre d'adressage et ses révocations. FK RESTRICT vers le patient,
    // la consultation porteuse et la lettre : ils partent AVANT les
    // consultations et les correspondances médecin. Une seule instruction pour
    // les deux actes — la clé interne révocation → adressage est en NO ACTION,
    // vérifiée en fin d'instruction.
    supprimees.adressagesSignalAlerte = (
      await tx.adressageSignalAlerte.deleteMany({ where: par })
    ).count;
    // Le document pour le médecin ([[D-307]], F38) : chaque téléchargement
    // désigne une impression, chaque impression une synthèse — FK RESTRICT
    // tout du long. Les téléchargements partent d'abord, puis les impressions,
    // AVANT les synthèses. Les tables refusent UPDATE et TRUNCATE, pas DELETE :
    // c'est pour ce geste-ci.
    supprimees.telechargementsDocumentsMedecin = (
      await tx.telechargementDocumentMedecin.deleteMany({ where: par })
    ).count;
    supprimees.documentsMedecinImprimes = (
      await tx.documentMedecinImprime.deleteMany({ where: par })
    ).count;
    // La collecte documentaire ([[D-330]]) : chaque classement désigne un
    // document déposé (FK RESTRICT) — les classements d'abord, puis les
    // documents. Les tables refusent TRUNCATE, pas DELETE : c'est pour ce
    // geste-ci.
    supprimees.classementsDocumentsDeposes = (
      await tx.classementDocumentDepose.deleteMany({ where: par })
    ).count;
    supprimees.documentsDeposesPatient = (
      await tx.documentDeposePatient.deleteMany({ where: par })
    ).count;
    // Le circuit des 15-17 ans ([[D-572]] §18, lot 2) : actes (FK RESTRICT
    // vers jetons et titulaires), jetons, justificatifs (vers titulaires),
    // titulaires, admission. La base refuse leur suppression si le dossier
    // survit à la transaction, hors celle d'un titulaire sans acte (contrat
    // `j3_mineurs_admission_v1_negatif.sql`).
    //
    // TOLÉRANCE TEMPORAIRE (même motif que la PR 2 de [[D-497]], #2018) : ce
    // code se déploie AVANT la release-db qui crée les cinq tables. Une requête
    // sur une table absente annule toute la transaction, d'où la lecture de
    // leur existence d'abord, dans la même transaction ; absentes, elles ne
    // portent aucune ligne. À retirer par le lot 3 (`j3-mineurs-garde`), après
    // le constat par conteneur. La migration les crée ensemble : la table des
    // actes, créée la même fois, les représente toutes.
    const [{ existe: tablesMineursPresentes }] = await tx.$queryRaw<{ existe: boolean }[]>`
      SELECT to_regclass('public.actes_accord_parental') IS NOT NULL AS existe`;
    if (tablesMineursPresentes) {
      supprimees.actesAccordParental = (await tx.acteAccordParental.deleteMany({ where: par })).count;
      supprimees.jetonsAccordParental = (await tx.jetonAccordParental.deleteMany({ where: par })).count;
      supprimees.justificatifsMineurs = (await tx.justificatifMineur.deleteMany({ where: par })).count;
      supprimees.titulairesAutoriteParentale = (
        await tx.titulaireAutoriteParentale.deleteMany({ where: par })
      ).count;
      supprimees.admissionsMineurs = (await tx.admissionMineur.deleteMany({ where: par })).count;
    } else {
      supprimees.actesAccordParental = 0;
      supprimees.jetonsAccordParental = 0;
      supprimees.justificatifsMineurs = 0;
      supprimees.titulairesAutoriteParentale = 0;
      supprimees.admissionsMineurs = 0;
    }

    // Les constats du praticien et leurs pièces ([[D-331]], BP-11) : FK
    // RESTRICT vers les réponses de questionnaire et les résultats qu'ils
    // citent — les pièces d'abord, puis les constats (remplacements et
    // retraits en une seule instruction), AVANT les unes et les autres
    // (contrat `constats_praticien_v1_negatif.sql`).
    supprimees.piecesConstatsPraticien = (
      await tx.pieceConstatPraticien.deleteMany({ where: par })
    ).count;
    supprimees.constatsPraticien = (
      await tx.constatPraticien.deleteMany({ where: par })
    ).count;

    // Les constats du praticien sur un besoin sans score et leurs pièces
    // ([[D-347]], t40) : même patron, même ordre — les pièces, puis les
    // constats, AVANT les réponses et les résultats qu'ils citent (contrat
    // `constats_besoin_praticien_v1_negatif.sql`).
    supprimees.piecesConstatsBesoinPraticien = (
      await tx.pieceConstatBesoinPraticien.deleteMany({ where: par })
    ).count;
    supprimees.constatsBesoinPraticien = (
      await tx.constatBesoinPraticien.deleteMany({ where: par })
    ).count;

    // Données physiologiques et traitements en cours ([[D-335]], BP-13) :
    // APRÈS les pièces, dont la clé RESTRICT cite un traitement ; chaque
    // table en une instruction (remplacements et retraits ensemble). La base
    // refuse leur suppression si le dossier survit à la transaction
    // (contrat `donnees_physiologiques_traitements_v1_negatif.sql`).
    supprimees.donneesPhysiologiques = (
      await tx.donneePhysiologique.deleteMany({ where: par })
    ).count;
    supprimees.traitementsEnCours = (
      await tx.traitementEnCours.deleteMany({ where: par })
    ).count;

    // 3. Enfants directs.
    supprimees.synthesesIA = (await tx.syntheseIA.deleteMany({ where: par })).count;
    supprimees.questionnaireLecturesPraticien = (
      await tx.questionnaireLecturePraticien.deleteMany({ where: par })
    ).count;
    supprimees.questionnaireReponses = (await tx.questionnaireReponse.deleteMany({ where: par })).count;
    supprimees.assignations = (await tx.assignation.deleteMany({ where: par })).count;
    supprimees.consultations = (await tx.consultation.deleteMany({ where: par })).count;

    // 4. Le dossier TRUST du patient — y compris la demande d'effacement
    //    elle-même, supprimée par son propre traitement. La ligne
    //    `dossiers_effaces` écrite plus bas en devient l'unique trace.
    supprimees.trustAcknowledgements = (await tx.trustAcknowledgement.deleteMany({ where: par })).count;
    supprimees.trustChoiceEvents = (await tx.trustChoiceEvent.deleteMany({ where: par })).count;
    // Verdicts du praticien sur un signalement ([[D-281]] §5) : FK RESTRICT
    // vers le signalement, ils partent AVANT lui. Une seule instruction pour
    // tout le fil : la correction est une référence souple, sans clé.
    supprimees.trustAdverseEffectVerdicts = (
      await tx.trustAdverseEffectVerdict.deleteMany({ where: par })
    ).count;
    supprimees.trustAdverseEffectReports = (
      await tx.trustAdverseEffectReport.deleteMany({ where: par })
    ).count;
    supprimees.trustPrivacyIncidents = (await tx.trustPrivacyIncident.deleteMany({ where: par })).count;
    supprimees.trustRightsRequests = (await tx.trustRightsRequest.deleteMany({ where: par })).count;

    // 5. Le reste, dont les liens magiques — en `onDelete: Restrict`, ils
    //    feraient échouer la suppression du patient s'ils subsistaient.
    supprimees.filCardRejections = (await tx.filCardRejection.deleteMany({ where: par })).count;
    supprimees.filCardLectures = (await tx.filCardLecture.deleteMany({ where: par })).count;
    // Les accusés de lecture du fil du jour : PLUSIEURS lignes par dossier,
    // contrairement au repère ci-dessus. Elles partent avec lui — et un dossier
    // qui n'a jamais rien ouvert n'en a aucune.
    supprimees.portailLecturesPatient = (
      await tx.portailLecturePatient.deleteMany({ where: par })
    ).count;
    supprimees.relectureNotes = (await tx.relectureNote.deleteMany({ where: par })).count;
    supprimees.portailMagicLinks = (await tx.portailMagicLink.deleteMany({ where: par })).count;
    supprimees.packPropositions = (await tx.packProposition.deleteMany({ where: par })).count;
    supprimees.envoiBrouillons = (await tx.envoiBrouillon.deleteMany({ where: par })).count;
    // Le journal de correspondance patient ne conserve ni corps ni adresse,
    // mais il nomme encore le dossier : il part explicitement avec lui.
    supprimees.correspondancesPatient = (
      await tx.correspondancePatient.deleteMany({ where: par })
    ).count;
    // La correspondance médecin est une pièce du dossier ([[D-219]] §2, C3 LOT-06) :
    // le résidu D6 (année, prénom, trois lettres) ne couvre pas un texte
    // clinique. Elle part avec le dossier, nommément.
    supprimees.correspondancesMedecin = (
      await tx.correspondanceMedecin.deleteMany({ where: par })
    ).count;
    // Le document patient biologie (décision F, D-122) porte le texte remis
    // au patient — même régime que la correspondance médecin : une pièce du
    // dossier, elle part avec lui, nommément (FK RESTRICT côté patients).
    supprimees.documentsPatientBiologie = (
      await tx.documentPatientBiologie.deleteMany({ where: par })
    ).count;
    // Le staging d'import biologique (D-256 A2/A5, BIO-INGEST LOT-02) : le
    // compte rendu déposé, ses extractions, leurs lignes candidates. FK
    // RESTRICT tout du long — et la ligne validée retient son résultat : les
    // lignes partent AVANT les résultats, puis les imports, puis les comptes
    // rendus.
    // Actes de lecture clinique d'un import validé ([[D-268]], BP-10) : FK
    // RESTRICT vers le patient et l'import — ils partent AVANT les imports. Une
    // seule instruction pour les deux actes, révocations comprises (éprouvé
    // par le contrat `lectures_imports_biologiques_v1_negatif.sql`, cas 12).
    supprimees.lecturesImportsBiologiques = (
      await tx.lectureImportBiologique.deleteMany({ where: par })
    ).count;
    // File durable des lectures ([[D-282]], G3) : FK RESTRICT vers l'import
    // courant et le compte rendu — les travaux partent AVANT eux.
    supprimees.travauxExtractionBiologique = (
      await tx.travailExtractionBiologique.deleteMany({ where: par })
    ).count;
    supprimees.lignesBiologiquesCandidates = (
      await tx.ligneBiologiqueCandidate.deleteMany({ where: par })
    ).count;
    supprimees.importsBiologiques = (
      await tx.importBiologique.deleteMany({ where: par })
    ).count;
    // Pages masquées avant l'envoi ([[D-284]] §5, lot j) : FK RESTRICT vers le
    // compte rendu — elles partent AVANT lui.
    supprimees.masquagesComptesRendus = (
      await tx.masquageCompteRendu.deleteMany({ where: par })
    ).count;
    supprimees.comptesRendusBiologiques = (
      await tx.compteRenduBiologique.deleteMany({ where: par })
    ).count;
    // Les résultats biologiques (étage 2 du rayon, D-122 §2) sont des données
    // de santé nominatives en FK RESTRICT : subsistant, ils feraient échouer
    // la suppression du patient. Ils partent avec le dossier, nommément.
    // Les annulations de résultats ([[D-294]], BP-09) : FK RESTRICT vers le
    // patient et le résultat — elles partent AVANT les résultats. Une seule
    // instruction pour les deux actes, révocations comprises (éprouvé par le
    // contrat `annulations_resultats_biologiques_v1_negatif.sql`, cas 12).
    supprimees.annulationsResultatsBiologiques = (
      await tx.annulationResultatBiologique.deleteMany({ where: par })
    ).count;
    // Les statuts posés près d'une valeur ([[D-322]], F58) : FK RESTRICT vers
    // le patient et le résultat — ils partent AVANT les résultats. Poses et
    // retraits en une seule instruction (contrat
    // `statuts_poses_resultats_biologiques_v1_negatif.sql`).
    supprimees.statutsPosesResultatsBiologiques = (
      await tx.statutPoseResultatBiologique.deleteMany({ where: par })
    ).count;
    // Les contextes de prélèvement ([[D-497]], BP-05) : FK RESTRICT vers le
    // patient et le résultat racine — ils partent AVANT les résultats, en une
    // seule instruction (remplacements compris). La base refuse leur
    // suppression si le dossier et le résultat survivent à la transaction (contrat
    // `contexte_prelevement_biologique_v1_negatif.sql`). La tolérance à la
    // table absente, posée pour la fenêtre de release-db de #2018, est
    // retirée : la table est constatée en production (2026-11-12).
    supprimees.contextesPrelevement = (
      await tx.contextePrelevement.deleteMany({ where: par })
    ).count;
    supprimees.resultatsBiologiques = (
      await tx.resultatBiologique.deleteMany({ where: par })
    ).count;
    // Les rendez-vous (accueil-observatoire LOT-04) sont en ON DELETE RESTRICT :
    // subsistant, ils feraient échouer la suppression du patient. Donnée
    // opérationnelle du dossier, ils partent avec lui, nommément.
    supprimees.rendezVous = (await tx.rendezVous.deleteMany({ where: par })).count;
    // La trace des entrées Google (gate G5) porte `id_patient` sans clé
    // étrangère, comme `audit_syntheses` : rien ne la protège d'un oubli. Un
    // journal d'accès qui survivrait à l'effacement le viderait de son sens —
    // c'est le dossier effacé qu'il continuerait à nommer. Les lignes sans
    // patient (refus sur adresse inconnue) ne sont pas concernées.
    supprimees.portailConnexionsGoogle = (
      await tx.portailConnexionGoogle.deleteMany({ where: par })
    ).count;
    // Le journal des lectures praticien (G-TRUST-04, exigence 5) porte lui
    // aussi `id_patient` sans clé étrangère : même raison, même geste — une
    // trace d'accès ne survit pas au dossier qu'elle nomme.
    supprimees.journalAccesDossiers = (
      await tx.journalAccesDossier.deleteMany({ where: par })
    ).count;

    // Le dossier à deux voix (Alliance 6.0-A LOT-01) : cinq tables FK
    // RESTRICT — subsistant, elles feraient échouer la suppression du
    // patient. Parole du patient et compréhension du praticien : elles
    // partent avec le dossier, nommément. Les références souples entre elles
    // (id_synthese, id_objectif, supersedes_*) tombent dans la même
    // transaction — aucun ordre interne requis.
    supprimees.objectifsNegocies = (await tx.objectifNegocie.deleteMany({ where: par })).count;
    supprimees.entreesCeQuiCompte = (await tx.entreeCeQuiCompte.deleteMany({ where: par })).count;
    supprimees.synthesesComprehension = (
      await tx.syntheseComprehension.deleteMany({ where: par })
    ).count;
    supprimees.desaccordsComprehension = (
      await tx.desaccordComprehension.deleteMany({ where: par })
    ).count;
    supprimees.ratificationsObjectif = (
      await tx.ratificationObjectif.deleteMany({ where: par })
    ).count;

    // L'objectif à trois voix (Alliance 6.0-B LOT-01, D-094) : trois tables
    // de plus, même régime FK RESTRICT. La proposition CITE la parole du
    // patient, l'amendement EST sa parole, la disposition porte le jugement
    // du praticien sur elle — rien de tout cela ne survit au dossier.
    supprimees.propositionsObjectif = (
      await tx.propositionObjectif.deleteMany({ where: par })
    ).count;
    supprimees.dispositionsProposition = (
      await tx.dispositionProposition.deleteMany({ where: par })
    ).count;
    supprimees.amendementsObjectif = (
      await tx.amendementObjectif.deleteMany({ where: par })
    ).count;

    // La réponse d'étape (Alliance 6.0-B LOT-05) : même régime FK RESTRICT.
    // C'est la parole du patient sur lui-même, aux jalons de son objectif —
    // elle ne survit pas plus au dossier que les précédentes.
    supprimees.reponsesJalonObjectif = (
      await tx.reponseJalonObjectif.deleteMany({ where: par })
    ).count;

    // La fin d'une chaîne d'objectif (Alliance 6.0-B, `D-161`) : même régime
    // FK RESTRICT. Elle dit pourquoi une chaîne a cessé d'être ce sur quoi on
    // travaillait, et porte la voix de l'un comme de l'autre — elle ne survit
    // pas plus au dossier que les gestes qu'elle conclut.
    supprimees.finsObjectif = (
      await tx.finObjectif.deleteMany({ where: par })
    ).count;

    // L'accord attesté en consultation (Alliance 6.0-B, `D-161` §11) : même
    // régime FK RESTRICT. C'est la parole du praticien SUR un accord conclu
    // avec ce patient — elle ne survit pas plus au dossier que la fin qu'elle
    // précède.
    supprimees.accordsAttestes = (
      await tx.accordAtteste.deleteMany({ where: par })
    ).count;

    // Les propositions de priorité assistées par IA (Alliance 6.0-B, `D-167`
    // §11) : même régime FK RESTRICT. Elles sont produites À PARTIR de la
    // parole du patient — son dépôt « ce qui compte » et la synthèse le
    // concernant — et n'y survivent pas. Les tirages écartés partent avec :
    // ce qui n'a pas été retenu reste de la matière tirée de son dossier.
    //
    // AUCUNE TOLÉRANCE À UNE TABLE ABSENTE, et c'est délibéré. Entre le
    // déploiement de ce code et l'application de sa migration par `release-db`,
    // cet appel échouerait — bruyamment, en annulant toute la transaction.
    // C'est le bon défaut : un effacement qui échoue se rejoue, un effacement
    // qui saute une table en silence est un trou. Même arbitrage que pour
    // `finsObjectif` et `accordsAttestes`.
    supprimees.propositionsPrioriteIa = (
      await tx.propositionPrioriteIA.deleteMany({ where: par })
    ).count;

    // La table SŒUR des propositions de priorité : mêmes motifs, même arbitrage.
    // Elle porte des textes produits à partir de la parole du patient — elle
    // part avec le dossier, et par un appel NOMMÉ, pas par une FK en cascade.
    supprimees.propositionsComprehensionIa = (
      await tx.propositionComprehensionIA.deleteMany({ where: par })
    ).count;

    // La demande de correction de l'objectif (2026-09-11) : même régime FK
    // RESTRICT. C'est la parole du patient sur le texte qu'on a écrit avec lui
    // — le geste qu'il pose APRÈS avoir dit « c'est bien ça » — et elle ne
    // survit pas plus au dossier que la ratification qu'elle prolonge.
    supprimees.demandesCorrectionObjectif = (
      await tx.demandeCorrectionObjectif.deleteMany({ where: par })
    ).count;

    // 6. Le dossier lui-même. Toute contrainte oubliée échoue ICI, bruyamment,
    //    et annule l'ensemble — un effacement partiel serait pire que rien.
    supprimees.patient = (await tx.patient.deleteMany({ where: par })).count;

    await tx.dossierEfface.create({ data: residu });

    return { supprimees, residu };
  });
}
