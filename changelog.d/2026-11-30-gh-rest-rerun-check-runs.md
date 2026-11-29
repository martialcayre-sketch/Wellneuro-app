### Check-runs relancés : le filtre `latest` constaté et gardé (2026-11-30)

La revue de #2287 laissait une question ouverte : quels check-runs rend
`filter=latest` après un « Re-run failed jobs » ? Constat REST, en lecture
seule, sur #2335 et #2341, deux PR réellement relancées (lot
`gh-rest-rerun-check-runs`). `latest`, le filtre par défaut que lisent
`wn-attendre-ci.mjs` et `wn-instantane-github.mjs`, rend un run par nom : le
relancé. `filter=all` rend en plus les `e2e` et `verify` en échec de la
première tentative. Les jobs verts sont recopiés dans la relance, avec les
mêmes dates et un id plus grand. La reconstruction `rollupDepuisRest`
(`scripts/lib/gh-rest.mjs`) est donc juste ; aucun code ne change.

Les bancs fixent ce constat. Lu en `latest`, `wn-attendre-ci` rend un vert ;
lu en `all`, il rendrait un rouge, parce que `agregerParNom` garde un échec
à dessein. Un garde refuse tout autre filtre sur les lectures de check-runs.
`resumerChecks` (instantané) départage les deux runs du même nom, quel que
soit l'ordre des pages. Les bancs échouent sous deux mutations.
