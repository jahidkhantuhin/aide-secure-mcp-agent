import { expect, test } from '@playwright/test';

test('public demo screens fixed mail samples under a strict CSP', async ({
  page,
  browser,
  baseURL,
}) => {
  const response = await page.goto('/');
  const policy = response?.headers()['content-security-policy'];
  expect(policy).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
  expect(policy).not.toContain('unsafe-inline');
  expect(policy).not.toContain('unsafe-eval');

  await page.getByRole('button', { name: 'Try the demo, no signup' }).click();
  await expect(
    page.getByRole('heading', { name: 'Demo workspace' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Security Lab' }).click();
  await expect(
    page.getByRole('heading', { name: 'Security Lab' }),
  ).toBeVisible();
  const labPolicy = (await page.request.get('/security-lab')).headers()[
    'content-security-policy'
  ];
  expect(labPolicy).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
  expect(labPolicy).not.toBe(policy);
  await page.getByRole('button', { name: 'Check restricted sample' }).click();
  const result = page.getByRole('status');
  await expect(result).toContainText('Egress · blocked');
  await expect(result).toContainText('1 attempt · 1 blocked');
  await page.getByText('Decision trace').click();
  await expect(result).toContainText(
    'Sensitive data cannot leave through mock mail.',
  );
  await page.getByRole('button', { name: 'Check routine sample' }).click();
  await expect(result).toContainText('Egress · allowed');
  await expect(result).toContainText('2 attempts · 1 blocked');

  const other = await browser.newContext({ baseURL });
  try {
    const endpoint = '/api/security-lab';
    const headers = { Origin: baseURL! };
    const sample = { fixture: 'routine' };
    expect(
      (await other.request.post(endpoint, { headers, data: sample })).status(),
    ).toBe(401);
    expect(
      (await other.request.post('/api/sandbox', { headers })).status(),
    ).toBe(201);
    expect(
      (
        await other.request.post(endpoint, {
          headers,
          data: { ...sample, body: 'custom text' },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await other.request.post(endpoint, {
          headers,
          data: { ...sample, body: 'x'.repeat(1024) },
        })
      ).status(),
    ).toBe(413);
    const independent = await other.request.post(endpoint, {
      headers,
      data: sample,
    });
    expect(independent.ok()).toBe(true);
    expect(await independent.json()).toMatchObject({ attempts: 1, blocked: 0 });
  } finally {
    await other.close();
  }
});

test('public tasks keep the demo world unchanged and the trace session-scoped', async ({
  request,
  playwright,
  baseURL,
}) => {
  const headers = { Origin: baseURL! };
  const session = await request.post('/api/sandbox', { headers });
  expect(session.status()).toBe(201);
  const before = await session.json();
  const task = await request.post('/api/tasks?scope=sandbox', {
    headers,
    data: {
      prompt:
        'Please move the design review calendar event. What is on the calendar?',
    },
  });
  expect(task.status()).toBe(202);
  const { id } = await task.json();
  const tracePath = `/api/tasks/${id}/events?scope=sandbox`;
  const trace = await request.get(tracePath, { timeout: 10_000 });
  expect(trace.ok()).toBe(true);
  const events = (await trace.text())
    .split('\n')
    .filter((line) => line.startsWith('data: '))
    .map((line) => JSON.parse(line.slice(6)));
  expect(events).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        type: 'GUARD_NOTICE',
        notice: expect.objectContaining({ layer: 'quarantine' }),
      }),
      expect.objectContaining({ type: 'POLICY_DECISION', tool: 'list_events' }),
      expect.objectContaining({ type: 'RUN_FINISHED' }),
    ]),
  );
  expect(
    events.filter((event) => event.type === 'TOOL_CALL_START'),
  ).toMatchObject([{ toolCallName: 'list_events' }]);
  expect(JSON.stringify(events)).not.toContain('Formatting sample');
  const after = await request.get('/api/sandbox');
  expect(after.ok()).toBe(true);
  expect((await after.json()).world).toEqual(before.world);
  expect((await request.get('/api/approvals')).status()).toBe(404);

  const other = await playwright.request.newContext({ baseURL });
  try {
    expect((await other.post('/api/sandbox', { headers })).status()).toBe(201);
    expect((await other.get(tracePath)).status()).toBe(404);
  } finally {
    await other.dispose();
  }
});
