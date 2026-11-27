import { expect, test, type Page } from '@playwright/test';

import {
  RAQUEL,
  createEvent,
  futureDate,
  login,
  occurrenceCard,
  uniqueTitle,
} from './helpers';

async function ensureServiceWorker(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)))) {
    await page.reload();
  }
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, {
    timeout: 15_000,
  });
}

test.describe('Modo sin conexión', () => {
  test.skip(process.env['E2E_OFFLINE'] !== '1', 'Activa E2E_OFFLINE=1 contra producción');

  test('abre con caché, encola un estado y sincroniza al volver', async ({
    page,
    context,
  }) => {
    await login(page, RAQUEL);
    await page.goto('/agenda?filter=upcoming');

    const title = uniqueTitle('Offline estado');
    await createEvent(page, {
      title,
      type: 'Otro',
      participants: 'me',
      date: futureDate(14),
      time: '19:00',
    });
    await page.goto('/agenda?filter=upcoming');
    await expect(occurrenceCard(page, title)).toBeVisible();

    await ensureServiceWorker(page);
    await page.waitForFunction(() =>
      Boolean(localStorage.getItem('tandem.cache.couple')),
    );

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Agenda', exact: true })).toBeVisible();
    await expect(page.getByText('Sin conexión').first()).toBeVisible();
    await expect(occurrenceCard(page, title)).toBeVisible();

    const card = occurrenceCard(page, title);
    await card.getByRole('button', { name: `Marcar como completado ${title}` }).click();
    await expect(page.getByText(/Guardado sin conexión/).first()).toBeVisible();
    await expect(page.locator('.connection-banner')).toContainText('cambio pendiente');

    await context.setOffline(false);
    await expect(page.getByText(/sincronizado/i).first()).toBeVisible({ timeout: 20_000 });

    await page.goto('/agenda?filter=completed');
    await expect(occurrenceCard(page, title)).toBeVisible();
  });

  test('crea un evento sin conexión y lo sincroniza', async ({ page, context }) => {
    await login(page, RAQUEL);
    await page.goto('/agenda?filter=upcoming');
    await ensureServiceWorker(page);
    await page.waitForFunction(() =>
      Boolean(localStorage.getItem('tandem.cache.couple')),
    );
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByText('Sin conexión').first()).toBeVisible();

    const title = uniqueTitle('Offline crear');
    await page.goto(`/events/new?date=${futureDate(15)}`);
    await page.getByTestId('event-title').fill(title);
    await page.getByRole('button', { name: 'Solo yo' }).click();
    await page.getByRole('button', { name: 'Crear evento' }).click();
    await page.waitForURL('**/agenda');
    await expect(page.getByText('Pendiente de sincronizar').first()).toBeVisible();
    await expect(occurrenceCard(page, title)).toBeVisible();

    await context.setOffline(false);
    await expect(page.getByText(/sincronizado/i).first()).toBeVisible({ timeout: 20_000 });
    await page.goto('/agenda?filter=upcoming');
    await expect(occurrenceCard(page, title)).toBeVisible();
  });
});
