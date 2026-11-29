### Mineurs : migration du circuit des 15-17 ans, cinq tables (D-572, lot 2) (2026-11-28)

Migration additive `j3_mineurs_admission_v1`, sans code consommateur :

- `admissions_mineurs` : une ligne par dossier, avec la date de naissance
  confirmée par le praticien, l'émancipation constatée sur copie du
  jugement et l'adresse que le jeune déclare être la sienne ;
- `titulaires_autorite_parentale` : l'adresse, l'identité et la qualité du
  parent, et le constat de son autorité sur une pièce déposée. Son nom se
  corrige par le praticien, et un titulaire sans acte se supprime ;
- `jetons_accord_parental` : le lien à usage unique de la page d'accord,
  dont seule l'empreinte est gardée ;
- `actes_accord_parental` : accord, opposition ou retrait, en ajout seul.
  Un accord ne vient que de la page, par un jeton consommé, et la page
  n'écrit pas de retrait ;
- `justificatifs_mineurs` : la copie d'une pièce. Son effacement vide le
  contenu et garde la ligne.

Les instants sont posés par la base, et l'auteur est le praticien du
dossier. Seul l'effacement du dossier supprime, hors un titulaire sans
acte. Les tables sont en RLS
deny-all, avec un contrat SQL négatif. La rubrique 5 du dossier RGPD les
déclare. Aucun mineur n'est admis, et `WN_CIRCUIT_MINEURS` reste éteint.
