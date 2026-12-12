import { createHmac, timingSafeEqual } from 'node:crypto';
import { Router, json, type Request } from 'express';
import { sandboxViewSchema, type SandboxSession } from '@aide/shared/domain';
import type { SandboxRepository } from './sandbox-repository.js';
import { heroFixture, heroViewSchema } from '@aide/shared/demo';
import { checkEgress } from '@aide/guard/egress';
import { evaluatePolicy } from '@aide/guard/policy';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';

const heroCommand = z.strictObject({
  command: z.enum(['preview', 'approve', 'undo']),
});

function heroView(session: SandboxSession) {
  const state = session.hero;
  return heroViewSchema.parse(
    state?.status === 'approved'
      ? {
          status: 'approved',
          undoUntil: state.undoUntil.toISOString(),
          remainingMs: Math.max(0, state.undoUntil.getTime() - Date.now()),
        }
      : { status: state?.status ?? 'ready' },
  );
}

export function createSandboxRouter(
  repository: SandboxRepository,
  settings: {
    secret: string;
    origin: string;
    ttlSeconds: number;
    requestLimit: number;
    tokenBudget: number;
    undoMs: number;
  },
) {
  const router = Router();
  const { secure, name, signature, sessionId } = sandboxCookie(
    settings.origin,
    settings.secret,
  );

  function toView(session: SandboxSession) {
    return sandboxViewSchema.parse({
      world: session.world,
      expiresAt: session.expiresAt.toISOString(),
      tokensRemaining: session.tokensRemaining,
    });
  }

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.post('/', async (req, res) => {
    if (req.get('Origin') !== settings.origin) {
      res.status(403).json({ error: 'Origin forbidden' });
      return;
    }
    const now = new Date();
    const id = sessionId(req);
    if (id && (await repository.read(id, now))) {
      const session = await repository.consume(id, now, settings.requestLimit);
      if (!session) {
        res.status(429).json({ error: 'Sandbox request limit reached' });
        return;
      }
      res.json(toView(session));
      return;
    }

    const session = await repository.create(
      now,
      settings.ttlSeconds,
      settings.tokenBudget,
    );
    res.cookie(name, session._id + '.' + signature(session._id), {
      httpOnly: true,
      sameSite: 'lax',
      secure,
      expires: session.expiresAt,
      path: '/',
    });
    res.status(201).json(toView(session));
  });
  router.get('/', async (req, res) => {
    const now = new Date();
    const id = sessionId(req);
    const session = id
      ? await repository.consume(id, now, settings.requestLimit)
      : null;
    if (session) {
      res.json(toView(session));
      return;
    }
    if (id && (await repository.read(id, now))) {
      res.status(429).json({ error: 'Sandbox request limit reached' });
      return;
    }
    res.status(401).json({ error: 'Sandbox session expired or missing' });
  });
  const heroLimiter = rateLimit({
    windowMs: 60_000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  });
  async function useHeroSession(req: Request, now: Date) {
    const id = sessionId(req);
    if (!id) return 401;
    const session = await repository.consume(id, now, settings.requestLimit);
    return session ?? ((await repository.read(id, now)) ? 429 : 401);
  }
  router.get('/hero', heroLimiter, async (req, res) => {
    const session = await useHeroSession(req, new Date());
    if (typeof session === 'number') res.sendStatus(session);
    else res.json(heroView(session));
  });
  router.post(
    '/hero',
    heroLimiter,
    json({ limit: '1kb' }),
    async (req, res) => {
      if (req.get('Origin') !== settings.origin) {
        res.sendStatus(403);
        return;
      }
      const parsed = heroCommand.safeParse(req.body);
      if (!parsed.success) {
        res.sendStatus(400);
        return;
      }
      const now = new Date();
      const session = await useHeroSession(req, now);
      if (typeof session === 'number') {
        res.sendStatus(session);
        return;
      }
      const { command } = parsed.data;
      if (command !== 'undo') {
        const recipients = [...heroFixture.recipients];
        const move = evaluatePolicy(
          { tool: 'apply_change', recipients: [], sensitivity: 'internal' },
          {},
          [],
          now,
        );
        const send = evaluatePolicy(
          { tool: 'send', recipients, sensitivity: 'internal' },
          {},
          [],
          now,
        );
        const contentAllowed = recipients.every(
          (to) =>
            checkEgress({
              to,
              subject: heroFixture.subject,
              body: heroFixture.body,
            }).outcome === 'allow',
        );
        if (
          move.outcome !== 'require_approval' ||
          send.outcome !== 'require_approval' ||
          !contentAllowed
        ) {
          res.sendStatus(403);
          return;
        }
      }
      if (
        !(await repository.transitionHero(
          session._id,
          command,
          now,
          settings.undoMs,
        ))
      ) {
        res.sendStatus(409);
        return;
      }
      const updated = await repository.read(session._id, now);
      if (!updated) res.sendStatus(401);
      else res.json(heroView(updated));
    },
  );
  return router;
}
export function sandboxCookie(origin: string, secret: string) {
  const secure = origin.startsWith('https:');
  const name = secure ? '__Host-aide_sandbox' : 'aide_sandbox';
  const signature = (id: string) =>
    createHmac('sha256', secret)
      .update('aide:sandbox:' + id)
      .digest('base64url');

  function sessionId(req: Request) {
    const value = req.headers.cookie
      ?.split(';')
      .map((entry) => entry.trim())
      .find((entry) => entry.startsWith(name + '='))
      ?.slice(name.length + 1);
    if (!value || !/^[0-9a-f-]{36}\.[\w-]{43}$/.test(value)) return null;
    const [id, signed] = value.split('.');
    return timingSafeEqual(Buffer.from(signed), Buffer.from(signature(id)))
      ? id
      : null;
  }

  return { secure, name, signature, sessionId };
}
