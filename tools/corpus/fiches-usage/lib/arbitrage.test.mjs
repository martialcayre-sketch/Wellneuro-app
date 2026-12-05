// L'arbitrage du responsable sur un refus de contre-lecture ([[D-501]] §22).
// Texte SYNTHÉTIQUE seulement ; aucun modèle appelé.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brouillonArbitre, ErreurArbitrage, traceArbitrage } from './arbitrage.mjs';

const RUBRIQUES = ['question', 'population', 'options'];
const REDIGE = { question: 'Texte Q ?', population: 'Texte P.', options: 'Texte O.' };
const PASSE = { ficheId: 'FU_TEST_P1', versionConsigne: 'fiche-usage-v99+0000000000000000', modeleRedaction: 'modele-a', modeleContreLecture: 'modele-b' };
const rapport = (exclusions, extra = {}) => ({ etape: 'contre-lecture et DC-03', ...PASSE, exclusions, redige: { ...REDIGE }, ...extra });
const refus = (id, motif = 'contre_lecture') => ({ id, motif, raison: 'raison synthétique' });
const OPTIONS = {
  ficheId: 'FU_TEST_P1',
  rubriquesAttendues: RUBRIQUES,
  rubriquesArbitrees: ['options'],
  versionConsigne: 'fiche-usage-v99+0000000000000000',
  modeleRedaction: 'modele-a',
  modeleContreLecture: 'modele-b',
  structureSha256: 'a'.repeat(64),
  date: '2026-11-30',
};

test('un refus de contre-lecture arbitré rend le brouillon, texte rédigé tel quel, et la trace', () => {
  const b = brouillonArbitre(rapport([refus('options')]), OPTIONS);
  assert.deepEqual(b.contenu, REDIGE);
  assert.deepEqual(Object.keys(b.contenu), RUBRIQUES);
  assert.equal(b.ficheId, 'FU_TEST_P1');
  assert.equal(b.modeleRedaction, 'modele-a');
  assert.equal(b.versionConsigne, OPTIONS.versionConsigne);
  assert.equal(b.modeleContreLecture, 'modele-b ; arbitrage du responsable 2026-11-30 : options');
});

test('la trace nomme toutes les rubriques arbitrées, triées', () => {
  const b = brouillonArbitre(rapport([refus('question'), refus('options')]), { ...OPTIONS, rubriquesArbitrees: ['question', 'options'] });
  assert.match(b.modeleContreLecture, /: options, question$/u);
  for (const date of ['30/11/2026', '2026-13-45', '2026-02-30', '2026-11-31', undefined]) {
    assert.throws(() => traceArbitrage('m', ['options'], date), ErreurArbitrage);
  }
  assert.match(traceArbitrage('m', ['options'], '2028-02-29'), /2028-02-29/u);
});

test('un échec technique ou un DC-03 négatif ne s\'arbitre pas', () => {
  for (const motif of ['contre_lecture_incomplete', 'dc03']) {
    assert.throws(() => brouillonArbitre(rapport([refus('options', motif)]), OPTIONS), /non arbitrable/u);
    assert.throws(() => brouillonArbitre(rapport([refus('options'), refus('options', motif)]), OPTIONS), /non arbitrable/u);
  }
});

test('l\'arbitrage couvre exactement les rubriques refusées', () => {
  assert.throws(() => brouillonArbitre(rapport([refus('options'), refus('question')]), OPTIONS), /ne nomme pas : question/u);
  assert.throws(
    () => brouillonArbitre(rapport([refus('options')]), { ...OPTIONS, rubriquesArbitrees: ['options', 'population'] }),
    /n'a pas refusée : population/u,
  );
  assert.throws(() => brouillonArbitre(rapport([refus('options')]), { ...OPTIONS, rubriquesArbitrees: [] }), /aucune rubrique/u);
  assert.throws(() => brouillonArbitre(rapport([]), OPTIONS), /rien à arbitrer/u);
});

test('un rapport d\'une autre étape, d\'une autre passe ou incomplet est refusé', () => {
  assert.throws(() => brouillonArbitre({ ...rapport([refus('options')]), etape: 'rédaction' }, OPTIONS), /seule « contre-lecture et DC-03 »/u);
  assert.throws(() => brouillonArbitre(rapport([refus('options')], { versionConsigne: 'fiche-usage-v1' }), OPTIONS), /versionConsigne/u);
  assert.throws(() => brouillonArbitre(rapport([refus('options')], { modeleContreLecture: 'autre' }), OPTIONS), /modeleContreLecture/u);
  const incomplet = rapport([refus('options')]);
  delete incomplet.redige.population;
  assert.throws(() => brouillonArbitre(incomplet, OPTIONS), /ne sont pas celles de la fiche/u);
  assert.throws(() => brouillonArbitre({ ...rapport([refus('options')]), redige: null }, OPTIONS), /absentes/u);
});

test('un rapport d\'une autre fiche est refusé', () => {
  assert.throws(() => brouillonArbitre(rapport([refus('options')], { ficheId: 'FU_TEST_P2' }), OPTIONS), /autre fiche/u);
});

test('un rapport sans sa passe exige qu\'on la déclare entière, égale à celle du brouillon', () => {
  const ancien = rapport([refus('options')]);
  for (const cle of ['ficheId', 'versionConsigne', 'modeleRedaction', 'modeleContreLecture']) delete ancien[cle];
  assert.throws(() => brouillonArbitre(ancien, OPTIONS), /versionConsigne de la passe absent/u);
  const { ficheId: _f, ...passe } = PASSE;
  assert.throws(() => brouillonArbitre(ancien, { ...OPTIONS, passeDeclaree: { ...passe, modeleRedaction: undefined } }), /modeleRedaction de la passe absent/u);
  assert.throws(() => brouillonArbitre(ancien, { ...OPTIONS, passeDeclaree: { ...passe, modeleContreLecture: 'autre' } }), /différent/u);
  assert.equal(brouillonArbitre(ancien, { ...OPTIONS, passeDeclaree: passe }).modeleContreLecture, 'modele-b ; arbitrage du responsable 2026-11-30 : options');
  // La passe portée par le rapport prime sur une déclaration.
  assert.throws(
    () => brouillonArbitre(rapport([refus('options')], { modeleRedaction: 'autre' }), { ...OPTIONS, passeDeclaree: passe }),
    /modeleRedaction de la passe différent/u,
  );
});
