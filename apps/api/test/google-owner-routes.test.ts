import { randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';
import supertest from 'supertest';
import { expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { gmailScopes } from '../src/google-gmail.js';
import { createGoogleOwnerRoutes } from '../src/google-owner-routes.js';

const uri = process.env.TEST_MONGODB_URI;

it.skipIf(!uri)(
  'binds Gmail OAuth state to one owner, consumes it once, and reports reconnect',
  async () => {
    const url = new URL(uri!);
    url.pathname = '/aide_google_test_' + randomUUID().replaceAll('-', '');
    const mongo = new MongoClient(url.href);
    const origin = 'http://localhost:3000';
    const provider = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          access_token: 'fixture-access',
          refresh_token: 'fixture-refresh',
          expires_in: 3600,
          scope: gmailScopes.join(' '),
        }),
      )
      .mockResolvedValueOnce(
        Response.json({ error: 'invalid_grant' }, { status: 400 }),
      );
    const router = createGoogleOwnerRoutes(
      mongo.db(),
      origin,
      { clientId: 'client', clientSecret: 'secret', key: Buffer.alloc(32, 1) },
      async (req) => req.get('x-fixture-owner'),
      'gmail',
      provider,
    );
    const ping = async () => 'PONG';
    const api = supertest(
      createApp({ mongo: ping, redis: ping }, origin, router),
    );
    try {
      await api.post('/connect').set('Origin', origin).expect(401);
      const consent = await api
        .post('/connect')
        .set('Origin', origin)
        .set('x-fixture-owner', 'owner')
        .expect(200);
      const auth = new URL(consent.body.url);
      expect(auth.searchParams.get('scope')).toBe(gmailScopes.join(' '));
      expect(auth.searchParams.get('code_challenge_method')).toBe('S256');
      const query = {
        state: auth.searchParams.get('state'),
        code: 'fixture-code',
      };
      await api
        .get('/callback')
        .query(query)
        .set('x-fixture-owner', 'someone-else')
        .expect(400);
      await api
        .get('/callback')
        .query(query)
        .set('x-fixture-owner', 'owner')
        .expect(303)
        .expect('Location', origin + '/workspace?gmail=connected');
      await api
        .get('/callback')
        .query(query)
        .set('x-fixture-owner', 'owner')
        .expect(400);
      const saved = await mongo
        .db()
        .collection<{ _id: string; refreshToken: string }>(
          'googleGmailCredentials',
        )
        .findOne({ _id: 'owner' });
      expect(saved?.refreshToken).toBeTruthy();
      expect(saved?.refreshToken).not.toContain('fixture-refresh');
      await api
        .get('/status')
        .set('x-fixture-owner', 'owner')
        .expect(200, { state: 'reconnect' });
      expect(provider).toHaveBeenCalledTimes(2);
    } finally {
      try {
        await mongo.db().dropDatabase();
      } finally {
        await mongo.close();
      }
    }
  },
);
