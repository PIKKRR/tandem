import { expect, test } from '@playwright/test';

import { ANTONIO, RAQUEL, login } from './helpers';

test.describe('Autenticación', () => {
  test('Raquel entra, recuerda la sesión y puede cerrar sesión', async ({ page }) => {
    await login(page, RAQUEL);
    await expect(page.getByText('La agenda compartida')).toBeVisible();

    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'Ajustes' })).toBeVisible();
    await expect(page.locator('.account-value')).toHaveText('@raquel');
    await expect(page.locator('.couple-name')).toBeVisible();

    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cerrar sesión' }).click();
    await page.waitForURL('**/login');
    await expect(page.getByRole('heading', { name: 'Entrar en Telar' })).toBeVisible();
  });

  test('Antonio entra y ve el mismo espacio', async ({ page }) => {
    await login(page, ANTONIO);
    await page.goto('/settings');
    await expect(page.locator('.account-value')).toHaveText('@antonio');
    await expect(page.getByText('Raquel & Antonio', { exact: true }).first()).toBeVisible();
  });

  test('rechaza credenciales incorrectas', async ({ page }) => {
    await page.goto('/login');
    await page.getByTestId('login-username').fill('raquel');
    await page.getByTestId('login-password').fill('incorrecta');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('Usuario o contraseña incorrectos');
  });

  test('la sesión persiste al recargar', async ({ page }) => {
    await login(page, RAQUEL);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Agenda', exact: true })).toBeVisible();
  });
});
