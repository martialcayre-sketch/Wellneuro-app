# Handoff — 2026-11-28 — File C, lot `j3-mineurs-migration` : migration du circuit des 15-17 ans (D-572 §18, lot 2)

## Branche et état du dépôt

- Branche `c-j3-mineurs-migration`, créée depuis `origin/main` dans le
  worktree `.claude/worktrees/suivi-c-h74-frise` : le garde d'isolement refuse
  un worktree voisin. Avancée par `--ff-only` sans commit propre ; un commit
  posé trop tôt a été refait par cherry-pick puis remis en index (D-518,
  arbitrage du responsable) : le lot reste indexé jusqu'au push.
  Session concurrente : cycle en `git`/`gh` direct.
- PR de migration seule. La migration reste à sa file (D-373, D-393 §6) :
  la session merge, suit la release-db jusqu'au constat, et ne fait pas de
  `/clear` avant.

## Objectif

Créer le schéma du circuit (D-572 §18, lot 2), sans code consommateur :
l'accord parental, le jeton de la page d'accord, le justificatif et son
effacement, et les trois faits « sur le dossier ». Rubrique 5 déclarée dans
la même PR.

## Décisions prises

- Ouverture du lot par le responsable, le 2026-11-28. Le lot est passé à
  `pris` au carnet, et la boîte C est vide.
- Cinq arbitrages en session, inscrits en liste commune (`20261128-1029-c`
  à `-c-3`, `20261128-1650-c` et `-c-2`, nature `migration`, `repondue`) :
  - une table 1-1 `admissions_mineurs` plutôt que des colonnes sur
    `patients`, qui auraient fait tomber toute l'application pendant la
    release ;
  - deux tables pour l'accord : le titulaire, et les actes en ajout seul ;
  - les listes fermées proposées : qualité, nature des pièces, motifs
    d'effacement ;
  - « suppression sans acte » : un titulaire qu'aucun acte ne vise se
    supprime avec ses jetons et ses pièces, effacées d'abord ; son nom et
    son prénom se corrigent par le praticien du dossier
    (`identite_corrigee_par`, `identite_corrigee_le`) ;
  - « accord ou opposition » : la page n'écrit jamais de retrait (CHECK
    `page_sens`).
- Contre-revue Codex P0 de la première version (non conforme), intégrée :
  - P1 : la pièce exigée par une émancipation ou un constat se lit sans
    verrou, sinon elle croise l'effacement nommé ;
  - P2 : cas « second constat » isolé, « titulaire né déclaré » avec
    `declare_le`, « né effacé » noté non isolable.
- Revue `wn-reviewer` (NO-GO), intégrée :
  - B1 : verrou consultatif par dossier avant l'`ordre` des actes ;
  - A1 : cas de la seconde conjonction de `source_entiere` ;
  - A2 : promesse réécrite (« sans auteur sous le seul motif `majorite` ;
    l'âge revient au lot 3 ») ;
  - R2 : branche morte du jeton retirée ; R4 : adresse déclarée en
    minuscules ; R5 : rubrique 5 complétée ;
  - tests ajoutés : instants ignorés, pièce d'un autre titulaire,
    confirmation sans date, émancipation à la création.
  - La date du jugement d'émancipation n'est pas ajoutée : la date du
    constat suffit, comme au §6.
- Seconde contre-revue Codex (P2 seul, aucun P0/P1 ; les trois constats de
  la première passe levés) : motifs des TRUNCATE nommant la table ; retraits
  de déclaration et de constat notés « défense en profondeur » (l'isolement
  est porté par « seconde déclaration » et « second constat ») ; « né
  effacé » déjà noté non isolable. Atomicité de la migration écartée :
  Prisma envoie le fichier d'un bloc, exécuté en une transaction implicite.
- Seconde revue `wn-reviewer` (GO conditionnel, aucun bloquant), intégrée :
  - A1 : un auteur reconduit ne vaut ni confirmation ni correction — la
    date confirmée se pose une fois (la retirer d'abord), une seconde
    correction d'identité remet `identite_corrigee_le` à NULL ;
  - A2 : la suppression d'un titulaire (lot 3) prend le dossier `FOR KEY
    SHARE` d'abord, puis suit l'ordre de l'effacement (en-tête) ;
  - A3 : cas « titulaire supprimé, un acte le vise » sur la seule clé
    étrangère des actes ;
  - R3 : marge du jeton échu portée à 1 s ; R4 : rubrique 5, effacement
    sans auteur sous `majorite`.
- Deux choix de la session, à relire en revue :
  - un DELETE est refusé si le dossier survit, hors un titulaire sans acte
    (gardes différées, sur le patron de `contextes_prelevement`) ;
  - l'effacement nommé tolère les tables absentes jusqu'au constat, sur le
    patron de #2018. Cette tolérance est à retirer par le lot 3.
- Un retrait de confirmation, d'émancipation ou de déclaration d'adresse
  est admis par la base : il ne peut que ramener le dossier dans le
  circuit.

## Fichiers modifiés

- `web/prisma/schema.prisma` : cinq modèles et cinq relations inverses sur
  `Patient`, sans colonne neuve.
- `web/prisma/migrations/20261128120000_j3_mineurs_admission_v1/migration.sql`.
- `web/prisma/checks/j3_mineurs_admission_v1_negatif.sql` et sa ligne dans
  `.github/workflows/ci.yml`.
- `web/src/lib/patient/effacement.ts` et `effacement.test.ts`.
- `docs/DOSSIER_RGPD.md`, rubrique 5.
- `docs/claude/plan-journal/H79/2026-11-28-01-migration-j3-mineurs.md`,
  `changelog.d/2026-11-28-j3-mineurs-migration.md` et ce handoff.

## Validations exécutées

- `npx prisma validate` est vert. `wn-dev-db.sh --migrate` applique les
  150 migrations sur une base locale neuve.
- Le contrat négatif passe sur une base locale neuve (psql : « quatorze
  promesses tenues », et le dépôt hors READ COMMITTED est refusé).
- Mutations éprouvées : retirer le refus « jeton non consommé » fait rougir
  le cas 8 ; retirer le verrou des actes, ou reverrouiller la pièce d'un
  constat, fait rougir le cas 14 ; retirer « date déjà confirmée » ou
  « auteur reconduit » fait rougir les cas 2 et 4.
- Un banc Node (`decisions-numerotation.test.mjs`, hors lot) a échoué une
  fois dans T3 sans sortie lisible ; il passe seul, et la T3 suivante est
  verte.
- `vitest` (effacement et rubrique 5 : 39 tests) est vert, ainsi que
  `npm run check:rapide` et `npm run check`.
- T3 (`npm run test:worktree`) : voir la PR.

## Problèmes ouverts

- Pendant la fenêtre de release-db, aucun code ne lit les tables, et
  l'effacement les tolère absentes : aucune panne attendue.
- Pour le lot 4 : prendre le dossier `FOR KEY SHARE` AVANT de consommer
  le jeton (sinon, croisement avec l'effacement nommé).
- Pour les lots 3 et 4 : ne pas journaliser les erreurs brutes de Prisma
  (le DETAIL d'une violation cite adresse et nom du parent).
- Pour le lot 3 : l'auteur d'une suppression de titulaire (praticien du
  dossier) et l'âge d'un effacement sous `majorite` se vérifient dans le
  code, la base ne les tient pas. Un praticien qui corrige un champ peut
  poser l'autre pour la première fois dans la même écriture : il lui est
  alors attribué.
- Pour le lot 4 : la garde « auteur reconduit » est une convention
  d'appelant, pas une frontière de sécurité — la page ne passe jamais
  `identite_corrigee_par` ni `identite_corrigee_le`, et n'écrit nom et
  prénom que s'ils sont NULL.
- Question pour le lot 3 (à porter à la liste commune à sa prise) : une
  pièce effacée sous `depot_par_erreur` doit-elle défaire, à la lecture, le
  constat ou l'émancipation qui s'y appuyait ? La base garde le constat
  (§14 l'admet pour la clôture et la majorité).

## Prochaine action exacte

1. Lancer Codex P0 (`wn-codex-avis.mjs --mode revue`), puis
   `wn-reviewer`, pour un GO sur la tête. Ensuite :
   - ouvrir la PR ;
   - attendre `wn-attendre-ci` à 0, puis `wn-revue-pr-agent` à 0 ;
   - rendre un verdict par constat.
2. Merger, après la sonde et les étapes 7 bis et 7 ter. Ensuite :
   - suivre la release-db et sa sentinelle ;
   - faire le constat par conteneur (`migrate status`, cinq tables, RLS
     active) ;
   - écrire la ligne `WN_CONSTAT_RELEASE_DB run=<id>` sur la PR ;
   - passer le lot à `fait`.
3. Ouvrir ensuite `j3-mineurs-garde` (lot 3), qui retire la tolérance de
   l'effacement.

## Interdits encore actifs

- Ni la frise ni cg (H63).
- Aucune identité réelle, aucune métrique de dossier.
- Le 2B et les faits du contrat ne changent pas.
- Aucun mineur n'est admis, et la pause reste en service.
- Le drapeau `WN_CIRCUIT_MINEURS` ne s'allume dans aucun lot.
- L'AIPD ne se tient pas pour validée, et R2 n'est pas reposé.
- L'avis est cité comme « avis GPT », sans être recopié.
- Les points 1, 2, 3 et 5 des faits sont à écrire par le responsable, et
  pas dans ce lot.
- Aucun code consommateur avant le constat de la release-db.
