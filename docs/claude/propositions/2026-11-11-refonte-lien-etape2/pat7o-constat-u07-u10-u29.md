# PAT-7o — constat à l'écran de U07, U10 « Transmis au praticien » et U29 (2026-11-30)

Trois écrans du portail patient n'avaient pas été vus à l'écran après les lots
PAT-7 :

- les tuiles de U07 et le volet « Transmis au praticien » de U10, corrigés par
  PAT-7k (#2315) mais absents des fixtures de son constat (handoff
  `2026-11-24-0830-refonte-lien-pat7k-controles-natifs.md`, « Non vus ») ;
- la fiche remise U29 après le correctif du débordement de PAT-7n (#2412,
  handoff `2026-11-28-0832-refonte-lien-pat7n-restes.md`, « Problèmes
  ouverts »).

Ce document les mesure. Il ne décide rien et ne change aucun code. Il reprend
les étiquettes de [`pat7-constat-partiel.md`](pat7-constat-partiel.md) ([[D-125]]) :
*observé sur fixture*, *démontré dans le code*, *non vu*. Aucun constat ne dit
ce que vit un patient réel.

## 1. Méthode

- **Code servi.** Build de production local (`next start`) de `origin/main` à
  `47113600`, worktree neuf, `npm ci` et `npx prisma generate` joués avant.
- **Base.** Base locale du worktree, migrée et seedée (`scripts/wn-dev-db.sh
  --migrate --seed`). Seul drapeau allumé : `WN_FICHES_ASSIETTE_LECTURE`, pour
  U29, en local seulement.
- **États posés, fixtures seulement**, dans un spec local non versé :
  - Michel Dogné (`PAT_SEED_03`), U07 : entrée rejouée comme
    `portail-entree-decor.spec.ts` jusqu'à la première section de l'anamnèse
    qui porte des tuiles (« Variation récente du poids »), une tuile pressée,
    le focus clavier sur la voisine ; rien n'est validé, l'état est remis à
    zéro après la passe (`resetPortailState`) ;
  - Sophie Nicola (`PAT_SEED_01`), U10 : une assignation BDI
    (`creerAssignationQuestionnaire`), remplie et transmise par le parcours,
    puis le hub, volet fermé au focus, puis volet ouvert ; état remis à zéro
    après la passe ;
  - Sophie Nicola, U29 : `provisionFicheRemiseE2E`, défait par
    `cleanupFicheRemiseE2E` après la passe.
- **Largeurs.** Chromium bureau à 1 280, 320 et 195 px ; WebKit iPhone 13 à
  390, 320 et 195 px. axe-core (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`) à
  1 024 px et 390 px.
- **Mesures.** Styles calculés de chaque tuile et de chaque `summary` ;
  débordement de page (`scrollWidth - clientWidth`) et nœuds de texte qui
  dépassent la fenêtre, comme au constat des écrans non vus §1.
- **Une reprise.** À la première passe, la tuile pressée de U07 était mesurée
  dans la transition de couleur (`transition-colors`) : graisse et bord de
  2 px déjà posés, couleurs encore celles de la tuile au repos. U07 a été
  rejoué avec une attente de fin de transition. Ce sont ces mesures qui
  figurent ci-dessous.

## 2. Résultat par écran

| Écran | Planche | Mesuré à l'écran | Débordement | axe | Verdict |
|---|---|---|---|---|---|
| U07 tuiles | 48 px, 15 px, rayon 14 ; pressée bord pétrole 2 px sur fond teinté | 48 px de haut, 15 px en 500, rayon 14 px, bord 1 px `control-border` ; pressée : 15 px en 600, bord 2 px `#205b63`, fond `#205b63` à 10 %, texte pétrole ; focus : contour 3 px pétrole (Chromium) | 0 partout, 195 px compris | 0 | **sans écart** |
| U10 « Transmis au praticien » | volet à chevron, comme « Mon accompagnement » | en-tête 48 px, 15 px en 600, sans capitales, marqueur natif masqué, chevron à droite ; cadre de 14 px, bord 1 px ; mêmes mesures que « Mon accompagnement » ; anneau de focus 2 px pétrole ; l'en-tête passe sur deux lignes à 195 px (69 px de haut) | 0 partout | 0 | **sans écart** |
| U29 fiche remise | — (correctif de #2412) | le mot sans espace de la fixture se coupe dans la carte ; h1 unique « Fiche conseils de banc » ; aucun chiffre côté patient | **0 partout**, 195 px compris (371 et 554 px avant #2412) | 0 | **sans écart** |

Toutes les mesures sont *observées sur fixture*.

## 3. Remarques sans écart

- **Focus clavier sous WebKit (U07).** Le Tab ne s'arrête pas sur les tuiles
  sous iPhone 13 : c'est le comportement de WebKit pour les `<button>`, pas un
  défaut du portail. Sous Chromium, la tuile voisine reçoit le focus et son
  contour.
- **Références de code périmées.** `pat7-forme-transverse.md` (F5) décrit U07 et
  U10 avant PAT-7k : 44 px, 14 px, rayon 18, et `<summary>` natif en
  capitales. Le code de `origin/main` porte déjà la forme de la planche
  (`app/portail/[token]/page.tsx`, `ChampSimple` ; `PatientVolet`). Ce constat
  ferme ces deux lignes à l'écran.
- **Console.** Des réponses 503 sur des routes sous drapeau éteint en local,
  et sur le hub une réponse 404 du point de suivi (cas déjà traité par
  PAT-7d, [[D-488]] §7). Aucune n'affecte les trois écrans mesurés.
- **U40** (anneau des champs de date) : non repris ; aucune capture de ce lot
  ne contredit le constat de PAT-7n (2 px `#205b63`).

## 4. Suite

Aucun écart, donc aucun lot de correction. Toujours non couverts à PAT-7 :
lecteur d'écran réel et téléphone réel, comme au constat partiel §5.
