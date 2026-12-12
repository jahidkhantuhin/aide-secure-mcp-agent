import { createHash } from 'node:crypto';
import type { Db } from 'mongodb';
import type { Action, Approval } from '@aide/shared/approval';
import { checkEgress } from '@aide/guard/egress';
import {
  calendarReadScope,
  calendarWriteScope,
  createGoogleCalendarReader,
  createGoogleCalendarWriter,
  readGoogleEvent,
} from './google-calendar.js';
import { createGoogleGmailClient, gmailScopes } from './google-gmail.js';
import {
  createGoogleTokenVault,
  requestCalendarToken,
} from './google-oauth.js';
import { configSchema } from './config.js';
import type { z } from 'zod';

export function createGoogleActions(
  db: Db,
  config: z.infer<typeof configSchema>,
  request: typeof fetch = fetch,
) {
  async function connection(
    ownerId: string,
    calendar: boolean,
    write: boolean,
  ) {
    const {
      AIDE_GOOGLE_OAUTH_CLIENT_ID: clientId,
      AIDE_GOOGLE_OAUTH_CLIENT_SECRET: clientSecret,
      AIDE_GOOGLE_TOKEN_KEY: key,
    } = config;
    if (
      config.SANDBOX_PUBLIC ||
      (write && config.AIDE_GOOGLE_WRITES_ENABLED !== 'true') ||
      !clientId ||
      !clientSecret ||
      !key
    )
      throw new Error('Google access is disabled.');
    if (
      (calendar
        ? config.AIDE_GOOGLE_CALENDAR_ENABLED
        : config.AIDE_GOOGLE_GMAIL_ENABLED) !== 'true'
    )
      throw new Error('Google provider is disabled.');
    const row = await db
      .collection<{ _id: string; refreshToken: string }>(
        calendar ? 'googleCalendarCredentials' : 'googleGmailCredentials',
      )
      .findOne({ _id: ownerId });
    if (!row) throw new Error('Connect your Google account first.');
    const fingerprint = createHash('sha256')
      .update(row.refreshToken)
      .digest('hex');
    async function access() {
      const vault = createGoogleTokenVault(Buffer.from(key!, 'hex'));
      const token = await requestCalendarToken(
        {
          clientId: clientId!,
          clientSecret: clientSecret!,
          redirectUri:
            new URL(config.WEB_ORIGIN).origin +
            '/api/google/' +
            (calendar ? 'calendar' : 'gmail') +
            '/callback',
          scopes: calendar
            ? write
              ? [calendarReadScope, calendarWriteScope]
              : [calendarReadScope]
            : gmailScopes,
        },
        {
          refreshToken: vault.open(
            row!.refreshToken,
            calendar ? ownerId : `gmail:${ownerId}`,
          ),
        },
        request,
      );
      return token.access_token;
    }
    return { fingerprint, access };
  }
  return {
    async readCalendar(ownerId: string) {
      const grant = await connection(ownerId, true, false);
      return createGoogleCalendarReader(grant.access, request);
    },
    async readGmail(ownerId: string) {
      const grant = await connection(ownerId, false, false);
      return createGoogleGmailClient(grant.access, request);
    },
    async preview(ownerId: string, action: Action) {
      if (action.tool === 'publish_social')
        throw new Error('Social publication is mock-only.');
      const grant = await connection(
        ownerId,
        action.tool === 'apply_change',
        true,
      );
      if (action.tool === 'send') return { connection: grant.fingerprint };
      const { event, etag } = await readGoogleEvent(
        action.eventId,
        await grant.access(),
        request,
      );
      return { connection: grant.fingerprint, etag, event };
    },
    async execute(item: Approval) {
      const { action, preview } = item;
      if (action.provider !== 'google' || !preview.google)
        throw new Error('Missing approved Google action.');
      const grant = await connection(
        item.ownerId,
        action.tool === 'apply_change',
        true,
      );
      if (grant.fingerprint !== preview.google.connection)
        throw new Error('Google connection changed.');
      if (action.tool === 'send') {
        if (checkEgress(action.content).outcome === 'deny')
          throw new Error('Egress denied this message.');
        await createGoogleGmailClient(grant.access, request).send(
          action.content,
        );
      } else {
        if (!preview.google.etag)
          throw new Error('Google Calendar preview has no revision.');
        await createGoogleCalendarWriter(grant.access, request).reschedule(
          action.eventId,
          preview.google.etag,
          action.when,
        );
      }
    },
  };
}

export function makeGoogleWorkerExecutor(db: Db, env: NodeJS.ProcessEnv) {
  return createGoogleActions(db, configSchema.parse(env)).execute;
}
