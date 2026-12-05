# Handoff — F05, zinc : essai v16, P8 validée, arbitrage de P3 (2026-12-05)

## Branche et état Git

- Branche `f05-essai-zinc-v16` du worktree `b-besoin4-decision-guide`, tirée
  d'`origin/main` après le merge de #2396 (v16, `a43cac11`), avancée par
  `--ff-only`. Outil hors ligne, banc, documentation ; aucune base touchée.

## Objectif

Préalable de `D-558` §10 : textes validés de `FU_ZINC_P1` et `P2`. Essai
unique v16 des cinq fiches restantes ; dépôt des acceptées ; arbitrage du
responsable sur le refus de « options » de P3.

## Décisions prises

- Dépôt de `FU_ZINC_P8` autorisé (« Déposer P8 »), puis P8 validée à
  l'écran par le responsable (« p8 signé », 2026-11-28).
- P3 : refus de « options » mal fondé (« P3 ok pour sources de zinc »,
  2026-11-28) ; rejeu unique choisi, refusé sur « argument_preference » ;
  puis brouillon depuis le rapport choisi (2026-11-30) : `D-501` §22.

## Fichiers modifiés

- `tools/corpus/fiches-usage/arbitrer.mjs`, `lib/arbitrage.mjs`,
  `lib/arbitrage.test.mjs` (nouveaux) ; `rediger.mjs` (le rapport de revue
  porte sa fiche, sa consigne et ses modèles) ; `README.md`
- `docs/decisions/D-501.md` (§22)
- `docs/claude/plan-journal/F05/2026-11-28-01-textes-zinc-essai-v16-p8-validee.md`,
  `2026-11-30-01-textes-zinc-p3-arbitrage-refus.md`
- `changelog.d/2026-11-30-d501-arbitrage-refus-contre-lecture.md`
- ce handoff

## Validations exécutées

- Essai v16 (`fiche-usage-v16+0fc7a23664e0833d`) : 1/5 (P8) ; rapports
  hors dépôt sous `~/.wellneuro/`.
- P8 : `--validate` conforme ; dépôt version 1 ; constat `one-off-7178`
  (4 rubriques, empreintes égales au brouillon, 0 acte) ; constat
  `one-off-8941` après validation (4 actes `validee`, relecture intégrale,
  empreintes égales au texte de la version).
- Rejeu unique de P3 : refusé (« argument_preference »).
- Bancs de l'outil : 48/48 (7 nouveaux pour l'arbitrage).
- Contre-revue Codex P0 : P1 (origine de la fiche) et P2 (modèles d'un
  rapport ancien), corrigés ; contre-passe : un P1 résiduel (rapport
  ancien copié à la main), écarté avec motif au §22.
- `arbitrer.mjs` sur le rapport du premier essai v16 de P3 : brouillon
  local conforme (`deposer.mjs --validate`), rubriques égales au rapport.
  Brouillon d'essai daté du 2026-11-30 : à refaire, date de l'arbitrage
  sur le fond 2026-11-28, avant le dépôt.

## Problèmes ouverts

- P1 : « question » (réserve de statut intégrée), « interpretations ».
- P2 : « preanalytique_contexte », « interpretations ».
- P6 : « question », « options » (arbitrage à part), « precautions » (la
  contre-lecture demande des restrictions que le §20 interdit d'écrire).
- La v16 ne fixe pas la formule de la réserve de statut de la « question ».
- Fer P2 et P6 : arbitrage distinct.

## Prochaine action exacte

Après le merge : `arbitrer.mjs` sur P3 (`--rubriques options --date
2026-11-28 --passe-du-rapport fiche-usage-v16+0fc7a23664e0833d,claude-sonnet-5,gpt-5.4`), `--validate`, accord du responsable pour l'envoi, dépôt,
constat par conteneur, validation à l'écran. Puis l'arbitrage de P1, P2, P6.

## Interdits encore actifs

- Aucune signature ni validation clinique à la place du responsable ; aucun
  avis collé pris pour son accord.
- Aucune écriture en production sans accord pour chaque envoi ; lecture par
  `scalingo run -d` seulement.
- Aucun texte de fiche, de claim ni libellé au dépôt public (`D-251` §4).
- Pas de rejeu ni d'arbitrage sans le responsable.
- Ne pas toucher au worktree `file-d1-suite` ; aucun autre lot sans accord.
- Avant tout script d'édition : `git fetch` puis `git log HEAD..origin/main`
  vide.
