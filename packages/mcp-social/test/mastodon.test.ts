import { expect, it, vi } from 'vitest';
import { createMastodonTestAccount } from '../src/mastodon.js';

const settings = {
  origin: 'https://social.example.test',
  token: 'fixture',
  accountId: '123',
};
const profile = { id: '123', acct: 'aide-test' };
const destination = {
  origin: settings.origin,
  accountId: profile.id,
  handle: profile.acct,
};

it('verifies the account before posting followers-only with the approval idempotency key', async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(profile))
    .mockResolvedValueOnce(
      Response.json({ id: 'post-1', visibility: 'private', account: profile }),
    );
  const provider = createMastodonTestAccount(settings, request);
  await provider.publish('Fixture post', 'approval-1', destination);
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[0][0]).toBe(
    settings.origin + '/api/v1/accounts/verify_credentials',
  );
  expect(request.mock.calls[1]).toMatchObject([
    settings.origin + '/api/v1/statuses',
    {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Idempotency-Key': 'approval-1',
        Authorization: 'Bearer fixture',
      },
      body: JSON.stringify({ status: 'Fixture post', visibility: 'private' }),
    },
  ]);
});

it('rejects mentions and mismatched accounts before posting', async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValue(Response.json({ id: '456', acct: 'other' }));
  const provider = createMastodonTestAccount(settings, request);
  await expect(
    provider.publish('Hello @someone', 'approval-1', destination),
  ).rejects.toThrow('mention');
  expect(request).not.toHaveBeenCalled();
  await expect(
    provider.publish('Fixture post', 'approval-1', destination),
  ).rejects.toThrow('configured test account');
  expect(request).toHaveBeenCalledOnce();
});
