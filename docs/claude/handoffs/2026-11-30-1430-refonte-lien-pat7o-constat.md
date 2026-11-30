# Handoff — 2026-11-30 — Refonte Lien / Empreinte, PAT-7o : constat de U07, U10 et U29

## Branche et état du dépôt

- Branche `claude/refonte-lien-pat7o-9d31ba`, worktree `.claude/worktrees/refonte-lien-pat7o-9d31ba`,
  partie de `origin/main` `47113600` (#2422). `npm ci` et `npx prisma generate` joués avant tout test.
- Une PR de doc. La session ne merge pas : elle déclare « prête @<sha> » à l'intégrateur.

## Objectif

Voir à l'écran trois écrans du portail patient jamais vus après les lots PAT-7 : les tuiles de U07,
le volet « Transmis au praticien » de U10 (corrigés par PAT-7k, #2315, non vus faute de fixture) et
la fiche remise U29 après le correctif de débordement de PAT-7n (#2412).

## Décisions prises

- Aucun écart constaté : aucune question posée au responsable, aucun code modifié. Le constat est
  versé en document, comme le prévoit la consigne du lot.
- Les références de `pat7-forme-transverse.md` (F5 : 44 px, 14 px, rayon 18 ; `<summary>` en
  capitales) décrivaient le code d'avant PAT-7k ; le constat le dit, sans réécrire ce document.
- U40 non repris : aucune capture ne contredit PAT-7n.

## Fichiers modifiés

- `docs/claude/propositions/2026-11-11-refonte-lien-etape2/pat7o-constat-u07-u10-u29.md` (constat).
- `changelog.d/2026-11-30-refonte-lien-pat7o-constat.md` et ce handoff.

## Validations exécutées

- Constat local, build de production de `47113600`, base du worktree migrée et seedée, drapeau
  `WN_FICHES_ASSIETTE_LECTURE` allumé en local seulement ; fixtures Michel Dogné (U07) et Sophie
  Nicola (U10, U29), états défaits après la passe. Chromium 1 280 / 320 / 195 px, WebKit iPhone 13
  390 / 320 / 195 px : 8 passés, puis U07 rejoué seul (2 passés) avec attente de fin de transition.
  - U07 : 48 px, 15 px, rayon 14 ; pressée bord 2 px `#205b63`, fond teinté, 600 ; débordement 0.
  - U10 : en-tête 48 px, 15 px en 600, chevron, sans capitales, cadre 14 px ; anneau 2 px ; 0.
  - U29 : débordement 0, 195 px compris ; mot long coupé dans la carte.
  - axe : 0 violation sur les trois écrans, bureau et iPhone.
- Spec de constat non versé (dossier de notes partagé, `pat7-outillage/pat7o.local.spec.ts`).
- T1 (`check:rapide`) : 0 ; T1 complet (`npm run check`) : 0. Pas de T2 : aucun code touché.

## Problèmes ouverts

- Console locale : 503 sur des routes sous drapeau éteint, 404 du point de suivi au hub (PAT-7d,
  D-488 §7). Hors périmètre.
- Toujours non couverts à PAT-7 : lecteur d'écran réel, téléphone réel.

## Prochaine action exacte

`node scripts/wn-attendre-ci.mjs <N>` → 0, `node scripts/wn-revue-pr-agent.mjs <N>` → 0, verdict sur
chaque commentaire, puis « prête @<sha> » à l'intégrateur.

## Interdits encore actifs

- Jamais de merge par la session ; jamais d'auto-merge.
- Aucun texte d'interface hors D-488 ; aucun décor hors `LienDecor`.
- Aucun drapeau, aucune migration, rien de clinique ; production en lecture seule.
- Jamais de nom ni d'e-mail de patient réel dans le dépôt ; seeds et E2E jamais sur un dossier réel.
- Jamais deux T2 à la fois sur le Mac ; l'outillage de mesure local n'est pas versé.
