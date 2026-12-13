import { fromNodeHeaders, toNodeHandler } from 'better-auth/node';
import type { MongoDBSaver } from '@langchain/langgraph-checkpoint-mongodb';
import { ownerViewSchema, type Run } from '@aide/shared/domain';
import { Router, json, type Request } from 'express';
import type { MongoClient } from 'mongodb';
import type { z } from 'zod';
import { createOwnerAuth } from './auth.js';
import type { configSchema } from './config.js';
import { ensureIndexes } from './database.js';
import { SandboxRepository } from './sandbox-repository.js';
import { createSandboxRouter, sandboxCookie } from './sandbox.js';
import { createTaskRouter } from './tasks.js';
import { PolicyRepository } from './policy-repository.js';
import { createTrustRouter } from './trust.js';
import { createApprovalsRouter } from './approvals.js';
import { listGuardActivity } from './guard-activity.js';
import type { createPublicSandboxLimits } from './public-sandbox.js';
import { createSecurityLab } from './security-lab.js';
import { createGoogleOwnerRoutes } from './google-owner-routes.js';
import { createGoogleActions } from './google-actions.js';
import { createSocialActions } from './social-actions.js';
import { createResearch, searchQuery } from '@aide/mcp-research';
import { rateLimit } from 'express-rate-limit';
import { createApprovalNotifications } from './approval-notifications.js';
import { createApprovalWebhook } from './approval-webhook.js';

export function createSessionRoutes(
  mongo: MongoClient,
  config: z.infer<typeof configSchema>,
  sandboxSecret: string,
  checkpointer?: MongoDBSaver,
  publicLimits?: ReturnType<typeof createPublicSandboxLimits>,
  researchOptions?: Parameters<typeof createResearch>[0],
) {
  const router = Router();
  const origin = new URL(config.WEB_ORIGIN).origin;
  if (
    !config.SANDBOX_PUBLIC &&
    config.AIDE_WHATSAPP_APPROVALS_ENABLED === 'true' &&
    config.AIDE_WHATSAPP_WEBHOOK_VERIFY_TOKEN &&
    config.AIDE_WHATSAPP_APP_SECRET
  ) {
    router.use(
      '/api/approval-webhooks/whatsapp',
      createApprovalWebhook(
        config.AIDE_WHATSAPP_WEBHOOK_VERIFY_TOKEN,
        config.AIDE_WHATSAPP_APP_SECRET,
      ),
    );
  }
  const db = mongo.db();
  const cookie = sandboxCookie(origin, sandboxSecret);
  if (config.SANDBOX_PUBLIC) {
    if (!publicLimits) throw new Error('Public sandbox requires Redis limits');
    router.use(
      ['/api/sandbox', '/tasks', '/activity', '/api/security-lab'],
      async (req, res, next) => {
        if (!(await publicLimits.request(cookie.sessionId(req)))) {
          res
            .status(429)
            .json({ error: 'Public sandbox request limit reached' });
          return;
        }
        next();
      },
    );
  }
  let indexes: Promise<void> | undefined;
  function ready() {
    indexes ??= ensureIndexes(db).catch((error: unknown) => {
      indexes = undefined;
      throw error;
    });
    return indexes;
  }

  router.use(
    [
      '/api/auth',
      '/api/sandbox',
      '/api/security-lab',
      '/api/google/calendar',
      '/api/google/gmail',
      '/tasks',
      '/trust',
      '/approvals',
      '/activity',
    ],
    async (_req, res, next) => {
      res.set('Cache-Control', 'no-store');
      await ready();
      next();
    },
  );
  const secret = config.AIDE_SESSION_SECRET;
  const auth =
    secret && !config.SANDBOX_PUBLIC
      ? createOwnerAuth(mongo, origin, secret)
      : null;
  const getOwner = (req: Request) =>
    auth?.api.getSession({
      headers: fromNodeHeaders(req.headers),
      query: { disableRefresh: true },
    });
  const {
    AIDE_GOOGLE_OAUTH_CLIENT_ID: clientId,
    AIDE_GOOGLE_OAUTH_CLIENT_SECRET: clientSecret,
    AIDE_GOOGLE_TOKEN_KEY: tokenKey,
  } = config;
  if (!config.SANDBOX_PUBLIC && clientId && clientSecret && tokenKey) {
    const services = {
      calendar: config.AIDE_GOOGLE_CALENDAR_ENABLED,
      gmail: config.AIDE_GOOGLE_GMAIL_ENABLED,
    };
    for (const service of ['calendar', 'gmail'] as const) {
      if (services[service] !== 'true') continue;
      router.use(
        '/api/google/' + service,
        createGoogleOwnerRoutes(
          db,
          origin,
          {
            clientId,
            clientSecret,
            key: Buffer.from(tokenKey, 'hex'),
            writesEnabled: config.AIDE_GOOGLE_WRITES_ENABLED === 'true',
          },
          async (req) => (await getOwner(req))?.user.id,
          service,
        ),
      );
    }
  }
  if (auth) {
    const handler = toNodeHandler(auth);
    router.get('/api/auth/me', async (req, res) => {
      const session = await getOwner(req);
      if (!session) {
        res.status(401).json({ error: 'Sign in required' });
        return;
      }
      const { id, email, name } = session.user;
      res.json(ownerViewSchema.parse({ id, email, name }));
    });
    router.post(['/api/auth/sign-in/email', '/api/auth/sign-out'], handler);
  } else {
    router.get('/api/auth/me', (_req, res) => {
      res.status(401).json({ error: 'Sign in required' });
    });
  }
  const sandbox = new SandboxRepository(db);
  router.use(
    '/api/security-lab',
    createSecurityLab(db, origin, async (req) => {
      const id = cookie.sessionId(req);
      if (!id) return 401;
      const now = new Date();
      const session = await sandbox.consume(
        id,
        now,
        config.SANDBOX_REQUESTS_PER_MINUTE,
      );
      return session ?? ((await sandbox.read(id, now)) ? 429 : 401);
    }),
  );
  const policy = new PolicyRepository(db);
  if (auth) {
    const usageLimiter = rateLimit({
      windowMs: 60_000,
      limit: 20,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
    });
    router.get('/api/usage', usageLimiter, async (req, res) => {
      res.set('Cache-Control', 'no-store');
      const owner = await getOwner(req);
      if (!owner) {
        res.sendStatus(401);
        return;
      }
      await ready();
      const rows = await db
        .collection<Run>('runs')
        .find(
          {
            'principal.kind': 'owner',
            'principal.id': owner.user.id,
            usage: { $exists: true },
          },
          { projection: { createdAt: 1, status: 1, usage: 1, trace: 1 } },
        )
        .sort({ createdAt: -1, _id: -1 })
        .limit(25)
        .toArray();
      res.json(
        rows.map((row) => ({
          id: row._id,
          createdAt: row.createdAt,
          status: row.status,
          usage: row.usage,
          traceId: row.trace?.traceparent?.split('-')[1],
        })),
      );
    });
  }
  if (auth && config.AIDE_MORNING_BRIEF_ENABLED === 'true') {
    const briefLimiter = rateLimit({
      windowMs: 60_000,
      limit: 20,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
    });
    router.get('/api/brief', briefLimiter, async (req, res) => {
      res.set('Cache-Control', 'no-store');
      const owner = await getOwner(req);
      if (!owner) {
        res.sendStatus(401);
        return;
      }
      const brief = await db
        .collection<{ _id: string }>('morningBriefs')
        .findOne(
          { _id: owner.user.id },
          { projection: { _id: 0, day: 1, conflicts: 1, proposals: 1 } },
        );
      res.json(brief);
    });
  }
  if (!config.SANDBOX_PUBLIC) {
    const research = createResearch(researchOptions);
    const limiter = rateLimit({
      windowMs: 60_000,
      limit: 20,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
    });
    router.get('/api/research', limiter, async (req, res) => {
      res.set('Cache-Control', 'no-store');
      const owner = await getOwner(req);
      if (!owner) {
        res.sendStatus(401);
        return;
      }
      const query = searchQuery.safeParse(req.query.q);
      if (!query.success) {
        res.sendStatus(400);
        return;
      }
      await ready();
      const decision = await policy.decide(
        { id: owner.user.id, kind: 'owner' },
        {
          tool: 'web_search',
          recipients: [],
          sensitivity: 'public',
        },
        'agent',
        new Date(),
      );
      if (decision.outcome !== 'allow') {
        res.status(403).json(decision);
        return;
      }
      try {
        res.json(await research.searchForDisplay(query.data));
      } catch {
        res.status(502).json({ error: 'Research provider unavailable.' });
      }
    });
  }
  router.use(
    '/trust',
    json({ limit: '16kb' }),
    createTrustRouter(policy, origin, async (req) => {
      const owner = await getOwner(req);
      return owner ? { kind: 'owner', id: owner.user.id } : null;
    }),
  );
  router.get('/activity', async (req, res) => {
    if (req.query.scope === 'sandbox') {
      const id = cookie.sessionId(req);
      if (!id || !(await sandbox.read(id, new Date()))) {
        res.sendStatus(401);
        return;
      }
      res.json(await listGuardActivity(db, { kind: 'sandbox', id }));
      return;
    }
    const owner = await getOwner(req);
    if (!owner) {
      res.sendStatus(401);
      return;
    }
    res.json(await listGuardActivity(db, { kind: 'owner', id: owner.user.id }));
  });
  if (checkpointer && !config.SANDBOX_PUBLIC)
    router.use(
      '/approvals',
      json({ limit: '16kb' }),
      createApprovalsRouter(
        mongo,
        checkpointer,
        config.REDIS_URL,
        config.AIDE_UNDO_SECONDS * 1000,
        origin,
        async (req) => (await getOwner(req))?.user.id,
        createGoogleActions(db, config).preview,
        createSocialActions(config).preview,
        secret
          ? createApprovalNotifications(db, config, origin, secret)
          : undefined,
      ),
    );
  if (checkpointer)
    router.use(
      '/tasks',
      json({ limit: '8kb' }),
      createTaskRouter(
        mongo,
        checkpointer,
        config,
        async (req) => {
          const id = req.query.scope === 'owner' ? null : cookie.sessionId(req);
          const session = id ? await sandbox.read(id, new Date()) : null;
          if (session) {
            return {
              principal: { kind: 'sandbox', id: session._id },
              world: session.world,
              charge: async () => {
                const cost = 1000;
                if (session.tokensRemaining < cost) return false;
                if (publicLimits && !(await publicLimits.task(cost)))
                  return false;
                return Boolean(
                  await sandbox.consume(
                    session._id,
                    new Date(),
                    config.SANDBOX_REQUESTS_PER_MINUTE,
                    cost,
                  ),
                );
              },
            };
          }
          if (req.query.scope === 'sandbox') return null;
          const owner = await getOwner(req);
          return owner
            ? { principal: { kind: 'owner', id: owner.user.id } }
            : null;
        },
        undefined,
        policy,
      ),
    );
  router.use(
    '/api/sandbox',
    createSandboxRouter(sandbox, {
      secret: sandboxSecret,
      origin,
      ttlSeconds: config.SANDBOX_TTL_SECONDS,
      requestLimit: config.SANDBOX_REQUESTS_PER_MINUTE,
      tokenBudget: config.SANDBOX_TOKEN_BUDGET,
      undoMs: config.AIDE_UNDO_SECONDS * 1000,
    }),
  );
  return router;
}
