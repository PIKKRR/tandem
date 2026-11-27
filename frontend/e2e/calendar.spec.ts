import { expect, test } from '@playwright/test';

import { RAQUEL, login } from './helpers';

test.describe('Calendario y tema', () => {
  test('cambia entre mes, semana y día', async ({ page }) => {
    await login(page, RAQUEL);
    await page.goto('/calendar');
    await expect(page.getByRole('heading', { name: 'Calendario' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Mes', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    await page.getByRole('tab', { name: 'Semana', exact: true }).click();
    await expect(page.locator('.week-grid')).toBeVisible();

    await page.getByRole('tab', { name: 'Día', exact: true }).click();
    await expect(page.locator('.day-view')).toBeVisible();
    await page.getByRole('button', { name: 'Hoy', exact: true }).click();
    await expect(page.locator('.day-view .eyebrow')).toHaveText('Hoy');
  });

  test('abre el editor desde un día del calendario', async ({ page }) => {
    await login(page, RAQUEL);
    await page.goto('/calendar');
    await page.locator('.day-cell').nth(18).click();
    await page.getByRole('button', { name: 'Ver día' }).click();
    await expect(page.locator('.day-view')).toBeVisible();
  });

  test('el botón de nuevo evento conserva el día seleccionado', async ({ page }) => {
    await login(page, RAQUEL);
    await page.goto('/calendar');
    const cell = page.locator('.day-cell[data-date]').nth(10);
    const selectedDate = await cell.getAttribute('data-date');
    await cell.click();
    await page.getByRole('link', { name: 'Nuevo evento' }).first().click();
    await expect(page.getByRole('heading', { name: 'Nuevo evento' })).toBeVisible();
    await expect(page.getByLabel('Fecha de inicio')).toHaveValue(selectedDate!);
  });

  test('añadir algo desde un día vacío abre el editor, no el detalle', async ({ page }) => {
    await login(page, RAQUEL);
    await page.goto('/calendar?view=month&date=2027-01-15');
    await expect(page.getByRole('link', { name: 'Añadir algo' })).toBeVisible();
    await page.getByRole('link', { name: 'Añadir algo' }).click();
    await expect(page.getByRole('heading', { name: 'Nuevo evento' })).toBeVisible();
    await expect(page.getByLabel('Fecha de inicio')).toHaveValue('2027-01-15');
  });

  test('alterna el tema claro y oscuro', async ({ page }) => {
    await login(page, RAQUEL);
    await page.goto('/settings');
    await page.getByRole('radio', { name: 'Oscuro' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('radio', { name: 'Claro' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.getByRole('radio', { name: 'Auto' }).click();
  });
});
