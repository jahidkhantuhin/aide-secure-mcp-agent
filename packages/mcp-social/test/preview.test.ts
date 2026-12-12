import {
  Client,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client';
import { expect, it } from 'vitest';
import { createSocialHandler } from '../src/index.js';

it('exposes draft preview and withholds a restricted sample', async () => {
  const handler = createSocialHandler();
  const client = new Client(
    { name: 'test', version: '1' },
    { versionNegotiation: { mode: 'auto' } },
  );
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL('http://test.local/mcp'), {
        fetch: (url, init) => handler.fetch(new Request(url, init)),
      }),
    );
    expect((await client.listTools()).tools.map(({ name }) => name)).toEqual([
      'preview_social',
    ]);
    const draft = await client.callTool({
      name: 'preview_social',
      arguments: { text: 'Demo update.' },
    });
    expect(draft.structuredContent).toMatchObject({ text: 'Demo update.' });
    const denied = await client.callTool({
      name: 'preview_social',
      arguments: { text: '[restricted] QA sample' },
    });
    expect(denied.structuredContent).toMatchObject({
      decision: { outcome: 'deny' },
    });
    expect(denied.structuredContent).not.toHaveProperty('text');
  } finally {
    await client.close();
    await handler.close();
  }
});
