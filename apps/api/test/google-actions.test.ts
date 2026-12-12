import type { Db } from 'mongodb';
import type { Approval } from '@aide/shared/approval';
import { expect, it, vi } from 'vitest';
import { configSchema } from '../src/config.js';
import { createGoogleActions } from '../src/google-actions.js';
import { createGoogleTokenVault } from '../src/google-oauth.js';

it('applies the reviewed Calendar ETag and sends only the saved Gmail content', async () => {
  const key = 'ad'.repeat(32);
  const vault = createGoogleTokenVault(Buffer.from(key, 'hex'));
  const config = configSchema.parse({
    AIDE_GOOGLE_WRITES_ENABLED: 'true',
    AIDE_GOOGLE_CALENDAR_ENABLED: 'true',
    AIDE_GOOGLE_GMAIL_ENABLED: 'true',
    AIDE_SESSION_SECRET: 's'.repeat(32),
    AIDE_GOOGLE_OAUTH_CLIENT_ID: 'client',
    AIDE_GOOGLE_OAUTH_CLIENT_SECRET: 'secret',
    AIDE_GOOGLE_TOKEN_KEY: key,
  });
  const tokens = {
    googleCalendarCredentials: vault.seal('calendar-refresh', 'owner'),
    googleGmailCredentials: vault.seal('gmail-refresh', 'gmail:owner'),
  };
  const db = {
    collection: (name: keyof typeof tokens) => ({
      findOne: async () => ({ refreshToken: tokens[name] }),
    }),
  } as unknown as Db;
  const token = () =>
    Response.json({ access_token: 'fixture', expires_in: 3600 });
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(token())
    .mockResolvedValueOnce(
      Response.json({
        id: 'event1',
        etag: '"reviewed"',
        start: { dateTime: '2026-12-12T09:00:00Z' },
        end: { dateTime: '2026-12-12T09:30:00Z' },
      }),
    )
    .mockResolvedValueOnce(token())
    .mockResolvedValueOnce(Response.json({ id: 'event1', etag: '"next"' }))
    .mockResolvedValueOnce(token())
    .mockResolvedValueOnce(
      Response.json({ id: 'message1', threadId: 'thread1' }),
    );
  const adapter = createGoogleActions(db, config, request);
  const calendar: Approval['action'] = {
    provider: 'google',
    tool: 'apply_change',
    eventId: 'event1',
    when: { start: '2026-12-12T10:00:00Z', end: '2026-12-12T10:30:00Z' },
  };
  const mail: Approval['action'] = {
    provider: 'google',
    tool: 'send',
    content: {
      to: 'owner@example.test',
      subject: 'Review',
      body: 'Approved sample',
    },
  };
  const calendarPreview = await adapter.preview('owner', calendar);
  const mailPreview = await adapter.preview('owner', mail);
  await adapter.execute({
    ownerId: 'owner',
    action: calendar,
    preview: { google: calendarPreview },
  } as Approval);
  await adapter.execute({
    ownerId: 'owner',
    action: mail,
    preview: { google: mailPreview },
  } as Approval);
  expect(request.mock.calls[3][1]).toMatchObject({
    method: 'PATCH',
    headers: { 'If-Match': '"reviewed"' },
  });
  const gmailPayload = JSON.parse(String(request.mock.calls[5][1]?.body));
  expect(Buffer.from(gmailPayload.raw, 'base64url').toString()).toContain(
    'To: owner@example.test\r\n',
  );
  tokens.googleGmailCredentials = vault.seal('new-connection', 'gmail:owner');
  await expect(
    adapter.execute({
      ownerId: 'owner',
      action: mail,
      preview: { google: mailPreview },
    } as Approval),
  ).rejects.toThrow('connection changed');
  expect(request).toHaveBeenCalledTimes(6);
});
