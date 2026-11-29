-- Contrat du circuit des 15-17 ans : admission, titulaires de l'autorité
-- parentale, jetons et actes d'accord, justificatifs ([[D-572]] §18, lot 2 ;
-- migration `20261128120000_j3_mineurs_admission_v1`).
--
-- Les cinq tables promettent DOUZE choses — les douze refus de l'en-tête de la
-- migration —, plus leur forme ; ce fichier les éprouve TOUTES :
--   1. admission : écrite et relue, instants posés par la BASE (un instant
--      fourni est ignoré), une ligne par dossier ; le dossier et la création
--      ne se réécrivent pas ; date et adresse de forme refusées ;
--   2. admission : confirmation et émancipation par le praticien DU DOSSIER
--      (casse indifférente) ; une date confirmée se pose une fois ;
--      l'émancipation exige la copie du jugement déposée et non effacée ;
--      retraits admis ;
--   3. titulaire : saisi par le praticien du dossier, ni déclaré, ni constaté,
--      ni corrigé à la naissance, adresse en minuscules et unique par
--      dossier ; dossier, adresse et saisie figés ;
--   4. titulaire : nom et prénom posés une fois, puis corrigés par le seul
--      praticien du dossier (datée par la base ; une seconde correction remet
--      son instant à NULL), jamais effacés ; déclaration
--      entière, une fois, qualité de la liste ;
--   5. titulaire : constat une fois, par le praticien du dossier, sur une pièce
--      de ce titulaire, de cette nature, non effacée ;
--   6. jeton : par le praticien du dossier, pour un titulaire du dossier, ni
--      consommé ni rejoué à la naissance, échéance après la création, empreinte
--      de forme ;
--   7. jeton : consommé une fois, avant l'échéance, instant posé par la base ;
--      rejeux croissants et datés ; rien d'autre ne bouge ;
--   8. acte : titulaire du dossier ; accord par la page seule, jeton consommé
--      du même titulaire et de la même étape, titulaire déclaré ; la page
--      n'écrit qu'un accord ou une opposition ; la page sans praticien, le
--      praticien sans jeton et avec son nom ; acte du praticien par le
--      praticien du dossier ; un jeton, un acte ; ordre et instant posés par
--      la base ;
--   9. acte : ni UPDATE ;
--  10. justificatif : les bornes du compte rendu ;
--  11. justificatif : titulaire du dossier pour une pièce d'autorité, aucun
--      pour l'émancipation ; par le praticien du dossier ; porte son document,
--      ne naît pas effacé ; pas de doublon non effacé ; hors READ COMMITTED
--      refusé (seconde transaction, en fin de fichier) ;
--  12. justificatif : effacement seul, motivé, daté par la base, par le
--      praticien du dossier ou sans auteur sous le seul motif `majorite` ;
--      jugement d'émancipation ni à la clôture ni aux 18 ans ; une copie
--      effacée est figée ;
--  13. TRUNCATE refusé sur les cinq tables ; une suppression d'admission,
--      d'acte, de jeton ou de pièce que n'emporte ni le dossier ni un
--      titulaire supprimé est refusée en fin de transaction ; un titulaire
--      sans acte se supprime avec ses jetons et ses pièces effacées, pas
--      avec une pièce non effacée, pas avec un acte (RESTRICT) ;
--      l'effacement NOMMÉ passe, dans l'ordre de l'en-tête ;
--  14. forme : FK RESTRICT, triggers présents et actifs, ordre des verrous
--      (dont le verrou des actes avant l'`ordre`, et aucune pièce verrouillée
--      par une modification), `search_path` épinglé, liste blanche des
--      colonnes, RLS deny-all sans policy, aucune fonction exécutable par
--      PUBLIC.
--
-- CHAQUE REFUS EST ISOLÉ : le cas refusé passerait si l'on retirait la seule
-- règle qu'il éprouve, et il est reconnu à son MESSAGE (ou au nom de sa
-- contrainte). Les CHECK d'auteur non vide ne s'isolent pas derrière les
-- triggers (un auteur blanc n'est pas le praticien du dossier) : le cas 14 en
-- relit la clause, comme celle des CHECK « entier » que les triggers
-- complètent eux-mêmes. Le refus « un justificatif ne naît pas effacé » ne
-- s'isole pas non plus : un dépôt porte son document, et le CHECK
-- `effacement` refuse un document présent marqué effacé ; il reste éprouvé à
-- son message, en défense en profondeur.
--
-- Identités de fixture seulement. Tout se déroule dans une transaction annulée
-- à la fin.
BEGIN;

SET LOCAL TIME ZONE 'Europe/Paris';

-- Un refus attendu : la requête doit échouer avec CE code et un message qui
-- contient CE motif.
CREATE FUNCTION pg_temp.refuse(cas text, requete text, code text, motif text)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  recu_code text;
  recu_message text;
BEGIN
  BEGIN
    EXECUTE requete;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS recu_code = RETURNED_SQLSTATE, recu_message = MESSAGE_TEXT;
    IF recu_code <> code OR position(motif IN recu_message) = 0 THEN
      RAISE EXCEPTION 'CONTRAT — % : refus inattendu (% / %), attendu (% / « % »)',
        cas, recu_code, recu_message, code, motif;
    END IF;
    RETURN;
  END;
  RAISE EXCEPTION 'CONTRAT — % : la requête est passée, elle devait être refusée.', cas;
END;
$$;

-- Le contrôle de fin de transaction, joué sur-le-champ : `SET CONSTRAINTS
-- … IMMEDIATE` déclenche ceux en attente. Appelé dans `refuse`, il s'y annule
-- avec l'acte qu'il juge.
CREATE FUNCTION pg_temp.clore()
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  SET CONSTRAINTS admissions_mineurs_suppression_nommee, jetons_accord_parental_suppression_nommee,
    actes_accord_parental_suppression_nommee, justificatifs_mineurs_suppression_nommee IMMEDIATE;
  SET CONSTRAINTS admissions_mineurs_suppression_nommee, jetons_accord_parental_suppression_nommee,
    actes_accord_parental_suppression_nommee, justificatifs_mineurs_suppression_nommee DEFERRED;
END;
$$;

-- Une suppression hors effacement, jugée sur-le-champ.
CREATE FUNCTION pg_temp.supprimer_puis_clore(requete text)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  EXECUTE requete;
  PERFORM pg_temp.clore();
END;
$$;

-- Un document de fixture, son empreinte ; une empreinte de jeton de forme.
CREATE FUNCTION pg_temp.doc(texte text) RETURNS bytea LANGUAGE sql AS $$
  SELECT convert_to(texte, 'UTF8')
$$;
CREATE FUNCTION pg_temp.sha(texte text) RETURNS text LANGUAGE sql AS $$
  SELECT encode(sha256(convert_to(texte, 'UTF8')), 'hex')
$$;
CREATE FUNCTION pg_temp.emp(graine text) RETURNS text LANGUAGE sql AS $$
  SELECT rpad(graine, 43, 'A')
$$;
CREATE FUNCTION pg_temp.demain() RETURNS timestamp(3) LANGUAGE sql AS $$
  SELECT (clock_timestamp() AT TIME ZONE 'UTC') + interval '1 day'
$$;

-- ── Fixtures ────────────────────────────────────────────────────────────────
--
-- Dossier A (praticien stocké `Praticien@WellNeuro.fr`, casse comprise).
-- Dossier B, d'un AUTRE praticien, avec un titulaire `tit_b`, une pièce et un
-- jeton.

INSERT INTO patients (id, id_patient, email, prenom, nom, praticien_email, updated_at) VALUES
  ('pat_contrat_min_a', 'PAT_CONTRAT_MIN_A', 'sophie.nicola+min@example.test', 'Sophie', 'Nicola', 'Praticien@WellNeuro.fr', CURRENT_TIMESTAMP),
  ('pat_contrat_min_b', 'PAT_CONTRAT_MIN_B', 'michel.dogne+min@example.test', 'Michel', 'Dogné', 'autre.praticien@wellneuro.fr', CURRENT_TIMESTAMP),
  ('pat_contrat_min_c', 'PAT_CONTRAT_MIN_C', 'jennifer.martin+min@example.test', 'Jennifer', 'Martin', 'praticien@wellneuro.fr', CURRENT_TIMESTAMP);

INSERT INTO titulaires_autorite_parentale (id, id_patient, email, saisi_par)
VALUES ('tit_b', 'PAT_CONTRAT_MIN_B', 'parent.b@example.test', 'autre.praticien@wellneuro.fr');
INSERT INTO justificatifs_mineurs (id, id_patient, id_titulaire, nature, contenu, type_mime, empreinte_sha256, depose_par)
VALUES ('jus_b', 'PAT_CONTRAT_MIN_B', 'tit_b', 'livret_famille', pg_temp.doc('%PDF B'), 'application/pdf', pg_temp.sha('%PDF B'), 'autre.praticien@wellneuro.fr');
INSERT INTO jetons_accord_parental (id, id_patient, id_titulaire, etape, jeton_empreinte, expire_le, cree_par)
VALUES ('jet_b', 'PAT_CONTRAT_MIN_B', 'tit_b', 'entree', pg_temp.emp('jetB'), pg_temp.demain(), 'autre.praticien@wellneuro.fr');

DO $$
DECLARE
  ligne record;
  nb integer;
  ordre_premier bigint;
  ecart interval;
  colonnes text[];
  def text;
  premier_instant timestamp(3);
BEGIN
  -- ── 1. Une admission valide, instants posés par la base ──────────────────
  INSERT INTO admissions_mineurs (id, id_patient, date_naissance_confirmee, date_naissance_confirmee_par,
                                  date_naissance_confirmee_le, adresse_declaree, adresse_declaree_le, cree_le)
  VALUES ('adm_a', 'PAT_CONTRAT_MIN_A', '2010-05-04', 'praticien@wellneuro.fr', TIMESTAMP '2000-01-01 00:00:00',
          'sophie.nicola+min@example.test', TIMESTAMP '2000-01-01 00:00:00', TIMESTAMP '2000-01-01 00:00:00');
  SELECT * INTO ligne FROM admissions_mineurs WHERE id = 'adm_a';
  IF ligne.date_naissance_confirmee IS DISTINCT FROM '2010-05-04'
     OR ligne.adresse_declaree IS DISTINCT FROM 'sophie.nicola+min@example.test' THEN
    RAISE EXCEPTION 'CONTRAT — 1 : l''admission relue n''est pas celle écrite.';
  END IF;
  ecart := (now() AT TIME ZONE 'UTC') - ligne.date_naissance_confirmee_le;
  IF ligne.date_naissance_confirmee_le = TIMESTAMP '2000-01-01 00:00:00' OR abs(extract(epoch FROM ecart)) > 60
     OR ligne.adresse_declaree_le = TIMESTAMP '2000-01-01 00:00:00'
     OR ligne.cree_le = TIMESTAMP '2000-01-01 00:00:00' THEN
    RAISE EXCEPTION 'CONTRAT — 1 : un instant de l''admission n''est pas l''instant UTC posé par la base (écart %).', ecart;
  END IF;
  -- Un instant fourni seul, sans changer la valeur, est ignoré.
  UPDATE admissions_mineurs SET date_naissance_confirmee_le = TIMESTAMP '2000-01-01 00:00:00' WHERE id = 'adm_a';
  IF (SELECT date_naissance_confirmee_le FROM admissions_mineurs WHERE id = 'adm_a') = TIMESTAMP '2000-01-01 00:00:00' THEN
    RAISE EXCEPTION 'CONTRAT — 1 : un instant fourni seul a été écrit.';
  END IF;
  PERFORM pg_temp.refuse('1 seconde admission du dossier',
    $q$INSERT INTO admissions_mineurs (id, id_patient) VALUES ('x1a', 'PAT_CONTRAT_MIN_A')$q$,
    '23505', 'admissions_mineurs_id_patient_key');
  PERFORM pg_temp.refuse('1 dossier réécrit',
    $q$UPDATE admissions_mineurs SET id_patient = 'PAT_CONTRAT_MIN_B' WHERE id = 'adm_a'$q$,
    'P0001', 'le dossier et la création ne se réécrivent pas');
  PERFORM pg_temp.refuse('1 création réécrite',
    $q$UPDATE admissions_mineurs SET cree_le = TIMESTAMP '2000-01-01 00:00:00' WHERE id = 'adm_a'$q$,
    'P0001', 'le dossier et la création ne se réécrivent pas');
  PERFORM pg_temp.refuse('1 date hors forme',
    $q$INSERT INTO admissions_mineurs (id, id_patient, date_naissance_confirmee, date_naissance_confirmee_par)
       VALUES ('x1b', 'PAT_CONTRAT_MIN_C', '2010-5-4', 'praticien@wellneuro.fr')$q$,
    '23514', 'admissions_mineurs_date_forme_check');
  PERFORM pg_temp.refuse('1 confirmation avec auteur, sans date, à la création',
    $q$INSERT INTO admissions_mineurs (id, id_patient, date_naissance_confirmee_par)
       VALUES ('x1c', 'PAT_CONTRAT_MIN_C', 'praticien@wellneuro.fr')$q$,
    '23514', 'admissions_mineurs_date_entiere_check');
  PERFORM pg_temp.refuse('1 adresse hors forme',
    $q$UPDATE admissions_mineurs SET adresse_declaree = 'pas une adresse' WHERE id = 'adm_a'$q$,
    '23514', 'admissions_mineurs_adresse_forme_check');
  PERFORM pg_temp.refuse('1 adresse en majuscules',
    $q$UPDATE admissions_mineurs SET adresse_declaree = 'Sophie.Nicola+min@example.test' WHERE id = 'adm_a'$q$,
    '23514', 'admissions_mineurs_adresse_forme_check');
  PERFORM pg_temp.refuse('1 confirmation avec auteur, sans date',
    $q$UPDATE admissions_mineurs SET date_naissance_confirmee = NULL WHERE id = 'adm_a'$q$,
    '23514', 'admissions_mineurs_date_entiere_check');
  -- Un instant d'adresse fourni seul est ignoré.
  premier_instant := (SELECT adresse_declaree_le FROM admissions_mineurs WHERE id = 'adm_a');
  UPDATE admissions_mineurs SET adresse_declaree_le = TIMESTAMP '2000-01-01 00:00:00' WHERE id = 'adm_a';
  IF (SELECT adresse_declaree_le FROM admissions_mineurs WHERE id = 'adm_a') IS DISTINCT FROM premier_instant THEN
    RAISE EXCEPTION 'CONTRAT — 1 : un instant d''adresse fourni seul a été écrit.';
  END IF;

  -- ── 2. Le praticien du dossier ; l'émancipation sur jugement ─────────────
  PERFORM pg_temp.refuse('2 confirmation par un autre praticien',
    $q$UPDATE admissions_mineurs SET date_naissance_confirmee = '2010-05-05', date_naissance_confirmee_par = 'autre.praticien@wellneuro.fr' WHERE id = 'adm_a'$q$,
    'P0001', 'seul le praticien du dossier confirme la date de naissance');
  -- Une date confirmée se pose une fois : l'auteur reconduit ne confirme rien.
  PERFORM pg_temp.refuse('2 seconde confirmation, auteur reconduit',
    $q$UPDATE admissions_mineurs SET date_naissance_confirmee = '2010-05-05' WHERE id = 'adm_a'$q$,
    'P0001', 'la date est déjà confirmée');
  PERFORM pg_temp.refuse('2 confirmation par un autre praticien, à la création',
    $q$INSERT INTO admissions_mineurs (id, id_patient, date_naissance_confirmee, date_naissance_confirmee_par)
       VALUES ('x2a', 'PAT_CONTRAT_MIN_B', '2010-05-04', 'praticien@wellneuro.fr')$q$,
    'P0001', 'seul le praticien du dossier confirme la date de naissance');
  PERFORM pg_temp.refuse('2 émancipation sans jugement',
    $q$UPDATE admissions_mineurs SET emancipation_constatee_par = 'praticien@wellneuro.fr' WHERE id = 'adm_a'$q$,
    'P0001', 'la copie du jugement d''émancipation n''est pas déposée');
  -- Le jugement d'un AUTRE dossier ne compte pas.
  INSERT INTO justificatifs_mineurs (id, id_patient, nature, contenu, type_mime, empreinte_sha256, depose_par)
  VALUES ('jus_b_eman', 'PAT_CONTRAT_MIN_B', 'jugement_emancipation', pg_temp.doc('%PDF jugement B'), 'application/pdf',
          pg_temp.sha('%PDF jugement B'), 'autre.praticien@wellneuro.fr');
  PERFORM pg_temp.refuse('2 émancipation sur le jugement d''un autre dossier',
    $q$UPDATE admissions_mineurs SET emancipation_constatee_par = 'praticien@wellneuro.fr' WHERE id = 'adm_a'$q$,
    'P0001', 'la copie du jugement d''émancipation n''est pas déposée');
  -- Un jugement effacé ne compte pas.
  INSERT INTO justificatifs_mineurs (id, id_patient, nature, contenu, type_mime, empreinte_sha256, depose_par)
  VALUES ('jus_a_eman_err', 'PAT_CONTRAT_MIN_A', 'jugement_emancipation', pg_temp.doc('%PDF erreur'), 'application/pdf',
          pg_temp.sha('%PDF erreur'), 'praticien@wellneuro.fr');
  UPDATE justificatifs_mineurs SET contenu = NULL, motif_effacement = 'depot_par_erreur', efface_par = 'praticien@wellneuro.fr'
  WHERE id = 'jus_a_eman_err';
  PERFORM pg_temp.refuse('2 émancipation sur un jugement effacé',
    $q$UPDATE admissions_mineurs SET emancipation_constatee_par = 'praticien@wellneuro.fr' WHERE id = 'adm_a'$q$,
    'P0001', 'la copie du jugement d''émancipation n''est pas déposée');
  INSERT INTO justificatifs_mineurs (id, id_patient, nature, contenu, type_mime, empreinte_sha256, depose_par)
  VALUES ('jus_a_eman', 'PAT_CONTRAT_MIN_A', 'jugement_emancipation', pg_temp.doc('%PDF jugement A'), 'application/pdf',
          pg_temp.sha('%PDF jugement A'), 'praticien@wellneuro.fr');
  PERFORM pg_temp.refuse('2 émancipation par un autre praticien',
    $q$UPDATE admissions_mineurs SET emancipation_constatee_par = 'autre.praticien@wellneuro.fr' WHERE id = 'adm_a'$q$,
    'P0001', 'seul le praticien du dossier constate l''émancipation');
  UPDATE admissions_mineurs SET emancipation_constatee_par = 'PRATICIEN@wellneuro.fr' WHERE id = 'adm_a';
  premier_instant := (SELECT emancipation_constatee_le FROM admissions_mineurs WHERE id = 'adm_a');
  IF premier_instant IS NULL THEN
    RAISE EXCEPTION 'CONTRAT — 2 : l''émancipation constatée n''est pas datée par la base.';
  END IF;
  UPDATE admissions_mineurs SET emancipation_constatee_le = TIMESTAMP '2000-01-01 00:00:00' WHERE id = 'adm_a';
  IF (SELECT emancipation_constatee_le FROM admissions_mineurs WHERE id = 'adm_a') IS DISTINCT FROM premier_instant THEN
    RAISE EXCEPTION 'CONTRAT — 2 : un instant d''émancipation fourni seul a été écrit.';
  END IF;
  -- À la création aussi : le praticien du dossier, et le jugement.
  PERFORM pg_temp.refuse('2 émancipation à la création, par un autre praticien',
    $q$INSERT INTO admissions_mineurs (id, id_patient, emancipation_constatee_par)
       VALUES ('x2b', 'PAT_CONTRAT_MIN_B', 'praticien@wellneuro.fr')$q$,
    'P0001', 'seul le praticien du dossier constate l''émancipation');
  PERFORM pg_temp.refuse('2 émancipation à la création, sans jugement',
    $q$INSERT INTO admissions_mineurs (id, id_patient, emancipation_constatee_par)
       VALUES ('x2c', 'PAT_CONTRAT_MIN_C', 'praticien@wellneuro.fr')$q$,
    'P0001', 'la copie du jugement d''émancipation n''est pas déposée');
  -- Retraits : ils ramènent dans le circuit, et effacent leur instant.
  UPDATE admissions_mineurs
  SET emancipation_constatee_par = NULL, date_naissance_confirmee = NULL, date_naissance_confirmee_par = NULL,
      adresse_declaree = NULL
  WHERE id = 'adm_a';
  SELECT * INTO ligne FROM admissions_mineurs WHERE id = 'adm_a';
  IF ligne.emancipation_constatee_le IS NOT NULL OR ligne.date_naissance_confirmee_le IS NOT NULL
     OR ligne.adresse_declaree_le IS NOT NULL THEN
    RAISE EXCEPTION 'CONTRAT — 2 : un retrait a gardé son instant.';
  END IF;
  -- Après le retrait, la date se confirme de nouveau.
  UPDATE admissions_mineurs SET date_naissance_confirmee = '2010-05-04', date_naissance_confirmee_par = 'praticien@wellneuro.fr'
  WHERE id = 'adm_a';
  IF (SELECT date_naissance_confirmee_le FROM admissions_mineurs WHERE id = 'adm_a') IS NULL THEN
    RAISE EXCEPTION 'CONTRAT — 2 : la confirmation après retrait n''est pas écrite, ou pas datée.';
  END IF;

  -- ── 3. Le titulaire, à sa saisie ─────────────────────────────────────────
  INSERT INTO titulaires_autorite_parentale (id, id_patient, email, nom, saisi_par, saisi_le)
  VALUES ('tit_a1', 'PAT_CONTRAT_MIN_A', 'parent.un@example.test', 'Nicola', 'praticien@WELLNEURO.fr', TIMESTAMP '2000-01-01 00:00:00');
  IF (SELECT saisi_le FROM titulaires_autorite_parentale WHERE id = 'tit_a1') = TIMESTAMP '2000-01-01 00:00:00' THEN
    RAISE EXCEPTION 'CONTRAT — 3 : l''instant de saisie n''est pas posé par la base.';
  END IF;
  PERFORM pg_temp.refuse('3 saisie par un autre praticien',
    $q$INSERT INTO titulaires_autorite_parentale (id, id_patient, email, saisi_par)
       VALUES ('x3a', 'PAT_CONTRAT_MIN_A', 'parent.x@example.test', 'autre.praticien@wellneuro.fr')$q$,
    'P0001', 'seul le praticien du dossier saisit un titulaire');
  PERFORM pg_temp.refuse('3 titulaire né déclaré',
    $q$INSERT INTO titulaires_autorite_parentale (id, id_patient, email, saisi_par, qualite_declaree, seul_titulaire_declare, declare_le)
       VALUES ('x3b', 'PAT_CONTRAT_MIN_A', 'parent.x@example.test', 'praticien@wellneuro.fr', 'parent', false, CURRENT_TIMESTAMP)$q$,
    'P0001', 'un titulaire ne naît pas déclaré');
  PERFORM pg_temp.refuse('3 titulaire né corrigé',
    $q$INSERT INTO titulaires_autorite_parentale (id, id_patient, email, saisi_par, identite_corrigee_par, identite_corrigee_le)
       VALUES ('x3bb', 'PAT_CONTRAT_MIN_A', 'parent.x@example.test', 'praticien@wellneuro.fr', 'praticien@wellneuro.fr', CURRENT_TIMESTAMP)$q$,
    'P0001', 'un titulaire ne naît pas corrigé');
  PERFORM pg_temp.refuse('3 titulaire né constaté',
    $q$INSERT INTO titulaires_autorite_parentale (id, id_patient, email, saisi_par, autorite_nature, autorite_constatee_par)
       VALUES ('x3c', 'PAT_CONTRAT_MIN_A', 'parent.x@example.test', 'praticien@wellneuro.fr', 'livret_famille', 'praticien@wellneuro.fr')$q$,
    'P0001', 'un titulaire ne naît pas constaté');
  PERFORM pg_temp.refuse('3 adresse en majuscules',
    $q$INSERT INTO titulaires_autorite_parentale (id, id_patient, email, saisi_par)
       VALUES ('x3d', 'PAT_CONTRAT_MIN_A', 'Parent.X@example.test', 'praticien@wellneuro.fr')$q$,
    '23514', 'titulaires_autorite_parentale_email_check');
  PERFORM pg_temp.refuse('3 même adresse dans le dossier',
    $q$INSERT INTO titulaires_autorite_parentale (id, id_patient, email, saisi_par)
       VALUES ('x3e', 'PAT_CONTRAT_MIN_A', 'parent.un@example.test', 'praticien@wellneuro.fr')$q$,
    '23505', 'titulaires_autorite_parentale_patient_email_key');
  PERFORM pg_temp.refuse('3 adresse réécrite',
    $q$UPDATE titulaires_autorite_parentale SET email = 'parent.deux@example.test' WHERE id = 'tit_a1'$q$,
    'P0001', 'le dossier, l''adresse et la saisie ne se réécrivent pas');
  PERFORM pg_temp.refuse('3 saisie réécrite',
    $q$UPDATE titulaires_autorite_parentale SET saisi_par = 'praticien@wellneuro.fr' WHERE id = 'tit_a1'$q$,
    'P0001', 'le dossier, l''adresse et la saisie ne se réécrivent pas');

  -- ── 4. Identité et déclaration ───────────────────────────────────────────
  UPDATE titulaires_autorite_parentale SET prenom = 'Sophie' WHERE id = 'tit_a1';
  IF (SELECT identite_corrigee_le FROM titulaires_autorite_parentale WHERE id = 'tit_a1') IS NOT NULL THEN
    RAISE EXCEPTION 'CONTRAT — 4 : la première pose d''un prénom a été tenue pour une correction.';
  END IF;
  PERFORM pg_temp.refuse('4 nom corrigé sans praticien',
    $q$UPDATE titulaires_autorite_parentale SET nom = 'Martin' WHERE id = 'tit_a1'$q$,
    'P0001', 'seul le praticien du dossier corrige l''identité d''un titulaire');
  PERFORM pg_temp.refuse('4 nom corrigé par un autre praticien',
    $q$UPDATE titulaires_autorite_parentale SET nom = 'Martin', identite_corrigee_par = 'autre.praticien@wellneuro.fr' WHERE id = 'tit_a1'$q$,
    'P0001', 'seul le praticien du dossier corrige l''identité d''un titulaire');
  PERFORM pg_temp.refuse('4 prénom effacé',
    $q$UPDATE titulaires_autorite_parentale SET prenom = NULL, identite_corrigee_par = 'praticien@wellneuro.fr' WHERE id = 'tit_a1'$q$,
    'P0001', 'l''identité déclarée se corrige, elle ne s''efface pas');
  PERFORM pg_temp.refuse('4 correction sans changement d''identité',
    $q$UPDATE titulaires_autorite_parentale SET identite_corrigee_par = 'praticien@wellneuro.fr' WHERE id = 'tit_a1'$q$,
    'P0001', 'une correction porte sur le nom ou le prénom');
  UPDATE titulaires_autorite_parentale SET nom = 'Martin', identite_corrigee_par = 'Praticien@wellneuro.fr',
    identite_corrigee_le = TIMESTAMP '2000-01-01 00:00:00' WHERE id = 'tit_a1';
  SELECT * INTO ligne FROM titulaires_autorite_parentale WHERE id = 'tit_a1';
  IF ligne.nom IS DISTINCT FROM 'Martin' OR ligne.identite_corrigee_le IS NULL
     OR ligne.identite_corrigee_le = TIMESTAMP '2000-01-01 00:00:00' THEN
    RAISE EXCEPTION 'CONTRAT — 4 : la correction de l''identité n''est pas écrite, ou pas datée par la base.';
  END IF;
  premier_instant := ligne.identite_corrigee_le;
  UPDATE titulaires_autorite_parentale SET identite_corrigee_le = TIMESTAMP '2000-01-01 00:00:00' WHERE id = 'tit_a1';
  IF (SELECT identite_corrigee_le FROM titulaires_autorite_parentale WHERE id = 'tit_a1') IS DISTINCT FROM premier_instant THEN
    RAISE EXCEPTION 'CONTRAT — 4 : un instant de correction fourni seul a été écrit.';
  END IF;
  -- Après une correction, l'auteur reconduit ne corrige rien (la page du lot 4
  -- n'écrase pas une correction au nom du praticien).
  PERFORM pg_temp.refuse('4 seconde correction, auteur reconduit',
    $q$UPDATE titulaires_autorite_parentale SET nom = 'Dogné' WHERE id = 'tit_a1'$q$,
    'P0001', 'un auteur reconduit ne corrige rien');
  UPDATE titulaires_autorite_parentale SET nom = 'Dogné', identite_corrigee_par = 'praticien@wellneuro.fr',
    identite_corrigee_le = NULL WHERE id = 'tit_a1';
  IF (SELECT nom FROM titulaires_autorite_parentale WHERE id = 'tit_a1') IS DISTINCT FROM 'Dogné'
     OR (SELECT identite_corrigee_le FROM titulaires_autorite_parentale WHERE id = 'tit_a1') IS NULL THEN
    RAISE EXCEPTION 'CONTRAT — 4 : une seconde correction signée n''est pas écrite, ou pas datée.';
  END IF;
  -- Le nom corrigé, le prénom encore à poser : la page le pose sans auteur, et
  -- la correction garde son instant.
  INSERT INTO titulaires_autorite_parentale (id, id_patient, email, nom, saisi_par)
  VALUES ('tit_a6', 'PAT_CONTRAT_MIN_A', 'parent.six@example.test', 'Martn', 'praticien@wellneuro.fr');
  UPDATE titulaires_autorite_parentale SET nom = 'Martin', identite_corrigee_par = 'praticien@wellneuro.fr' WHERE id = 'tit_a6';
  premier_instant := (SELECT identite_corrigee_le FROM titulaires_autorite_parentale WHERE id = 'tit_a6');
  UPDATE titulaires_autorite_parentale SET prenom = 'Jennifer' WHERE id = 'tit_a6';
  SELECT * INTO ligne FROM titulaires_autorite_parentale WHERE id = 'tit_a6';
  IF ligne.prenom IS DISTINCT FROM 'Jennifer' OR premier_instant IS NULL
     OR ligne.identite_corrigee_le IS DISTINCT FROM premier_instant THEN
    RAISE EXCEPTION 'CONTRAT — 4 : la première pose d''un prénom après une correction du nom n''est pas tenue.';
  END IF;
  PERFORM pg_temp.refuse('4 déclaration sans « seul titulaire »',
    $q$UPDATE titulaires_autorite_parentale SET qualite_declaree = 'parent' WHERE id = 'tit_a1'$q$,
    'P0001', 'une déclaration porte la qualité et « seul titulaire »');
  PERFORM pg_temp.refuse('4 qualité hors liste',
    $q$UPDATE titulaires_autorite_parentale SET qualite_declaree = 'beau_parent', seul_titulaire_declare = false WHERE id = 'tit_a1'$q$,
    '23514', 'titulaires_autorite_parentale_qualite_check');
  UPDATE titulaires_autorite_parentale SET qualite_declaree = 'parent', seul_titulaire_declare = false,
    declare_le = TIMESTAMP '2000-01-01 00:00:00' WHERE id = 'tit_a1';
  SELECT * INTO ligne FROM titulaires_autorite_parentale WHERE id = 'tit_a1';
  IF ligne.declare_le IS NULL OR ligne.declare_le = TIMESTAMP '2000-01-01 00:00:00' THEN
    RAISE EXCEPTION 'CONTRAT — 4 : la déclaration n''est pas datée par la base.';
  END IF;
  PERFORM pg_temp.refuse('4 seconde déclaration',
    $q$UPDATE titulaires_autorite_parentale SET qualite_declaree = 'tuteur' WHERE id = 'tit_a1'$q$,
    'P0001', 'la qualité est déjà déclarée');
  -- Défense en profondeur : deux règles refusent un retrait (« une fois »,
  -- puis « entière ») ; « une fois » s'isole au cas précédent (contre-revue
  -- Codex du lot).
  PERFORM pg_temp.refuse('4 déclaration retirée',
    $q$UPDATE titulaires_autorite_parentale SET qualite_declaree = NULL, seul_titulaire_declare = NULL WHERE id = 'tit_a1'$q$,
    'P0001', 'la qualité est déjà déclarée');
  -- Un instant fourni seul est ignoré.
  premier_instant := ligne.declare_le;
  UPDATE titulaires_autorite_parentale SET declare_le = TIMESTAMP '2000-01-01 00:00:00' WHERE id = 'tit_a1';
  IF (SELECT declare_le FROM titulaires_autorite_parentale WHERE id = 'tit_a1') IS DISTINCT FROM premier_instant THEN
    RAISE EXCEPTION 'CONTRAT — 4 : un instant de déclaration fourni seul a été écrit.';
  END IF;

  -- ── 5. Le constat de l'autorité ──────────────────────────────────────────
  PERFORM pg_temp.refuse('5 constat sans pièce',
    $q$UPDATE titulaires_autorite_parentale SET autorite_nature = 'livret_famille', autorite_constatee_par = 'praticien@wellneuro.fr' WHERE id = 'tit_a1'$q$,
    'P0001', 'aucune pièce de cette nature n''est déposée pour ce titulaire');
  INSERT INTO justificatifs_mineurs (id, id_patient, id_titulaire, nature, contenu, type_mime, empreinte_sha256, depose_par)
  VALUES ('jus_a1_id', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'piece_identite_titulaire', pg_temp.doc('jpeg identite'), 'image/jpeg',
          pg_temp.sha('jpeg identite'), 'praticien@wellneuro.fr');
  PERFORM pg_temp.refuse('5 constat sur une pièce d''une autre nature',
    $q$UPDATE titulaires_autorite_parentale SET autorite_nature = 'livret_famille', autorite_constatee_par = 'praticien@wellneuro.fr' WHERE id = 'tit_a1'$q$,
    'P0001', 'aucune pièce de cette nature n''est déposée pour ce titulaire');
  INSERT INTO justificatifs_mineurs (id, id_patient, id_titulaire, nature, contenu, type_mime, empreinte_sha256, depose_par)
  VALUES ('jus_a1_livret_err', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'livret_famille', pg_temp.doc('livret err'), 'image/png',
          pg_temp.sha('livret err'), 'praticien@wellneuro.fr');
  UPDATE justificatifs_mineurs SET contenu = NULL, motif_effacement = 'depot_par_erreur', efface_par = 'praticien@wellneuro.fr'
  WHERE id = 'jus_a1_livret_err';
  PERFORM pg_temp.refuse('5 constat sur une pièce effacée',
    $q$UPDATE titulaires_autorite_parentale SET autorite_nature = 'livret_famille', autorite_constatee_par = 'praticien@wellneuro.fr' WHERE id = 'tit_a1'$q$,
    'P0001', 'aucune pièce de cette nature n''est déposée pour ce titulaire');
  PERFORM pg_temp.refuse('5 constat par un autre praticien',
    $q$UPDATE titulaires_autorite_parentale SET autorite_nature = 'piece_identite_titulaire', autorite_constatee_par = 'autre.praticien@wellneuro.fr' WHERE id = 'tit_a1'$q$,
    'P0001', 'seul le praticien du dossier constate l''autorité parentale');
  PERFORM pg_temp.refuse('5 constat sans praticien',
    $q$UPDATE titulaires_autorite_parentale SET autorite_nature = 'piece_identite_titulaire' WHERE id = 'tit_a1'$q$,
    'P0001', 'un constat porte la nature de la pièce et son praticien');
  -- La pièce d'un AUTRE titulaire du même dossier ne compte pas.
  INSERT INTO titulaires_autorite_parentale (id, id_patient, email, saisi_par)
  VALUES ('tit_a4', 'PAT_CONTRAT_MIN_A', 'parent.quatre@example.test', 'praticien@wellneuro.fr');
  INSERT INTO justificatifs_mineurs (id, id_patient, id_titulaire, nature, contenu, type_mime, empreinte_sha256, depose_par)
  VALUES ('jus_a4_livret', 'PAT_CONTRAT_MIN_A', 'tit_a4', 'livret_famille', pg_temp.doc('livret a4'), 'image/png',
          pg_temp.sha('livret a4'), 'praticien@wellneuro.fr');
  PERFORM pg_temp.refuse('5 constat sur la pièce d''un autre titulaire du dossier',
    $q$UPDATE titulaires_autorite_parentale SET autorite_nature = 'livret_famille', autorite_constatee_par = 'praticien@wellneuro.fr' WHERE id = 'tit_a1'$q$,
    'P0001', 'aucune pièce de cette nature n''est déposée pour ce titulaire');
  UPDATE titulaires_autorite_parentale SET autorite_nature = 'piece_identite_titulaire',
    autorite_constatee_par = 'Praticien@wellneuro.fr' WHERE id = 'tit_a1';
  premier_instant := (SELECT autorite_constatee_le FROM titulaires_autorite_parentale WHERE id = 'tit_a1');
  IF premier_instant IS NULL THEN
    RAISE EXCEPTION 'CONTRAT — 5 : le constat n''est pas daté par la base.';
  END IF;
  UPDATE titulaires_autorite_parentale SET autorite_constatee_le = TIMESTAMP '2000-01-01 00:00:00' WHERE id = 'tit_a1';
  IF (SELECT autorite_constatee_le FROM titulaires_autorite_parentale WHERE id = 'tit_a1') IS DISTINCT FROM premier_instant THEN
    RAISE EXCEPTION 'CONTRAT — 5 : un instant de constat fourni seul a été écrit.';
  END IF;
  -- Isolé : même nature, pièce présente, praticien du dossier — seule la règle
  -- « une fois » le refuse.
  PERFORM pg_temp.refuse('5 second constat',
    $q$UPDATE titulaires_autorite_parentale SET autorite_constatee_par = 'praticien@wellneuro.fr' WHERE id = 'tit_a1'$q$,
    'P0001', 'l''autorité est déjà constatée');
  -- Défense en profondeur, comme « 4 déclaration retirée ».
  PERFORM pg_temp.refuse('5 constat retiré',
    $q$UPDATE titulaires_autorite_parentale SET autorite_nature = NULL, autorite_constatee_par = NULL WHERE id = 'tit_a1'$q$,
    'P0001', 'l''autorité est déjà constatée');

  -- ── 6. Le jeton, à son émission ──────────────────────────────────────────
  INSERT INTO jetons_accord_parental (id, id_patient, id_titulaire, etape, jeton_empreinte, expire_le, cree_par, cree_le)
  VALUES ('jet_a1', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'entree', pg_temp.emp('jetA1'), pg_temp.demain(), 'praticien@wellneuro.fr',
          TIMESTAMP '2000-01-01 00:00:00');
  IF (SELECT cree_le FROM jetons_accord_parental WHERE id = 'jet_a1') = TIMESTAMP '2000-01-01 00:00:00' THEN
    RAISE EXCEPTION 'CONTRAT — 6 : l''instant d''émission n''est pas posé par la base.';
  END IF;
  PERFORM pg_temp.refuse('6 titulaire d''un autre dossier',
    $q$INSERT INTO jetons_accord_parental (id, id_patient, id_titulaire, etape, jeton_empreinte, expire_le, cree_par)
       VALUES ('x6a', 'PAT_CONTRAT_MIN_A', 'tit_b', 'entree', pg_temp.emp('x6a'), pg_temp.demain(), 'praticien@wellneuro.fr')$q$,
    'P0001', 'ne porte pas sur ce dossier');
  PERFORM pg_temp.refuse('6 émission par un autre praticien',
    $q$INSERT INTO jetons_accord_parental (id, id_patient, id_titulaire, etape, jeton_empreinte, expire_le, cree_par)
       VALUES ('x6b', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'entree', pg_temp.emp('x6b'), pg_temp.demain(), 'autre.praticien@wellneuro.fr')$q$,
    'P0001', 'seul le praticien du dossier émet un lien d''accord');
  PERFORM pg_temp.refuse('6 jeton né consommé',
    $q$INSERT INTO jetons_accord_parental (id, id_patient, id_titulaire, etape, jeton_empreinte, expire_le, cree_par, consomme_le)
       VALUES ('x6c', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'entree', pg_temp.emp('x6c'), pg_temp.demain(), 'praticien@wellneuro.fr', CURRENT_TIMESTAMP)$q$,
    'P0001', 'un jeton ne naît pas consommé');
  PERFORM pg_temp.refuse('6 jeton né rejoué',
    $q$INSERT INTO jetons_accord_parental (id, id_patient, id_titulaire, etape, jeton_empreinte, expire_le, cree_par, rejeux_refuses)
       VALUES ('x6d', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'entree', pg_temp.emp('x6d'), pg_temp.demain(), 'praticien@wellneuro.fr', 1)$q$,
    'P0001', 'un jeton ne naît pas rejoué');
  PERFORM pg_temp.refuse('6 échéance avant la création',
    $q$INSERT INTO jetons_accord_parental (id, id_patient, id_titulaire, etape, jeton_empreinte, expire_le, cree_par)
       VALUES ('x6e', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'entree', pg_temp.emp('x6e'), TIMESTAMP '2000-01-01 00:00:00', 'praticien@wellneuro.fr')$q$,
    'P0001', 'l''échéance précède la création');
  PERFORM pg_temp.refuse('6 empreinte hors forme',
    $q$INSERT INTO jetons_accord_parental (id, id_patient, id_titulaire, etape, jeton_empreinte, expire_le, cree_par)
       VALUES ('x6f', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'entree', 'jeton-en-clair', pg_temp.demain(), 'praticien@wellneuro.fr')$q$,
    '23514', 'jetons_accord_parental_empreinte_forme_check');
  PERFORM pg_temp.refuse('6 étape hors liste',
    $q$INSERT INTO jetons_accord_parental (id, id_patient, id_titulaire, etape, jeton_empreinte, expire_le, cree_par)
       VALUES ('x6g', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'sortie', pg_temp.emp('x6g'), pg_temp.demain(), 'praticien@wellneuro.fr')$q$,
    '23514', 'jetons_accord_parental_etape_check');
  PERFORM pg_temp.refuse('6 même empreinte',
    $q$INSERT INTO jetons_accord_parental (id, id_patient, id_titulaire, etape, jeton_empreinte, expire_le, cree_par)
       VALUES ('x6h', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'entree', pg_temp.emp('jetA1'), pg_temp.demain(), 'praticien@wellneuro.fr')$q$,
    '23505', 'jetons_accord_parental_jeton_empreinte_key');

  -- ── 7. Consommation et rejeux ────────────────────────────────────────────
  UPDATE jetons_accord_parental SET rejeux_refuses = 1 WHERE id = 'jet_a1';
  premier_instant := (SELECT derniere_tentative_le FROM jetons_accord_parental WHERE id = 'jet_a1');
  IF premier_instant IS NULL THEN
    RAISE EXCEPTION 'CONTRAT — 7 : un rejeu compté n''est pas daté par la base.';
  END IF;
  UPDATE jetons_accord_parental SET derniere_tentative_le = TIMESTAMP '2000-01-01 00:00:00' WHERE id = 'jet_a1';
  IF (SELECT derniere_tentative_le FROM jetons_accord_parental WHERE id = 'jet_a1') IS DISTINCT FROM premier_instant THEN
    RAISE EXCEPTION 'CONTRAT — 7 : un instant de tentative fourni seul a été écrit.';
  END IF;
  PERFORM pg_temp.refuse('7 rejeux décroissants',
    $q$UPDATE jetons_accord_parental SET rejeux_refuses = 0 WHERE id = 'jet_a1'$q$,
    'P0001', 'le compte des rejeux ne décroît pas');
  PERFORM pg_temp.refuse('7 consommation et rejeu ensemble',
    $q$UPDATE jetons_accord_parental SET consomme_le = CURRENT_TIMESTAMP, rejeux_refuses = 2 WHERE id = 'jet_a1'$q$,
    'P0001', 'une écriture consomme OU compte un rejeu');
  PERFORM pg_temp.refuse('7 échéance réécrite',
    $q$UPDATE jetons_accord_parental SET expire_le = expire_le + interval '1 day' WHERE id = 'jet_a1'$q$,
    'P0001', 'seuls la consommation et le compte des rejeux changent');
  PERFORM pg_temp.refuse('7 empreinte réécrite',
    $q$UPDATE jetons_accord_parental SET jeton_empreinte = pg_temp.emp('autre') WHERE id = 'jet_a1'$q$,
    'P0001', 'seuls la consommation et le compte des rejeux changent');
  UPDATE jetons_accord_parental SET consomme_le = TIMESTAMP '2000-01-01 00:00:00' WHERE id = 'jet_a1';
  SELECT * INTO ligne FROM jetons_accord_parental WHERE id = 'jet_a1';
  IF ligne.consomme_le IS NULL OR ligne.consomme_le = TIMESTAMP '2000-01-01 00:00:00' THEN
    RAISE EXCEPTION 'CONTRAT — 7 : la consommation n''est pas datée par la base.';
  END IF;
  PERFORM pg_temp.refuse('7 seconde consommation',
    $q$UPDATE jetons_accord_parental SET consomme_le = consomme_le + interval '1 second' WHERE id = 'jet_a1'$q$,
    'P0001', 'il est déjà consommé');
  PERFORM pg_temp.refuse('7 consommation défaite',
    $q$UPDATE jetons_accord_parental SET consomme_le = NULL WHERE id = 'jet_a1'$q$,
    'P0001', 'il est déjà consommé');
  -- Un jeton échu ne se consomme pas.
  INSERT INTO jetons_accord_parental (id, id_patient, id_titulaire, etape, jeton_empreinte, expire_le, cree_par)
  VALUES ('jet_a_echu', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'poursuite', pg_temp.emp('jetEchu'),
          (clock_timestamp() AT TIME ZONE 'UTC') + interval '1 second', 'praticien@wellneuro.fr');
  PERFORM pg_sleep(1.5);
  PERFORM pg_temp.refuse('7 consommation après l''échéance',
    $q$UPDATE jetons_accord_parental SET consomme_le = CURRENT_TIMESTAMP WHERE id = 'jet_a_echu'$q$,
    'P0001', 'il est échu');

  -- ── 8. Les actes ─────────────────────────────────────────────────────────
  INSERT INTO actes_accord_parental (id, id_patient, id_titulaire, etape, sens, source, id_jeton, enregistre_le, ordre)
  VALUES ('act_a1', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'entree', 'accord', 'page_accord', 'jet_a1',
          TIMESTAMP '2000-01-01 00:00:00', 999999);
  SELECT * INTO ligne FROM actes_accord_parental WHERE id = 'act_a1';
  IF ligne.enregistre_le = TIMESTAMP '2000-01-01 00:00:00'
     OR ligne.ordre IS DISTINCT FROM currval(pg_get_serial_sequence('public.actes_accord_parental', 'ordre')) THEN
    RAISE EXCEPTION 'CONTRAT — 8 : l''instant ou l''ordre de l''acte ne sont pas posés par la base.';
  END IF;
  ordre_premier := ligne.ordre;
  PERFORM pg_temp.refuse('8 un jeton, deux actes',
    $q$INSERT INTO actes_accord_parental (id, id_patient, id_titulaire, etape, sens, source, id_jeton)
       VALUES ('x8a', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'entree', 'opposition', 'page_accord', 'jet_a1')$q$,
    '23505', 'actes_accord_parental_id_jeton_key');
  PERFORM pg_temp.refuse('8 accord consigné par le praticien',
    $q$INSERT INTO actes_accord_parental (id, id_patient, id_titulaire, etape, sens, source, consigne_par)
       VALUES ('x8b', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'entree', 'accord', 'praticien', 'praticien@wellneuro.fr')$q$,
    '23514', 'actes_accord_parental_accord_page_check');
  PERFORM pg_temp.refuse('8 page sans jeton',
    $q$INSERT INTO actes_accord_parental (id, id_patient, id_titulaire, etape, sens, source)
       VALUES ('x8c', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'entree', 'opposition', 'page_accord')$q$,
    '23514', 'actes_accord_parental_source_entiere_check');
  PERFORM pg_temp.refuse('8 praticien avec un jeton',
    $q$INSERT INTO actes_accord_parental (id, id_patient, id_titulaire, etape, sens, source, id_jeton, consigne_par)
       VALUES ('x8d', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'entree', 'retrait', 'praticien', 'jet_a_echu', 'praticien@wellneuro.fr')$q$,
    '23514', 'actes_accord_parental_source_entiere_check');
  PERFORM pg_temp.refuse('8 sens hors liste',
    $q$INSERT INTO actes_accord_parental (id, id_patient, id_titulaire, etape, sens, source, consigne_par)
       VALUES ('x8e', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'entree', 'abstention', 'praticien', 'praticien@wellneuro.fr')$q$,
    '23514', 'actes_accord_parental_sens_check');
  PERFORM pg_temp.refuse('8 titulaire d''un autre dossier',
    $q$INSERT INTO actes_accord_parental (id, id_patient, id_titulaire, etape, sens, source, consigne_par)
       VALUES ('x8f', 'PAT_CONTRAT_MIN_A', 'tit_b', 'entree', 'opposition', 'praticien', 'praticien@wellneuro.fr')$q$,
    'P0001', 'ne porte pas sur ce dossier');
  PERFORM pg_temp.refuse('8 jeton non consommé',
    $q$INSERT INTO actes_accord_parental (id, id_patient, id_titulaire, etape, sens, source, id_jeton)
       VALUES ('x8g', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'poursuite', 'accord', 'page_accord', 'jet_a_echu')$q$,
    'P0001', 'le jeton n''est pas consommé');
  -- Un second titulaire, non déclaré, avec deux jetons consommés.
  INSERT INTO titulaires_autorite_parentale (id, id_patient, email, saisi_par)
  VALUES ('tit_a2', 'PAT_CONTRAT_MIN_A', 'parent.deux@example.test', 'praticien@wellneuro.fr');
  INSERT INTO jetons_accord_parental (id, id_patient, id_titulaire, etape, jeton_empreinte, expire_le, cree_par) VALUES
    ('jet_a2_entree', 'PAT_CONTRAT_MIN_A', 'tit_a2', 'entree', pg_temp.emp('jetA2e'), pg_temp.demain(), 'praticien@wellneuro.fr'),
    ('jet_a2_suite', 'PAT_CONTRAT_MIN_A', 'tit_a2', 'poursuite', pg_temp.emp('jetA2p'), pg_temp.demain(), 'praticien@wellneuro.fr');
  UPDATE jetons_accord_parental SET consomme_le = CURRENT_TIMESTAMP WHERE id IN ('jet_a2_entree', 'jet_a2_suite');
  PERFORM pg_temp.refuse('8 jeton d''un autre titulaire',
    $q$INSERT INTO actes_accord_parental (id, id_patient, id_titulaire, etape, sens, source, id_jeton)
       VALUES ('x8h', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'entree', 'opposition', 'page_accord', 'jet_a2_entree')$q$,
    'P0001', 'le jeton n''est pas celui de ce titulaire');
  PERFORM pg_temp.refuse('8 jeton d''une autre étape',
    $q$INSERT INTO actes_accord_parental (id, id_patient, id_titulaire, etape, sens, source, id_jeton)
       VALUES ('x8i', 'PAT_CONTRAT_MIN_A', 'tit_a2', 'entree', 'opposition', 'page_accord', 'jet_a2_suite')$q$,
    'P0001', 'le jeton porte une autre étape');
  PERFORM pg_temp.refuse('8 accord d''un titulaire non déclaré',
    $q$INSERT INTO actes_accord_parental (id, id_patient, id_titulaire, etape, sens, source, id_jeton)
       VALUES ('x8j', 'PAT_CONTRAT_MIN_A', 'tit_a2', 'entree', 'accord', 'page_accord', 'jet_a2_entree')$q$,
    'P0001', 'un accord vient d''un titulaire qui a déclaré sa qualité');
  -- Une opposition sur la page, d'un titulaire non déclaré, passe.
  INSERT INTO actes_accord_parental (id, id_patient, id_titulaire, etape, sens, source, id_jeton)
  VALUES ('act_a2', 'PAT_CONTRAT_MIN_A', 'tit_a2', 'entree', 'opposition', 'page_accord', 'jet_a2_entree');
  PERFORM pg_temp.refuse('8 acte d''un autre praticien',
    $q$INSERT INTO actes_accord_parental (id, id_patient, id_titulaire, etape, sens, source, consigne_par)
       VALUES ('x8k', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'poursuite', 'retrait', 'praticien', 'autre.praticien@wellneuro.fr')$q$,
    'P0001', 'seul le praticien du dossier consigne un acte');
  INSERT INTO actes_accord_parental (id, id_patient, id_titulaire, etape, sens, source, consigne_par)
  VALUES ('act_a3', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'entree', 'retrait', 'praticien', 'PRATICIEN@wellneuro.fr');
  IF (SELECT ordre FROM actes_accord_parental WHERE id = 'act_a3') <= ordre_premier THEN
    RAISE EXCEPTION 'CONTRAT — 8 : l''ordre des actes ne croît pas.';
  END IF;
  -- La seconde conjonction de `source_entiere`, et la page sans retrait : le
  -- trigger les laisse passer, le CHECK seul refuse.
  PERFORM pg_temp.refuse('8 page avec un praticien',
    $q$INSERT INTO actes_accord_parental (id, id_patient, id_titulaire, etape, sens, source, id_jeton, consigne_par)
       VALUES ('x8l', 'PAT_CONTRAT_MIN_A', 'tit_a2', 'poursuite', 'opposition', 'page_accord', 'jet_a2_suite', 'praticien@wellneuro.fr')$q$,
    '23514', 'actes_accord_parental_source_entiere_check');
  PERFORM pg_temp.refuse('8 acte du praticien sans auteur',
    $q$INSERT INTO actes_accord_parental (id, id_patient, id_titulaire, etape, sens, source)
       VALUES ('x8m', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'poursuite', 'retrait', 'praticien')$q$,
    '23514', 'actes_accord_parental_source_entiere_check');
  PERFORM pg_temp.refuse('8 retrait par la page',
    $q$INSERT INTO actes_accord_parental (id, id_patient, id_titulaire, etape, sens, source, id_jeton)
       VALUES ('x8n', 'PAT_CONTRAT_MIN_A', 'tit_a2', 'poursuite', 'retrait', 'page_accord', 'jet_a2_suite')$q$,
    '23514', 'actes_accord_parental_page_sens_check');

  -- ── 9. Un acte ne se réécrit pas ─────────────────────────────────────────
  PERFORM pg_temp.refuse('9 acte réécrit',
    $q$UPDATE actes_accord_parental SET sens = 'retrait' WHERE id = 'act_a1'$q$,
    'P0001', 'UPDATE refusé');

  -- ── 10. Les bornes d'un justificatif ─────────────────────────────────────
  PERFORM pg_temp.refuse('10 type hors liste',
    $q$INSERT INTO justificatifs_mineurs (id, id_patient, id_titulaire, nature, contenu, type_mime, empreinte_sha256, depose_par)
       VALUES ('x10a', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'livret_famille', pg_temp.doc('x'), 'image/gif', pg_temp.sha('x'), 'praticien@wellneuro.fr')$q$,
    '23514', 'justificatifs_mineurs_type_mime_check');
  PERFORM pg_temp.refuse('10 document vide',
    $q$INSERT INTO justificatifs_mineurs (id, id_patient, id_titulaire, nature, contenu, type_mime, empreinte_sha256, depose_par)
       VALUES ('x10b', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'livret_famille', ''::bytea, 'application/pdf', encode(sha256(''::bytea), 'hex'), 'praticien@wellneuro.fr')$q$,
    '23514', 'justificatifs_mineurs_taille_check');
  PERFORM pg_temp.refuse('10 document de plus de 10 Mio',
    $q$INSERT INTO justificatifs_mineurs (id, id_patient, id_titulaire, nature, contenu, type_mime, empreinte_sha256, depose_par)
       SELECT 'x10c', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'livret_famille', d, 'application/pdf', encode(sha256(d), 'hex'), 'praticien@wellneuro.fr'
       FROM (SELECT decode(repeat('25', 10485761), 'hex') AS d) s$q$,
    '23514', 'justificatifs_mineurs_taille_check');
  PERFORM pg_temp.refuse('10 empreinte d''un autre document',
    $q$INSERT INTO justificatifs_mineurs (id, id_patient, id_titulaire, nature, contenu, type_mime, empreinte_sha256, depose_par)
       VALUES ('x10d', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'livret_famille', pg_temp.doc('x'), 'application/pdf', pg_temp.sha('y'), 'praticien@wellneuro.fr')$q$,
    '23514', 'justificatifs_mineurs_empreinte_check');
  PERFORM pg_temp.refuse('10 nature hors liste',
    $q$INSERT INTO justificatifs_mineurs (id, id_patient, id_titulaire, nature, contenu, type_mime, empreinte_sha256, depose_par)
       VALUES ('x10e', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'attestation_sur_honneur', pg_temp.doc('x'), 'application/pdf', pg_temp.sha('x'), 'praticien@wellneuro.fr')$q$,
    '23514', 'justificatifs_mineurs_nature_check');

  -- ── 11. Le dépôt d'un justificatif ───────────────────────────────────────
  INSERT INTO justificatifs_mineurs (id, id_patient, id_titulaire, nature, contenu, type_mime, empreinte_sha256, depose_par, depose_le)
  VALUES ('jus_a1_jug', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'jugement_autorite', pg_temp.doc('webp jugement'), 'image/webp',
          pg_temp.sha('webp jugement'), 'praticien@wellneuro.fr', TIMESTAMP '2000-01-01 00:00:00');
  IF (SELECT depose_le FROM justificatifs_mineurs WHERE id = 'jus_a1_jug') = TIMESTAMP '2000-01-01 00:00:00' THEN
    RAISE EXCEPTION 'CONTRAT — 11 : l''instant du dépôt n''est pas posé par la base.';
  END IF;
  PERFORM pg_temp.refuse('11 titulaire d''un autre dossier',
    $q$INSERT INTO justificatifs_mineurs (id, id_patient, id_titulaire, nature, contenu, type_mime, empreinte_sha256, depose_par)
       VALUES ('x11a', 'PAT_CONTRAT_MIN_A', 'tit_b', 'livret_famille', pg_temp.doc('x11a'), 'application/pdf', pg_temp.sha('x11a'), 'praticien@wellneuro.fr')$q$,
    'P0001', 'ne porte pas sur ce dossier');
  PERFORM pg_temp.refuse('11 pièce d''autorité sans titulaire',
    $q$INSERT INTO justificatifs_mineurs (id, id_patient, nature, contenu, type_mime, empreinte_sha256, depose_par)
       VALUES ('x11b', 'PAT_CONTRAT_MIN_A', 'livret_famille', pg_temp.doc('x11b'), 'application/pdf', pg_temp.sha('x11b'), 'praticien@wellneuro.fr')$q$,
    '23514', 'justificatifs_mineurs_titulaire_check');
  PERFORM pg_temp.refuse('11 jugement d''émancipation avec un titulaire',
    $q$INSERT INTO justificatifs_mineurs (id, id_patient, id_titulaire, nature, contenu, type_mime, empreinte_sha256, depose_par)
       VALUES ('x11c', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'jugement_emancipation', pg_temp.doc('x11c'), 'application/pdf', pg_temp.sha('x11c'), 'praticien@wellneuro.fr')$q$,
    '23514', 'justificatifs_mineurs_titulaire_check');
  PERFORM pg_temp.refuse('11 dépôt par un autre praticien',
    $q$INSERT INTO justificatifs_mineurs (id, id_patient, id_titulaire, nature, contenu, type_mime, empreinte_sha256, depose_par)
       VALUES ('x11d', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'livret_famille', pg_temp.doc('x11d'), 'application/pdf', pg_temp.sha('x11d'), 'autre.praticien@wellneuro.fr')$q$,
    'P0001', 'seul le praticien du dossier dépose un justificatif');
  PERFORM pg_temp.refuse('11 dépôt sans document',
    $q$INSERT INTO justificatifs_mineurs (id, id_patient, id_titulaire, nature, contenu, type_mime, empreinte_sha256, depose_par)
       VALUES ('x11e', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'livret_famille', NULL, 'application/pdf', pg_temp.sha('x11e'), 'praticien@wellneuro.fr')$q$,
    'P0001', 'un justificatif porte son document');
  PERFORM pg_temp.refuse('11 dépôt né effacé',
    $q$INSERT INTO justificatifs_mineurs (id, id_patient, id_titulaire, nature, contenu, type_mime, empreinte_sha256, depose_par, motif_effacement)
       VALUES ('x11f', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'livret_famille', pg_temp.doc('x11f'), 'application/pdf', pg_temp.sha('x11f'), 'praticien@wellneuro.fr', 'demande_droit')$q$,
    'P0001', 'un justificatif ne naît pas effacé');
  PERFORM pg_temp.refuse('11 doublon d''une pièce non effacée',
    $q$INSERT INTO justificatifs_mineurs (id, id_patient, id_titulaire, nature, contenu, type_mime, empreinte_sha256, depose_par)
       VALUES ('x11g', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'acte_deces', pg_temp.doc('webp jugement'), 'image/webp', pg_temp.sha('webp jugement'), 'praticien@wellneuro.fr')$q$,
    'P0001', 'cette pièce est déjà déposée dans ce dossier');
  -- Une pièce effacée se redépose ; la même pièce dans un autre dossier aussi.
  INSERT INTO justificatifs_mineurs (id, id_patient, id_titulaire, nature, contenu, type_mime, empreinte_sha256, depose_par)
  VALUES ('jus_a1_livret', 'PAT_CONTRAT_MIN_A', 'tit_a1', 'livret_famille', pg_temp.doc('livret err'), 'image/png',
          pg_temp.sha('livret err'), 'praticien@wellneuro.fr');
  INSERT INTO justificatifs_mineurs (id, id_patient, id_titulaire, nature, contenu, type_mime, empreinte_sha256, depose_par)
  VALUES ('jus_b_meme', 'PAT_CONTRAT_MIN_B', 'tit_b', 'acte_deces', pg_temp.doc('webp jugement'), 'image/webp',
          pg_temp.sha('webp jugement'), 'autre.praticien@wellneuro.fr');

  -- ── 12. L'effacement d'une copie ─────────────────────────────────────────
  PERFORM pg_temp.refuse('12 modification sans effacer',
    $q$UPDATE justificatifs_mineurs SET motif_effacement = 'cloture_suivi', efface_par = 'praticien@wellneuro.fr' WHERE id = 'jus_a1_jug'$q$,
    'P0001', 'seul l''effacement le modifie');
  PERFORM pg_temp.refuse('12 contenu remplacé',
    $q$UPDATE justificatifs_mineurs SET contenu = pg_temp.doc('autre'), empreinte_sha256 = pg_temp.sha('autre') WHERE id = 'jus_a1_jug'$q$,
    'P0001', 'ce qui a été déposé ne se réécrit pas');
  PERFORM pg_temp.refuse('12 nature réécrite à l''effacement',
    $q$UPDATE justificatifs_mineurs SET contenu = NULL, nature = 'acte_deces', motif_effacement = 'cloture_suivi', efface_par = 'praticien@wellneuro.fr' WHERE id = 'jus_a1_jug'$q$,
    'P0001', 'ce qui a été déposé ne se réécrit pas');
  PERFORM pg_temp.refuse('12 effacement sans motif',
    $q$UPDATE justificatifs_mineurs SET contenu = NULL, efface_par = 'praticien@wellneuro.fr' WHERE id = 'jus_a1_jug'$q$,
    'P0001', 'un effacement porte son motif');
  PERFORM pg_temp.refuse('12 effacement sans auteur hors majorité',
    $q$UPDATE justificatifs_mineurs SET contenu = NULL, motif_effacement = 'cloture_suivi' WHERE id = 'jus_a1_jug'$q$,
    'P0001', 'un effacement porte son auteur, sauf sous le motif « majorite »');
  PERFORM pg_temp.refuse('12 effacement par un autre praticien',
    $q$UPDATE justificatifs_mineurs SET contenu = NULL, motif_effacement = 'cloture_suivi', efface_par = 'autre.praticien@wellneuro.fr' WHERE id = 'jus_a1_jug'$q$,
    'P0001', 'seul le praticien du dossier efface un justificatif');
  PERFORM pg_temp.refuse('12 motif hors liste',
    $q$UPDATE justificatifs_mineurs SET contenu = NULL, motif_effacement = 'autre', efface_par = 'praticien@wellneuro.fr' WHERE id = 'jus_a1_jug'$q$,
    '23514', 'justificatifs_mineurs_motif_check');
  PERFORM pg_temp.refuse('12 jugement d''émancipation effacé à la clôture',
    $q$UPDATE justificatifs_mineurs SET contenu = NULL, motif_effacement = 'cloture_suivi', efface_par = 'praticien@wellneuro.fr' WHERE id = 'jus_a_eman'$q$,
    '23514', 'justificatifs_mineurs_emancipation_motif_check');
  PERFORM pg_temp.refuse('12 jugement d''émancipation effacé aux 18 ans',
    $q$UPDATE justificatifs_mineurs SET contenu = NULL, motif_effacement = 'majorite' WHERE id = 'jus_a_eman'$q$,
    '23514', 'justificatifs_mineurs_emancipation_motif_check');
  -- Aux 18 ans, sans auteur : passe ; la ligne et l'empreinte restent.
  UPDATE justificatifs_mineurs SET contenu = NULL, motif_effacement = 'majorite', efface_le = TIMESTAMP '2000-01-01 00:00:00'
  WHERE id = 'jus_a1_jug';
  SELECT * INTO ligne FROM justificatifs_mineurs WHERE id = 'jus_a1_jug';
  IF ligne.contenu IS NOT NULL OR ligne.empreinte_sha256 IS DISTINCT FROM pg_temp.sha('webp jugement')
     OR ligne.efface_le IS NULL OR ligne.efface_le = TIMESTAMP '2000-01-01 00:00:00' THEN
    RAISE EXCEPTION 'CONTRAT — 12 : l''effacement n''a pas gardé la ligne, ou n''est pas daté par la base.';
  END IF;
  -- Par le praticien du dossier, casse indifférente : passe.
  UPDATE justificatifs_mineurs SET contenu = NULL, motif_effacement = 'cloture_suivi', efface_par = 'PRATICIEN@wellneuro.fr'
  WHERE id = 'jus_a1_livret';
  PERFORM pg_temp.refuse('12 copie effacée figée',
    $q$UPDATE justificatifs_mineurs SET motif_effacement = 'demande_droit', efface_par = 'praticien@wellneuro.fr' WHERE id = 'jus_a1_jug'$q$,
    'P0001', 'il est effacé');
  -- Le constat survit à l'effacement de sa pièce (§14 : la trace reste).
  IF (SELECT autorite_nature FROM titulaires_autorite_parentale WHERE id = 'tit_a1') IS DISTINCT FROM 'piece_identite_titulaire' THEN
    RAISE EXCEPTION 'CONTRAT — 12 : le constat de l''autorité n''est plus lisible.';
  END IF;

  -- ── 13. TRUNCATE, suppression hors effacement, effacement nommé ──────────
  -- Le motif nomme la table : sous CASCADE, le refus doit venir de la table
  -- nommée, pas d'une table fille (contre-revue Codex du lot).
  PERFORM pg_temp.refuse('13 TRUNCATE admissions', $q$TRUNCATE admissions_mineurs CASCADE$q$, 'P0001', 'admissions_mineurs : le circuit des mineurs est figé (TRUNCATE refusé)');
  PERFORM pg_temp.refuse('13 TRUNCATE titulaires', $q$TRUNCATE titulaires_autorite_parentale CASCADE$q$, 'P0001', 'titulaires_autorite_parentale : le circuit des mineurs est figé (TRUNCATE refusé)');
  PERFORM pg_temp.refuse('13 TRUNCATE jetons', $q$TRUNCATE jetons_accord_parental CASCADE$q$, 'P0001', 'jetons_accord_parental : le circuit des mineurs est figé (TRUNCATE refusé)');
  PERFORM pg_temp.refuse('13 TRUNCATE actes', $q$TRUNCATE actes_accord_parental$q$, 'P0001', 'actes_accord_parental : le circuit des mineurs est figé (TRUNCATE refusé)');
  PERFORM pg_temp.refuse('13 TRUNCATE justificatifs', $q$TRUNCATE justificatifs_mineurs$q$, 'P0001', 'justificatifs_mineurs : le circuit des mineurs est figé (TRUNCATE refusé)');
  PERFORM pg_temp.refuse('13 acte supprimé, dossier conservé',
    $q$SELECT pg_temp.supprimer_puis_clore($d$DELETE FROM actes_accord_parental WHERE id = 'act_a3'$d$)$q$,
    'P0001', 'ne s''efface qu''avec son dossier');
  PERFORM pg_temp.refuse('13 justificatif supprimé, dossier conservé',
    $q$SELECT pg_temp.supprimer_puis_clore($d$DELETE FROM justificatifs_mineurs WHERE id = 'jus_a1_id'$d$)$q$,
    'P0001', 'ne s''efface qu''avec son dossier');
  PERFORM pg_temp.refuse('13 admission supprimée, dossier conservé',
    $q$SELECT pg_temp.supprimer_puis_clore($d$DELETE FROM admissions_mineurs WHERE id = 'adm_a'$d$)$q$,
    'P0001', 'ne s''efface qu''avec son dossier');
  PERFORM pg_temp.refuse('13 jeton supprimé, dossier conservé',
    $q$SELECT pg_temp.supprimer_puis_clore($d$DELETE FROM jetons_accord_parental WHERE id = 'jet_a_echu'$d$)$q$,
    'P0001', 'ne s''efface qu''avec son dossier');
  PERFORM pg_temp.refuse('13 titulaire supprimé avant ses actes',
    $q$DELETE FROM titulaires_autorite_parentale WHERE id = 'tit_a1'$q$,
    '23503', 'fkey');
  PERFORM pg_temp.refuse('13 jugement d''émancipation supprimé, dossier conservé',
    $q$SELECT pg_temp.supprimer_puis_clore($d$DELETE FROM justificatifs_mineurs WHERE id = 'jus_a_eman_err'$d$)$q$,
    'P0001', 'ne s''efface qu''avec son dossier');
  -- Un titulaire qu'un acte vise, sans jeton ni pièce : c'est la clé
  -- étrangère des actes, et elle seule, qui le garde (revue `wn-reviewer`).
  INSERT INTO titulaires_autorite_parentale (id, id_patient, email, saisi_par)
  VALUES ('tit_a5', 'PAT_CONTRAT_MIN_A', 'parent.cinq@example.test', 'praticien@wellneuro.fr');
  INSERT INTO actes_accord_parental (id, id_patient, id_titulaire, etape, sens, source, consigne_par)
  VALUES ('act_a5', 'PAT_CONTRAT_MIN_A', 'tit_a5', 'entree', 'opposition', 'praticien', 'praticien@wellneuro.fr');
  PERFORM pg_temp.refuse('13 titulaire supprimé, un acte le vise',
    $q$DELETE FROM titulaires_autorite_parentale WHERE id = 'tit_a5'$q$,
    '23503', 'actes_accord_parental_id_titulaire_fkey');
  -- 4 bis. Un titulaire SANS ACTE, saisi par erreur : il se supprime avec ses
  -- jetons et ses pièces effacées.
  INSERT INTO titulaires_autorite_parentale (id, id_patient, email, saisi_par)
  VALUES ('tit_a3', 'PAT_CONTRAT_MIN_A', 'parent.trois@example.test', 'praticien@wellneuro.fr');
  INSERT INTO jetons_accord_parental (id, id_patient, id_titulaire, etape, jeton_empreinte, expire_le, cree_par)
  VALUES ('jet_a3', 'PAT_CONTRAT_MIN_A', 'tit_a3', 'entree', pg_temp.emp('jetA3'), pg_temp.demain(), 'praticien@wellneuro.fr');
  INSERT INTO justificatifs_mineurs (id, id_patient, id_titulaire, nature, contenu, type_mime, empreinte_sha256, depose_par)
  VALUES ('jus_a3', 'PAT_CONTRAT_MIN_A', 'tit_a3', 'livret_famille', pg_temp.doc('livret a3'), 'image/png',
          pg_temp.sha('livret a3'), 'praticien@wellneuro.fr');
  PERFORM pg_temp.refuse('13 titulaire supprimé avant son jeton',
    $q$DELETE FROM titulaires_autorite_parentale WHERE id = 'tit_a3'$q$,
    '23503', 'jetons_accord_parental_id_titulaire_fkey');
  PERFORM pg_temp.refuse('13 titulaire supprimé avec une pièce non effacée',
    $q$SELECT pg_temp.supprimer_puis_clore($d$
         DELETE FROM jetons_accord_parental WHERE id_titulaire = 'tit_a3';
         DELETE FROM justificatifs_mineurs WHERE id_titulaire = 'tit_a3';
         DELETE FROM titulaires_autorite_parentale WHERE id = 'tit_a3'$d$)$q$,
    'P0001', 'ne s''efface qu''avec son dossier');
  UPDATE justificatifs_mineurs SET contenu = NULL, motif_effacement = 'depot_par_erreur', efface_par = 'praticien@wellneuro.fr'
  WHERE id = 'jus_a3';
  PERFORM pg_temp.refuse('13 pièce effacée supprimée, titulaire conservé',
    $q$SELECT pg_temp.supprimer_puis_clore($d$DELETE FROM justificatifs_mineurs WHERE id = 'jus_a3'$d$)$q$,
    'P0001', 'ne s''efface qu''avec son dossier');
  DELETE FROM jetons_accord_parental WHERE id_titulaire = 'tit_a3';
  DELETE FROM justificatifs_mineurs WHERE id_titulaire = 'tit_a3';
  DELETE FROM titulaires_autorite_parentale WHERE id = 'tit_a3';
  PERFORM pg_temp.clore();
  IF EXISTS (SELECT 1 FROM titulaires_autorite_parentale WHERE id = 'tit_a3')
     OR NOT EXISTS (SELECT 1 FROM patients WHERE id_patient = 'PAT_CONTRAT_MIN_A') THEN
    RAISE EXCEPTION 'CONTRAT — 13 : la suppression d''un titulaire sans acte n''a pas eu lieu, ou a emporté le dossier.';
  END IF;
  -- L'effacement NOMMÉ du dossier A, dans l'ordre de l'en-tête.
  DELETE FROM actes_accord_parental WHERE id_patient = 'PAT_CONTRAT_MIN_A';
  DELETE FROM jetons_accord_parental WHERE id_patient = 'PAT_CONTRAT_MIN_A';
  DELETE FROM justificatifs_mineurs WHERE id_patient = 'PAT_CONTRAT_MIN_A';
  DELETE FROM titulaires_autorite_parentale WHERE id_patient = 'PAT_CONTRAT_MIN_A';
  DELETE FROM admissions_mineurs WHERE id_patient = 'PAT_CONTRAT_MIN_A';
  DELETE FROM patients WHERE id_patient = 'PAT_CONTRAT_MIN_A';
  PERFORM pg_temp.clore();
  SELECT (SELECT count(*) FROM actes_accord_parental WHERE id_patient = 'PAT_CONTRAT_MIN_A')
       + (SELECT count(*) FROM jetons_accord_parental WHERE id_patient = 'PAT_CONTRAT_MIN_A')
       + (SELECT count(*) FROM justificatifs_mineurs WHERE id_patient = 'PAT_CONTRAT_MIN_A')
       + (SELECT count(*) FROM titulaires_autorite_parentale WHERE id_patient = 'PAT_CONTRAT_MIN_A')
       + (SELECT count(*) FROM admissions_mineurs WHERE id_patient = 'PAT_CONTRAT_MIN_A') INTO nb;
  IF nb <> 0 THEN
    RAISE EXCEPTION 'CONTRAT — 13 : l''effacement nommé a laissé % ligne(s).', nb;
  END IF;

  -- ── 14. La forme ─────────────────────────────────────────────────────────
  SELECT count(*) INTO nb FROM pg_constraint
  WHERE contype = 'f' AND confdeltype = 'r'
    AND conrelid IN ('public.admissions_mineurs'::regclass, 'public.titulaires_autorite_parentale'::regclass,
                     'public.jetons_accord_parental'::regclass, 'public.actes_accord_parental'::regclass,
                     'public.justificatifs_mineurs'::regclass);
  IF nb <> 9 THEN
    RAISE EXCEPTION 'CONTRAT — 14 : % clé(s) étrangère(s) RESTRICT sur 9.', nb;
  END IF;
  SELECT count(*) INTO nb FROM pg_constraint
  WHERE contype = 'f' AND confdeltype <> 'r'
    AND conrelid IN ('public.admissions_mineurs'::regclass, 'public.titulaires_autorite_parentale'::regclass,
                     'public.jetons_accord_parental'::regclass, 'public.actes_accord_parental'::regclass,
                     'public.justificatifs_mineurs'::regclass);
  IF nb <> 0 THEN
    RAISE EXCEPTION 'CONTRAT — 14 : % clé(s) étrangère(s) sans RESTRICT.', nb;
  END IF;
  -- Les clauses que les triggers masquent.
  SELECT count(*) INTO nb FROM pg_constraint
  WHERE (conname IN ('admissions_mineurs_date_par_check', 'admissions_mineurs_emancipation_par_check',
                     'titulaires_autorite_parentale_saisi_par_check', 'titulaires_autorite_parentale_autorite_par_check',
                     'jetons_accord_parental_cree_par_check', 'actes_accord_parental_consigne_par_check',
                     'justificatifs_mineurs_depose_par_check', 'justificatifs_mineurs_efface_par_check',
                     'titulaires_autorite_parentale_corrigee_par_check')
         AND position('~ ''\S''' IN pg_get_constraintdef(oid)) > 0
         AND position('<= 320' IN pg_get_constraintdef(oid)) > 0)
     OR (conname = 'admissions_mineurs_date_entiere_check'
         AND position('(date_naissance_confirmee IS NULL) = (date_naissance_confirmee_le IS NULL)' IN pg_get_constraintdef(oid)) > 0)
     OR (conname = 'titulaires_autorite_parentale_correction_check'
         AND position('(identite_corrigee_par IS NULL) = (identite_corrigee_le IS NULL)' IN pg_get_constraintdef(oid)) > 0)
     OR (conname = 'titulaires_autorite_parentale_declaration_check'
         AND position('(qualite_declaree IS NULL) = (declare_le IS NULL)' IN pg_get_constraintdef(oid)) > 0)
     OR (conname = 'titulaires_autorite_parentale_constat_check'
         AND position('(autorite_nature IS NULL) = (autorite_constatee_le IS NULL)' IN pg_get_constraintdef(oid)) > 0)
     -- Le trigger refuse avant lui un constat sur l'émancipation (aucune pièce
     -- de titulaire n'a cette nature) : sa liste se relit.
     OR (conname = 'titulaires_autorite_parentale_autorite_nature_check'
         AND position('acte_deces' IN pg_get_constraintdef(oid)) > 0
         AND position('jugement_emancipation' IN pg_get_constraintdef(oid)) = 0)
     OR (conname = 'jetons_accord_parental_echeance_check'
         AND position('expire_le > cree_le' IN pg_get_constraintdef(oid)) > 0)
     OR (conname = 'justificatifs_mineurs_effacement_check'
         AND position('(contenu IS NULL) = (efface_le IS NOT NULL)' IN pg_get_constraintdef(oid)) > 0
         AND position('(efface_le IS NULL) = (motif_effacement IS NULL)' IN pg_get_constraintdef(oid)) > 0
         AND position('''majorite''' IN pg_get_constraintdef(oid)) > 0);
  IF nb <> 16 THEN
    RAISE EXCEPTION 'CONTRAT — 14 : % clause(s) résiduelle(s) sur 16 sont présentes.', nb;
  END IF;
  SELECT count(*) INTO nb FROM pg_trigger t
  WHERE NOT t.tgisinternal AND t.tgenabled = 'O'
    AND t.tgname IN ('admissions_mineurs_avant_ecriture', 'admissions_mineurs_no_truncate',
                     'titulaires_autorite_parentale_avant_insertion', 'titulaires_autorite_parentale_avant_modification',
                     'titulaires_autorite_parentale_no_truncate',
                     'jetons_accord_parental_avant_insertion', 'jetons_accord_parental_avant_modification',
                     'jetons_accord_parental_no_truncate',
                     'actes_accord_parental_avant_insertion', 'actes_accord_parental_no_update',
                     'actes_accord_parental_no_truncate',
                     'justificatifs_mineurs_avant_insertion', 'justificatifs_mineurs_avant_modification',
                     'justificatifs_mineurs_no_truncate')
    AND (t.tgtype & 2) = 2;          -- BEFORE
  IF nb <> 14 THEN
    RAISE EXCEPTION 'CONTRAT — 14 : % trigger(s) BEFORE sur 14 sont présents et actifs.', nb;
  END IF;
  SELECT count(*) INTO nb FROM pg_trigger t
  WHERE t.tgenabled = 'O' AND t.tgdeferrable AND t.tginitdeferred
    AND (t.tgtype & 8) = 8          -- DELETE
    AND t.tgname IN ('admissions_mineurs_suppression_nommee', 'jetons_accord_parental_suppression_nommee',
                     'actes_accord_parental_suppression_nommee', 'justificatifs_mineurs_suppression_nommee');
  IF nb <> 4 THEN
    RAISE EXCEPTION 'CONTRAT — 14 : % garde(s) de suppression différée(s) sur 4.', nb;
  END IF;
  -- Un titulaire n'a pas de garde : sa suppression se tient par les clés
  -- étrangères (4 bis).
  IF EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgname = 'titulaires_autorite_parentale_suppression_nommee') THEN
    RAISE EXCEPTION 'CONTRAT — 14 : un titulaire porte une garde de suppression.';
  END IF;
  -- L'ordre des verrous (en-tête de la migration).
  def := pg_get_functiondef('public.justificatifs_mineurs_avant_insertion()'::regprocedure);
  IF def !~ '<> ''read committed''[^$]*FROM public\.patients p[^$]*FOR KEY SHARE[^$]*pg_advisory_xact_lock\(hashtext\(''justificatifs_mineurs:''[^$]*déjà déposée' THEN
    RAISE EXCEPTION 'CONTRAT — 14 : l''ordre des verrous du dépôt n''est plus celui annoncé.';
  END IF;
  def := pg_get_functiondef('public.actes_accord_avant_insertion()'::regprocedure);
  IF def !~ 'FROM public\.patients p[^$]*FOR KEY SHARE[^$]*FROM public\.titulaires_autorite_parentale t[^$]*FOR KEY SHARE[^$]*FROM public\.jetons_accord_parental j[^$]*FOR KEY SHARE[^$]*pg_advisory_xact_lock\(hashtext\(''actes_accord_parental:''[^$]*nextval\(' THEN
    RAISE EXCEPTION 'CONTRAT — 14 : l''ordre des verrous de l''acte n''est plus celui annoncé.';
  END IF;
  -- Les modifications lisent le dossier SANS verrou.
  SELECT count(*) INTO nb FROM pg_proc p
  WHERE p.oid IN ('public.admissions_mineurs_avant_ecriture()'::regprocedure,
                  'public.titulaires_autorite_avant_modification()'::regprocedure,
                  'public.justificatifs_mineurs_avant_modification()'::regprocedure)
    AND pg_get_functiondef(p.oid) ~ 'FROM public\.patients p\s+WHERE p\.id_patient = OLD\.id_patient;';
  IF nb <> 3 THEN
    RAISE EXCEPTION 'CONTRAT — 14 : % modification(s) sur 3 lisent le dossier sans verrou.', nb;
  END IF;
  -- La pièce d'une émancipation ou d'un constat se lit SANS verrou.
  SELECT count(*) INTO nb FROM pg_proc p
  WHERE p.oid IN ('public.admissions_mineurs_avant_ecriture()'::regprocedure,
                  'public.titulaires_autorite_avant_modification()'::regprocedure)
    AND pg_get_functiondef(p.oid) ~ 'justificatifs_mineurs j[^;]*FOR (KEY |NO KEY )?(SHARE|UPDATE)';
  IF nb <> 0 THEN
    RAISE EXCEPTION 'CONTRAT — 14 : % modification(s) verrouillent la pièce exigée.', nb;
  END IF;
  def := pg_get_functiondef('public.jetons_accord_avant_modification()'::regprocedure);
  IF def ~ 'FOR (KEY )?SHARE|FOR (NO KEY )?UPDATE' THEN
    RAISE EXCEPTION 'CONTRAT — 14 : la modification d''un jeton prend un verrou.';
  END IF;
  SELECT count(*) INTO nb FROM pg_proc p
  WHERE p.oid IN ('public.admissions_mineurs_avant_ecriture()'::regprocedure,
                  'public.titulaires_autorite_avant_insertion()'::regprocedure,
                  'public.titulaires_autorite_avant_modification()'::regprocedure,
                  'public.jetons_accord_avant_insertion()'::regprocedure,
                  'public.jetons_accord_avant_modification()'::regprocedure,
                  'public.actes_accord_avant_insertion()'::regprocedure,
                  'public.justificatifs_mineurs_avant_insertion()'::regprocedure,
                  'public.justificatifs_mineurs_avant_modification()'::regprocedure,
                  'public.j3_mineurs_figee()'::regprocedure,
                  'public.j3_mineurs_suppression_nommee()'::regprocedure)
    AND p.proconfig @> ARRAY['search_path=public, pg_temp'];
  IF nb <> 10 THEN
    RAISE EXCEPTION 'CONTRAT — 14 : % fonction(s) sur 10 ont le search_path épinglé.', nb;
  END IF;
  -- Liste blanche des colonnes.
  SELECT array_agg(column_name::text ORDER BY column_name) INTO colonnes
  FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'admissions_mineurs';
  IF colonnes <> ARRAY['adresse_declaree', 'adresse_declaree_le', 'cree_le', 'date_naissance_confirmee',
                       'date_naissance_confirmee_le', 'date_naissance_confirmee_par', 'emancipation_constatee_le',
                       'emancipation_constatee_par', 'id', 'id_patient'] THEN
    RAISE EXCEPTION 'CONTRAT — 14 : colonnes inattendues des admissions : %', colonnes;
  END IF;
  SELECT array_agg(column_name::text ORDER BY column_name COLLATE "C") INTO colonnes
  FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'titulaires_autorite_parentale';
  IF colonnes <> ARRAY['autorite_constatee_le', 'autorite_constatee_par', 'autorite_nature', 'declare_le', 'email',
                       'id', 'id_patient', 'identite_corrigee_le', 'identite_corrigee_par', 'nom', 'prenom',
                       'qualite_declaree', 'saisi_le', 'saisi_par', 'seul_titulaire_declare'] THEN
    RAISE EXCEPTION 'CONTRAT — 14 : colonnes inattendues des titulaires : %', colonnes;
  END IF;
  SELECT array_agg(column_name::text ORDER BY column_name) INTO colonnes
  FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'jetons_accord_parental';
  IF colonnes <> ARRAY['consomme_le', 'cree_le', 'cree_par', 'derniere_tentative_le', 'etape', 'expire_le', 'id',
                       'id_patient', 'id_titulaire', 'jeton_empreinte', 'rejeux_refuses'] THEN
    RAISE EXCEPTION 'CONTRAT — 14 : colonnes inattendues des jetons : %', colonnes;
  END IF;
  SELECT array_agg(column_name::text ORDER BY column_name) INTO colonnes
  FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'actes_accord_parental';
  IF colonnes <> ARRAY['consigne_par', 'enregistre_le', 'etape', 'id', 'id_jeton', 'id_patient', 'id_titulaire',
                       'ordre', 'sens', 'source'] THEN
    RAISE EXCEPTION 'CONTRAT — 14 : colonnes inattendues des actes : %', colonnes;
  END IF;
  SELECT array_agg(column_name::text ORDER BY column_name) INTO colonnes
  FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'justificatifs_mineurs';
  IF colonnes <> ARRAY['contenu', 'depose_le', 'depose_par', 'efface_le', 'efface_par', 'empreinte_sha256', 'id',
                       'id_patient', 'id_titulaire', 'motif_effacement', 'nature', 'type_mime'] THEN
    RAISE EXCEPTION 'CONTRAT — 14 : colonnes inattendues des justificatifs : %', colonnes;
  END IF;
  -- RLS deny-all, sans policy ; aucune fonction exécutable par PUBLIC.
  SELECT count(*) INTO nb FROM pg_class
  WHERE oid IN ('public.admissions_mineurs'::regclass, 'public.titulaires_autorite_parentale'::regclass,
                'public.jetons_accord_parental'::regclass, 'public.actes_accord_parental'::regclass,
                'public.justificatifs_mineurs'::regclass)
    AND relrowsecurity;
  IF nb <> 5 THEN
    RAISE EXCEPTION 'CONTRAT — 14 : la RLS n''est active que sur % table(s) sur 5.', nb;
  END IF;
  SELECT count(*) INTO nb FROM pg_policies
  WHERE tablename IN ('admissions_mineurs', 'titulaires_autorite_parentale', 'jetons_accord_parental',
                      'actes_accord_parental', 'justificatifs_mineurs');
  IF nb <> 0 THEN
    RAISE EXCEPTION 'CONTRAT — 14 : % policy(ies) présente(s), deny-all attendu.', nb;
  END IF;
  SELECT count(*) INTO nb FROM pg_proc p
  WHERE p.proname IN ('admissions_mineurs_avant_ecriture', 'titulaires_autorite_avant_insertion',
                      'titulaires_autorite_avant_modification', 'jetons_accord_avant_insertion',
                      'jetons_accord_avant_modification', 'actes_accord_avant_insertion',
                      'justificatifs_mineurs_avant_insertion', 'justificatifs_mineurs_avant_modification',
                      'j3_mineurs_figee', 'j3_mineurs_suppression_nommee')
    AND has_function_privilege('public', p.oid, 'EXECUTE');
  IF nb <> 0 THEN
    RAISE EXCEPTION 'CONTRAT — 14 : % fonction(s) exécutable(s) par PUBLIC.', nb;
  END IF;

  RAISE NOTICE 'Contrat j3_mineurs_admission_v1 : quatorze promesses tenues.';
END;
$$;

ROLLBACK;

-- ── 11 (suite). Un dépôt hors READ COMMITTED est refusé ─────────────────────
-- Seconde transaction : le niveau se choisit avant toute requête. Le refus
-- précède tout verrou ; sans lui, en REPEATABLE READ, un doublon commis
-- pendant l'attente du verrou resterait invisible.
BEGIN ISOLATION LEVEL REPEATABLE READ;

INSERT INTO patients (id, id_patient, email, prenom, nom, praticien_email, updated_at) VALUES
  ('pat_contrat_min_rr', 'PAT_CONTRAT_MIN_RR', 'jennifer.martin+minrr@example.test', 'Jennifer', 'Martin', 'praticien@wellneuro.fr', CURRENT_TIMESTAMP);

DO $$
BEGIN
  BEGIN
    INSERT INTO justificatifs_mineurs (id, id_patient, nature, contenu, type_mime, empreinte_sha256, depose_par)
    VALUES ('jus_rr', 'PAT_CONTRAT_MIN_RR', 'jugement_emancipation', convert_to('%PDF rr', 'UTF8'), 'application/pdf',
            encode(sha256(convert_to('%PDF rr', 'UTF8')), 'hex'), 'praticien@wellneuro.fr');
    RAISE EXCEPTION 'CONTRAT — 11 : un dépôt en REPEATABLE READ est passé, il devait être refusé.';
  EXCEPTION WHEN raise_exception THEN
    IF position('un justificatif s''écrit en READ COMMITTED' IN SQLERRM) = 0 THEN
      RAISE;
    END IF;
  END;
  RAISE NOTICE 'Contrat j3_mineurs_admission_v1 : dépôt hors READ COMMITTED refusé.';
END;
$$;

ROLLBACK;
