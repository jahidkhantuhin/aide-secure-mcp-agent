import { expect, test } from '@playwright/test';

test('shared navigation follows the demo session and highlights its current page on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const navigation = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(
    navigation.getByRole('button', { name: 'Demo', exact: true }),
  ).toBeVisible();
  await expect(navigation.getByRole('link', { name: 'Approvals' })).toHaveCount(
    0,
  );
  await navigation.getByRole('link', { name: 'Security Lab' }).click();
  await expect(
    navigation.getByRole('link', { name: 'Security Lab' }),
  ).toHaveAttribute('aria-current', 'page');
  await page.getByRole('button', { name: 'Start Security Lab' }).click();
  await expect(page).toHaveURL(/\/security-lab$/);
  await expect(
    page.getByRole('button', { name: 'Check restricted sample' }),
  ).toBeVisible();
  await navigation.getByRole('link', { name: 'Demo activity' }).click();
  await expect(
    page.getByRole('heading', { name: 'Demo activity' }),
  ).toBeVisible();
  await expect(
    navigation.getByRole('link', { name: 'Demo activity' }),
  ).toHaveAttribute('aria-current', 'page');
  await navigation.getByRole('link', { name: 'Demo', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Demo workspace' }),
  ).toBeVisible();
  await expect(
    navigation.getByRole('link', { name: 'Demo', exact: true }),
  ).toHaveAttribute('aria-current', 'page');
  await page.getByRole('link', { name: 'Aide home' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'Agents that ask',
  );
});
