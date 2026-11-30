# Handoff — 2026-11-30 — Recouvrement du Nijmegen avec les besoins 4 et 9 (lot besoins-constat-nijmegen-besoins-4-9, file D) — bloqué

## 1. Branche et état Git

- Branche `claude/clever-mayer-fy5la7` (passe cloud de l'orchestrateur
  `20261130-0908-orch`), partie d'`origin/main` (`bb90bf92`).
- Un seul commit : ce handoff. Aucune PR : le lot est rangé `bloque`, il
  n'y a pas de livrable à relire.

## 2. Objectif

Rendre, dans `docs/claude/besoins/`, le constat en identifiants du
recouvrement entre les items du questionnaire de Nijmegen et les items
servis aux besoins 4 et 9 (point ouvert de [[D-566]] §6.1, repris sans
être traité par le lot 138). Les items du Nijmegen devaient se lire au
texte intégral PMC de PMID 27730128.

## 3. Décisions prises

- Lot pris par la passe `20261130-0908-orch` : intention
  `besoins-constat-nijmegen-besoins-4-9--v1`, prise à 08:09Z. Revérifié à
  la prise : document seul, P2, aucune catégorie fermée au cloud par
  `D-540` §3.
- **Le lot bute sur sa source.** Le texte intégral PMC de PMID 27730128
  (PMC5005127, DOI 10.1183/23120541.00001-2015, éditorial des auteurs de
  l'instrument, 2015) a été lu en entier, au format JATS
  (`efetch db=pmc`). Il dit que le questionnaire compte seize items et
  que leur somme recoupe stress, respiration et anxiété. **Il n'énumère
  pas les items.** Sa seule figure (`F1`) est un graphique de scores
  moyens. L'article n'a ni tableau, ni annexe, ni matériel
  supplémentaire. Le PDF de PMC rend une page HTML au réseau cloud ; le
  JATS porte le même corps.
- Aucune autre source n'a été cherchée pour les items. Ce serait choisir
  une version de l'instrument que le lot ne nomme pas. Le titre du lot
  dit aussi : « si un rapprochement exigerait de reproduire un item,
  ranger bloque ». Aucun rapprochement n'a été esquissé.

## 4. Fichiers modifiés

- Ce handoff seulement. Aucun document de constat, aucun fragment
  `changelog.d/` : rien n'est livré.

## 5. Validations exécutées

- Crochets actifs à l'amorçage : l'écriture de `.env.sonde-crochet` a été
  refusée.
- `node scripts/wn-orchestrateur-passe.mjs` → `0` (`prendre`, ce lot).
- Relu sur `origin/main` (`bb90bf92`), côté code :
  `web/src/lib/equilibre/constants.ts:370-372`. Le besoin 4 lit `Q_GAS_01`
  et `Q_INF_01`, par leurs totaux.
  `web/src/lib/equilibre/constants.ts:409-410`. Le besoin 9 lit
  `Q_STR_02` (PSS-10) seul. Dans le même bloc de commentaires, `Q_STR_01`
  et `Q_STR_03` restent des repères, hors calcul ([[D-541]] §5.1).
- Rien n'a été comparé item par item.
- `npm run check` n'a pas été joué : aucun fichier de code, de
  documentation de référence ou de changelog n'a été touché.

## 6. Problèmes ouverts

- **Question au responsable** (portée aussi par le champ `questions` du
  lot). Quelle source fait foi pour les seize items du Nijmegen ?
  (a) La publication d'origine de l'instrument, lue au Mac, puisqu'elle
  n'est pas en accès ouvert. (b) Une autre source en accès ouvert, que le
  responsable désigne. (c) Le constat se limite aux identifiants servis
  aux besoins 4 et 9, sans confronter les items.
  Quelle que soit la réponse : le constat ne reproduit aucun item.
- Il faut aussi trancher le périmètre « items servis » du besoin 9. Il
  peut s'arrêter à la PSS-10, seule au calcul, ou inclure aussi les
  repères `Q_STR_01` et `Q_STR_03`. [[D-566]] §2 parle d'« un item de
  soupir servi au besoin 9 ». Elle a été écrite après [[D-541]] §5.1 :
  « servi » n'y veut donc pas forcément dire « au calcul ».
- Messages de la boîte `D` : deux lignes `emis` lues et passées à
  `traite` (`20261130-0035-integrateur-D-2421`,
  `20261130-0710-orchestrateur`). Elles ne demandaient aucun geste.

## 7. Prochaine action exacte

1. Le responsable répond à la question du §6 et débloque le lot (le lot
   reste `bloque` jusque-là ; aucune passe ne le reprend seule).
2. La session qui le reprend lit les items à la source désignée. Elle
   relit les items de `Q_GAS_01`, `Q_INF_01` et `Q_STR_02` (et des
   repères, selon la réponse) dans `web/src/lib/questions.ts`. Elle écrit
   le constat en identifiants dans `docs/claude/besoins/`, joue
   `npm run check`, puis ouvre la PR.

## 8. Interdits encore actifs

- Aucun item reproduit, aucune valeur, aucun seuil ([[D-566]], forme
  opaque [[D-251]] §4).
- Hors périmètre : tout code, le guide, les registres, toute décision de
  rapprochement de construit (geste du responsable).
- Passe cloud : jamais de merge, de release-db, de signature, de réponse
  à une question ni de second lot ; pas de T2 ni de T3.
