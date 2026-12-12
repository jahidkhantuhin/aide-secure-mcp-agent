import type { Approval } from '@aide/shared/approval';
import {
  acceptedContent,
  createMcpHandler,
  inputRequired,
  inputResponse,
  McpServer,
} from '@modelcontextprotocol/server';
import { z } from 'zod';
import { appMimeType, cardHtml, resourceUri } from './card.js';

const input = z.object({
  id: z.string().length(36).meta({ title: 'Approval ID' }),
});
const text = (value: string) => ({
  content: [{ type: 'text' as const, text: value }],
});

export function createApprovalHandler(
  load: (id: string) => Promise<Approval | null>,
) {
  return createMcpHandler(
    () => {
      const server = new McpServer({
        name: 'aide-approvals',
        version: '0.1.0',
      });
      server.registerResource(
        'Approval preview',
        resourceUri,
        { mimeType: appMimeType },
        async () => ({
          contents: [
            { uri: resourceUri, mimeType: appMimeType, text: cardHtml },
          ],
        }),
      );
      server.registerTool(
        'preview_approval',
        {
          description:
            'Read an existing Aide approval card. Decisions are made in the Aide workspace.',
          inputSchema: z.strictObject({ id: z.uuid().optional() }),
          annotations: {
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
          },
          _meta: { ui: { resourceUri } },
        },
        async ({ id }, ctx) => {
          const reply = inputResponse(ctx.mcpReq.inputResponses, 'approval');
          if (reply.kind === 'elicit' && reply.action !== 'accept')
            return text('Approval lookup cancelled.');
          const selected =
            id ??
            acceptedContent(ctx.mcpReq.inputResponses, 'approval', input)?.id;
          if (!selected) {
            if (
              reply.kind !== 'missing' ||
              !server.server.getClientCapabilities()?.elicitation?.form
            )
              return text(
                'Provide the approval ID as the id argument to preview_approval.',
              );
            return inputRequired({
              inputRequests: {
                approval: inputRequired.elicit({
                  message: 'Which approval should Aide preview?',
                  requestedSchema: input,
                }),
              },
            });
          }
          if (!z.uuid().safeParse(selected).success)
            return text('Provide a valid approval ID.');
          const item = await load(selected);
          if (!item) return text('Approval not found.');
          const { action, preview } = item;
          const lines = [
            `Status: ${item.status}`,
            `Action: ${action.tool === 'send' ? 'Send mail' : action.tool === 'publish_social' ? 'Publish mock social post' : 'Move calendar event'}`,
            `Provider: ${action.provider === 'google' ? 'Google' : 'mock'}`,
            `Risk: ${preview.risk}`,
          ];
          if (action.tool === 'send')
            lines.push(
              `To: ${action.content.to}`,
              `Subject: ${action.content.subject}`,
            );
          if (preview.calendar) {
            lines.push(
              `Before: ${preview.calendar.before.start} – ${preview.calendar.before.end}`,
              `After: ${preview.calendar.after.start} – ${preview.calendar.after.end}`,
            );
          }
          lines.push(...preview.decision.reasons, preview.reversibility);
          return text(lines.join('\n'));
        },
      );
      return server;
    },
    { responseMode: 'sse' },
  );
}
