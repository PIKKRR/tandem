import { expect, test } from '@playwright/test';

import { RAQUEL, login } from './helpers';

test.describe('Avatar', () => {
  test('sube una imagen y la muestra en el perfil', async ({ page }) => {
    await login(page, RAQUEL);
    await page.goto('/settings');

    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );
    await page.locator('input[type="file"]').setInputFiles({
      name: 'avatar.png',
      mimeType: 'image/png',
      buffer: png,
    });

    await expect(page.getByText('Avatar actualizado')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.profile-preview img')).toBeVisible();

    await page.getByRole('button', { name: 'Quitar foto' }).click();
    await expect(page.getByText('Avatar eliminado')).toBeVisible({ timeout: 15_000 });
  });
});
