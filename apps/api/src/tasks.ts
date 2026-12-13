import { setTimeout as delay } from 'node:timers/promises';
import {
  callMockTool,
  createLLM,
  MockLLM,
  runGraph,
  type LLM,
} from '@aide/agent';
import {
  agentEventSchema,
  taskInputSchema,
  type Run,
  type Principal,
  type AgentEvent,
  type GoogleReadResult,
} from '@aide/shared/domain';
import { seedWorld } from '@aide/mock-world';
import { calendarEventSchema, type MockWorld } from '@aide/shared/mock-world';
import type { MongoDBSaver } from '@langchain/langgraph-checkpoint-mongodb';
import { Router, type Request } from 'express';
import type { MongoClient } from 'mongodb';
import type { z } from 'zod';
import type { configSchema } from './config.js';
import { TaskRepository } from './task-repository.js';
import { PolicyRepository } from './policy-repository.js';
import { prepareWorld } from './quarantine-world.js';
import { recordGuard } from './guard-activity.js';
import type { GuardNotice } from '@aide/shared/security';
import { traceCarrier, traced } from '@aide/shared/tracing';
import { createTaskUsage } from '@aide/shared/usage';
import { createGoogleActions } from './google-actions.js';
import { googleTask, type GoogleTaskReaders } from './google-task.js';

type TaskAccess = {
  principal: Principal;
  world?: MockWorld;
  charge?: () => Promise<boolean>;
};
const terminal = new Set<AgentEvent['type']>([
  'RUN_FINISHED',
  'RUN_ERROR',
  'RUN_CANCELLED',
]);

export function createTaskRouter(
  mongo: MongoClient,
  checkpointer: MongoDBSaver,
  config: z.infer<typeof configSchema>,
  authorize: (req: Request) => Promise<TaskAccess | null>,
  mock: LLM = new MockLLM(),
  policy: PolicyRepository = new PolicyRepository(mongo.db()),
  googleReaders: (signal: AbortSignal) => GoogleTaskReaders = (signal) =>
    createGoogleActions(mongo.db(), config, (input, init) =>
      fetch(input, {
        ...init,
        signal: init?.signal ? AbortSignal.any([signal, init.signal]) : signal,
      }),
    ),
) {
  const db = mongo.db();
  const repository = new TaskRepository(db);
  let setup: Promise<void> | undefined;
  function setupCheckpointer() {
    setup ??= checkpointer
      .setup()
      .then((errors) => {
        if (errors.length)
          throw new AggregateError(
            errors,
            'Could not set up graph checkpoints',
          );
      })
      .catch((error: unknown) => {
        setup = undefined;
        throw error;
      });
    return setup;
  }
  const provider =
    config.AIDE_LLM_PROVIDER ??
    (config.GOOGLE_GENERATIVE_AI_API_KEY ? 'gemini' : 'mock');
  const owner =
    provider === 'mock'
      ? mock
      : createLLM({
          provider,
          model: config.AIDE_MODEL,
          googleKey: config.GOOGLE_GENERATIVE_AI_API_KEY,
          ollamaUrl: config.OLLAMA_BASE_URL,
        });
  const origin = new URL(config.WEB_ORIGIN).origin;
  const active = new Map<string, AbortController>();
  // Private labels are replayable briefly for the owner, without storing them in MongoDB.
  const liveGoogleDetails = new Map<string, GoogleReadResult>();
  let starting = 0;
  const router = Router();

  async function execute(
    run: Run,
    prompt: string,
    access: TaskAccess,
    controller: AbortController,
    source: 'google' | 'demo',
  ) {
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(60_000),
    ]);
    const base = { runId: run._id, threadId: run._id };
    const taskProvider =
      access.principal.kind === 'sandbox' || source === 'google'
        ? 'mock'
        : provider;
    const input = config.AIDE_INPUT_USD_PER_MILLION_TOKENS;
    const output = config.AIDE_OUTPUT_USD_PER_MILLION_TOKENS;
    const usage = createTaskUsage(
      taskProvider,
      taskProvider === 'mock' ? undefined : config.AIDE_MODEL,
      input !== undefined && output !== undefined
        ? { input, output }
        : undefined,
    );
    let sequence = 0;
    let phase = '';
    let failureMessage: string | undefined;
    async function append(event: { type: string; stepName?: string }) {
      const parsed = agentEventSchema.parse({
        ...base,
        ...event,
        timestamp: Date.now(),
      });
      await repository.append(run._id, sequence + 1, parsed);
      sequence++;
      if (event.type === 'STEP_STARTED') phase = event.stepName ?? '';
    }
    let status: 'completed' | 'failed' | 'cancelled' = 'completed';
    try {
      await append({ type: 'RUN_STARTED' });
      signal.throwIfAborted();
      await setupCheckpointer();
      signal.throwIfAborted();
      const world = access.world ?? seedWorld(run._id);
      if (access.principal.kind === 'owner' && source === 'demo') {
        const changes = await db
          .collection('mockCalendar')
          .find({ ownerId: access.principal.id })
          .toArray();
        const revised = new Map(
          changes.map((row) => [
            row.eventId,
            calendarEventSchema.parse(row.event),
          ]),
        );
        world.calendar = world.calendar.map(
          (event) => revised.get(event.id) ?? event,
        );
      }
      signal.throwIfAborted();
      const prepared =
        source === 'demo'
          ? await traced('task.quarantine', () => prepareWorld(world))
          : undefined;
      const facts = prepared?.facts ?? [];
      const flagged = facts.filter((fact) => fact.signals.length > 0).length;
      const withheld = facts.filter((fact) => fact.riskScore >= 70).length;
      async function notify(notice: GuardNotice) {
        await recordGuard(db, access.principal, notice);
        const event = { type: 'GUARD_NOTICE', notice };
        await append(event);
      }
      const live =
        source === 'google'
          ? googleTask(
              googleReaders(signal),
              access.principal.id,
              notify,
              async (result) => {
                const key = run._id + ':' + result.service;
                if (liveGoogleDetails.size >= 100) {
                  const oldest = liveGoogleDetails.keys().next().value;
                  if (oldest !== undefined) liveGoogleDetails.delete(oldest);
                }
                liveGoogleDetails.set(key, result);
                setTimeout(
                  () => liveGoogleDetails.delete(key),
                  5 * 60_000,
                ).unref();
                const summary: GoogleReadResult =
                  result.service === 'calendar'
                    ? {
                        service: 'calendar',
                        events: result.events.map(({ start, end }) => ({
                          start,
                          end,
                        })),
                      }
                    : {
                        service: 'gmail',
                        visible: result.visible,
                        checked: result.checked,
                      };
                const event = { type: 'GOOGLE_READ_RESULT', result: summary };
                await append(event);
              },
            )
          : undefined;
      if (flagged)
        await notify({
          layer: 'quarantine',
          outcome: withheld ? 'blocked' : 'flagged',
          reason: `${flagged} source(s) flagged. ${withheld} high-risk source(s) withheld.`,
        });
      await runGraph({
        id: run._id,
        prompt,
        signal,
        checkpointer,
        facts: facts.filter((fact) => fact.riskScore < 70),
        llm: live?.llm ?? (access.principal.kind === 'sandbox' ? mock : owner),
        readStepName: live ? 'Read connected Google accounts' : undefined,
        recordUsage: usage.record,
        authorizeTool: async (name) => {
          const decision = await policy.decide(
            access.principal,
            {
              tool: name,
              recipients: [],
              sensitivity: 'internal',
              riskScore: prepared?.riskByTool[name],
            },
            'agent',
            new Date(),
            run._id,
          );
          const event = { type: 'POLICY_DECISION', tool: name, decision };
          await append(event);
          if (decision.outcome !== 'allow') {
            await notify({
              layer: 'policy',
              outcome:
                decision.outcome === 'deny' ? 'blocked' : 'approval_required',
              reason: decision.reasons.join(' '),
            });
            failureMessage =
              decision.outcome === 'require_approval'
                ? `Approval required for ${name}. ${decision.reasons.join(' ')}`
                : `Policy denied ${name}. ${decision.reasons.join(' ')}`;
            throw new Error(failureMessage);
          }
        },
        tool: async (name, query, abortSignal) => {
          if (!live)
            return callMockTool(prepared!.safeWorld, name, query, abortSignal);
          try {
            return await live.read(name, abortSignal);
          } catch (error) {
            failureMessage =
              name === 'list_events'
                ? 'Could not read Google Calendar. Check its connection in Workspace and try again.'
                : 'Could not read Gmail. Check its connection in Workspace and try again.';
            throw error;
          }
        },
        emit: append,
      });
      signal.throwIfAborted();
    } catch (error) {
      status = controller.signal.aborted ? 'cancelled' : 'failed';
      if (status === 'failed' && !failureMessage && phase === 'Plan') {
        const details = error as { statusCode?: unknown };
        const code = details?.statusCode;
        const modelProvider =
          access.principal.kind === 'sandbox' ? 'mock' : provider;
        const reason =
          code === 401 || code === 403
            ? 'Check the provider credentials.'
            : code === 404
              ? 'Check the configured model ID and access.'
              : code === 429
                ? 'The provider rate limit or quota was reached.'
                : 'Check the model configuration or retry the task.';
        failureMessage = `Planning failed (${modelProvider}). ${reason}`;
      }
    }
    const event =
      status === 'completed'
        ? { type: 'RUN_FINISHED' }
        : status === 'cancelled'
          ? { type: 'RUN_CANCELLED' }
          : {
              type: 'RUN_ERROR',
              message: failureMessage ?? 'The task could not finish.',
            };
    await append(event);
    await repository.finish(run._id, status, usage.snapshot(), traceCarrier());
    active.delete(run._id);
  }

  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method === 'POST' && req.get('origin') !== origin) {
      res.status(403).json({ error: 'Origin forbidden' });
      return;
    }
    next();
  });
  router.post('/', async (req, res) => {
    const parsed = taskInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a task up to 1200 characters.' });
      return;
    }
    const access = await authorize(req);
    if (!access) {
      res.status(401).json({ error: 'Open the demo or sign in first.' });
      return;
    }
    const source = parsed.data.source ?? 'demo';
    if (
      source === 'google' &&
      (access.principal.kind !== 'owner' || config.SANDBOX_PUBLIC)
    ) {
      res.status(403).json({
        error:
          'Google reads are available only in the private owner workspace.',
      });
      return;
    }
    if (active.size + starting >= 16) {
      res
        .status(429)
        .json({ error: 'Task capacity or sandbox allowance reached.' });
      return;
    }
    starting++;
    try {
      if (access.charge && !(await access.charge())) {
        res.status(429).json({ error: 'Sandbox allowance reached.' });
        return;
      }
      const run = await repository.create(access.principal);
      const controller = new AbortController();
      active.set(run._id, controller);
      void traced(
        'task.run',
        () => execute(run, parsed.data.prompt, access, controller, source),
        {
          attributes: {
            'aide.run.id': run._id,
            'aide.principal.kind': access.principal.kind,
          },
        },
      ).catch((error: unknown) => {
        active.delete(run._id);
        req.log.error(
          { err: error, runId: run._id },
          'Could not persist task result',
        );
      });
      res.status(202).json({ id: run._id });
    } finally {
      starting--;
    }
  });

  router.post('/:id/cancel', async (req, res) => {
    const access = await authorize(req);
    const run =
      access && (await repository.find(req.params.id, access.principal));
    if (!run) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }
    const controller = active.get(run._id);
    if (!controller) {
      res.status(409).json({ error: 'Task is no longer running' });
      return;
    }
    controller.abort();
    res.status(202).json({ id: run._id });
  });

  router.get('/:id/events', async (req, res) => {
    const access = await authorize(req);
    const run =
      access && (await repository.find(req.params.id, access.principal));
    if (!run) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }
    const raw = req.get('last-event-id') ?? req.query.after ?? '0';
    let cursor = Number(raw);
    if (
      typeof raw !== 'string' ||
      !/^\d+$/.test(raw) ||
      !Number.isSafeInteger(cursor)
    ) {
      res.status(400).json({ error: 'Invalid Last-Event-ID' });
      return;
    }

    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform, private',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    const disconnected = new AbortController();
    res.once('close', () => disconnected.abort());
    const deadline = Date.now() + 65_000;
    let heartbeat = Date.now();
    res.write(': connected\n\n');
    try {
      while (!disconnected.signal.aborted && Date.now() < deadline) {
        if (!res.writableNeedDrain) {
          const rows = await repository.after(run._id, cursor);
          if (res.destroyed) return;
          for (const row of rows) {
            cursor = row.sequence;
            const event = row.event;
            const details =
              event.type === 'GOOGLE_READ_RESULT' &&
              access.principal.kind === 'owner'
                ? liveGoogleDetails.get(run._id + ':' + event.result.service)
                : undefined;
            res.write(
              `id: ${cursor}\ndata: ${JSON.stringify(details ? { ...event, result: details } : event)}\n\n`,
            );
            if (terminal.has(row.event.type)) return;
          }
          if (rows.length === 0 && !active.has(run._id)) {
            const latest = await repository.find(run._id, access.principal);
            // The task might have finished between the first read and the active check.
            if (!(await repository.after(run._id, cursor)).length) {
              if (latest?.status === 'running') {
                const interrupted: AgentEvent = {
                  type: 'RUN_ERROR',
                  threadId: run._id,
                  runId: run._id,
                  timestamp: Date.now(),
                  message:
                    'The task was interrupted. Run it again to continue.',
                };
                res.write('data: ' + JSON.stringify(interrupted) + '\n\n');
              }
              return;
            }
          }
          if (Date.now() - heartbeat >= 10_000) {
            res.write(': heartbeat\n\n');
            heartbeat = Date.now();
          }
        }
        await delay(200, undefined, { signal: disconnected.signal });
      }
    } catch (error) {
      if (!disconnected.signal.aborted)
        req.log.error({ err: error }, 'Task stream interrupted');
    } finally {
      if (!res.destroyed) res.end();
    }
  });
  return router;
}
