-- CIRCUIT DES 15-17 ANS — ADMISSION, TITULAIRES DE L'AUTORITÉ PARENTALE,
-- JETONS ET ACTES D'ACCORD, JUSTIFICATIFS ([[D-572]] §18, lot 2 ; fiche H79,
-- lot `j3-mineurs-migration`).
--
-- Migration demandée par le responsable le 2026-11-28 (ouverture du lot), et
-- additive ([[D-523]]) : cinq tables neuves, aucune colonne neuve sur
-- `patients`. Cinq arbitrages de la même session (liste commune
-- `20261128-1029-c` à `-c-3`, `20261128-1650-c` et `-c-2`) :
--  - les faits « sur le dossier » (date confirmée, émancipation, déclaration
--    d'adresse) vont dans une table 1-1, `admissions_mineurs`, et non en
--    colonnes de `patients` : Prisma lit toutes les colonnes de `Patient`, et
--    une colonne déclarée mais absente ferait tomber toute l'application
--    pendant la fenêtre de release-db ;
--  - l'accord parental tient en deux tables : le titulaire (constaté une fois)
--    et ses actes (en ajout seul) ;
--  - les listes fermées ci-dessous sont celles qui ont été proposées ;
--  - un titulaire saisi par erreur se rectifie (RGPD art. 16, revue
--    `wn-reviewer` du lot) : tant qu'aucun acte ne le vise, il se supprime
--    avec ses jetons, ses pièces effacées d'abord ; son nom et son prénom se
--    corrigent par le praticien du dossier à tout moment ;
--  - la page d'accord n'écrit qu'un accord ou une opposition ; un retrait se
--    consigne par le praticien du dossier (§8, §10).
--
-- MIGRATION SEULE ([[D-087]]) : aucun code n'écrit ni ne lit encore ces
-- tables. La garde (lot 3), la page d'accord et son jeton (lot 4), le
-- consentement du jeune (lot 5) viendront après l'application CONSTATÉE par
-- conteneur, sous `WN_CIRCUIT_MINEURS` éteint. Le seul code qui l'accompagne
-- est l'effacement nommé du dossier (`patient/effacement.ts`), qu'exige le
-- banc de complétude de toute table qui porte `id_patient`. Aucun mineur
-- n'est admis par cette migration : la pause reste en service.
--
-- ── CINQ TABLES ────────────────────────────────────────────────────────────
--
--  - `admissions_mineurs` : UNE ligne au plus par dossier. La date de
--    naissance confirmée par le praticien (§6), l'émancipation constatée
--    (§13), l'adresse que le jeune déclare être la sienne (§5). Une
--    confirmation, une déclaration ne valent que si leur valeur est ÉGALE à
--    la valeur courante du dossier (`patients.date_naissance`,
--    `patients.email`, comparées sans égard à la casse pour l'adresse) :
--    c'est à la LECTURE (lot 3) qu'une date ou une adresse corrigée défait ce
--    qui avait été confirmé ou déclaré — aucun trigger ne s'ajoute sur
--    `patients`. La base ne vérifie que la FORME de la date (une date
--    impossible passe le CHECK) : le lot 3 la relit.
--  - `titulaires_autorite_parentale` : un titulaire par adresse et par
--    dossier. L'adresse saisie par le praticien (§1) ; l'identité, la qualité
--    et « seul titulaire » déclarés par le parent sur la page ; l'autorité
--    constatée par le praticien sur pièce déposée (§2).
--  - `jetons_accord_parental` : le lien à usage unique de la page d'accord,
--    pour une étape (`entree` ou `poursuite`). L'EMPREINTE seule, jamais le
--    jeton ; aucune durée n'est fixée ici, ni bornée (lot 4).
--  - `actes_accord_parental` : accord, opposition ou retrait d'un titulaire,
--    pour une étape, en ajout seul. Un accord ne vient QUE de la page, par un
--    jeton consommé (§1) ; la page n'écrit qu'un accord ou une opposition ; une
--    opposition ou un retrait connus hors ligne se consignent par le
--    praticien du dossier (§10). L'`ordre` suit l'ordre de validation des
--    actes d'un même dossier (verrou ci-dessous) : « le dernier acte »
--    se lit par lui.
--  - `justificatifs_mineurs` : la copie d'une pièce, déposée par le praticien
--    du dossier. Autorité parentale (avec son titulaire) ou jugement
--    d'émancipation (sans titulaire). Jamais de nom de fichier. Seule
--    transition : l'effacement (§14) — le contenu passe à NULL, la ligne et
--    l'empreinte restent.
--
-- ── LISTES FERMÉES (arbitrage `20261128-1029-c-3`) ─────────────────────────
--
--  - qualité déclarée : `parent`, `tuteur`, `delegataire_jugement` (un
--    beau-parent sans décision qui lui délègue l'autorité n'est pas
--    titulaire, §2) ;
--  - nature d'une pièce : `piece_identite_titulaire`, `livret_famille`,
--    `jugement_autorite` (autorité, délégation ou tutelle), `acte_deces`,
--    `jugement_emancipation` — l'autorité se constate sur l'une des quatre
--    premières ;
--  - motif d'effacement d'une copie : `cloture_suivi`, `majorite`,
--    `depot_par_erreur`, `demande_droit`. Le jugement d'émancipation suit le
--    dossier (§14) : il ne s'efface ni à la clôture ni aux 18 ans.
--
-- ── CE QUE LA BASE REFUSE ──────────────────────────────────────────────────
--
-- Partout : un auteur praticien qui n'est pas le praticien du dossier (sans
-- égard à la casse, règle de `filtrePatientsDuPraticien`) ; un instant fourni
-- par l'appelant (la base le pose, en UTC, et ignore celui qu'on lui donne) ;
-- TRUNCATE ; en fin de transaction, une suppression que n'emporte pas
-- l'effacement du dossier — sauf celle d'un titulaire sans acte (refus 4 bis).
-- Sur une admission :
--  1. le dossier et la création ne se réécrivent pas ;
--  2. une confirmation de date, une constatation d'émancipation sont celles du
--     praticien du dossier ; une date confirmée se pose une fois (la changer,
--     c'est la retirer d'abord : un auteur reconduit ne confirme rien) ;
--     l'émancipation exige la copie du jugement, déposée au dossier et non
--     effacée ; un retrait (retour à NULL) est admis — il ramène le dossier
--     dans le circuit, jamais hors de lui.
-- Sur un titulaire :
--  3. il naît par le praticien du dossier, ni déclaré, ni constaté, ni
--     corrigé ; dossier, adresse et saisie ne se réécrivent pas ;
--  4. nom et prénom se posent une fois, puis ne changent que par une
--     correction du praticien du dossier, datée par la base, et ne
--     s'effacent pas ; une correction qui en suit une autre remet son
--     instant à NULL (la base le repose) : un auteur reconduit ne corrige
--     rien ; la déclaration (qualité et « seul titulaire »,
--     ensemble) se pose une fois ;
--  4 bis. il se supprime tant qu'aucun acte ne le vise (la clé étrangère des
--     actes le refuse sinon), avec ses jetons et ses pièces, celles-ci
--     effacées d'abord ;
--  5. le constat de l'autorité se pose une fois, par le praticien du dossier,
--     sur une pièce de ce titulaire, de cette nature, déposée et non effacée.
-- Sur un jeton :
--  6. il naît par le praticien du dossier, pour un titulaire du dossier, non
--     consommé, sans rejeu, et expire après sa création ;
--  7. seuls bougent ensuite : la consommation (une fois, avant l'échéance,
--     instant posé par la base) et le compte des rejeux refusés (croissant,
--     avec l'instant de la dernière tentative).
-- Sur un acte :
--  8. un titulaire du dossier ; un accord vient de la page, par un jeton
--     consommé du même titulaire et de la même étape, et d'un titulaire qui a
--     déclaré sa qualité ; la page n'écrit qu'un accord ou une opposition ; un
--     acte du praticien (opposition ou retrait seulement) porte le praticien
--     du dossier ; un jeton ne porte qu'un acte ;
--  9. ni UPDATE ni TRUNCATE.
-- Sur un justificatif :
-- 10. les bornes du compte rendu ([[D-269]] §5, déjà en service pour la
--     collecte) : PDF, JPEG, PNG ou WebP, 1 octet à 10 Mio, empreinte
--     recalculée et vérifiée égale ;
-- 11. un titulaire du dossier pour une pièce d'autorité, aucun pour le
--     jugement d'émancipation ; un dépôt par le praticien du dossier, qui
--     porte son document et ne naît pas effacé ; un doublon d'une pièce non
--     effacée du dossier est refusé ;
-- 12. seule transition, l'effacement : motivé, daté par la base, par le
--     praticien du dossier — ou sans auteur sous le seul motif `majorite`
--     (effacement automatique du lot 3 ; la base ne vérifie pas l'âge, le
--     lot 3 le fait) ; une copie effacée ne change plus.
--
-- CE QUE LA BASE NE TIENT PAS, et qui revient au code : l'admission elle-même
-- (§16, lot 3) — elle se lit sur ces tables, elle ne s'y écrit pas ; l'âge et
-- les 18 ans (lot 3, date calendaire de Paris) ; la durée d'un jeton et le
-- HMAC (lot 4) ; le moment de l'effacement d'une copie (§14, lot 3) ;
-- l'auteur d'une suppression de titulaire (le praticien du dossier, lot 3) ;
-- le drapeau. Les messages bruts de PostgreSQL (DETAIL d'une violation)
-- citent la ligne refusée, adresse et nom compris : le code ne les journalise
-- pas.
--
-- ── LES VERROUS ────────────────────────────────────────────────────────────
--
-- L'effacement nommé prend le dossier `FOR UPDATE` en premier, puis supprime
-- actes, jetons, justificatifs, titulaires, admission. Les triggers s'y
-- accordent :
--  - à l'INSERTION (admission, titulaire, jeton, acte, justificatif) : le
--    dossier `FOR KEY SHARE`, puis les lignes mères `FOR KEY SHARE` ;
--  - à l'ACTE : en plus, un verrou consultatif par dossier
--    (`hashtext('actes_accord_parental:' || id_patient)`) AVANT de tirer
--    l'`ordre` — deux actes du même dossier se sérialisent, et l'ordre suit
--    l'ordre de validation (revue `wn-reviewer` du lot ; patron des remises
--    de documents) ;
--  - au DÉPÔT d'un justificatif : un verrou consultatif par dossier
--    (`hashtext('justificatifs_mineurs:' || id_patient)`) sous lequel se lit
--    le doublon. Le dépôt EXIGE READ COMMITTED, refusé avant tout verrou
--    sinon (même discipline que la collecte, revue CodeRabbit de #1572) ;
--  - à la MODIFICATION (admission, titulaire, jeton, justificatif) : la ligne
--    est déjà verrouillée par PostgreSQL avant le trigger ; le praticien du
--    dossier se lit SANS verrou (le prendre ensuite inverserait l'ordre de
--    l'effacement). La pièce exigée par une émancipation ou un constat se lit
--    elle aussi SANS verrou, à l'état commis : la verrouiller en partage
--    croiserait l'effacement nommé, qui supprime les pièces AVANT les
--    titulaires et l'admission (contre-revue Codex du lot). Un effacement de
--    copie concurrent se range alors comme s'il suivait le constat, ce que §14
--    admet : le constat survit à l'effacement de sa pièce.
-- Le code du lot 4 qui consomme un jeton puis écrit l'acte prend le dossier
-- `FOR KEY SHARE` AVANT de consommer : sinon, il tiendrait le jeton en
-- attendant le dossier que l'effacement tient déjà. De même, le code du lot 3
-- qui supprime un titulaire sans acte (4 bis) prend le dossier `FOR KEY
-- SHARE` en premier, puis suit l'ordre de l'effacement (jetons, puis pièces) :
-- effacer la pièce avant de supprimer les jetons croiserait l'effacement
-- nommé (revue `wn-reviewer` du lot).
--
-- ── EFFAÇABLES ─────────────────────────────────────────────────────────────
--
-- DELETE admis pour l'effacement nommé, et pour la suppression d'un titulaire
-- sans acte (4 bis). Des triggers de contrainte différés refusent, en fin de
-- transaction, toute autre suppression : celle d'une admission ou d'un acte
-- dont le dossier survit, d'un jeton dont le titulaire survit, d'une pièce
-- dont le titulaire survit ou qui n'est pas effacée. Conservation : celle du
-- dossier (rubrique 8), sauf la copie des pièces d'autorité, effacée à la
-- clôture ou aux 18 ans (§14) ; aucune durée neuve n'est fixée.
--
-- Ce que l'effacement d'une copie N'EFFACE PAS : ses copies dans les
-- sauvegardes de l'hébergeur, jusqu'à expiration de leur rétention, et
-- l'espace disque avant le passage du VACUUM (même limite que la collecte,
-- rubrique 8 du dossier RGPD).

-- ═══ A. LES TABLES ═══════════════════════════════════════════════════════════

-- CreateTable
CREATE TABLE "admissions_mineurs" (
    "id" TEXT NOT NULL,
    "id_patient" TEXT NOT NULL,
    "date_naissance_confirmee" TEXT,
    "date_naissance_confirmee_par" TEXT,
    "date_naissance_confirmee_le" TIMESTAMP(3),
    "emancipation_constatee_par" TEXT,
    "emancipation_constatee_le" TIMESTAMP(3),
    "adresse_declaree" TEXT,
    "adresse_declaree_le" TIMESTAMP(3),
    "cree_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admissions_mineurs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "titulaires_autorite_parentale" (
    "id" TEXT NOT NULL,
    "id_patient" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "nom" TEXT,
    "prenom" TEXT,
    "identite_corrigee_par" TEXT,
    "identite_corrigee_le" TIMESTAMP(3),
    "qualite_declaree" TEXT,
    "seul_titulaire_declare" BOOLEAN,
    "declare_le" TIMESTAMP(3),
    "saisi_par" TEXT NOT NULL,
    "saisi_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "autorite_nature" TEXT,
    "autorite_constatee_par" TEXT,
    "autorite_constatee_le" TIMESTAMP(3),

    CONSTRAINT "titulaires_autorite_parentale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "jetons_accord_parental" (
    "id" TEXT NOT NULL,
    "id_patient" TEXT NOT NULL,
    "id_titulaire" TEXT NOT NULL,
    "etape" TEXT NOT NULL,
    "jeton_empreinte" TEXT NOT NULL,
    "expire_le" TIMESTAMP(3) NOT NULL,
    "consomme_le" TIMESTAMP(3),
    "cree_par" TEXT NOT NULL,
    "cree_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rejeux_refuses" INTEGER NOT NULL DEFAULT 0,
    "derniere_tentative_le" TIMESTAMP(3),

    CONSTRAINT "jetons_accord_parental_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "actes_accord_parental" (
    "id" TEXT NOT NULL,
    "ordre" BIGSERIAL NOT NULL,
    "id_patient" TEXT NOT NULL,
    "id_titulaire" TEXT NOT NULL,
    "etape" TEXT NOT NULL,
    "sens" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "id_jeton" TEXT,
    "consigne_par" TEXT,
    "enregistre_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "actes_accord_parental_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "justificatifs_mineurs" (
    "id" TEXT NOT NULL,
    "id_patient" TEXT NOT NULL,
    "id_titulaire" TEXT,
    "nature" TEXT NOT NULL,
    "contenu" BYTEA,
    "type_mime" TEXT NOT NULL,
    "empreinte_sha256" TEXT NOT NULL,
    "depose_par" TEXT NOT NULL,
    "depose_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "efface_le" TIMESTAMP(3),
    "efface_par" TEXT,
    "motif_effacement" TEXT,

    CONSTRAINT "justificatifs_mineurs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "admissions_mineurs_id_patient_key" ON "admissions_mineurs"("id_patient");

-- CreateIndex
-- Un titulaire par adresse et par dossier (adresse en minuscules, CHECK).
CREATE UNIQUE INDEX "titulaires_autorite_parentale_patient_email_key" ON "titulaires_autorite_parentale"("id_patient", "email");

-- CreateIndex
CREATE UNIQUE INDEX "jetons_accord_parental_jeton_empreinte_key" ON "jetons_accord_parental"("jeton_empreinte");

-- CreateIndex
CREATE INDEX "jetons_accord_parental_patient_idx" ON "jetons_accord_parental"("id_patient", "cree_le");

-- CreateIndex
CREATE INDEX "jetons_accord_parental_titulaire_idx" ON "jetons_accord_parental"("id_titulaire");

-- CreateIndex
-- Un jeton ne porte qu'un acte.
CREATE UNIQUE INDEX "actes_accord_parental_id_jeton_key" ON "actes_accord_parental"("id_jeton");

-- CreateIndex
-- « Le dernier acte de ce dossier, de ce titulaire, pour cette étape ».
CREATE INDEX "actes_accord_parental_patient_ordre_idx" ON "actes_accord_parental"("id_patient", "ordre");

-- CreateIndex
CREATE INDEX "actes_accord_parental_titulaire_idx" ON "actes_accord_parental"("id_titulaire");

-- CreateIndex
CREATE UNIQUE INDEX "actes_accord_parental_ordre_key" ON "actes_accord_parental"("ordre");

-- CreateIndex
CREATE INDEX "justificatifs_mineurs_patient_depose_idx" ON "justificatifs_mineurs"("id_patient", "depose_le");

-- CreateIndex
CREATE INDEX "justificatifs_mineurs_titulaire_idx" ON "justificatifs_mineurs"("id_titulaire");

-- AddForeignKey
-- ON DELETE RESTRICT partout : l'effacement d'un dossier est une suppression
-- NOMMÉE, dans l'ordre de l'en-tête.
ALTER TABLE "admissions_mineurs" ADD CONSTRAINT "admissions_mineurs_id_patient_fkey" FOREIGN KEY ("id_patient") REFERENCES "patients"("id_patient") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "titulaires_autorite_parentale" ADD CONSTRAINT "titulaires_autorite_parentale_id_patient_fkey" FOREIGN KEY ("id_patient") REFERENCES "patients"("id_patient") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jetons_accord_parental" ADD CONSTRAINT "jetons_accord_parental_id_patient_fkey" FOREIGN KEY ("id_patient") REFERENCES "patients"("id_patient") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jetons_accord_parental" ADD CONSTRAINT "jetons_accord_parental_id_titulaire_fkey" FOREIGN KEY ("id_titulaire") REFERENCES "titulaires_autorite_parentale"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "actes_accord_parental" ADD CONSTRAINT "actes_accord_parental_id_patient_fkey" FOREIGN KEY ("id_patient") REFERENCES "patients"("id_patient") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "actes_accord_parental" ADD CONSTRAINT "actes_accord_parental_id_titulaire_fkey" FOREIGN KEY ("id_titulaire") REFERENCES "titulaires_autorite_parentale"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "actes_accord_parental" ADD CONSTRAINT "actes_accord_parental_id_jeton_fkey" FOREIGN KEY ("id_jeton") REFERENCES "jetons_accord_parental"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "justificatifs_mineurs" ADD CONSTRAINT "justificatifs_mineurs_id_patient_fkey" FOREIGN KEY ("id_patient") REFERENCES "patients"("id_patient") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "justificatifs_mineurs" ADD CONSTRAINT "justificatifs_mineurs_id_titulaire_fkey" FOREIGN KEY ("id_titulaire") REFERENCES "titulaires_autorite_parentale"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ═══ B. LES CONTRAINTES ══════════════════════════════════════════════════════

ALTER TABLE "admissions_mineurs"
  ADD CONSTRAINT "admissions_mineurs_date_forme_check"
    CHECK ("date_naissance_confirmee" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  ADD CONSTRAINT "admissions_mineurs_date_par_check"
    CHECK ("date_naissance_confirmee_par" ~ '\S' AND char_length("date_naissance_confirmee_par") <= 320),
  ADD CONSTRAINT "admissions_mineurs_emancipation_par_check"
    CHECK ("emancipation_constatee_par" ~ '\S' AND char_length("emancipation_constatee_par") <= 320),
  -- En minuscules, comme l'adresse d'un titulaire : la lecture la compare à
  -- `lower(patients.email)`.
  ADD CONSTRAINT "admissions_mineurs_adresse_forme_check"
    CHECK (
      "adresse_declaree" ~ '^[^@[:space:]]+@[^@[:space:]]+$'
      AND char_length("adresse_declaree") <= 320
      AND "adresse_declaree" = lower("adresse_declaree")
    ),
  -- Chaque fait est entier : valeur, auteur et instant, ou rien.
  ADD CONSTRAINT "admissions_mineurs_date_entiere_check"
    CHECK (
      ("date_naissance_confirmee" IS NULL) = ("date_naissance_confirmee_par" IS NULL)
      AND ("date_naissance_confirmee" IS NULL) = ("date_naissance_confirmee_le" IS NULL)
    ),
  ADD CONSTRAINT "admissions_mineurs_emancipation_entiere_check"
    CHECK (("emancipation_constatee_par" IS NULL) = ("emancipation_constatee_le" IS NULL)),
  ADD CONSTRAINT "admissions_mineurs_adresse_entiere_check"
    CHECK (("adresse_declaree" IS NULL) = ("adresse_declaree_le" IS NULL));

ALTER TABLE "titulaires_autorite_parentale"
  -- En minuscules : l'unicité par dossier ne dépend pas de la casse.
  ADD CONSTRAINT "titulaires_autorite_parentale_email_check"
    CHECK (
      "email" ~ '^[^@[:space:]]+@[^@[:space:]]+$'
      AND char_length("email") <= 320
      AND "email" = lower("email")
    ),
  ADD CONSTRAINT "titulaires_autorite_parentale_nom_check"
    CHECK ("nom" ~ '\S' AND char_length("nom") <= 200),
  ADD CONSTRAINT "titulaires_autorite_parentale_prenom_check"
    CHECK ("prenom" ~ '\S' AND char_length("prenom") <= 200),
  ADD CONSTRAINT "titulaires_autorite_parentale_corrigee_par_check"
    CHECK ("identite_corrigee_par" ~ '\S' AND char_length("identite_corrigee_par") <= 320),
  ADD CONSTRAINT "titulaires_autorite_parentale_qualite_check"
    CHECK ("qualite_declaree" IN ('parent', 'tuteur', 'delegataire_jugement')),
  ADD CONSTRAINT "titulaires_autorite_parentale_saisi_par_check"
    CHECK ("saisi_par" ~ '\S' AND char_length("saisi_par") <= 320),
  ADD CONSTRAINT "titulaires_autorite_parentale_autorite_nature_check"
    CHECK ("autorite_nature" IN ('piece_identite_titulaire', 'livret_famille', 'jugement_autorite', 'acte_deces')),
  ADD CONSTRAINT "titulaires_autorite_parentale_autorite_par_check"
    CHECK ("autorite_constatee_par" ~ '\S' AND char_length("autorite_constatee_par") <= 320),
  -- La dernière correction de l'identité est entière : praticien et instant.
  ADD CONSTRAINT "titulaires_autorite_parentale_correction_check"
    CHECK (("identite_corrigee_par" IS NULL) = ("identite_corrigee_le" IS NULL)),
  -- La déclaration est entière : qualité, « seul titulaire » et instant.
  ADD CONSTRAINT "titulaires_autorite_parentale_declaration_check"
    CHECK (
      ("qualite_declaree" IS NULL) = ("seul_titulaire_declare" IS NULL)
      AND ("qualite_declaree" IS NULL) = ("declare_le" IS NULL)
    ),
  -- Le constat est entier : nature de la pièce, praticien et instant.
  ADD CONSTRAINT "titulaires_autorite_parentale_constat_check"
    CHECK (
      ("autorite_nature" IS NULL) = ("autorite_constatee_par" IS NULL)
      AND ("autorite_nature" IS NULL) = ("autorite_constatee_le" IS NULL)
    );

ALTER TABLE "jetons_accord_parental"
  ADD CONSTRAINT "jetons_accord_parental_etape_check"
    CHECK ("etape" IN ('entree', 'poursuite')),
  -- HMAC-SHA256 en base64url, comme `portail_magic_links` : 43 caractères.
  ADD CONSTRAINT "jetons_accord_parental_empreinte_forme_check"
    CHECK ("jeton_empreinte" ~ '^[A-Za-z0-9_-]{43}$'),
  ADD CONSTRAINT "jetons_accord_parental_cree_par_check"
    CHECK ("cree_par" ~ '\S' AND char_length("cree_par") <= 320),
  ADD CONSTRAINT "jetons_accord_parental_echeance_check"
    CHECK ("expire_le" > "cree_le"),
  ADD CONSTRAINT "jetons_accord_parental_rejeux_check"
    CHECK ("rejeux_refuses" >= 0);

ALTER TABLE "actes_accord_parental"
  ADD CONSTRAINT "actes_accord_parental_etape_check"
    CHECK ("etape" IN ('entree', 'poursuite')),
  ADD CONSTRAINT "actes_accord_parental_sens_check"
    CHECK ("sens" IN ('accord', 'opposition', 'retrait')),
  ADD CONSTRAINT "actes_accord_parental_source_check"
    CHECK ("source" IN ('page_accord', 'praticien')),
  ADD CONSTRAINT "actes_accord_parental_consigne_par_check"
    CHECK ("consigne_par" ~ '\S' AND char_length("consigne_par") <= 320),
  -- Un accord ne vient que de la page en ligne ([[D-572]] §1).
  ADD CONSTRAINT "actes_accord_parental_accord_page_check"
    CHECK ("sens" <> 'accord' OR "source" = 'page_accord'),
  -- La page n'écrit qu'un accord ou une opposition (arbitrage
  -- `20261128-1650-c-2` ; §8, §10).
  ADD CONSTRAINT "actes_accord_parental_page_sens_check"
    CHECK ("source" <> 'page_accord' OR "sens" IN ('accord', 'opposition')),
  -- La page porte un jeton et pas de praticien ; le praticien, l'inverse.
  ADD CONSTRAINT "actes_accord_parental_source_entiere_check"
    CHECK (
      ("source" = 'page_accord') = ("id_jeton" IS NOT NULL)
      AND ("source" = 'page_accord') = ("consigne_par" IS NULL)
    );

ALTER TABLE "justificatifs_mineurs"
  ADD CONSTRAINT "justificatifs_mineurs_nature_check"
    CHECK ("nature" IN ('piece_identite_titulaire', 'livret_famille', 'jugement_autorite', 'acte_deces', 'jugement_emancipation')),
  ADD CONSTRAINT "justificatifs_mineurs_type_mime_check"
    CHECK ("type_mime" IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  ADD CONSTRAINT "justificatifs_mineurs_taille_check"
    CHECK (octet_length("contenu") BETWEEN 1 AND 10485760),
  -- Sur un contenu effacé (NULL), satisfait : l'empreinte reste la preuve de
  -- ce qui a été déposé.
  ADD CONSTRAINT "justificatifs_mineurs_empreinte_check"
    CHECK ("empreinte_sha256" = encode(sha256("contenu"), 'hex')),
  ADD CONSTRAINT "justificatifs_mineurs_empreinte_forme_check"
    CHECK ("empreinte_sha256" ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "justificatifs_mineurs_depose_par_check"
    CHECK ("depose_par" ~ '\S' AND char_length("depose_par") <= 320),
  ADD CONSTRAINT "justificatifs_mineurs_efface_par_check"
    CHECK ("efface_par" ~ '\S' AND char_length("efface_par") <= 320),
  ADD CONSTRAINT "justificatifs_mineurs_motif_check"
    CHECK ("motif_effacement" IN ('cloture_suivi', 'majorite', 'depot_par_erreur', 'demande_droit')),
  -- Une pièce d'autorité nomme son titulaire ; le jugement d'émancipation n'en
  -- a pas ([[D-572]] §13 : les parents n'ont pas de rôle).
  ADD CONSTRAINT "justificatifs_mineurs_titulaire_check"
    CHECK (("nature" = 'jugement_emancipation') = ("id_titulaire" IS NULL)),
  -- Le jugement d'émancipation suit le dossier (§14).
  ADD CONSTRAINT "justificatifs_mineurs_emancipation_motif_check"
    CHECK (
      "nature" <> 'jugement_emancipation'
      OR "motif_effacement" IS NULL
      OR "motif_effacement" IN ('depot_par_erreur', 'demande_droit')
    ),
  -- Un contenu NULL est une copie effacée, datée, motivée — et
  -- réciproquement ; l'auteur ne manque que sous le motif `majorite`.
  ADD CONSTRAINT "justificatifs_mineurs_effacement_check"
    CHECK (
      ("contenu" IS NULL) = ("efface_le" IS NOT NULL)
      AND ("efface_le" IS NULL) = ("motif_effacement" IS NULL)
      AND ("efface_par" IS NULL OR "efface_le" IS NOT NULL)
      AND ("efface_par" IS NOT NULL OR "motif_effacement" IS NULL OR "motif_effacement" = 'majorite')
    );

-- ═══ C. L'ADMISSION ══════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.admissions_mineurs_avant_ecriture()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  praticien_dossier text;
  maintenant timestamp(3) := clock_timestamp() AT TIME ZONE 'UTC';
  date_change boolean;
  emancipation_change boolean;
  adresse_change boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT p.praticien_email INTO praticien_dossier
    FROM public.patients p
    WHERE p.id_patient = NEW.id_patient
    FOR KEY SHARE;
    NEW.cree_le := maintenant;
    date_change := NEW.date_naissance_confirmee IS NOT NULL OR NEW.date_naissance_confirmee_par IS NOT NULL;
    emancipation_change := NEW.emancipation_constatee_par IS NOT NULL;
    adresse_change := NEW.adresse_declaree IS NOT NULL;
  ELSE
    -- Sans verrou : la ligne est déjà verrouillée (en-tête, « Les verrous »).
    SELECT p.praticien_email INTO praticien_dossier
    FROM public.patients p
    WHERE p.id_patient = OLD.id_patient;
    -- 1. Le dossier et la création ne se réécrivent pas.
    IF (NEW.id, NEW.id_patient, NEW.cree_le) IS DISTINCT FROM (OLD.id, OLD.id_patient, OLD.cree_le) THEN
      RAISE EXCEPTION 'admission refusée : le dossier et la création ne se réécrivent pas.';
    END IF;
    date_change := (NEW.date_naissance_confirmee, NEW.date_naissance_confirmee_par)
      IS DISTINCT FROM (OLD.date_naissance_confirmee, OLD.date_naissance_confirmee_par);
    emancipation_change := NEW.emancipation_constatee_par IS DISTINCT FROM OLD.emancipation_constatee_par;
    adresse_change := NEW.adresse_declaree IS DISTINCT FROM OLD.adresse_declaree;
  END IF;

  -- 2. La date confirmée, par le praticien du dossier, une fois ; son retrait
  -- est admis.
  IF date_change THEN
    IF NEW.date_naissance_confirmee IS NULL THEN
      NEW.date_naissance_confirmee_le := NULL;
    ELSE
      IF lower(praticien_dossier) IS DISTINCT FROM lower(NEW.date_naissance_confirmee_par) THEN
        RAISE EXCEPTION 'confirmation refusée : seul le praticien du dossier confirme la date de naissance.';
      END IF;
      IF TG_OP = 'UPDATE' AND OLD.date_naissance_confirmee IS NOT NULL THEN
        RAISE EXCEPTION 'confirmation refusée : la date est déjà confirmée ; la retirer d''abord.';
      END IF;
      NEW.date_naissance_confirmee_le := maintenant;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.date_naissance_confirmee_le := OLD.date_naissance_confirmee_le;
  ELSE
    NEW.date_naissance_confirmee_le := NULL;
  END IF;

  -- 2. L'émancipation, par le praticien du dossier, sur copie du jugement ;
  -- son retrait est admis. La pièce se lit sans verrou (en-tête).
  IF emancipation_change THEN
    IF NEW.emancipation_constatee_par IS NULL THEN
      NEW.emancipation_constatee_le := NULL;
    ELSE
      IF lower(praticien_dossier) IS DISTINCT FROM lower(NEW.emancipation_constatee_par) THEN
        RAISE EXCEPTION 'émancipation refusée : seul le praticien du dossier constate l''émancipation.';
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM public.justificatifs_mineurs j
        WHERE j.id_patient = NEW.id_patient
          AND j.nature = 'jugement_emancipation'
          AND j.contenu IS NOT NULL
      ) THEN
        RAISE EXCEPTION 'émancipation refusée : la copie du jugement d''émancipation n''est pas déposée au dossier.';
      END IF;
      NEW.emancipation_constatee_le := maintenant;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.emancipation_constatee_le := OLD.emancipation_constatee_le;
  ELSE
    NEW.emancipation_constatee_le := NULL;
  END IF;

  -- La déclaration d'adresse du jeune ; son retrait est admis.
  IF adresse_change THEN
    NEW.adresse_declaree_le := CASE WHEN NEW.adresse_declaree IS NULL THEN NULL ELSE maintenant END;
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.adresse_declaree_le := OLD.adresse_declaree_le;
  ELSE
    NEW.adresse_declaree_le := NULL;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER admissions_mineurs_avant_ecriture
  BEFORE INSERT OR UPDATE ON public.admissions_mineurs
  FOR EACH ROW EXECUTE FUNCTION public.admissions_mineurs_avant_ecriture();

-- ═══ D. LES TITULAIRES ═══════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.titulaires_autorite_avant_insertion()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  praticien_dossier text;
BEGIN
  SELECT p.praticien_email INTO praticien_dossier
  FROM public.patients p
  WHERE p.id_patient = NEW.id_patient
  FOR KEY SHARE;

  -- 3. Le praticien du dossier saisit l'adresse ; le titulaire ne naît ni
  -- déclaré, ni constaté, ni corrigé.
  IF lower(praticien_dossier) IS DISTINCT FROM lower(NEW.saisi_par) THEN
    RAISE EXCEPTION 'titulaire refusé : seul le praticien du dossier saisit un titulaire.';
  END IF;
  IF NEW.qualite_declaree IS NOT NULL OR NEW.seul_titulaire_declare IS NOT NULL OR NEW.declare_le IS NOT NULL THEN
    RAISE EXCEPTION 'titulaire refusé : un titulaire ne naît pas déclaré.';
  END IF;
  IF NEW.autorite_nature IS NOT NULL OR NEW.autorite_constatee_par IS NOT NULL OR NEW.autorite_constatee_le IS NOT NULL THEN
    RAISE EXCEPTION 'titulaire refusé : un titulaire ne naît pas constaté.';
  END IF;
  IF NEW.identite_corrigee_par IS NOT NULL OR NEW.identite_corrigee_le IS NOT NULL THEN
    RAISE EXCEPTION 'titulaire refusé : un titulaire ne naît pas corrigé.';
  END IF;

  NEW.saisi_le := clock_timestamp() AT TIME ZONE 'UTC';
  RETURN NEW;
END;
$$;

CREATE TRIGGER titulaires_autorite_parentale_avant_insertion
  BEFORE INSERT ON public.titulaires_autorite_parentale
  FOR EACH ROW EXECUTE FUNCTION public.titulaires_autorite_avant_insertion();

CREATE OR REPLACE FUNCTION public.titulaires_autorite_avant_modification()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  praticien_dossier text;
  maintenant timestamp(3) := clock_timestamp() AT TIME ZONE 'UTC';
  correction boolean;
BEGIN
  -- Sans verrou : la ligne est déjà verrouillée (en-tête, « Les verrous »).
  SELECT p.praticien_email INTO praticien_dossier
  FROM public.patients p
  WHERE p.id_patient = OLD.id_patient;

  -- 3. Dossier, adresse et saisie ne se réécrivent pas.
  IF (NEW.id, NEW.id_patient, NEW.email, NEW.saisi_par, NEW.saisi_le)
     IS DISTINCT FROM (OLD.id, OLD.id_patient, OLD.email, OLD.saisi_par, OLD.saisi_le) THEN
    RAISE EXCEPTION 'titulaire refusé : le dossier, l''adresse et la saisie ne se réécrivent pas.';
  END IF;

  -- 4. Nom et prénom se posent une fois ; ensuite, une correction du
  -- praticien du dossier, qui ne les efface pas.
  correction := (OLD.nom IS NOT NULL AND NEW.nom IS DISTINCT FROM OLD.nom)
             OR (OLD.prenom IS NOT NULL AND NEW.prenom IS DISTINCT FROM OLD.prenom);
  IF correction THEN
    IF (OLD.nom IS NOT NULL AND NEW.nom IS NULL) OR (OLD.prenom IS NOT NULL AND NEW.prenom IS NULL) THEN
      RAISE EXCEPTION 'correction refusée : l''identité déclarée se corrige, elle ne s''efface pas.';
    END IF;
    IF lower(praticien_dossier) IS DISTINCT FROM lower(NEW.identite_corrigee_par) THEN
      RAISE EXCEPTION 'correction refusée : seul le praticien du dossier corrige l''identité d''un titulaire.';
    END IF;
    IF OLD.identite_corrigee_par IS NOT NULL AND NEW.identite_corrigee_le IS NOT NULL THEN
      RAISE EXCEPTION 'correction refusée : une nouvelle correction remet son instant à NULL ; un auteur reconduit ne corrige rien.';
    END IF;
    NEW.identite_corrigee_le := maintenant;
  ELSE
    IF NEW.identite_corrigee_par IS DISTINCT FROM OLD.identite_corrigee_par THEN
      RAISE EXCEPTION 'correction refusée : une correction porte sur le nom ou le prénom.';
    END IF;
    NEW.identite_corrigee_le := OLD.identite_corrigee_le;
  END IF;

  -- 4. La déclaration se pose une fois, entière.
  IF (NEW.qualite_declaree, NEW.seul_titulaire_declare) IS DISTINCT FROM (OLD.qualite_declaree, OLD.seul_titulaire_declare) THEN
    IF OLD.qualite_declaree IS NOT NULL OR OLD.seul_titulaire_declare IS NOT NULL THEN
      RAISE EXCEPTION 'déclaration refusée : la qualité est déjà déclarée.';
    END IF;
    IF NEW.qualite_declaree IS NULL OR NEW.seul_titulaire_declare IS NULL THEN
      RAISE EXCEPTION 'déclaration refusée : une déclaration porte la qualité et « seul titulaire ».';
    END IF;
    NEW.declare_le := maintenant;
  ELSE
    NEW.declare_le := OLD.declare_le;
  END IF;

  -- 5. Le constat se pose une fois, par le praticien du dossier, sur une pièce
  -- de ce titulaire, de cette nature, déposée et non effacée. La pièce se lit
  -- sans verrou (en-tête).
  IF (NEW.autorite_nature, NEW.autorite_constatee_par) IS DISTINCT FROM (OLD.autorite_nature, OLD.autorite_constatee_par) THEN
    IF OLD.autorite_nature IS NOT NULL OR OLD.autorite_constatee_par IS NOT NULL THEN
      RAISE EXCEPTION 'constat refusé : l''autorité est déjà constatée.';
    END IF;
    IF NEW.autorite_nature IS NULL OR NEW.autorite_constatee_par IS NULL THEN
      RAISE EXCEPTION 'constat refusé : un constat porte la nature de la pièce et son praticien.';
    END IF;
    IF lower(praticien_dossier) IS DISTINCT FROM lower(NEW.autorite_constatee_par) THEN
      RAISE EXCEPTION 'constat refusé : seul le praticien du dossier constate l''autorité parentale.';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.justificatifs_mineurs j
      WHERE j.id_titulaire = OLD.id
        AND j.nature = NEW.autorite_nature
        AND j.contenu IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'constat refusé : aucune pièce de cette nature n''est déposée pour ce titulaire.';
    END IF;
    NEW.autorite_constatee_le := maintenant;
  ELSE
    NEW.autorite_constatee_le := OLD.autorite_constatee_le;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER titulaires_autorite_parentale_avant_modification
  BEFORE UPDATE ON public.titulaires_autorite_parentale
  FOR EACH ROW EXECUTE FUNCTION public.titulaires_autorite_avant_modification();

-- ═══ E. LES JETONS ═══════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.jetons_accord_avant_insertion()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  praticien_dossier text;
  titulaire_patient text;
BEGIN
  SELECT p.praticien_email INTO praticien_dossier
  FROM public.patients p
  WHERE p.id_patient = NEW.id_patient
  FOR KEY SHARE;
  SELECT t.id_patient INTO titulaire_patient
  FROM public.titulaires_autorite_parentale t
  WHERE t.id = NEW.id_titulaire
  FOR KEY SHARE;

  -- 6. Un titulaire du dossier, par le praticien du dossier.
  IF titulaire_patient IS DISTINCT FROM NEW.id_patient THEN
    RAISE EXCEPTION 'jeton refusé : le titulaire % ne porte pas sur ce dossier.', NEW.id_titulaire;
  END IF;
  IF lower(praticien_dossier) IS DISTINCT FROM lower(NEW.cree_par) THEN
    RAISE EXCEPTION 'jeton refusé : seul le praticien du dossier émet un lien d''accord.';
  END IF;
  -- 6. Non consommé, sans rejeu.
  IF NEW.consomme_le IS NOT NULL THEN
    RAISE EXCEPTION 'jeton refusé : un jeton ne naît pas consommé.';
  END IF;
  IF NEW.rejeux_refuses <> 0 OR NEW.derniere_tentative_le IS NOT NULL THEN
    RAISE EXCEPTION 'jeton refusé : un jeton ne naît pas rejoué.';
  END IF;

  NEW.cree_le := clock_timestamp() AT TIME ZONE 'UTC';
  -- 6. L'échéance suit la création (CHECK, relu ici pour un message clair).
  IF NEW.expire_le <= NEW.cree_le THEN
    RAISE EXCEPTION 'jeton refusé : l''échéance précède la création.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER jetons_accord_parental_avant_insertion
  BEFORE INSERT ON public.jetons_accord_parental
  FOR EACH ROW EXECUTE FUNCTION public.jetons_accord_avant_insertion();

CREATE OR REPLACE FUNCTION public.jetons_accord_avant_modification()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  maintenant timestamp(3) := clock_timestamp() AT TIME ZONE 'UTC';
  consommation boolean;
  rejeu boolean;
BEGIN
  -- 7. Rien d'autre ne bouge.
  IF (NEW.id, NEW.id_patient, NEW.id_titulaire, NEW.etape, NEW.jeton_empreinte, NEW.expire_le, NEW.cree_par, NEW.cree_le)
     IS DISTINCT FROM
     (OLD.id, OLD.id_patient, OLD.id_titulaire, OLD.etape, OLD.jeton_empreinte, OLD.expire_le, OLD.cree_par, OLD.cree_le) THEN
    RAISE EXCEPTION 'jeton refusé : seuls la consommation et le compte des rejeux changent.';
  END IF;

  consommation := NEW.consomme_le IS DISTINCT FROM OLD.consomme_le;
  rejeu := NEW.rejeux_refuses IS DISTINCT FROM OLD.rejeux_refuses;

  IF consommation AND rejeu THEN
    RAISE EXCEPTION 'jeton refusé : une écriture consomme OU compte un rejeu, pas les deux.';
  END IF;

  IF consommation THEN
    -- 7. Une fois (ni seconde consommation, ni consommation défaite), avant
    -- l'échéance.
    IF OLD.consomme_le IS NOT NULL THEN
      RAISE EXCEPTION 'jeton refusé : il est déjà consommé.';
    END IF;
    IF maintenant >= OLD.expire_le THEN
      RAISE EXCEPTION 'jeton refusé : il est échu.';
    END IF;
    NEW.consomme_le := maintenant;
    NEW.derniere_tentative_le := OLD.derniere_tentative_le;
    RETURN NEW;
  END IF;

  IF rejeu THEN
    -- 7. Le compte croît, et date sa dernière tentative.
    IF NEW.rejeux_refuses < OLD.rejeux_refuses THEN
      RAISE EXCEPTION 'jeton refusé : le compte des rejeux ne décroît pas.';
    END IF;
    NEW.derniere_tentative_le := maintenant;
    RETURN NEW;
  END IF;

  NEW.derniere_tentative_le := OLD.derniere_tentative_le;
  RETURN NEW;
END;
$$;

CREATE TRIGGER jetons_accord_parental_avant_modification
  BEFORE UPDATE ON public.jetons_accord_parental
  FOR EACH ROW EXECUTE FUNCTION public.jetons_accord_avant_modification();

-- ═══ F. LES ACTES ════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.actes_accord_avant_insertion()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  praticien_dossier text;
  titulaire_patient text;
  titulaire_qualite text;
  jeton_titulaire text;
  jeton_etape text;
  jeton_consomme timestamp(3);
BEGIN
  SELECT p.praticien_email INTO praticien_dossier
  FROM public.patients p
  WHERE p.id_patient = NEW.id_patient
  FOR KEY SHARE;
  SELECT t.id_patient, t.qualite_declaree INTO titulaire_patient, titulaire_qualite
  FROM public.titulaires_autorite_parentale t
  WHERE t.id = NEW.id_titulaire
  FOR KEY SHARE;

  -- 8. Un titulaire du dossier.
  IF titulaire_patient IS DISTINCT FROM NEW.id_patient THEN
    RAISE EXCEPTION 'acte refusé : le titulaire % ne porte pas sur ce dossier.', NEW.id_titulaire;
  END IF;

  -- Une page sans jeton, ou un praticien sans auteur : refusés par le CHECK
  -- `source_entiere`, qui suit ce trigger.
  IF NEW.source = 'page_accord' AND NEW.id_jeton IS NOT NULL THEN
    -- 8. Un jeton consommé, du même titulaire et de la même étape.
    SELECT j.id_titulaire, j.etape, j.consomme_le INTO jeton_titulaire, jeton_etape, jeton_consomme
    FROM public.jetons_accord_parental j
    WHERE j.id = NEW.id_jeton
    FOR KEY SHARE;
    IF jeton_titulaire IS DISTINCT FROM NEW.id_titulaire THEN
      RAISE EXCEPTION 'acte refusé : le jeton n''est pas celui de ce titulaire.';
    END IF;
    IF jeton_etape IS DISTINCT FROM NEW.etape THEN
      RAISE EXCEPTION 'acte refusé : le jeton porte une autre étape.';
    END IF;
    IF jeton_consomme IS NULL THEN
      RAISE EXCEPTION 'acte refusé : le jeton n''est pas consommé.';
    END IF;
  ELSIF NEW.source = 'praticien' AND NEW.consigne_par IS NOT NULL THEN
    -- 8. Le praticien du dossier.
    IF lower(praticien_dossier) IS DISTINCT FROM lower(NEW.consigne_par) THEN
      RAISE EXCEPTION 'acte refusé : seul le praticien du dossier consigne un acte.';
    END IF;
  END IF;

  -- 8. Un accord vient d'un titulaire qui a déclaré sa qualité.
  IF NEW.sens = 'accord' AND titulaire_qualite IS NULL THEN
    RAISE EXCEPTION 'acte refusé : un accord vient d''un titulaire qui a déclaré sa qualité.';
  END IF;

  -- L'ordre suit l'ordre de validation des actes du dossier (en-tête, « Les
  -- verrous »).
  PERFORM pg_advisory_xact_lock(hashtext('actes_accord_parental:' || NEW.id_patient));
  NEW.enregistre_le := clock_timestamp() AT TIME ZONE 'UTC';
  NEW.ordre := nextval(pg_get_serial_sequence('public.actes_accord_parental', 'ordre'));
  RETURN NEW;
END;
$$;

CREATE TRIGGER actes_accord_parental_avant_insertion
  BEFORE INSERT ON public.actes_accord_parental
  FOR EACH ROW EXECUTE FUNCTION public.actes_accord_avant_insertion();

-- ═══ G. LES JUSTIFICATIFS ════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.justificatifs_mineurs_avant_insertion()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  praticien_dossier text;
  titulaire_patient text;
BEGIN
  -- READ COMMITTED d'abord : le doublon se lit après l'attente du verrou
  -- (en-tête, « Les verrous »).
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'dépôt refusé en % : un justificatif s''écrit en READ COMMITTED.', upper(current_setting('transaction_isolation'));
  END IF;
  -- Le dossier, puis le verrou du dossier.
  SELECT p.praticien_email INTO praticien_dossier
  FROM public.patients p
  WHERE p.id_patient = NEW.id_patient
  FOR KEY SHARE;
  PERFORM pg_advisory_xact_lock(hashtext('justificatifs_mineurs:' || NEW.id_patient));

  -- 11. Un titulaire du dossier, pour une pièce d'autorité.
  IF NEW.id_titulaire IS NOT NULL THEN
    SELECT t.id_patient INTO titulaire_patient
    FROM public.titulaires_autorite_parentale t
    WHERE t.id = NEW.id_titulaire
    FOR KEY SHARE;
    IF titulaire_patient IS DISTINCT FROM NEW.id_patient THEN
      RAISE EXCEPTION 'dépôt refusé : le titulaire % ne porte pas sur ce dossier.', NEW.id_titulaire;
    END IF;
  END IF;
  -- 11. Par le praticien du dossier ; il porte son document, et ne naît pas
  -- effacé.
  IF lower(praticien_dossier) IS DISTINCT FROM lower(NEW.depose_par) THEN
    RAISE EXCEPTION 'dépôt refusé : seul le praticien du dossier dépose un justificatif.';
  END IF;
  IF NEW.contenu IS NULL THEN
    RAISE EXCEPTION 'dépôt refusé : un justificatif porte son document.';
  END IF;
  IF NEW.efface_le IS NOT NULL OR NEW.efface_par IS NOT NULL OR NEW.motif_effacement IS NOT NULL THEN
    RAISE EXCEPTION 'dépôt refusé : un justificatif ne naît pas effacé.';
  END IF;
  -- 11. Pas de doublon d'une pièce non effacée du même dossier.
  IF EXISTS (
    SELECT 1 FROM public.justificatifs_mineurs j
    WHERE j.id_patient = NEW.id_patient
      AND j.empreinte_sha256 = NEW.empreinte_sha256
      AND j.contenu IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'dépôt refusé : cette pièce est déjà déposée dans ce dossier.';
  END IF;

  NEW.depose_le := clock_timestamp() AT TIME ZONE 'UTC';
  RETURN NEW;
END;
$$;

CREATE TRIGGER justificatifs_mineurs_avant_insertion
  BEFORE INSERT ON public.justificatifs_mineurs
  FOR EACH ROW EXECUTE FUNCTION public.justificatifs_mineurs_avant_insertion();

CREATE OR REPLACE FUNCTION public.justificatifs_mineurs_avant_modification()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  praticien_dossier text;
BEGIN
  -- Sans verrou : la ligne est déjà verrouillée (en-tête, « Les verrous »).
  SELECT p.praticien_email INTO praticien_dossier
  FROM public.patients p
  WHERE p.id_patient = OLD.id_patient;

  -- 12. Une copie effacée ne change plus.
  IF OLD.contenu IS NULL THEN
    RAISE EXCEPTION 'justificatif figé : il est effacé (%).', OLD.motif_effacement;
  END IF;
  IF (NEW.id, NEW.id_patient, NEW.id_titulaire, NEW.nature, NEW.type_mime, NEW.empreinte_sha256, NEW.depose_par, NEW.depose_le)
     IS DISTINCT FROM
     (OLD.id, OLD.id_patient, OLD.id_titulaire, OLD.nature, OLD.type_mime, OLD.empreinte_sha256, OLD.depose_par, OLD.depose_le) THEN
    RAISE EXCEPTION 'justificatif refusé : ce qui a été déposé ne se réécrit pas.';
  END IF;
  -- 12. Seule transition, l'effacement.
  IF NEW.contenu IS NOT NULL THEN
    RAISE EXCEPTION 'justificatif refusé : seul l''effacement le modifie.';
  END IF;
  IF NEW.motif_effacement IS NULL THEN
    RAISE EXCEPTION 'effacement refusé : un effacement porte son motif.';
  END IF;
  IF NEW.efface_par IS NULL THEN
    IF NEW.motif_effacement <> 'majorite' THEN
      RAISE EXCEPTION 'effacement refusé : un effacement porte son auteur, sauf sous le motif « majorite ».';
    END IF;
  ELSIF lower(praticien_dossier) IS DISTINCT FROM lower(NEW.efface_par) THEN
    RAISE EXCEPTION 'effacement refusé : seul le praticien du dossier efface un justificatif.';
  END IF;

  NEW.efface_le := clock_timestamp() AT TIME ZONE 'UTC';
  RETURN NEW;
END;
$$;

CREATE TRIGGER justificatifs_mineurs_avant_modification
  BEFORE UPDATE ON public.justificatifs_mineurs
  FOR EACH ROW EXECUTE FUNCTION public.justificatifs_mineurs_avant_modification();

-- ═══ H. NI TRUNCATE, NI ACTE RÉÉCRIT, NI SUPPRESSION HORS DES DEUX GESTES ════

CREATE OR REPLACE FUNCTION public.j3_mineurs_figee()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION '% : le circuit des mineurs est figé (% refusé) ; seul l''effacement du dossier le supprime.', TG_TABLE_NAME, TG_OP;
END;
$$;

-- En fin de transaction (triggers de contrainte différés) : une ligne
-- supprimée est refusée si ce qui devait l'emporter survit.
--  - admission, acte : le dossier ;
--  - jeton : le dossier et son titulaire ;
--  - justificatif : le dossier et, pour une pièce effacée d'un titulaire
--    supprimé (4 bis), ce titulaire.
-- Un titulaire n'a pas de garde : la clé étrangère des actes refuse la
-- suppression d'un titulaire qu'un acte vise, celles des jetons et des pièces
-- imposent de les supprimer d'abord, sous leurs propres gardes.
CREATE OR REPLACE FUNCTION public.j3_mineurs_suppression_nommee()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.patients p WHERE p.id_patient = OLD.id_patient) THEN
    RETURN NULL;
  END IF;
  -- Tests imbriqués : PL/pgSQL résout les champs de OLD avant d'évaluer un
  -- AND, et une admission ou un acte n'ont pas de `contenu`.
  IF TG_TABLE_NAME = 'jetons_accord_parental' THEN
    IF NOT EXISTS (SELECT 1 FROM public.titulaires_autorite_parentale t WHERE t.id = OLD.id_titulaire) THEN
      RETURN NULL;
    END IF;
  ELSIF TG_TABLE_NAME = 'justificatifs_mineurs' THEN
    IF OLD.id_titulaire IS NOT NULL
       AND OLD.contenu IS NULL
       AND NOT EXISTS (SELECT 1 FROM public.titulaires_autorite_parentale t WHERE t.id = OLD.id_titulaire) THEN
      RETURN NULL;
    END IF;
  END IF;
  RAISE EXCEPTION '% : suppression refusée ; le circuit des mineurs ne s''efface qu''avec son dossier, ou avec un titulaire sans acte.', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER admissions_mineurs_no_truncate
  BEFORE TRUNCATE ON public.admissions_mineurs
  FOR EACH STATEMENT EXECUTE FUNCTION public.j3_mineurs_figee();
CREATE TRIGGER titulaires_autorite_parentale_no_truncate
  BEFORE TRUNCATE ON public.titulaires_autorite_parentale
  FOR EACH STATEMENT EXECUTE FUNCTION public.j3_mineurs_figee();
CREATE TRIGGER jetons_accord_parental_no_truncate
  BEFORE TRUNCATE ON public.jetons_accord_parental
  FOR EACH STATEMENT EXECUTE FUNCTION public.j3_mineurs_figee();
CREATE TRIGGER actes_accord_parental_no_truncate
  BEFORE TRUNCATE ON public.actes_accord_parental
  FOR EACH STATEMENT EXECUTE FUNCTION public.j3_mineurs_figee();
CREATE TRIGGER justificatifs_mineurs_no_truncate
  BEFORE TRUNCATE ON public.justificatifs_mineurs
  FOR EACH STATEMENT EXECUTE FUNCTION public.j3_mineurs_figee();

-- 9. Un acte ne se réécrit pas.
CREATE TRIGGER actes_accord_parental_no_update
  BEFORE UPDATE ON public.actes_accord_parental
  FOR EACH ROW EXECUTE FUNCTION public.j3_mineurs_figee();

CREATE CONSTRAINT TRIGGER admissions_mineurs_suppression_nommee
  AFTER DELETE ON public.admissions_mineurs
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.j3_mineurs_suppression_nommee();
CREATE CONSTRAINT TRIGGER jetons_accord_parental_suppression_nommee
  AFTER DELETE ON public.jetons_accord_parental
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.j3_mineurs_suppression_nommee();
CREATE CONSTRAINT TRIGGER actes_accord_parental_suppression_nommee
  AFTER DELETE ON public.actes_accord_parental
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.j3_mineurs_suppression_nommee();
CREATE CONSTRAINT TRIGGER justificatifs_mineurs_suppression_nommee
  AFTER DELETE ON public.justificatifs_mineurs
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.j3_mineurs_suppression_nommee();

-- Hygiène d'exécution : ces fonctions ne servent qu'aux triggers.
REVOKE EXECUTE ON FUNCTION public.admissions_mineurs_avant_ecriture() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.titulaires_autorite_avant_insertion() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.titulaires_autorite_avant_modification() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.jetons_accord_avant_insertion() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.jetons_accord_avant_modification() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.actes_accord_avant_insertion() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.justificatifs_mineurs_avant_insertion() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.justificatifs_mineurs_avant_modification() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.j3_mineurs_figee() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.j3_mineurs_suppression_nommee() FROM PUBLIC;

DO $$
DECLARE
  role_nom text;
  fonction text;
BEGIN
  FOREACH role_nom IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_nom) THEN
      FOREACH fonction IN ARRAY ARRAY[
        'admissions_mineurs_avant_ecriture', 'titulaires_autorite_avant_insertion',
        'titulaires_autorite_avant_modification', 'jetons_accord_avant_insertion',
        'jetons_accord_avant_modification', 'actes_accord_avant_insertion',
        'justificatifs_mineurs_avant_insertion', 'justificatifs_mineurs_avant_modification',
        'j3_mineurs_figee', 'j3_mineurs_suppression_nommee'
      ] LOOP
        EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%I() FROM %I', fonction, role_nom);
      END LOOP;
    END IF;
  END LOOP;
END $$;

-- Posture `D-005` : deny-all, aucune policy. L'accès passe par l'application.
ALTER TABLE "public"."admissions_mineurs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."titulaires_autorite_parentale" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."jetons_accord_parental" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."actes_accord_parental" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."justificatifs_mineurs" ENABLE ROW LEVEL SECURITY;

-- RETOUR ARRIÈRE : par une migration compensatrice relue (`release-db`),
-- jamais à la main. Déployer d'abord le code sans l'effacement des cinq tables
-- et sans leurs modèles ; puis DROP TABLE (actes, jetons, justificatifs,
-- titulaires, admissions) et DROP FUNCTION des dix fonctions. Tant qu'aucun
-- code n'écrit ces tables — rien avant le lot 3, sous drapeau éteint —, rien
-- ne se perd ; après la première écriture, le DROP efface des accords et des
-- pièces : le retour arrière devient une décision.
