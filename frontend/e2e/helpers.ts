import { expect, Page, test } from '@playwright/test';

export const RAQUEL = { username: 'raquel', password: 'telar2026' };
export const ANTONIO = { username: 'antonio', password: 'telar2026' };

export function uniqueTitle(prefix: string): string {
  return `${prefix} ${Date.now().toString().slice(-6)}`;
}

export function futureDate(daysAhead = 8): string {
  const date = new Date();
  date.setDate(date.getDate() + daysAhead);
  return date.toISOString().slice(0, 10);
}

export async function login(
  page: Page,
  user: { username: string; password: string } = RAQUEL,
): Promise<void> {
  await page.goto('/login');
  await page.getByTestId('login-username').fill(user.username);
  await page.getByTestId('login-password').fill(user.password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.waitForURL('**/agenda');
  await expect(page.getByRole('heading', { name: 'Agenda', exact: true })).toBeVisible();
}

export async function createEvent(
  page: Page,
  options: {
    title: string;
    type?: 'Medicamento' | 'Cita' | 'Otro';
    participants?: 'both' | 'me';
    date?: string;
    time?: string;
    reminder?: boolean;
  },
): Promise<number> {
  await page.goto('/events/new');
  await expect(page.getByRole('heading', { name: 'Nuevo evento' })).toBeVisible();

  await page.getByTestId('event-title').fill(options.title);
  if (options.type) {
    await page.getByRole('button', { name: options.type, exact: true }).click();
  }
  await page.getByRole('button', { name: options.participants === 'me' ? 'Solo yo' : 'Todos los miembros' }).click();

  await page.getByLabel('Fecha de inicio').fill(options.date ?? futureDate());
  if (options.time) {
    await page.getByLabel('Hora de inicio').fill(options.time);
  }
  if (options.reminder === false) {
    const remove = page.getByRole('button', { name: 'Quitar aviso' });
    if (await remove.count()) await remove.first().click();
  }

  await page.getByRole('button', { name: 'Crear evento' }).click();
  await page.waitForURL(/\/events\/\d+$/);
  const match = page.url().match(/\/events\/(\d+)$/);
  expect(match).toBeTruthy();
  await expect(page.locator('h1').first()).toHaveText(options.title);
  return Number(match![1]);
}

export async function openAgenda(page: Page, filter = 'upcoming'): Promise<void> {
  await page.goto(`/agenda?filter=${filter}`);
  await expect(page.getByRole('heading', { name: 'Agenda', exact: true })).toBeVisible();
}

export function occurrenceCard(page: Page, title: string) {
  return page.locator('app-occurrence-card').filter({ hasText: title }).first();
}
