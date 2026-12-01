// Réception de PRA-6p (question 20261130-1419-d) : pendant que la fiche se
// lit, l'attente est annoncée — le message « Chargement de la fiche
// patient... » est un `status`, son bloc (titre « Fiche patient » compris) est
// `aria-busy` — et l'état « occupé » tombe dès que la fiche s'affiche.
//
// La lecture de la fiche (`/api/praticien/equilibre`) est RETENUE par le banc
// tant qu'il juge l'attente, puis relâchée vers le vrai serveur : l'état
// transitoire devient observable sans délai arbitraire. Patient fictif Sophie
// Nicola (PAT_SEED_01), en lecture seule.
import { test, expect, type Route } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { praticienSessionCookie } from './helpers/auth';

const PATIENT_ID = 'PAT_SEED_01';

test('fiche patient — le chargement est annoncé, puis le bloc n’est plus occupé', async ({ page, context }) => {
  await context.addCookies([await praticienSessionCookie()]);

  let relacher: () => Promise<void> = async () => {};
  const retenue = new Promise<void>(resolu => {
    void page.route('**/api/praticien/equilibre?**', async (route: Route) => {
      relacher = () => route.continue();
      resolu();
    });
  });

  await page.goto(`/dashboard/patients/${PATIENT_ID}`);
  await retenue;

  const statut = page.getByRole('status').filter({ hasText: 'Chargement de la fiche patient...' });
  await expect(statut).toBeVisible();
  const titre = page.getByRole('heading', { level: 1, name: 'Fiche patient' });
  await expect(titre).toBeVisible();
  // Le bloc occupé contient le titre ET le message : c'est lui qu'un lecteur
  // d'écran tient pour « en cours ».
  const bloc = page.locator('[aria-busy="true"]');
  await expect(bloc).toHaveCount(1);
  await expect(bloc.getByRole('heading', { level: 1, name: 'Fiche patient' })).toBeVisible();
  await expect(bloc.getByRole('status')).toHaveText('Chargement de la fiche patient...');

  // Deux passes : WCAG 2.1 A/AA, puis les trois règles de titres (hors WCAG,
  // `best-practice`) que juge la série PRA-6.
  for (const axe of [
    new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']),
    new AxeBuilder({ page }).withRules(['heading-order', 'page-has-heading-one', 'empty-heading']),
  ]) {
    const { violations } = await axe.analyze();
    expect(violations.map(v => `${v.id} : ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  }

  await relacher();
  const nom = page.getByRole('heading', { level: 1, name: 'Sophie Nicola' });
  await expect(nom).toBeVisible();
  await expect(statut).toHaveCount(0);
  // La fiche affichée n'est plus dans un bloc occupé.
  await expect(page.locator('[aria-busy="true"]').filter({ has: nom })).toHaveCount(0);
});
