import type { Db } from 'mongodb';
import type { Approval } from '@aide/shared/approval';
import { z } from 'zod';
import { createApprovalLinks } from './approval-links.js';

export const approvalNotificationSchema = z.object({
  AIDE_TELEGRAM_APPROVALS_ENABLED: z.enum(['true', 'false']).default('false'),
  AIDE_TELEGRAM_BOT_TOKEN: z
    .string()
    .regex(/^\d+:[\w-]+$/)
    .optional(),
  AIDE_TELEGRAM_CHAT_ID: z
    .string()
    .regex(/^-?\d+$/)
    .optional(),
  AIDE_WHATSAPP_APPROVALS_ENABLED: z.enum(['true', 'false']).default('false'),
  AIDE_WHATSAPP_ACCESS_TOKEN: z.string().min(1).optional(),
  AIDE_WHATSAPP_PHONE_NUMBER_ID: z.string().regex(/^\d+$/).optional(),
  AIDE_WHATSAPP_RECIPIENT: z
    .string()
    .regex(/^[1-9]\d{7,14}$/)
    .optional(),
  AIDE_WHATSAPP_GRAPH_VERSION: z
    .string()
    .regex(/^v\d+\.\d+$/)
    .optional(),
  AIDE_WHATSAPP_APPROVAL_TEMPLATE: z
    .string()
    .regex(/^[a-z0-9_]+$/)
    .optional(),
  AIDE_WHATSAPP_TEMPLATE_LANGUAGE: z
    .string()
    .regex(/^[a-zA-Z_]+$/)
    .default('en_US'),
  AIDE_WHATSAPP_WEBHOOK_VERIFY_TOKEN: z.string().min(16).optional(),
  AIDE_WHATSAPP_APP_SECRET: z.string().min(1).optional(),
});

export function createApprovalNotifications(
  db: Db,
  config: z.output<typeof approvalNotificationSchema>,
  origin: string,
  secret: string,
  request = fetch,
) {
  const links = createApprovalLinks(secret);
  return {
    verify: links.verify,
    async notify(approval: Approval) {
      const { token, expiresAt } = links.issue(approval);
      const url = new URL('/approvals/mobile#' + token, origin).href;
      const deliveries: Promise<void>[] = [];
      async function deliver(
        channel: string,
        endpoint: string,
        body: object,
        accessToken?: string,
      ) {
        const response = await request(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(accessToken && { Authorization: 'Bearer ' + accessToken }),
          },
          body: JSON.stringify(body),
          redirect: 'error',
          signal: AbortSignal.timeout(4000),
        });
        if (!response.ok) throw new Error(channel + ' delivery rejected');
      }
      if (config.AIDE_TELEGRAM_APPROVALS_ENABLED === 'true') {
        deliveries.push(
          deliver(
            'Telegram',
            'https://api.telegram.org/bot' +
              config.AIDE_TELEGRAM_BOT_TOKEN +
              '/sendMessage',
            {
              chat_id: config.AIDE_TELEGRAM_CHAT_ID,
              text: 'Aide has an action for you to review.',
              link_preview_options: { is_disabled: true },
              reply_markup: {
                inline_keyboard: [[{ text: 'Review in Aide', url }]],
              },
            },
          ),
        );
      }
      if (config.AIDE_WHATSAPP_APPROVALS_ENABLED === 'true') {
        deliveries.push(
          deliver(
            'WhatsApp',
            'https://graph.facebook.com/' +
              config.AIDE_WHATSAPP_GRAPH_VERSION +
              '/' +
              config.AIDE_WHATSAPP_PHONE_NUMBER_ID +
              '/messages',
            {
              messaging_product: 'whatsapp',
              to: config.AIDE_WHATSAPP_RECIPIENT,
              type: 'template',
              template: {
                name: config.AIDE_WHATSAPP_APPROVAL_TEMPLATE,
                language: { code: config.AIDE_WHATSAPP_TEMPLATE_LANGUAGE },
                components: [
                  {
                    type: 'button',
                    sub_type: 'url',
                    index: '0',
                    parameters: [{ type: 'text', text: token }],
                  },
                ],
              },
            },
            config.AIDE_WHATSAPP_ACCESS_TOKEN,
          ),
        );
      }
      if (!deliveries.length) {
        await db
          .collection('mockApprovalNotifications')
          .insertOne({ approvalId: approval._id, url, expiresAt });
        return;
      }
      const results = await Promise.allSettled(deliveries);
      if (results.some((result) => result.status === 'rejected'))
        throw new Error('Approval notification delivery failed');
    },
  };
}
