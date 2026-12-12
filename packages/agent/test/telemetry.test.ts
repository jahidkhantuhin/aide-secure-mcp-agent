import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { seedWorld } from '@aide/mock-world';
import {
  traceApprovalWait,
  traceCarrier,
  traced,
  tracedApprovalStage,
} from '@aide/shared/tracing';
import { startTracing } from '@aide/shared/tracing-node';
import { callMockTool } from '../src/tools.js';
import { expect, it } from 'vitest';

type ExportedSpan = {
  name: string;
  traceId: string;
  spanId: string;
  parentSpanId?: string;
};
type TracePayload = {
  resourceSpans: { scopeSpans: { spans: ExportedSpan[] }[] }[];
};

it('exports MCP client and server spans in one trace and restores an approval wait parent', async () => {
  const spans: ExportedSpan[] = [];
  const collector = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const payload: TracePayload = JSON.parse(Buffer.concat(chunks).toString());
    spans.push(
      ...payload.resourceSpans.flatMap((resource) =>
        resource.scopeSpans.flatMap((scope) => scope.spans),
      ),
    );
    res.setHeader('Content-Type', 'application/json');
    res.end('{}');
  }).listen(0, '127.0.0.1');
  await once(collector, 'listening');
  const port = (collector.address() as AddressInfo).port;
  const sdk = startTracing(
    'aide-test',
    'http://127.0.0.1:' + port + '/v1/traces',
  );
  try {
    const carrier = await traced('task.run', async () => {
      const world = seedWorld('trace-test');
      const signal = AbortSignal.timeout(5000);
      await callMockTool(world, 'list_events', '', signal);
      await callMockTool(world, 'search', 'design', signal);
      return traceCarrier();
    });
    const end = new Date();
    traceApprovalWait(
      carrier,
      'fixture',
      'approved',
      new Date(end.getTime() - 1000),
      end,
    );
    const savedCarrier = JSON.parse(JSON.stringify(carrier));
    await tracedApprovalStage('resolve', savedCarrier, 'fixture', () =>
      traced('policy.recheck', async () => undefined),
    );
    await tracedApprovalStage(
      'execute',
      savedCarrier,
      'fixture',
      async () => undefined,
    );
  } finally {
    try {
      await sdk?.shutdown();
    } finally {
      collector.close();
      await once(collector, 'close');
    }
  }
  const root = spans.find((span) => span.name === 'task.run');
  expect(root?.traceId).toMatch(/^[0-9a-f]{32}$/);
  for (const tool of ['list_events', 'search']) {
    const client = spans.find((span) => span.name === 'mcp.client ' + tool);
    expect(client).toMatchObject({
      traceId: root?.traceId,
      parentSpanId: root?.spanId,
    });
    expect(
      spans.find((span) => span.name === 'mcp.server ' + tool),
    ).toMatchObject({
      traceId: root?.traceId,
      parentSpanId: client?.spanId,
    });
  }
  expect(spans.find((span) => span.name === 'approval.wait')).toMatchObject({
    traceId: root?.traceId,
    parentSpanId: root?.spanId,
  });
  for (const stage of ['resolve', 'execute']) {
    expect(
      spans.find((span) => span.name === 'approval.' + stage),
    ).toMatchObject({
      traceId: root?.traceId,
      parentSpanId: root?.spanId,
    });
  }
  expect(spans.find((span) => span.name === 'policy.recheck')).toMatchObject({
    traceId: root?.traceId,
    parentSpanId: spans.find((span) => span.name === 'approval.resolve')
      ?.spanId,
  });
});
