import {
  Client,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client';
import type { Db } from 'mongodb';
import { expect, it, vi } from 'vitest';
import { configSchema } from '../src/config.js';
import { createGoogleActions } from '../src/google-actions.js';
import { createGoogleMcpHandlers } from '../src/google-mcp.js';
import { createGoogleTokenVault } from '../src/google-oauth.js';

it('serves Gmail references and guarded metadata through read-only MCP tools', async () => {
  const key = 'ac'.repeat(32);
  const config = configSchema.parse({
    AIDE_GOOGLE_GMAIL_ENABLED: 'true',
    AIDE_SESSION_SECRET: 's'.repeat(32),
    AIDE_GOOGLE_OAUTH_CLIENT_ID: 'client',
    AIDE_GOOGLE_OAUTH_CLIENT_SECRET: 'secret',
    AIDE_GOOGLE_TOKEN_KEY: key,
  });
  const refreshToken = createGoogleTokenVault(Buffer.from(key, 'hex')).seal(
    'refresh',
    'gmail:owner',
  );
  const db = {
    collection: (name: string) => ({
      findOne: async () =>
        name === 'users' ? { _id: 'owner' } : { refreshToken },
    }),
  } as unknown as Db;
  const token = () =>
    Response.json({ access_token: 'access', expires_in: 3600 });
  const message = { id: 'msg1', threadId: 'thread1' };
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(token())
    .mockResolvedValueOnce(Response.json({ messages: [message] }))
    .mockResolvedValueOnce(token())
    .mockResolvedValueOnce(
      Response.json({
        ...message,
        payload: {
          headers: [{ name: 'Subject', value: 'Fixture subject 2026-12-12' }],
        },
      }),
    );
  const handlers = createGoogleMcpHandlers(
    db,
    createGoogleActions(db, config, request),
  );
  const handler = handlers['/mcp/google/mail'];
  const url = new URL('http://localhost/mcp/google/mail');
  const client = new Client(
    { name: 'google-fixture', version: '1' },
    { versionNegotiation: { mode: 'auto' } },
  );
  try {
    await client.connect(
      new StreamableHTTPClientTransport(url, {
        fetch: (input, options) => handler.fetch(new Request(input, options)),
      }),
    );
    expect((await client.listTools()).tools.map(({ name }) => name)).toEqual([
      'search',
      'read',
    ]);
    const search = await client.callTool({
      name: 'search',
      arguments: { query: 'in:inbox' },
    });
    expect(search.structuredContent).toMatchObject({ messages: [message] });
    const mail = await client.callTool({
      name: 'read',
      arguments: { id: message.id },
    });
    expect(mail.structuredContent).toMatchObject({
      id: message.id,
      fact: { dates: ['2026-12-12'] },
    });
    expect(JSON.stringify(mail)).not.toContain('Fixture subject');
  } finally {
    await client.close();
    await Promise.all(Object.values(handlers).map((item) => item.close()));
  }
});
