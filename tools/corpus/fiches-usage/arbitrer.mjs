// LE BROUILLON D'UNE FICHE REFUSÉE, SUR ARBITRAGE DU RESPONSABLE ([[D-501]] §22)
// — sur le Mac, après `rediger.mjs`, avant `deposer.mjs`.
//
// Une fiche dont la contre-lecture a refusé une ou plusieurs rubriques n'a pas
// de brouillon. Quand le responsable juge ces refus mal fondés, ce script
// rebâtit le brouillon depuis le rapport de revue, texte rédigé tel quel :
// AUCUN modèle n'est appelé, rien n'est réécrit. Le cœur pur est
// `lib/arbitrage.mjs` (ce qui s'arbitre, ce qui refuse le rapport, la trace).
//
// Ce que le script rejoue, comme `rediger.mjs` : DC-03 sur CHAQUE rubrique,
// depuis le message que le rédacteur a reçu (mêmes claims, mêmes
// désignations), puis le contrat et le contrôle contre la structure, importés
// de `web/src`. La consigne est celle du jour, vérifiée par son empreinte ; un
// rapport qui ne porte pas sa passe (antérieur au §22) exige qu'on la déclare
// entière (`--passe-du-rapport <consigne>,<modèle rédacteur>,<modèle contre-lecteur>`),
// égale à celle du brouillon.
//
// Le brouillon ne vaut pas validation : il part par `deposer.mjs`, sur accord
// du responsable pour l'envoi, puis se valide à l'écran, rubrique par rubrique.
// Aucun texte ne sort vers le terminal : des comptes, des codes, des chemins.
//
//   node --env-file=web/.env.local --import ./tools/corpus/lib/register-alias.mjs \
//     tools/corpus/fiches-usage/arbitrer.mjs --fiche FU_… --rapport <revue.json> \
//     --rubriques <r>[,…] --date AAAA-MM-JJ --designations <fichier> [--claims <instantané>] \
//     [--passe-du-rapport <versionConsigne>,<modeleRedaction>,<modeleContreLecture>]

import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ErreurOutil, erreurSansTexte } from '../fiches/lib/assemblage.mjs';
import { CLAIMS_PAR_DEFAUT, chargerClaimsLocaux } from '../fiches/lib/entrees.mjs';
import { brouillonArbitre } from './lib/arbitrage.mjs';
import { consignesVerifiees } from './lib/consigne.mjs';
import { claimsDeLaFiche, designationsDeLaFiche, messageRedactionFiche, resumeSansTexte, sourcesDc03 } from './lib/preparation.mjs';

const { FICHES_USAGE_BESOIN2_V1, FICHES_USAGE_BESOIN2_SHA256, ficheDeLaStructure } = await import(
  '@/lib/fiches-usage/ficheUsageBesoin2V1'
);
const { lireBrouillonVersionUsage } = await import('@/lib/fiches-usage/contrat');
const { controlerVersionContreStructure } = await import('@/lib/fiches-usage/controle');
const { CLAIMS_SOUS_RESERVE_INDICATION } = await import('@/lib/fiches-usage/reserveIndication');
const { verifierDc03 } = await import('@/lib/bio-parcours/verifierDc03');

const SORTIES = path.join(os.homedir(), '.wellneuro', 'corpus', 'fiches-usage');
const MODELE_REDACTION = process.env.WN_FICHES_USAGE_CLAUDE_MODEL || 'claude-sonnet-5';
const MODELE_CONTRE_LECTURE = process.env.WN_FICHES_USAGE_OPENAI_MODEL || 'gpt-5.4';

function lireArguments() {
  const a = process.argv.slice(2);
  const o = { claims: CLAIMS_PAR_DEFAUT };
  const noms = {
    '--fiche': 'fiche',
    '--rapport': 'rapport',
    '--rubriques': 'rubriques',
    '--date': 'date',
    '--designations': 'designations',
    '--claims': 'claims',
    '--passe-du-rapport': 'passeDuRapport',
  };
  for (let i = 0; i < a.length; i++) {
    const nom = noms[a[i]];
    if (!nom) throw new ErreurOutil(`Argument inconnu : ${a[i]}`);
    const valeur = a[++i];
    if (valeur === undefined) throw new ErreurOutil(`${a[i - 1]} : valeur manquante.`);
    o[nom] = valeur;
  }
  for (const requis of ['fiche', 'rapport', 'rubriques', 'date', 'designations']) {
    if (!o[requis]) throw new ErreurOutil(`--${requis} est requis.`);
  }
  o.rubriques = o.rubriques.split(',').map(s => s.trim()).filter(Boolean);
  return o;
}

const horodatage = () => new Date().toISOString().replace(/[:.]/g, '-');

async function main() {
  const args = lireArguments();
  const fiche = ficheDeLaStructure(args.fiche, FICHES_USAGE_BESOIN2_V1);
  if (!fiche) throw new ErreurOutil(`${args.fiche} : fiche absente de la structure.`);
  // Le rapport vient du dossier de CETTE fiche, écrit par `rediger.mjs` : un
  // rapport pris ailleurs serait un texte dont la passe n'est pas connue.
  const dossier = path.join(SORTIES, args.fiche);
  const rapportPath = path.resolve(args.rapport);
  if (path.dirname(rapportPath) !== dossier || !rapportPath.endsWith('-revue.json')) {
    throw new ErreurOutil(`--rapport : un <horodatage>-revue.json du dossier ${dossier} est attendu.`);
  }
  // Un lien symbolique ferait passer le rapport d'une autre fiche pour celui-ci.
  if (!(await lstat(rapportPath)).isFile()) throw new ErreurOutil('--rapport : un fichier ordinaire est attendu, pas un lien.');
  const rapport = JSON.parse(await readFile(rapportPath, 'utf8'));
  const consignes = consignesVerifiees();
  let passeDeclaree;
  if (args.passeDuRapport) {
    const [versionConsigne, modeleRedaction, modeleContreLecture, ...reste] = args.passeDuRapport.split(',').map(s => s.trim());
    if (!versionConsigne || !modeleRedaction || !modeleContreLecture || reste.length > 0) {
      throw new ErreurOutil('--passe-du-rapport : <consigne>,<modèle rédacteur>,<modèle contre-lecteur> attendus.');
    }
    passeDeclaree = { versionConsigne, modeleRedaction, modeleContreLecture };
  }

  const brouillon = brouillonArbitre(rapport, {
    ficheId: args.fiche,
    rubriquesAttendues: fiche.rubriques,
    rubriquesArbitrees: args.rubriques,
    versionConsigne: consignes.versionConsigne,
    modeleRedaction: MODELE_REDACTION,
    modeleContreLecture: MODELE_CONTRE_LECTURE,
    structureSha256: FICHES_USAGE_BESOIN2_SHA256,
    date: args.date,
    passeDeclaree,
  });

  // DC-03 rejoué sur chaque rubrique, depuis le message du rédacteur.
  const designations = JSON.parse(await readFile(args.designations, 'utf8'));
  const { claims, empreintesFausses } = await chargerClaimsLocaux(args.claims);
  if (empreintesFausses.length > 0) console.log(`Instantané des claims : ${empreintesFausses.length} claim(s) écarté(s), empreinte fausse.`);
  const cites = claimsDeLaFiche(fiche, claims, CLAIMS_SOUS_RESERVE_INDICATION);
  const sources = sourcesDc03(messageRedactionFiche(fiche, cites, designationsDeLaFiche(fiche, designations)), cites);
  const dc03 = fiche.rubriques.filter(r => !verifierDc03(brouillon.contenu[r], sources).ok);
  if (dc03.length > 0) throw new ErreurOutil(`DC-03 négatif : ${dc03.join(', ')}.`);

  const lu = lireBrouillonVersionUsage(brouillon);
  const anomalies = controlerVersionContreStructure({ ...lu, rubriques: Object.keys(lu.contenu) });
  if (anomalies.length > 0) throw new ErreurOutil(`contrat et structure : ${[...new Set(anomalies.map(x => x.code))].join(', ')}.`);

  const h = horodatage();
  await mkdir(dossier, { recursive: true, mode: 0o700 });
  const ecrire = async (suffixe, donnees) => {
    const f = path.join(dossier, `${h}-${suffixe}.json`);
    await writeFile(f, `${JSON.stringify(donnees, null, 2)}\n`, { mode: 0o600 });
    return f;
  };
  await ecrire('arbitrage', {
    rapport: rapportPath,
    rubriques: [...args.rubriques].sort(),
    date: args.date,
    exclusions: rapport.exclusions,
  });
  const fichier = await ecrire('brouillon', lu);
  console.log(`Consigne ${consignes.versionConsigne} · arbitrage ${args.date} : ${[...args.rubriques].sort().join(', ')}`);
  console.log(`  ${args.fiche} : BROUILLON ARBITRÉ — ${JSON.stringify(resumeSansTexte(lu))} → ${fichier}`);
}

// Aucune erreur ne remonte jusqu'à Node, qui imprimerait son message.
await main().catch(e => {
  const message = e?.name === 'ErreurArbitrage' || e?.name === 'ErreurContratFicheUsage' ? e.message : erreurSansTexte(e);
  console.error(`Arrêt — ${message}`);
  process.exit(1);
});
