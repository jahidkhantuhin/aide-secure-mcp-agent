import type { Db } from 'mongodb';
import { expect, it, vi } from 'vitest';
import { configSchema } from '../src/config.js';
import { checkGoogleCalendar, checkGoogleGmail } from '../src/google-check.js';
import { createGoogleTokenVault } from '../src/google-oauth.js';

it('Gmail smoke reads by default and only drafts or sends to the connected mailbox when opted in', async () => {
  const key = 'ac'.repeat(32);
  const config = configSchema.parse({
    AIDE_GOOGLE_GMAIL_ENABLED: 'true',
    AIDE_SESSION_SECRET: 's'.repeat(32),
    AIDE_GOOGLE_OAUTH_CLIENT_ID: 'sample-client',
    AIDE_GOOGLE_OAUTH_CLIENT_SECRET: 'sample-secret',
    AIDE_GOOGLE_TOKEN_KEY: key,
  });
  const encrypted = createGoogleTokenVault(Buffer.from(key, 'hex')).seal(
    'fixture-refresh',
    'gmail:owner',
  );
  const db = {
    collection: (name: string) => ({
      findOne: async () =>
        name === 'users' ? { _id: 'owner' } : { refreshToken: encrypted },
    }),
  } as unknown as Db;
  const mailbox = 'owner@example.test';
  const message = { id: 'msg1', threadId: 'thread1' };
  const arrange = () =>
    vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({ access_token: 'fixture-access', expires_in: 3600 }),
      )
      .mockResolvedValueOnce(Response.json({ emailAddress: mailbox }))
      .mockResolvedValueOnce(Response.json({ messages: [message] }))
      .mockResolvedValueOnce(Response.json({ ...message, raw: 'cmF3' }));
  const readOnly = arrange();
  await expect(
    checkGoogleGmail(config, db, 'smoke', {}, readOnly),
  ).resolves.toMatchObject({
    messageRead: true,
    draftCreated: false,
    selfMailSent: false,
  });
  expect(readOnly).toHaveBeenCalledTimes(4);
  const optedIn = arrange()
    .mockResolvedValueOnce(Response.json({ id: 'draft1', message }))
    .mockResolvedValueOnce(Response.json(message));
  await expect(
    checkGoogleGmail(
      config,
      db,
      'smoke',
      { createDraft: true, sendSelf: true },
      optedIn,
    ),
  ).resolves.toMatchObject({ draftCreated: true, selfMailSent: true });
  const draft = JSON.parse(String(optedIn.mock.calls[4][1]?.body));
  const sent = JSON.parse(String(optedIn.mock.calls[5][1]?.body));
  expect(Buffer.from(draft.message.raw, 'base64url').toString()).toContain(
    `To: ${mailbox}\r\n`,
  );
  expect(sent.raw).toBe(draft.message.raw);
});

it('reports disabled without opening storage or contacting Google', async () => {
  const collection = vi.fn();
  const request = vi.fn<typeof fetch>();
  await expect(
    checkGoogleCalendar(
      configSchema.parse({}),
      { collection } as unknown as Db,
      false,
      request,
    ),
  ).resolves.toMatchObject({ state: 'disabled' });
  expect(collection).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
});

it('refreshes the stored owner credential and only returns the Calendar event count', async () => {
  const key = 'ab'.repeat(32);
  const config = configSchema.parse({
    AIDE_GOOGLE_CALENDAR_ENABLED: 'true',
    AIDE_SESSION_SECRET: 's'.repeat(32),
    AIDE_GOOGLE_OAUTH_CLIENT_ID: 'sample-client',
    AIDE_GOOGLE_OAUTH_CLIENT_SECRET: 'sample-secret',
    AIDE_GOOGLE_TOKEN_KEY: key,
  });
  const encrypted = createGoogleTokenVault(Buffer.from(key, 'hex')).seal(
    'fixture-refresh',
    'owner',
  );
  const db = {
    collection: (name: string) => ({
      findOne: async () =>
        name === 'users' ? { _id: 'owner' } : { refreshToken: encrypted },
    }),
  } as unknown as Db;
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json({ access_token: 'fixture-access', expires_in: 3600 }),
    )
    .mockResolvedValueOnce(Response.json({ items: [] }));
  await expect(
    checkGoogleCalendar(
      config,
      db,
      true,
      request,
      new Date('2026-12-12T00:00:00Z'),
    ),
  ).resolves.toEqual({
    redirectUri: 'http://localhost:3000/api/google/calendar/callback',
    state: 'read-succeeded',
    eventCount: 0,
  });
  expect(request).toHaveBeenCalledTimes(2);
});
