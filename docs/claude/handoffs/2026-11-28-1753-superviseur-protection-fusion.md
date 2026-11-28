# Handoff — superviseur-protection-fusion : l'instantané lit la protection de branche et l'état de fusion (2026-11-28)

## 1. Branche et état Git

- Branche `chore/superviseur-protection-fusion`, tirée d'`origin/main` à c7df2e1f (#2417) dans le worktree
  `.claude/worktrees/orch-ci`. La branche du lot clos (`chore/registres-reponses-controle`) n'a pas été avancée :
  le merge en squash l'a laissée avec un commit propre.
- Commit tardif, juste avant le push (D-518).
- Démarrage : `merge_fait` de #2417 (`20261128-1639-integrateur-D-2417`) et de #2415
  (`20261128-1630-integrateur-D-2415`) passés à `traite`. La ligne du carnet `registres-reponses-controle` est bien à
  `fait`. Le lot `superviseur-protection-fusion` (rang 99, voie Mac) a été pris au carnet le 2026-11-28 à 16:47Z.
- Boîte D : `20261128-0811-orchestrateur` (`besoins-recherche-g10`, réseau cloud) attend toujours un geste du
  responsable, laissé tel quel. `20261128-1437-orchestrateur` (`besoins-recherche-hierarchie`) est déjà `lu`. Sa PR #2415
  a été mergée depuis, mais les deux remarques PR-Agent qu'il signale n'ont pas reçu de suite connue : laissé au
  responsable.
- `reponses` : aucune ligne `envoyee` au démarrage.

## 2. Objectif

Fiche du carnet : `wn-instantane-github.mjs` lit en REST les contextes requis de la protection de branche et l'état
de fusion des PR ouvertes. `wn-superviseur.mjs` (par `scripts/lib/superviseur.mjs`) les croise dans ses constats.
Avant ce lot, seul le repli `verify` était lu, et les conflits pas du tout. Lecture seule, bancs, T1 seul.

## 3. Décisions prises

- **Le schéma reste `1`.** Les champs sont ajoutés (`contextes_requis` à la racine, `fusion` par PR ouverte), parce
  que le cockpit lit aussi l'instantané (collection `instantanes`) et que ce lot n'y touche pas. Un instantané qui n'a
  pas ces champs se lit « non lu », jamais vert.
- **Protection : la règle de `wn-attendre-ci`, rien d'ajouté.** La lecture porte sur
  `branches/main/protection/required_status_checks`, `checks[].context` plus `contexts`. Une liste illisible, vide ou
  absente ne laisse aucune PR examinable et met le croisement en mode dégradé. Chaque contexte requis doit conclure
  `success` (« un `skipped` ne vaut pas un CI » est gardé). `verify` reste noté en repli, pour le diagnostic seulement.
  Seule `main` est lue, puisque le superviseur exige déjà la base `main`.
- **Fusion : nouvelle condition `fusion`.** Une PR est en conflit si `mergeable` est faux ou l'état `dirty`, comme dans
  le `FUSION_IMPOSSIBLE` de `wn-attendre-ci`. `blocked` passe. Si `mergeable` vaut `null` (pas encore calculé), la PR
  n'est pas examinable, avec un motif qui dit de refaire l'instantané. L'état est lu sur `pulls/<n>` en premier, puis
  relu une fois après les autres lectures s'il valait `null`, sans attente ajoutée.
- Les conditions passent de six à huit dans le banc, `fusion` compris (le titre « les six » était déjà en retard d'une
  condition).

## 4. Fichiers modifiés

- `scripts/wn-instantane-github.mjs` : `contextesDeProtection`, `resumerFusion`, `resumerChecks(pages, contextes)`,
  lectures `protection de branche` et `état de fusion` dans `prendre`, champs `contextes_requis` et `fusion`.
- `scripts/lib/superviseur.mjs` : `lireInstantane` (rend `contextes`, ajoute le cas dégradé), `conditionsObservees(pr,
  contextes)` (CI par contextes requis, condition `fusion`), `superviser` (transmet les contextes).
- `scripts/wn-instantane-github.test.mjs`, `scripts/wn-superviseur.test.mjs` : fixtures complétées, 7 cas neufs et
  3 étendus.
- `docs/ROLES_MACHINES.md` (§ « Le superviseur rejoué ») ; `changelog.d/2026-11-28-superviseur-protection-fusion.md` ;
  ce handoff.

## 5. Validations exécutées

- `node --test` sur les bancs de l'instantané, du superviseur, de `wn-orchestrateur-passe` et de
  `scripts/lib/registres.test.mjs` : 101 sur 101.
- Cinq mutations, toutes rouges, fichiers restaurés à l'identique (`cmp`) : condition `fusion` toujours vraie,
  contextes remplacés par `verify`, cas dégradé sans protection retiré, relecture de fusion retirée, `mergeable` nul
  admis.
- Instantané réel, sans sondes, écrit dans le bloc-notes et jamais au dépôt : code 0, `contextes_requis` = `verify`,
  deux PR ouvertes lues `mergeable` vrai, état `clean`. Le point REST de la protection répond avec le jeton de la
  session.
- T1 complet (`npm run check`) : joué avant le commit, résultat dans la PR.

## 6. Problèmes ouverts

- Un contexte requis publié comme *statut* de commit (et non comme check-run) serait lu absent, parce que l'instantané
  ne lit que `check-runs`. Ce n'est pas le cas aujourd'hui (`verify` est un check-run). L'erreur irait vers le refus,
  jamais vers un faux vert.
- Restent hérités de la sortie du superviseur : l'identité n'est pas jugée, et la sortie est longue (le tri relève de L5a).
- Lots suivants de la file D : `gh-rest-rerun-check-runs` (rang 101, après celui-ci), `banc-codex-tmpdir-course`
  (131), `journal-erreur-routes-patient` (132).

## 7. Prochaine action exacte

1. T1 complet à 0, commit, push, PR (`--body-file`), `node scripts/wn-attendre-ci.mjs <N>` en fond.
2. `node scripts/wn-revue-pr-agent.mjs <N>` → 0, verdict pour chaque focus area. Relire ensuite la boîte D et les
   `reponses` de la file D. Puis « prête @<sha> » sur la PR et au registre (boîte `integrateur`), et le champ `pr` du
   lot. Plus aucune écriture sur la PR ensuite (D-546).
3. Lot suivant de la file D au carnet : `gh-rest-rerun-check-runs` (rang 101).

## 8. Interdits encore actifs

- Ni migration, ni schéma, ni clinique, ni donnée patient. Pas de `prisma format`.
- Rien d'édité dans `web/src/lib/clinical/`. Aucune écriture en production, aucun `workflow_dispatch` de `release-db`.
- Ne jamais supprimer une ligne des registres. Pas de compaction du journal (gel `D-372` §2).
- `orchestrateur/arret` : seule la parole du responsable le change.
- Aucune adresse de page privée dans le dépôt. Horodater en lisant l'heure système.
- Ne tuer aucun processus. Ne supprimer aucun reste de tmpdir sans accord.
- Aucun export des registres au dépôt, ni d'instantané : ils restent dans le bloc-notes.
- La question `20261125-1005-d` est répondue, mais son lot de cadrage n'est pas inscrit. C'est au responsable ou au
  guichet de l'inscrire.
