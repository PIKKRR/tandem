import { expect, test } from '@playwright/test';

import {
  ANTONIO,
  RAQUEL,
  createEvent,
  futureDate,
  login,
  occurrenceCard,
  openAgenda,
  uniqueTitle,
} from './helpers';

test.describe('Eventos y estados compartidos', () => {
  test('crea un evento individual, lo pospone y lo completa', async ({ page }) => {
    await login(page, RAQUEL);
    const title = uniqueTitle('Prueba individual');
    const eventId = await createEvent(page, {
      title,
      type: 'Cita',
      participants: 'me',
      date: futureDate(9),
      time: '10:30',
    });

    await page.goto(`/events/${eventId}`);
    const card = page.locator('app-occurrence-card').first();
    await expect(card).toContainText(title);

    await card.getByRole('button', { name: `Posponer ${title}` }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('heading', { name: 'Posponer' })).toBeVisible();
    await sheet.getByRole('button', { name: /15 min/ }).click();
    await expect(page.getByText(/Pospuesto hasta las/).first()).toBeVisible();

    const refreshed = page.locator('app-occurrence-card').first();
    await refreshed.getByRole('button', { name: `Marcar como completado ${title}` }).click();
    await expect(page.getByText('Completado').first()).toBeVisible();
    await expect(page.getByText('Marcado como completado')).toBeVisible();
  });

  test('un evento compartido pasa a completado solo cuando lo marcan los dos', async ({
    browser,
  }) => {
    const raquelContext = await browser.newContext();
    const raquelPage = await raquelContext.newPage();
    await login(raquelPage, RAQUEL);

    const title = uniqueTitle('Prueba compartida');
    const eventId = await createEvent(raquelPage, {
      title,
      type: 'Medicamento',
      participants: 'both',
      date: futureDate(10),
      time: '09:00',
    });

    await raquelPage.goto(`/events/${eventId}`);
    let card = raquelPage.locator('app-occurrence-card').first();
    await card.getByRole('button', { name: `Marcar como completado ${title}` }).click();
    await expect(raquelPage.getByText('En curso').first()).toBeVisible();

    const antonioContext = await browser.newContext();
    const antonioPage = await antonioContext.newPage();
    await login(antonioPage, ANTONIO);
    await openAgenda(antonioPage);
    const antonioCard = occurrenceCard(antonioPage, title);
    await antonioCard.getByRole('link', { name: title }).click();
    await antonioPage.waitForURL(`**/events/${eventId}**`);

    card = antonioPage.locator('app-occurrence-card').first();
    await card.getByRole('button', { name: `Marcar como completado ${title}` }).click();
    await expect(antonioPage.getByText('Completado').first()).toBeVisible();

    await raquelPage.goto(`/agenda?filter=completed`);
    await expect(raquelPage.locator('app-occurrence-card').filter({ hasText: title })).toBeVisible();

    await raquelContext.close();
    await antonioContext.close();
  });

  test('los cambios se reflejan en tiempo real entre los dos dispositivos', async ({
    browser,
  }) => {
    const raquelContext = await browser.newContext();
    const antonioContext = await browser.newContext();
    const raquelPage = await raquelContext.newPage();
    const antonioPage = await antonioContext.newPage();
    await login(raquelPage, RAQUEL);
    await login(antonioPage, ANTONIO);

    const title = uniqueTitle('Prueba tiempo real');
    const eventId = await createEvent(raquelPage, {
      title,
      type: 'Medicamento',
      participants: 'both',
      date: futureDate(13),
      time: '08:15',
    });

    await openAgenda(raquelPage);
    await openAgenda(antonioPage);
    const raquelCard = occurrenceCard(raquelPage, title);
    const antonioCard = occurrenceCard(antonioPage, title);
    await expect(raquelCard).toBeVisible();
    await expect(antonioCard).toBeVisible();

    await raquelCard
      .getByRole('button', { name: `Marcar como completado ${title}` })
      .click();
    await expect(antonioCard.getByText('En curso')).toBeVisible({ timeout: 8_000 });

    await antonioCard
      .getByRole('button', { name: `Marcar como completado ${title}` })
      .click();

    // Al completarse entre los dos desaparece de "Próximos" sin recargar.
    await expect(
      raquelPage.locator('app-occurrence-card').filter({ hasText: title }),
    ).toHaveCount(0, { timeout: 8_000 });

    await raquelPage.goto(`/agenda?filter=completed`);
    await expect(occurrenceCard(raquelPage, title)).toBeVisible();
    expect(eventId).toBeGreaterThan(0);

    await raquelContext.close();
    await antonioContext.close();
  });

  test('el filtro Pospuestos muestra el evento pospuesto', async ({ page }) => {
    await login(page, RAQUEL);
    const title = uniqueTitle('Prueba pospuesta');
    await createEvent(page, {
      title,
      type: 'Otro',
      participants: 'me',
      date: futureDate(11),
      time: '18:00',
    });

    await openAgenda(page, 'upcoming');
    const card = occurrenceCard(page, title);
    await card.getByRole('button', { name: `Posponer ${title}` }).click();
    await page.getByRole('dialog').getByRole('button', { name: /30 min/ }).click();
    await page.goto('/agenda?filter=snoozed');
    await expect(occurrenceCard(page, title)).toBeVisible();
  });

  test('edita y elimina un evento', async ({ page }) => {
    await login(page, RAQUEL);
    const title = uniqueTitle('Prueba editar');
    const eventId = await createEvent(page, {
      title,
      type: 'Otro',
      participants: 'me',
      date: futureDate(12),
      time: '12:00',
    });

    await page.goto(`/events/${eventId}/edit`);
    await expect(page.getByRole('heading', { name: 'Editar evento' })).toBeVisible();
    await page.getByTestId('event-title').fill(`${title} editado`);
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await page.waitForURL(`**/events/${eventId}`);
    await expect(page.locator('h1').first()).toContainText('editado');

    await page.getByRole('button', { name: 'Eliminar evento' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Eliminar' }).click();
    await page.waitForURL('**/agenda');
    await expect(page.getByRole('heading', { name: 'Agenda', exact: true })).toBeVisible();
  });
});
