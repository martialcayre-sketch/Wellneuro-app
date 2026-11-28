### Le superviseur lit la protection de branche et les conflits de fusion (2026-11-28)

`scripts/wn-instantane-github.mjs` lit en REST les contextes requis de la
protection de `main` (`required_status_checks`, `checks[].context` et
`contexts`, comme `wn-attendre-ci`), et l'état de fusion de chaque PR ouverte
(`mergeable`, `mergeable_state`, lu sur `pulls/<n>` et relu une fois s'il
n'est pas encore calculé). Les checks de la tête notent l'état de chaque
contexte requis ; le repli `verify` ne sert plus qu'au diagnostic
(lot `superviseur-protection-fusion`).

`scripts/lib/superviseur.mjs` croise les deux dans les conditions d'examen.
Chaque contexte requis doit conclure `success`. Une liste illisible, vide ou
absente de l'instantané ne laisse aucune PR examinable et met le croisement
en mode dégradé. Une nouvelle condition `fusion` écarte une PR en conflit
(`mergeable` faux ou état `dirty`), ou dont l'état n'est pas encore calculé.
Le schéma de l'instantané reste `1` : les champs sont ajoutés, et le cockpit
qui le lit ne change pas. Lecture seule ; aucun outillage de merge touché.
Bancs : 7 cas neufs et 3 étendus, rouges sous cinq mutations.
