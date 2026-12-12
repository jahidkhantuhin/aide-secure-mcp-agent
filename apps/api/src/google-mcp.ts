import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { timeRange } from '@aide/shared/mock-world';
import { quarantine } from '@aide/guard/quarantine';
import { z } from 'zod';
import type { Db } from 'mongodb';
import type { createGoogleActions } from './google-actions.js';

export function createGoogleMcpHandlers(
  db: Db,
  google: ReturnType<typeof createGoogleActions>,
) {
  async function ownerId() {
    const owner = await db
      .collection('users')
      .findOne({ ownerSlot: 1 }, { projection: { _id: 1 } });
    if (!owner) throw new Error('The Google MCP owner is unavailable.');
    return String(owner._id);
  }
  function result(structuredContent: Record<string, unknown>) {
    return {
      structuredContent,
      content: [
        { type: 'text' as const, text: JSON.stringify(structuredContent) },
      ],
    };
  }
  const calendar = createMcpHandler(
    () => {
      const server = new McpServer({
        name: 'aide-google-calendar',
        version: '0.1.0',
      });
      server.registerTool(
        'list_events',
        {
          description: 'Read timed events from the connected primary Calendar.',
          inputSchema: timeRange,
          annotations: { readOnlyHint: true, openWorldHint: true },
        },
        async (range) => {
          const client = await google.readCalendar(await ownerId());
          const events = await client.listEvents(range);
          return result({
            events: events.map(({ title, ...event }) => ({
              ...event,
              titleFact: quarantine({ source: 'invite', content: title }),
            })),
          });
        },
      );
      return server;
    },
    { responseMode: 'json' },
  );
  const mail = createMcpHandler(
    () => {
      const server = new McpServer({
        name: 'aide-google-gmail',
        version: '0.1.0',
      });
      server.registerTool(
        'search',
        {
          description:
            'Search the connected Gmail account and return message references.',
          inputSchema: z.strictObject({
            query: z.string().trim().min(1).max(200),
          }),
          annotations: { readOnlyHint: true, openWorldHint: true },
        },
        async ({ query }) => {
          const client = await google.readGmail(await ownerId());
          return result(await client.search(query));
        },
      );
      server.registerTool(
        'read',
        {
          description:
            'Read the guarded sender category and subject facts for one Gmail message.',
          inputSchema: z.strictObject({
            id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
          }),
          annotations: { readOnlyHint: true, openWorldHint: true },
        },
        async ({ id }) => {
          const client = await google.readGmail(await ownerId());
          const { from, subject, threadId } = await client.metadata(id);
          return result({
            id,
            threadId,
            fact: quarantine({
              source: 'email',
              sender: from,
              content: subject,
            }),
          });
        },
      );
      return server;
    },
    { responseMode: 'json' },
  );
  return { '/mcp/google/calendar': calendar, '/mcp/google/mail': mail };
}
