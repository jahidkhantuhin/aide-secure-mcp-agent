import { checkSocialEgress } from '@aide/guard/egress';
import { socialDraftSchema } from '@aide/shared/approval';
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';

export function createSocialHandler() {
  return createMcpHandler(
    () => {
      const server = new McpServer({ name: 'aide-social', version: '0.1.0' });
      server.registerTool(
        'preview_social',
        {
          description:
            'Check a draft for the mock social account. Submit it in Aide Approvals to request publication.',
          inputSchema: socialDraftSchema,
          annotations: { readOnlyHint: true, openWorldHint: false },
        },
        async ({ text }) => {
          const decision = checkSocialEgress(text);
          const allowed = decision.outcome !== 'deny';
          return {
            structuredContent: { decision, ...(allowed && { text }) },
            content: [
              {
                type: 'text' as const,
                text: allowed
                  ? 'Draft is ready to request mock publication in Aide Approvals.'
                  : decision.reasons.join(' '),
              },
            ],
          };
        },
      );
      return server;
    },
    { responseMode: 'json' },
  );
}
