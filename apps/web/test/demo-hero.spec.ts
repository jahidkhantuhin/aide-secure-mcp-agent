import { expect, test } from '@playwright/test';

test('runs the release demo, applies the approved fixture, and blocks restricted mail', async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo, no signup' }).click();
  await expect(page).toHaveURL(/\/demo$/);
  const hero = page.getByRole('region', { name: 'Try an approval' });
  await expect(page.getByText('Mailbox', { exact: true })).toBeVisible();
  await hero.getByRole('button', { name: 'Run demo task' }).click();
  await expect(
    hero.getByRole('heading', { name: 'Calendar preview' }),
  ).toBeVisible();
  await expect(
    hero.getByRole('heading', { name: 'Email preview' }),
  ).toBeVisible();
  const worldBefore = await page.request.get('/api/sandbox');
  expect((await worldBefore.json()).world.calendar[0].revision).toBe(0);

  const other = await browser.newContext({ baseURL });
  try {
    const headers = { Origin: baseURL! };
    await other.request.post('/api/sandbox', { headers });
    const state = await other.request.get('/api/sandbox/hero');
    expect(await state.json()).toEqual({ status: 'ready' });
    expect(
      (
        await other.request.post('/api/sandbox/hero', {
          headers,
          data: { command: 'approve' },
        })
      ).status(),
    ).toBe(409);
  } finally {
    await other.close();
  }

  await hero.getByRole('button', { name: 'Approve both' }).click();
  await expect(hero.getByRole('status')).toContainText('undo window is open');
  await expect(hero.getByRole('status')).toContainText('Mock outbox', {
    timeout: 12000,
  });
  const applied = await page.request.get('/api/sandbox');
  expect((await applied.json()).world.calendar[0]).toMatchObject({
    start: '2026-11-24T16:00:00Z',
    revision: 1,
  });
  const retry = await page.request.post('/api/sandbox/hero', {
    headers: { Origin: baseURL! },
    data: { command: 'approve' },
  });
  expect(retry.status()).toBe(409);
  await page.getByRole('link', { name: 'Security Lab' }).click();
  await page.getByRole('button', { name: 'Check restricted sample' }).click();
  await expect(page.getByRole('status')).toContainText('Egress · blocked');
});

test('undo prevents both sandbox demo effects', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo, no signup' }).click();
  await expect(page).toHaveURL(/\/demo$/);
  const hero = page.getByRole('region', { name: 'Try an approval' });
  await hero.getByRole('button', { name: 'Run demo task' }).click();
  await hero.getByRole('button', { name: 'Approve both' }).click();
  await hero.getByRole('button', { name: 'Undo' }).click();
  await expect(hero.getByRole('status')).toContainText('mock outbox is empty');
  const stored = await page.request.get('/api/sandbox');
  expect((await stored.json()).world.calendar[0].revision).toBe(0);
  const state = await page.request.get('/api/sandbox/hero');
  expect(await state.json()).toEqual({ status: 'undone' });
});
