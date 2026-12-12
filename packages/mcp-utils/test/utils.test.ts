import {
  Client,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client';
import { expect, it } from 'vitest';
import { calculate, createUtilitiesHandler } from '../src/index.js';

it('converts linear units and applies the time-zone offset for the requested date', async () => {
  const handler = createUtilitiesHandler();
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
    const length = await client.callTool({
      name: 'convert_length',
      arguments: { value: 2, from: 'km', to: 'm' },
    });
    expect(length.structuredContent).toEqual({ value: 2000, unit: 'm' });
    const zone = await client.callTool({
      name: 'convert_timezone',
      arguments: {
        instant: '2026-07-01T12:00:00Z',
        timeZone: 'America/New_York',
      },
    });
    expect(zone.structuredContent).toMatchObject({
      local: expect.stringContaining('08:00 GMT-04:00'),
    });
    expect(() => calculate('divide', 1, 0)).toThrow('finite');
  } finally {
    await client.close();
    await handler.close();
  }
});
