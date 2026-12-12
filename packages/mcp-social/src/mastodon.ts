import { z } from 'zod';

export const mastodonOrigin = z.url({ protocol: /^https$/ }).refine((input) => {
  const url = new URL(input);
  return (
    !url.username &&
    !url.password &&
    !url.port &&
    url.pathname === '/' &&
    !url.search &&
    !url.hash
  );
});

export function createMastodonTestAccount(
  settings: { origin: string; token: string; accountId: string },
  request: typeof fetch = fetch,
) {
  const origin = new URL(mastodonOrigin.parse(settings.origin)).origin;
  const account = z.object({
    id: z.string(),
    acct: z.string().min(1).max(320),
  });
  async function call(path: string, options: RequestInit = {}) {
    const response = await request(origin + path, {
      ...options,
      headers: {
        ...options.headers,
        Authorization: `Bearer ${settings.token}`,
      },
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok)
      throw new Error(`Mastodon request failed (HTTP ${response.status}).`);
    return response.json() as Promise<unknown>;
  }
  async function identify() {
    const profile = account.parse(
      await call('/api/v1/accounts/verify_credentials'),
    );
    if (profile.id !== settings.accountId)
      throw new Error(
        'Mastodon token does not belong to the configured test account.',
      );
    return { origin, accountId: profile.id, handle: profile.acct };
  }
  return {
    identify,
    async publish(
      text: string,
      approvalId: string,
      expected: Awaited<ReturnType<typeof identify>>,
    ) {
      if (text.normalize('NFKC').includes('@'))
        throw new Error('Test posts cannot mention accounts.');
      const actual = await identify();
      if (
        actual.origin !== expected.origin ||
        actual.accountId !== expected.accountId ||
        actual.handle !== expected.handle
      )
        throw new Error('Mastodon destination changed since approval.');
      const published = z
        .object({
          id: z.string(),
          visibility: z.literal('private'),
          account: account.pick({ id: true }),
        })
        .parse(
          await call('/api/v1/statuses', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Idempotency-Key': approvalId,
            },
            body: JSON.stringify({ status: text, visibility: 'private' }),
          }),
        );
      if (published.account.id !== actual.accountId)
        throw new Error('Mastodon did not confirm the expected account.');
    },
  };
}
