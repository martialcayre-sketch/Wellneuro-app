# Handoff — gh-rest-rerun-check-runs : le filtre `latest` des check-runs après une relance (2026-11-30)

## 1. Branche et état Git

- Branche `chore/gh-rest-rerun-check-runs`, tirée d'`origin/main` à 85360001 (#2419), dans le worktree
  `.claude/worktrees/orch-ci`. La branche du lot clos (`chore/superviseur-protection-fusion`) n'a pas été avancée : le
  merge en squash de #2418 lui a laissé un commit propre.
- Commit tardif, juste avant le push (D-518).
- Démarrage : `merge_fait` de #2418 (`20261128-1824-integrateur-D-2418`) et le message `20261128-1909-orchestrateur`
  (le lot part au Mac) sont passés à `traite`. L'hygiène `20261129-0710-orchestrateur` est passée à `lu`. La ligne du
  carnet `superviseur-protection-fusion` est bien à `fait`. Le lot `gh-rest-rerun-check-runs` (rang 101, `apres`
  satisfait) a été pris au carnet le 2026-11-29 à 23:01Z.
- Boîte D : le message `20261128-0811-orchestrateur` (`besoins-recherche-g10`) attend toujours un geste du responsable.
  Il est laissé tel quel. `reponses` : aucune ligne `envoyee`.

## 2. Objectif

Trancher la question ouverte de la revue de #2287, notée au handoff `2026-11-20-2001-orchestrateur-mise-en-service.md`
§5 : que rend `filter=latest` des check-runs après un « Re-run failed jobs » ? Faire le constat en REST sur une PR
réellement relancée. Ajouter le banc de `resumerChecks` avec deux runs du même nom. Corriger la reconstruction
seulement si le constat la prend en défaut. T1 seul.

## 3. Décisions prises

- **Constat (lecture seule, le 2026-11-29).** Les PR #2335 et #2341 sont deux PR relancées, signalées par
  `20261125-1300-b`. Leurs têtes ont été lues en `filter=latest`, en `filter=all` et sans filtre :
  - `latest`, qui est aussi la réponse sans filtre, rend 6 runs, un par nom : ceux de la relance, tous verts ;
  - `all` rend 10 runs. On y retrouve en plus les `e2e` et `verify` en `failure` de la première tentative, et les
    copies des jobs verts ;
  - dans la relance, les jobs verts (`controles`, `typage-tests`) sont recopiés avec les mêmes `started_at` et
    `completed_at`, sous un id plus grand. `latest` retient donc le dernier run créé, pas la date la plus récente.
- **Aucune correction de code.** Le constat ne prend pas la reconstruction en défaut : `rollupDepuisRest` et les deux
  chemins appelants lisent le filtre par défaut, et ce filtre rend bien le run relancé. Le commentaire de
  `rollupDepuisRest` porte maintenant ce constat et la dépendance au filtre.
- **Le filtre est gardé par un banc.** `agregerParNom` (`wn-attendre-ci.mjs`) garde un échec à dessein : lue en `all`,
  une PR relancée au vert serait rouge. Un garde de source refuse donc tout `filter=` autre que `latest` sur les
  lectures de check-runs de `wn-attendre-ci.mjs` et de `wn-instantane-github.mjs`.
- Je n'ai pas figé dans un banc de `wn-attendre-ci` le comportement pendant une relance (voir § 6) : ce lot ne touche
  pas aux codes d'attente.

## 4. Fichiers modifiés

- `scripts/lib/gh-rest.mjs` : commentaire de `rollupDepuisRest`, rien d'autre.
- `scripts/lib/gh-rest.test.mjs` : forme de la relance relevée sur #2335 (ids réduits). Deux tests : `latest` donne
  le vert, `all` donne l'échec ; puis le garde de source sur le filtre.
- `scripts/wn-instantane-github.test.mjs` : un test de `resumerChecks` avec deux runs du même nom, dans trois ordres de
  pages, plus l'état pendant la relance.
- `changelog.d/2026-11-30-gh-rest-rerun-check-runs.md` ; ce handoff.

## 5. Validations exécutées

- `node --test` sur les bancs `gh-rest`, `wn-instantane-github`, `wn-attendre-ci` et `wn-superviseur` : 123 sur 123.
- Deux mutations, rouges toutes les deux, avec les fichiers restaurés à l'identique (`cmp`) :
  - lecture de `wn-attendre-ci` passée en `&filter=all` : le garde rougit ;
  - `plusRecent` inversé sur les dates : le test de relance rougit.
- Constat REST réel : lecture seule, sorties gardées dans le bloc-notes de la session, jamais au dépôt.
- T1 complet (`npm run check`) : code 0 (1399 tests, 0 échec, 1 sauté), après `npx prisma generate` (client du worktree antérieur à #2419).

## 6. Problèmes ouverts

- **Pendant une relance, `wn-attendre-ci` rend un échec et pas une attente.** GitHub ne recrée `verify` qu'à la fin
  d'`e2e`, puisque `verify` déclare `needs`. Pendant toute la relance, l'ancien `verify` en échec reste donc le seul
  `verify` de la tête, quel que soit le filtre. `wn-attendre-ci <N>` lancé à ce moment sort en `1` (« Ne pas
  merger ») alors qu'`e2e` tourne encore. Le constat le montre sur #2335 : l'ancien `verify` a fini à 10:50:39Z et le
  nouveau a été créé à 11:04:27Z. L'erreur va vers le refus, jamais vers un faux vert. La correction (attendre quand
  un job de la même suite est relancé en cours) touche aux codes d'attente, ce que la fiche exclut. C'est un lot
  candidat, à inscrire seulement sur la parole du responsable. L'instantané montre la même chose (`verify: failure`,
  `e2e: en_cours`), ce qui est juste pour une photographie.
- Le constat porte sur « Re-run failed jobs ». « Re-run all jobs » et la relance d'un seul job n'ont pas été observés.
- Hérité : un contexte requis publié comme statut de commit serait lu absent par l'instantané (handoff
  `2026-11-28-1753-superviseur-protection-fusion.md` § 6).

## 7. Prochaine action exacte

1. T1 complet à 0, commit, push, PR (`--body-file`), puis `node scripts/wn-attendre-ci.mjs <N>` en fond.
2. `node scripts/wn-revue-pr-agent.mjs <N>` → 0, et un verdict pour chaque focus area. Relire la boîte D et les
   `reponses`. Puis déclarer « prête @<sha> » sur la PR et au registre (boîte `integrateur`), et remplir le champ `pr`
   du lot. Plus aucune écriture sur la PR ensuite (D-546).
3. Lot suivant de la file D au carnet : `banc-codex-tmpdir-course` (rang 131).

## 8. Interdits encore actifs

Ni migration, ni schéma, ni clinique, ni donnée patient. Pas de `prisma format`. Rien dans `web/src/lib/clinical/`.
Aucune écriture en production, aucun `workflow_dispatch` de release-db. Aucune écriture GitHub hors de la PR du lot (ni
relance de run, ni commentaire ailleurs). Aucune ligne de registre supprimée. Pas de compaction du journal.
`orchestrateur/arret` inchangé. Aucune adresse de page privée dans le dépôt. Aucun export des registres ni
d'instantané au dépôt. Horodater par l'heure système. Ne tuer aucun processus. Ne supprimer aucun reste de tmpdir sans
accord.
