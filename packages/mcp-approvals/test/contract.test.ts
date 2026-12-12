import type { Approval } from '@aide/shared/approval';
import {
  Client,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client';
import { expect, it, vi } from 'vitest';
import { createApprovalHandler } from '../src/index.js';

const approval: Approval = {
  _id: '7ff1a11f-7e8e-449b-89ce-075fc9d81078',
  runId: '954e728f-94b8-44c3-bbba-e602532bb508',
  ownerId: 'fixture-owner',
  action: {
    tool: 'send',
    content: {
      to: 'ari@example.test',
      subject: 'Design review',
      body: 'Private body',
    },
  },
  preview: {
    decision: {
      outcome: 'require_approval',
      reasons: ['Human review required.'],
    },
    risk: 'moderate',
    riskReason: 'Wrong recipient',
    reversibility: 'Undo before sending.',
    recipients: [],
  },
  status: 'pending',
  version: 0,
  createdAt: new Date('2026-12-12T00:00:00Z'),
};

async function withClient(
  load: (id: string) => Promise<Approval | null>,
  check: (client: Client) => Promise<void>,
  elicitation?: 'accept' | 'decline',
) {
  const handler = createApprovalHandler(load);
  const client = new Client(
    { name: 'preview-test', version: '1' },
    {
      versionNegotiation: { mode: 'auto' },
      capabilities: elicitation ? { elicitation: { form: {} } } : {},
    },
  );
  if (elicitation)
    client.setRequestHandler('elicitation/create', async () =>
      elicitation === 'accept'
        ? { action: 'accept', content: { id: approval._id } }
        : { action: 'decline' },
    );
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL('http://test.local/mcp'), {
        fetch: (url, init) => handler.fetch(new Request(url, init)),
      }),
    );
    await check(client);
  } finally {
    await client.close();
    await handler.close();
  }
}

it('exposes an MCP App resource and a readable fallback without exposing the mail body', async () => {
  const load = vi.fn(async () => approval);
  await withClient(load, async (client) => {
    const { tools } = await client.listTools();
    expect(tools).toHaveLength(1);
    expect(tools[0]._meta).toMatchObject({
      ui: { resourceUri: 'ui://aide-approvals/preview.html' },
    });
    const { contents } = await client.readResource({
      uri: 'ui://aide-approvals/preview.html',
    });
    expect(contents[0]).toMatchObject({
      mimeType: 'text/html;profile=mcp-app',
      text: expect.stringContaining('textContent'),
    });
    const fallback = await client.callTool({
      name: 'preview_approval',
      arguments: { id: approval._id },
    });
    expect(fallback.content).toEqual([
      { type: 'text', text: expect.stringContaining('Subject: Design review') },
    ]);
    expect(JSON.stringify(fallback)).not.toContain('Private body');
    const missing = await client.callTool({
      name: 'preview_approval',
      arguments: {},
    });
    expect(missing.content).toEqual([
      {
        type: 'text',
        text: expect.stringContaining('Provide the approval ID'),
      },
    ]);
    expect(load).toHaveBeenCalledExactlyOnceWith(approval._id);
  });
});

it('elicits a missing approval ID and skips lookup after a decline', async () => {
  const load = vi.fn(async () => approval);
  await withClient(
    load,
    async (client) => {
      const response = await client.callTool({
        name: 'preview_approval',
        arguments: {},
      });
      expect(response.content).toEqual([
        { type: 'text', text: expect.stringContaining('Status: pending') },
      ]);
    },
    'accept',
  );
  await withClient(
    load,
    async (client) => {
      const response = await client.callTool({
        name: 'preview_approval',
        arguments: {},
      });
      expect(response.content).toEqual([
        { type: 'text', text: 'Approval lookup cancelled.' },
      ]);
    },
    'decline',
  );
  expect(load).toHaveBeenCalledExactlyOnceWith(approval._id);
});
