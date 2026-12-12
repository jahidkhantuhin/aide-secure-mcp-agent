import { createHash, randomBytes } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { calendarReadScope } from '../src/google-calendar.js';
import { configSchema } from '../src/config.js';
import {
  createCalendarConsent,
  createGoogleTokenVault,
  requestCalendarToken,
} from '../src/google-oauth.js';

const settings = {
  clientId: 'fixture-client',
  clientSecret: 'fixture-secret',
  redirectUri: 'http://localhost:3000/api/google/callback',
};

it('leaves Calendar disabled by default and refuses to enable it in public mode', () => {
  expect(configSchema.parse({}).AIDE_GOOGLE_CALENDAR_ENABLED).toBe('false');
  const ownerConfig = {
    AIDE_GOOGLE_CALENDAR_ENABLED: 'true',
    AIDE_SESSION_SECRET: 'a'.repeat(32),
    AIDE_GOOGLE_OAUTH_CLIENT_ID: settings.clientId,
    AIDE_GOOGLE_OAUTH_CLIENT_SECRET: settings.clientSecret,
    AIDE_GOOGLE_TOKEN_KEY: 'b'.repeat(64),
  };
  expect(configSchema.safeParse(ownerConfig).success).toBe(true);
  expect(
    configSchema.safeParse({ ...ownerConfig, SANDBOX_PUBLIC: 'true' }).success,
  ).toBe(false);
});

it('creates unique OAuth state and an S256 PKCE challenge with Calendar read scope', () => {
  const consent = createCalendarConsent(settings);
  expect(consent.state).not.toBe(createCalendarConsent(settings).state);
  expect(consent.url.searchParams.get('state')).toBe(consent.state);
  expect(consent.url.searchParams.get('code_challenge_method')).toBe('S256');
  expect(consent.url.searchParams.get('code_challenge')).toBe(
    createHash('sha256').update(consent.verifier).digest('base64url'),
  );
  expect(consent.url.searchParams.get('scope')).toBe(calendarReadScope);
  expect(consent.url.toString()).not.toContain(settings.clientSecret);
});

it('rejects missing consent scope and maps expired refresh grants', async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json({
        access_token: 'fixture',
        expires_in: 3600,
        scope: 'openid',
      }),
    )
    .mockResolvedValueOnce(
      Response.json({ error: 'invalid_grant' }, { status: 400 }),
    );
  await expect(
    requestCalendarToken(
      settings,
      { code: 'code', verifier: 'verifier' },
      request,
    ),
  ).rejects.toThrow('Calendar read access');
  const exchange = request.mock.calls[0][1]?.body;
  expect(exchange).toBeInstanceOf(URLSearchParams);
  expect((exchange as URLSearchParams).get('code_verifier')).toBe('verifier');
  await expect(
    requestCalendarToken(settings, { refreshToken: 'expired' }, request),
  ).rejects.toThrow('Reconnect Google Calendar');
});

it('encrypts refresh tokens and binds ciphertext to its owner', () => {
  const vault = createGoogleTokenVault(randomBytes(32));
  const sealed = vault.seal('fixture-refresh', 'owner-a');
  expect(sealed).not.toBe(vault.seal('fixture-refresh', 'owner-a'));
  expect(vault.open(sealed, 'owner-a')).toBe('fixture-refresh');
  expect(() => vault.open(sealed, 'owner-b')).toThrow();
});
