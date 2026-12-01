# Handoff — 2026-12-01 — Refonte Lien, PRA-6p : chargement de la fiche annoncé, restes de PRA-6o arbitrés

## Branche et état du dépôt

- Branche `claude/refonte-lien-pra6p-79e995`, worktree `.claude/worktrees/refonte-lien-pra6p-79e995`, créée sur `origin/main@47113600`, avancée par `--ff-only` à `17fae631` (#2423, documentation seule) avant le premier commit, sans commit propre (D-518).
- La session ne merge pas : l'intégrateur merge sur « prête @<sha> » (D-373, D-454, D-546).

## Objectif

Les trois restes de PRA-6o (handoff `2026-11-25-1810-refonte-lien-pra6o-titres-fiche.md`) : annonce du chargement de la fiche, taille du `h1` du nom, phases Suivi et Réévaluation vues à l'écran.

## Décisions prises

Réponses directes du responsable en session, le 2026-12-01 (liste commune) :

- `20261130-1419-d` : A — `role="status"` sur « Chargement de la fiche patient... », `aria-busy="true"` sur son bloc (titre compris). Texte inchangé, rien à inscrire dans D-488.
- `20261130-1420-d` : A — le nom reste à 20 px ; écart voulu (poste dense). Mesuré : 24 px = +4 px, 30 px = +8 px et nom sur deux lignes à 1 024 px ; à 1 440×900 la page défile déjà de 88 px ; 6 captures de la fiche auraient été à régénérer.
- `20261130-1421-d` : A — constat versé sans code. Suivi et Réévaluation vus sur les trois fixtures (Chromium 1 440 et 320 px, WebKit iPhone 13), deux états (épisode T0 confirmé ; puis priorité, version relue, validée pour diffusion à l'écran, un point J7 posé en base locale) : h1 → h2 → h3 (→ h4), axe `heading-order`, `page-has-heading-one`, `empty-heading` à 0. Constat : sans écart. Non vus : cycle à jalon J21 mesuré (le code n'y rend pas d'autre titre), point J7 saisi par le portail.

## Fichiers modifiés

- `web/src/components/FichePatientPanel.tsx` (retour `loading`).
- `web/src/components/FichePatientPanel.test.tsx` (deux tests, banc PRA-6o).
- `web/e2e/fiche-chargement-annonce.spec.ts` (nouveau : lecture retenue puis relâchée, axe sur l'attente).
- `changelog.d/2026-12-01-refonte-lien-pra6p-chargement-fiche.md`, ce handoff.

## Validations exécutées

- `npm ci`, `npx prisma generate` ; base locale du worktree (`wn-dev-db.sh --migrate --seed --demo`), fixtures seules ; sondes Playwright locales non versées (mesure du `h1`, phases).
- Vitest `FichePatientPanel.test.tsx` : 218 verts. Le test de l'attente rougit sans le correctif ; l'E2E aussi (Chromium).
- E2E neuf : vert Chromium et iPhone 13.
- T1 (`check:rapide`) vert ; T1 complet (`check`) vert.
- T2 (`test:worktree -- --fast`) vert en 10 min 46 s : Vitest 18 776, E2E 543 réussis, 49 sautés. Coordonné avec PAT-7o par le registre (lignes `20261201-1610-pra6p`, `20261201-1640-pra6p`).

## Problèmes ouverts

- Aucun dans le lot. À noter : sur les fixtures, la confirmation T0 n'est possible pour Sophie Nicola et Michel Dogné qu'après retrait (base locale) de leurs passations du seed, plus récentes que le rideau de `provisionnerDossierBiologie`.

## Prochaine action exacte

PR `--body-file`, `node scripts/wn-attendre-ci.mjs <N>` → 0, `node scripts/wn-revue-pr-agent.mjs <N>` → 0 sur la tête, verdict sur chaque commentaire en ligne, « prête @<sha> » à l'intégrateur ; renseigner `pr` des trois questions.

## Interdits encore actifs

- Aucun texte d'interface hors de D-488 ; tout décor par `LienDecor`.
- Ni route, ni drapeau, ni schéma, ni migration ; rien de clinique ; production en lecture seule.
- Jamais de merge par la session, pas d'auto-merge ; D-518.
