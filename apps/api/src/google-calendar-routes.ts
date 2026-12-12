import { Router, type Request } from 'express';
import type { Db } from 'mongodb';
import { timeRange } from '@aide/shared/mock-world';
import {
  createGoogleCalendarReader,
  GoogleCalendarError,
} from './google-calendar.js';
import {
  createCalendarConsent,
  createGoogleTokenVault,
  requestCalendarToken,
} from './google-oauth.js';

export function createGoogleCalendarRoutes(
  db: Db,
  origin: string,
  settings: { clientId: string; clientSecret: string; key: Buffer },
  owner: (req: Request) => Promise<string | undefined>,
) {
  const oauth = {
    ...settings,
    redirectUri: origin + '/api/google/calendar/callback',
  };
  const vault = createGoogleTokenVault(settings.key);
  const attempts = db.collection<{
    _id: string;
    ownerId: string;
    verifier: string;
    expiresAt: Date;
  }>('googleCalendarOAuthAttempts');
  const credentials = db.collection<{ _id: string; refreshToken: string }>(
    'googleCalendarCredentials',
  );
  const router = Router();

  router.use(async (req, res, next) => {
    const id = await owner(req);
    if (!id) {
      res.sendStatus(401);
      return;
    }
    res.locals.ownerId = id;
    res.set('Referrer-Policy', 'no-referrer');
    next();
  });
  router.post('/connect', async (req, res) => {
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
  router.get('/callback', async (req, res) => {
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
      res.redirect(303, origin + '/workspace?calendar=not-connected');
      return;
    }
    try {
      const token = await requestCalendarToken(oauth, {
        code,
        verifier: attempt.verifier,
      });
      if (!token.refresh_token) {
        res.redirect(303, origin + '/workspace?calendar=not-connected');
        return;
      }
      await credentials.updateOne(
        { _id: id },
        { $set: { refreshToken: vault.seal(token.refresh_token, id) } },
        { upsert: true },
      );
      res.redirect(303, origin + '/workspace?calendar=connected');
    } catch {
      res.redirect(303, origin + '/workspace?calendar=not-connected');
    }
  });
  router.get('/events', async (req, res) => {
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
        const token = await requestCalendarToken(oauth, {
          refreshToken: vault.open(available.refreshToken, id),
        });
        return token.access_token;
      });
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
