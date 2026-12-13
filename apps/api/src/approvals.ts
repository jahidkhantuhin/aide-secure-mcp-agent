import { randomUUID } from 'node:crypto';
import { createApprovalGraph } from '@aide/agent/approval';
import { seedWorld } from '@aide/mock-world';
import {
  actionSchema,
  approvalQueueName,
  approvalSchema,
  approvalViewSchema,
  resolveApprovalSchema,
  type Action,
  type Approval,
} from '@aide/shared/approval';
import { calendarEventSchema } from '@aide/shared/mock-world';
import { approvalRunEvent, type Run, type RunEvent } from '@aide/shared/domain';
import type { MongoDBSaver } from '@langchain/langgraph-checkpoint-mongodb';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { Router, type Request } from 'express';
import type { MongoClient } from 'mongodb';
import { z } from 'zod';
import { PolicyRepository } from './policy-repository.js';
import { checkEgress, checkSocialEgress } from '@aide/guard/egress';
import { recordGuard } from './guard-activity.js';
import type { createGoogleActions } from './google-actions.js';
import type { createSocialActions } from './social-actions.js';
import type { createApprovalNotifications } from './approval-notifications.js';
import { approvalLinkToken } from './approval-links.js';
import { rateLimit } from 'express-rate-limit';
import {
  traceApprovalWait,
  traceCarrier,
  traced,
  tracedApprovalStage,
} from '@aide/shared/tracing';

function approvalView(row: Approval) {
  const { ownerId, processedAt, ...item } = approvalSchema.parse(row);
  void ownerId;
  void processedAt;
  return approvalViewSchema.parse({
    ...item,
    createdAt: row.createdAt.toISOString(),
    undoUntil: row.undoUntil?.toISOString(),
  });
}

export function createApprovalsRouter(
  mongo: MongoClient,
  checkpointer: MongoDBSaver,
  redisUrl: string,
  undoMs: number,
  origin: string,
  owner: (req: Request) => Promise<string | undefined>,
  googlePreview?: ReturnType<typeof createGoogleActions>['preview'],
  socialPreview?: ReturnType<typeof createSocialActions>['preview'],
  notifications?: ReturnType<typeof createApprovalNotifications>,
) {
  const router = Router();
  const db = mongo.db();
  const approvals = db.collection<Approval>('approvals');
  const events = db.collection<RunEvent>('runEvents');
  const policy = new PolicyRepository(db);
  const graph = createApprovalGraph(checkpointer);
  async function preview(ownerId: string, action: Action, runId: string) {
    const emails = action.tool === 'send' ? [action.content.to] : [];
    const policyDecision = await policy.decide(
      { id: ownerId, kind: 'owner' },
      { tool: action.tool, recipients: emails, sensitivity: 'internal' },
      'preview',
      new Date(),
      runId,
    );
    const egress =
      action.tool === 'send'
        ? checkEgress(action.content)
        : action.tool === 'publish_social'
          ? checkSocialEgress(action.content.text)
          : null;
    if (egress && egress.outcome !== 'allow')
      await recordGuard(
        db,
        { kind: 'owner', id: ownerId },
        {
          layer: 'egress',
          outcome: egress.outcome === 'deny' ? 'blocked' : 'approval_required',
          reason: egress.reasons.join(' '),
        },
      );
    const decision =
      egress?.outcome === 'deny' ||
      (policyDecision.outcome === 'allow' &&
        egress?.outcome === 'require_approval')
        ? egress
        : policyDecision;
    const recipients = emails.map((email) => ({
      email,
      external: !email.toLowerCase().endsWith('@example.test'),
    }));
    const high = recipients.some(({ external }) => external);
    const live = action.provider === 'google';
    let social:
      Awaited<ReturnType<NonNullable<typeof socialPreview>>> | undefined;
    if (
      action.tool === 'publish_social' &&
      action.provider === 'mastodon' &&
      decision.outcome !== 'deny'
    ) {
      if (!socialPreview) return null;
      try {
        social = await socialPreview(action.content.text);
      } catch {
        return null;
      }
    }
    let google:
      Awaited<ReturnType<NonNullable<typeof googlePreview>>> | undefined;
    if (live && decision.outcome !== 'deny') {
      if (!googlePreview) return null;
      try {
        google = await googlePreview(ownerId, action);
      } catch {
        return null;
      }
    }
    const stored =
      action.tool === 'apply_change' && !live
        ? await db
            .collection('mockCalendar')
            .findOne({ ownerId, eventId: action.eventId })
        : null;
    const before = live
      ? google?.event
      : action.tool === 'apply_change'
        ? stored
          ? calendarEventSchema.parse(stored.event)
          : seedWorld(ownerId).calendar.find(({ id }) => id === action.eventId)
        : null;
    if (
      action.tool === 'apply_change' &&
      !before &&
      decision.outcome !== 'deny'
    )
      return null;
    return {
      decision,
      recipients,
      risk: high || social ? ('high' as const) : ('moderate' as const),
      reversibility:
        action.tool === 'publish_social'
          ? social
            ? 'Undo before Aide posts to the Mastodon test account.'
            : 'Undo before the post appears in the mock account.'
          : live
            ? 'Undo before Aide sends the approved action to Google.'
            : action.tool === 'send'
              ? 'Undo before the send reaches the mock outbox.'
              : 'Undo before the move. The original event is retained.',
      riskReason:
        action.tool === 'publish_social'
          ? social
            ? 'This post will be visible to followers of the dedicated test account.'
            : 'Review the wording before it appears on the mock account.'
          : high
            ? 'An external recipient could receive the contents.'
            : action.tool === 'send'
              ? 'The recipient could receive incorrect information.'
              : 'Moving the meeting could create a scheduling conflict.',
      ...(google && {
        google: {
          connection: google.connection,
          ...(google.etag !== undefined && { etag: google.etag }),
        },
      }),
      ...(social && { social }),
      ...(before && action.tool === 'apply_change'
        ? {
            calendar: {
              before,
              after: {
                ...before,
                ...action.when,
                revision: before.revision + 1,
              },
            },
          }
        : {}),
    };
  }

  router.use(async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'GET' && req.get('origin') !== origin) {
      res.sendStatus(403);
      return;
    }
    const ownerId = await owner(req);
    if (!ownerId) {
      res.sendStatus(401);
      return;
    }
    res.locals.ownerId = ownerId;
    next();
  });

  router.get('/', async (_req, res) => {
    const rows = await approvals
      .find({ ownerId: res.locals.ownerId })
      .sort({ createdAt: -1 })
      .limit(40)
      .toArray();
    res.json(rows.map(approvalView));
  });

  if (notifications) {
    const mobileLimiter = rateLimit({
      windowMs: 60_000,
      limit: 20,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
    });
    router.post('/mobile-preview', mobileLimiter, async (req, res) => {
      const token = approvalLinkToken.safeParse(req.body?.token);
      const ownerId: string = res.locals.ownerId;
      const link = token.success
        ? notifications.verify(token.data, ownerId)
        : null;
      if (!link) {
        res.sendStatus(403);
        return;
      }
      const row = await approvals.findOne({
        _id: link.id,
        ownerId,
        version: link.version,
        status: 'pending',
      });
      if (!row) {
        res.sendStatus(409);
        return;
      }
      res.json(approvalView(row));
    });
  }

  router.post('/', async (req, res) => {
    const parsed = actionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.sendStatus(400);
      return;
    }
    const ownerId: string = res.locals.ownerId;
    const id = randomUUID();
    const runId = randomUUID();
    const now = new Date();
    await traced(
      'approval.request',
      async () => {
        const card = await preview(ownerId, parsed.data, runId);
        if (!card) {
          res.sendStatus(404);
          return;
        }
        if (card.decision.outcome === 'deny') {
          res.status(403).json(card.decision);
          return;
        }
        const errors = await checkpointer.setup();
        if (errors.length)
          throw new AggregateError(errors, 'Approval checkpointer unavailable');
        await graph.pause(runId, id);
        const approval = approvalSchema.parse({
          _id: id,
          runId,
          ownerId,
          action: parsed.data,
          preview: card,
          status: 'pending',
          version: 0,
          createdAt: now,
        });
        await mongo.withSession((session) =>
          session.withTransaction(async () => {
            await approvals.insertOne(approval, { session });
            await db.collection<Run>('runs').insertOne(
              {
                _id: runId,
                principal: { kind: 'owner', id: ownerId },
                status: 'pending',
                createdAt: now,
                updatedAt: now,
                trace: traceCarrier(),
              },
              { session },
            );
            await events.insertMany(
              [
                approvalRunEvent(runId, 1, now, { type: 'RUN_STARTED' }),
                approvalRunEvent(runId, 2, now, {
                  type: 'APPROVAL_REQUESTED',
                  approvalId: id,
                }),
              ],
              { session },
            );
          }),
        );
        await notifications?.notify(approval).catch(() => {
          console.error('Approval notification delivery failed');
        });
        res.status(201).json({ id, runId });
      },
      { attributes: { 'aide.run.id': runId } },
    );
  });

  router.post('/:id/edit', async (req, res) => {
    const parsed = z
      .strictObject({ version: z.int().nonnegative(), action: actionSchema })
      .safeParse(req.body);
    if (!parsed.success) {
      res.sendStatus(400);
      return;
    }
    const ownerId: string = res.locals.ownerId;
    const { version, action } = parsed.data;
    const filter = {
      _id: { $eq: req.params.id },
      ownerId,
      version: { $eq: version },
      status: 'pending' as const,
    };
    const row = await approvals.findOne(filter);
    if (
      !row ||
      row.action.tool !== action.tool ||
      row.action.provider !== action.provider
    ) {
      res.sendStatus(409);
      return;
    }
    const card = await preview(ownerId, action, row.runId);
    if (!card || card.decision.outcome === 'deny') {
      res.sendStatus(403);
      return;
    }
    const updated = await approvals.updateOne(filter, {
      $set: { action, preview: card },
      $inc: { version: 1 },
    });
    res.sendStatus(updated.modifiedCount ? 204 : 409);
  });

  const resolveLimiter = rateLimit({
    windowMs: 60_000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  });
  router.post('/:id/resolve', resolveLimiter, async (req, res) => {
    const id = req.params.id;
    if (typeof id !== 'string') {
      res.sendStatus(400);
      return;
    }
    const ownerId: string = res.locals.ownerId;
    const mobile = Object.hasOwn(req.body ?? {}, 'token');
    const token = approvalLinkToken.safeParse(req.body?.token);
    const link =
      mobile && token.success
        ? notifications?.verify(token.data, ownerId)
        : null;
    if (mobile && link?.id !== id) {
      res.sendStatus(403);
      return;
    }
    const parsed = resolveApprovalSchema.safeParse(
      link ? { version: link.version, decision: 'approved' } : req.body,
    );
    if (!parsed.success) {
      res.sendStatus(400);
      return;
    }
    const { version } = parsed.data;
    const decision =
      parsed.data.decision === 'approved' ? 'approved' : 'rejected';
    const filter = {
      _id: { $eq: id },
      ownerId,
      version: { $eq: version },
      status: 'pending' as const,
    };
    const row = await approvals.findOne(filter);
    if (!row) {
      res.sendStatus(409);
      return;
    }
    const saved = approvalSchema.parse(row);
    const now = new Date();
    const action = saved.action;
    const run = await db
      .collection<Run>('runs')
      .findOne({ _id: saved.runId }, { projection: { trace: 1 } })
      .catch(() => null);
    await tracedApprovalStage('resolve', run?.trace, saved.runId, async () => {
      const card =
        decision === 'approved'
          ? await preview(ownerId, action, saved.runId)
          : saved.preview;
      if (
        !card ||
        (decision === 'approved' && card.decision.outcome === 'deny')
      ) {
        res.status(403).json(card?.decision);
        return;
      }
      if (
        decision === 'approved' &&
        (saved.preview.calendar?.before.revision !==
          card.calendar?.before.revision ||
          saved.preview.google?.etag !== card.google?.etag ||
          saved.preview.google?.connection !== card.google?.connection ||
          saved.preview.social?.accountId !== card.social?.accountId ||
          saved.preview.social?.origin !== card.social?.origin ||
          saved.preview.social?.handle !== card.social?.handle)
      ) {
        res.status(409).json({
          error: 'The action or destination changed since this preview.',
        });
        return;
      }
      const updated = await mongo.withSession((session) =>
        session.withTransaction(async () => {
          if (link && link.expiresAt <= Date.now()) return false;
          const result = await approvals.updateOne(
            filter,
            {
              $inc: { version: 1 },
              $set: {
                status: decision,
                action,
                preview: card,
                ...(decision === 'approved'
                  ? { undoUntil: new Date(now.getTime() + undoMs) }
                  : {}),
                ...(card.calendar && decision === 'approved'
                  ? {
                      inverse: {
                        eventId: card.calendar.before.id,
                        revision: card.calendar.after.revision,
                        when: {
                          start: card.calendar.before.start,
                          end: card.calendar.before.end,
                        },
                      },
                    }
                  : {}),
              },
            },
            { session },
          );
          if (!result.modifiedCount) return false;
          await events.insertOne(
            approvalRunEvent(saved.runId, 3, now, {
              type: 'APPROVAL_RESOLVED',
              approvalId: saved._id,
              decision,
              approverId: ownerId,
            }),
            { session },
          );
          return true;
        }),
      );
      if (updated) {
        traceApprovalWait(
          run?.trace,
          saved.runId,
          decision,
          saved.createdAt,
          now,
        );
      }
      res.sendStatus(updated ? 204 : 409);
    });
  });

  router.post('/:id/undo', async (req, res) => {
    const now = new Date();
    const result = await mongo.withSession((session) =>
      session.withTransaction(async () => {
        const row = await approvals.findOneAndUpdate(
          {
            _id: req.params.id,
            ownerId: res.locals.ownerId,
            status: 'approved',
            undoUntil: { $gt: now },
          },
          { $set: { status: 'undone' }, $inc: { version: 1 } },
          { session, returnDocument: 'after' },
        );
        if (row)
          await events.insertOne(
            approvalRunEvent(row.runId, 4, now, {
              type: 'APPROVAL_UNDONE',
              approvalId: row._id,
            }),
            { session },
          );
        return row;
      }),
    );
    if (!result) {
      res.sendStatus(409);
      return;
    }
    const connection = new Redis(redisUrl, {
      maxRetriesPerRequest: 1,
      retryStrategy: () => null,
      connectTimeout: 1500,
    });
    connection.on('error', () => {});
    const queue = new Queue(approvalQueueName(db.databaseName), { connection });
    queue.on('error', () => {});
    try {
      await queue.remove(result._id);
    } catch {
      /* MongoDB already committed the cancellation. */
    } finally {
      try {
        await queue.close();
      } finally {
        connection.disconnect();
      }
    }
    res.sendStatus(204);
  });
  return router;
}
