import { expect, test } from '@playwright/test';

test('mobile approval keeps the link through sign-in and requires an explicit tap', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const approvalId = 'ecbe75e6-c1f9-4ae2-b2ed-9dde9eaad919';
  const token = 'signed-fixture';
  let signedIn = false;
  let decisions = 0;

  await page.route('**/api/approvals/mobile-preview', async (route) => {
    expect(route.request().postDataJSON()).toEqual({ token });
    if (!signedIn) {
      await route.fulfill({ status: 401 });
      return;
    }
    await route.fulfill({
      json: {
        _id: approvalId,
        runId: '0b930eeb-1de5-4f0b-b46c-cc9db93976cc',
        action: {
          tool: 'send',
          content: {
            to: 'owner@example.test',
            subject: 'Phone review',
            body: 'Review this message.',
          },
        },
        preview: {
          decision: {
            outcome: 'require_approval',
            reasons: ['Review required'],
          },
          recipients: [],
          risk: 'moderate',
          riskReason: 'Review the recipient.',
          reversibility: 'Undo before sending.',
        },
        status: 'pending',
        version: 0,
        createdAt: '2026-12-12T00:00:00Z',
      },
    });
  });
  await page.route('**/api/auth/sign-in/email', async (route) => {
    signedIn = true;
    await route.fulfill({ json: {} });
  });
  await page.route(
    '**/api/approvals/' + approvalId + '/resolve',
    async (route) => {
      expect(route.request().postDataJSON()).toEqual({ token });
      decisions++;
      await route.fulfill({ status: 204 });
    },
  );

  await page.goto('/approvals/mobile#' + token);
  await page.getByLabel('Email').fill('owner@example.test');
  await page.getByLabel('Password').fill('fixture-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Phone review')).toBeVisible();
  expect(decisions).toBe(0);
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Approval saved');
  await expect(page).toHaveURL(/\/approvals\/mobile$/);
  expect(decisions).toBe(1);
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    'href',
    '/approvals.webmanifest',
  );
  const manifest = await request.get('/approvals.webmanifest');
  expect(manifest.headers()['content-type']).toContain(
    'application/manifest+json',
  );
  expect(await manifest.json()).toMatchObject({
    start_url: '/approvals',
    display: 'standalone',
  });
  const icon = await request.get('/approval-icon/192');
  expect(icon.headers()['content-type']).toContain('image/png');
});
