import { Router, type Request, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Db } from 'mongodb';
import { timeRange } from '@aide/shared/mock-world';
import { gmailScopes } from './google-gmail.js';
import {
  createGoogleCalendarReader,
  calendarReadScope,
  calendarWriteScope,
  GoogleCalendarError,
} from './google-calendar.js';
import {
  createCalendarConsent,
  createGoogleTokenVault,
  requestCalendarToken,
  GoogleConsentError,
} from './google-oauth.js';

export function createGoogleOwnerRoutes(
  db: Db,
  origin: string,
  settings: {
    clientId: string;
    clientSecret: string;
    key: Buffer;
    writesEnabled?: boolean;
  },
  owner: (req: Request) => Promise<string | undefined>,
  service: 'calendar' | 'gmail' = 'calendar',
  request: typeof fetch = fetch,
) {
  const oauth = {
    ...settings,
    redirectUri: origin + '/api/google/' + service + '/callback',
    scopes:
      service === 'gmail'
        ? gmailScopes
        : settings.writesEnabled
          ? [calendarReadScope, calendarWriteScope]
          : undefined,
  };
  const vault = createGoogleTokenVault(settings.key);
  const attempts = db.collection<{
    _id: string;
    ownerId: string;
    verifier: string;
    expiresAt: Date;
  }>(
    service === 'calendar'
      ? 'googleCalendarOAuthAttempts'
      : 'googleGmailOAuthAttempts',
  );
  const credentials = db.collection<{ _id: string; refreshToken: string }>(
    service === 'calendar'
      ? 'googleCalendarCredentials'
      : 'googleGmailCredentials',
  );
  const router = Router();
  const messageUrl = origin + '/workspace?' + service + '=';
  const credentialOwner = (ownerId: string) =>
    service === 'calendar' ? ownerId : `gmail:${ownerId}`;

  const requireOwner: RequestHandler = async (req, res, next) => {
    const id = await owner(req);
    if (!id) {
      res.sendStatus(401);
      return;
    }
    res.locals.ownerId = id;
    res.set('Referrer-Policy', 'no-referrer');
    next();
  };
  const connectLimit = rateLimit({
    windowMs: 60_000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  });
  const callbackLimit = rateLimit({
    windowMs: 60_000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  });
  const readLimit = rateLimit({
    windowMs: 60_000,
    limit: 60,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  });
  router.post('/connect', connectLimit, requireOwner, async (req, res) => {
    if (req.get('Origin') !== origin) {
      res.sendStatus(403);
      return;
    }
    const { url, verifier, state } = createCalendarConsent(oauth);
    await attempts.insertOne({
      _id: state,
      ownerId: res.locals.ownerId,
      verifier,
      expiresAt: new Date(Date.now() + 10 * 60_000),
    });
    res.json({ url: url.href });
  });
  router.get('/callback', callbackLimit, requireOwner, async (req, res) => {
    const { state, code } = req.query;
    if (typeof state !== 'string' || !/^[\w-]{43}$/.test(state)) {
      res.sendStatus(400);
      return;
    }
    const id: string = res.locals.ownerId;
    const attempt = await attempts.findOneAndDelete({
      _id: state,
      ownerId: id,
      expiresAt: { $gt: new Date() },
    });
    if (!attempt) {
      res.sendStatus(400);
      return;
    }
    if (typeof code !== 'string' || !code || code.length > 2048) {
      res.redirect(303, messageUrl + 'not-connected');
      return;
    }
    try {
      const token = await requestCalendarToken(
        oauth,
        {
          code,
          verifier: attempt.verifier,
        },
        request,
      );
      if (!token.refresh_token) {
        res.redirect(303, messageUrl + 'not-connected');
        return;
      }
      await credentials.updateOne(
        { _id: id },
        {
          $set: {
            refreshToken: vault.seal(token.refresh_token, credentialOwner(id)),
          },
        },
        { upsert: true },
      );
      res.redirect(303, messageUrl + 'connected');
    } catch {
      res.redirect(303, messageUrl + 'not-connected');
    }
  });
  router.get('/status', readLimit, requireOwner, async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    const id: string = res.locals.ownerId;
    const available = await credentials.findOne({ _id: id });
    if (!available) {
      res.json({ state: 'not-connected' });
      return;
    }
    let refreshToken: string;
    try {
      refreshToken = vault.open(available.refreshToken, credentialOwner(id));
    } catch {
      res.json({ state: 'reconnect' });
      return;
    }
    try {
      const token = await requestCalendarToken(
        oauth,
        { refreshToken },
        request,
      );
      const url =
        service === 'calendar'
          ? 'https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=1&fields=kind'
          : 'https://gmail.googleapis.com/gmail/v1/users/me/profile?fields=emailAddress';
      const probe = await request(url, {
        headers: { Authorization: 'Bearer ' + token.access_token },
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      });
      const needsConsent =
        probe.status === 401 ||
        (probe.status === 403 && !probe.headers.has('Retry-After'));
      await probe.body?.cancel().catch(() => {});
      res.json({
        state: probe.ok
          ? 'connected'
          : needsConsent
            ? 'reconnect'
            : 'unavailable',
      });
    } catch (error) {
      res.json({
        state:
          error instanceof GoogleConsentError ? 'reconnect' : 'unavailable',
      });
    }
  });
  if (service === 'gmail') return router;
  router.get('/events', readLimit, requireOwner, async (req, res) => {
    const range = timeRange.safeParse(req.query);
    if (!range.success) {
      res.sendStatus(400);
      return;
    }
    const id: string = res.locals.ownerId;
    const available = await credentials.findOne({ _id: id });
    if (!available) {
      res.status(409).json({ error: 'Google Calendar is not connected.' });
      return;
    }
    try {
      const reader = createGoogleCalendarReader(async () => {
        const token = await requestCalendarToken(
          oauth,
          {
            refreshToken: vault.open(available.refreshToken, id),
          },
          request,
        );
        return token.access_token;
      }, request);
      res.json({ events: await reader.listEvents(range.data) });
    } catch (error) {
      res.status(502).json({
        error:
          error instanceof GoogleCalendarError
            ? error.message
            : 'Google authorization or Calendar access failed. Try reconnecting.',
      });
    }
  });
  return router;
}
