import { expect, test } from '@playwright/test';

import { RAQUEL, login } from './helpers';

test.describe('Móvil', () => {
  test('la navegación inferior funciona y no hay desbordamiento horizontal', async ({ page }) => {
    await login(page, RAQUEL);
    const bottomNav = page.locator('.bottom-nav');
    await expect(bottomNav).toBeVisible();
    await bottomNav.getByRole('link', { name: 'Calendario' }).click();
    await expect(page.getByRole('heading', { name: 'Calendario' })).toBeVisible();
    await bottomNav.getByRole('link', { name: 'Ajustes' }).click();
    await expect(page.getByRole('heading', { name: 'Ajustes' })).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBe(false);
  });

  test('el botón + de la barra inferior respeta el día del calendario', async ({ page }) => {
    await login(page, RAQUEL);
    await page.goto('/calendar?view=month&date=2027-03-12');
    await page.locator('.day-cell[data-date="2027-03-12"]').click();
    await page.locator('.bottom-add').click();
    await expect(page.getByRole('heading', { name: 'Nuevo evento' })).toBeVisible();
    await expect(page.getByLabel('Fecha de inicio')).toHaveValue('2027-03-12');
  });

  test('el editor es usable a 390 px', async ({ page }) => {
    await login(page, RAQUEL);
    await page.goto('/events/new');
    await expect(page.getByTestId('event-title')).toBeVisible();
    await page.getByTestId('event-title').fill('Evento móvil');
    await expect(page.getByRole('button', { name: 'Crear evento' })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBe(false);
  });
});
