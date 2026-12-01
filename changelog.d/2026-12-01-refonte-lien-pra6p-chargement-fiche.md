### Refonte Lien, PRA-6p : le chargement de la fiche patient est annoncé aux lecteurs d'écran (2026-12-01)

Lot sur trois restes de PRA-6o, constatés à l'écran en local sur les
fixtures (Sophie Nicola, Jennifer Martin, Michel Dogné), puis arbitrés par
le responsable le 2026-12-01 : questions `20261130-1419-d` (A),
`20261130-1420-d` (A) et `20261130-1421-d` (A). Ni texte neuf, ni route, ni
garde, ni drapeau, ni schéma, ni règle clinique.

- **Pendant le chargement de la fiche**, le message « Chargement de la fiche
  patient... » est annoncé (`role="status"`), et son bloc, titre compris, est
  marqué occupé (`aria-busy`) jusqu'à l'affichage du dossier — comme
  l'attente de la synthèse. Le texte ne change pas.
- **Le nom du patient reste à 20 px** (autres écrans : 30 px) : écart voulu,
  le poste est dense. Mesuré : 30 px ajoutait 8 px de hauteur et passait le
  nom sur deux lignes à 1 024 px ; six captures de référence auraient été à
  refaire.
- **Phases Suivi et Réévaluation** : vues à l'écran (Chromium 1 440 et
  320 px, WebKit iPhone 13), épisode confirmé puis protocole diffusé et un
  point J7 ; aucun saut de titre, axe à 0. Constat versé, sans code.
- Bancs : deux tests Vitest (`FichePatientPanel.test.tsx`) et un E2E
  (`fiche-chargement-annonce.spec.ts`, lecture de la fiche retenue puis
  relâchée, axe sur l'état de chargement) ; le test de l'attente et l'E2E
  rougissent sans le correctif.
