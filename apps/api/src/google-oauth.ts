import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';
import { z } from 'zod';
import { calendarReadScope } from './google-calendar.js';

type OAuthSettings = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  scopes?: readonly string[];
};
const tokenSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  expires_in: z.number().positive(),
  scope: z.string().optional(),
});

export class GoogleConsentError extends Error {}

export function createCalendarConsent(settings: OAuthSettings) {
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(32).toString('base64url');
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: settings.clientId,
    redirect_uri: settings.redirectUri,
    response_type: 'code',
    scope: (settings.scopes ?? [calendarReadScope]).join(' '),
    access_type: 'offline',
    prompt: 'consent',
    state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  }).toString();
  return { url, verifier, state };
}

export async function requestCalendarToken(
  settings: OAuthSettings,
  grant: { code: string; verifier: string } | { refreshToken: string },
  request: typeof fetch = fetch,
) {
  const fields: Record<string, string> =
    'code' in grant
      ? {
          grant_type: 'authorization_code',
          code: grant.code,
          code_verifier: grant.verifier,
          redirect_uri: settings.redirectUri,
        }
      : { grant_type: 'refresh_token', refresh_token: grant.refreshToken };
  const response = await request('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      ...fields,
      client_id: settings.clientId,
      client_secret: settings.clientSecret,
    }),
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    if (z.object({ error: z.literal('invalid_grant') }).safeParse(body).success)
      throw new GoogleConsentError(
        !settings.scopes || settings.scopes.includes(calendarReadScope)
          ? 'Google authorization expired or was revoked. Reconnect Google Calendar.'
          : 'Google authorization expired or was revoked. Reconnect Gmail.',
      );
    throw new Error(
      'Google token request failed. Check the OAuth client configuration.',
    );
  }
  const token = tokenSchema.parse(await response.json());
  if ('code' in grant || token.scope) {
    const granted = new Set(token.scope?.split(/\s+/));
    if (
      !(settings.scopes ?? [calendarReadScope]).every((scope) =>
        granted.has(scope),
      )
    )
      throw new GoogleConsentError(
        settings.scopes
          ? 'Google did not grant all requested scopes.'
          : 'Google did not grant Calendar read access.',
      );
  }
  return token;
}

export function createGoogleTokenVault(key: Buffer) {
  if (key.length !== 32)
    throw new Error('Google token encryption requires a 32-byte key.');
  return {
    seal(token: string, ownerId: string) {
      const nonce = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, nonce);
      cipher.setAAD(Buffer.from(ownerId));
      const data = Buffer.concat([
        cipher.update(token, 'utf8'),
        cipher.final(),
      ]);
      return Buffer.concat([nonce, cipher.getAuthTag(), data]).toString(
        'base64url',
      );
    },
    open(sealed: string, ownerId: string) {
      const bytes = Buffer.from(sealed, 'base64url');
      if (bytes.length < 29) throw new Error('Invalid encrypted Google token.');
      const cipher = createDecipheriv(
        'aes-256-gcm',
        key,
        bytes.subarray(0, 12),
      );
      cipher.setAAD(Buffer.from(ownerId));
      cipher.setAuthTag(bytes.subarray(12, 28));
      return Buffer.concat([
        cipher.update(bytes.subarray(28)),
        cipher.final(),
      ]).toString('utf8');
    },
  };
}
