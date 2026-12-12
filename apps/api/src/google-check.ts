import type { Db } from 'mongodb';
import { type z } from 'zod';
import { type configSchema } from './config.js';
import { createGoogleCalendarReader } from './google-calendar.js';
import {
  createGoogleTokenVault,
  requestCalendarToken,
} from './google-oauth.js';

type Config = z.infer<typeof configSchema>;

export async function checkGoogleCalendar(
  config: Config,
  db: Db,
  smoke: boolean,
  request: typeof fetch = fetch,
  now = new Date(),
) {
  const origin = new URL(config.WEB_ORIGIN).origin;
  const redirectUri = origin + '/api/google/calendar/callback';
  const {
    AIDE_GOOGLE_OAUTH_CLIENT_ID: clientId,
    AIDE_GOOGLE_OAUTH_CLIENT_SECRET: clientSecret,
    AIDE_GOOGLE_TOKEN_KEY: key,
  } = config;
  if (
    config.AIDE_GOOGLE_CALENDAR_ENABLED !== 'true' ||
    config.SANDBOX_PUBLIC ||
    !clientId ||
    !clientSecret ||
    !key
  )
    return { redirectUri, state: 'disabled' } as const;

  const owner = await db
    .collection('users')
    .findOne({ ownerSlot: 1 }, { projection: { _id: 1 } });
  if (!owner) return { redirectUri, state: 'owner-missing' } as const;
  const id = String(owner._id);
  const stored = await db
    .collection<{ _id: string; refreshToken: string }>(
      'googleCalendarCredentials',
    )
    .findOne({ _id: id });
  if (!stored) return { redirectUri, state: 'not-connected' } as const;

  const vault = createGoogleTokenVault(Buffer.from(key, 'hex'));
  const token = await requestCalendarToken(
    { clientId, clientSecret, redirectUri },
    {
      refreshToken: vault.open(stored.refreshToken, id),
    },
    request,
  );
  if (!smoke) return { redirectUri, state: 'refresh-succeeded' } as const;
  const reader = createGoogleCalendarReader(
    async () => token.access_token,
    request,
  );
  const events = await reader.listEvents({
    start: now.toISOString(),
    end: new Date(now.getTime() + 7 * 86_400_000).toISOString(),
  });
  return {
    redirectUri,
    state: 'read-succeeded',
    eventCount: events.length,
  } as const;
}
