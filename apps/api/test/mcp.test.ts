import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import {
  Client,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client';
import request from 'supertest';
import express from 'express';
import { expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createMcpRoutes } from '../src/mcp-routes.js';

const ping = async () => 'PONG';

it('caps bursts against an OAuth-protected MCP resource', async () => {
  const origin = 'https://mcp.example.test';
  const issuer = 'https://issuer.example.test';
  const mcp = createMcpRoutes({ origin, issuer, jwksUrl: issuer + '/keys' });
  const listener = express().use(mcp.router).listen(0, '127.0.0.1');
  try {
    await once(listener, 'listening');
    const api = request(listener);
    for (let attempt = 0; attempt < 120; attempt++)
      await api.post('/mcp/calendar').expect(401);
    await api.post('/mcp/calendar').expect(429);
    await api.post('/mcp/mail').expect(401);
  } finally {
    await mcp.close();
    await new Promise<void>((resolve) => listener.close(() => resolve()));
  }
});

it('requires a bearer token when the MCP resource is configured for OAuth', async () => {
  const origin = 'https://mcp.example.test';
  const issuer = 'https://issuer.example.test';
  const mcp = createMcpRoutes({ origin, issuer, jwksUrl: issuer + '/keys' });
  const app = request(
    createApp({ mongo: ping, redis: ping }, origin, mcp.router),
  );
  try {
    const path = '/.well-known/oauth-protected-resource/mcp/calendar';
    const metadata = await app.get(path).expect(200);
    expect(metadata.body).toMatchObject({
      resource: origin + '/mcp/calendar',
      authorization_servers: [issuer],
      scopes_supported: ['mcp:calendar'],
    });
    await app
      .post('/mcp/calendar')
      .expect(401)
      .expect(
        'WWW-Authenticate',
        `Bearer resource_metadata="${origin + path}", scope="mcp:calendar"`,
      );
  } finally {
    await mcp.close();
  }
});

it('serves both mock servers over the local Node HTTP mount', async () => {
  const mcp = createMcpRoutes();
  const server = createApp(
    { mongo: ping, redis: ping },
    'http://localhost:3000',
    mcp.router,
  ).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const { port } = server.address() as AddressInfo;
    for (const [path, tool] of [
      ['calendar', 'list_events'],
      ['mail', 'search'],
    ]) {
      const client = new Client(
        { name: 'aide-http-test', version: '0.1.0' },
        { versionNegotiation: { mode: 'auto' } },
      );
      try {
        await client.connect(
          new StreamableHTTPClientTransport(
            new URL(`http://127.0.0.1:${port}/mcp/${path}`),
          ),
        );
        const { tools } = await client.listTools();
        expect(tools.map(({ name }) => name)).toContain(tool);
      } finally {
        await client.close();
      }
    }
    await request(server)
      .post('/mcp/mail')
      .set('Origin', 'https://other.example')
      .expect(403);
  } finally {
    await mcp.close();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
