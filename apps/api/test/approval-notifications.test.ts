import { createHmac, randomUUID } from 'node:crypto';
import type { Approval } from '@aide/shared/approval';
import express from 'express';
import type { Db } from 'mongodb';
import request from 'supertest';
import { expect, it, vi } from 'vitest';
import {
  approvalLinkLifetime,
  createApprovalLinks,
} from '../src/approval-links.js';
import { createApprovalNotifications } from '../src/approval-notifications.js';
import { createApprovalWebhook } from '../src/approval-webhook.js';
import { configSchema } from '../src/config.js';

const approval: Approval = {
  _id: randomUUID(),
  runId: randomUUID(),
  ownerId: 'owner',
  version: 0,
  status: 'pending',
  createdAt: new Date(),
  action: {
    tool: 'send',
    content: {
      to: 'owner@example.test',
      subject: 'Private subject',
      body: 'Private body',
    },
  },
  preview: {
    decision: { outcome: 'require_approval', reasons: [] },
    recipients: [],
    risk: 'moderate',
    riskReason: 'Review',
    reversibility: 'Undo',
  },
};

it('binds links to the owner and version, rejects tampering, and expires at the deadline', () => {
  let time = 1_000;
  const links = createApprovalLinks('test-secret', () => time);
  const { token } = links.issue(approval);
  expect(links.verify(token, 'owner')).toMatchObject({
    id: approval._id,
    version: 0,
  });
  expect(links.verify(token, 'other')).toBeNull();
  const [payload, signature] = token.split('.');
  const replacement = signature[0] === 'A' ? 'B' : 'A';
  expect(
    links.verify(payload + '.' + replacement + signature.slice(1), 'owner'),
  ).toBeNull();
  time += approvalLinkLifetime;
  expect(links.verify(token, 'owner')).toBeNull();
});

it('sends only a generic prompt and link to the enabled provider endpoints', async () => {
  const origin = 'https://aide.example.test';
  const config = configSchema.parse({
    WEB_ORIGIN: origin,
    AIDE_SESSION_SECRET: 'fixture-session-secret-for-tests-only',
    AIDE_TELEGRAM_APPROVALS_ENABLED: 'true',
    AIDE_TELEGRAM_BOT_TOKEN: '123:fixture',
    AIDE_TELEGRAM_CHAT_ID: '456',
    AIDE_WHATSAPP_APPROVALS_ENABLED: 'true',
    AIDE_WHATSAPP_ACCESS_TOKEN: 'fixture',
    AIDE_WHATSAPP_PHONE_NUMBER_ID: '123',
    AIDE_WHATSAPP_RECIPIENT: '12025550100',
    AIDE_WHATSAPP_GRAPH_VERSION: 'v24.0',
    AIDE_WHATSAPP_APPROVAL_TEMPLATE: 'approval_notice',
  });
  const fetchFixture = vi
    .fn<typeof fetch>()
    .mockImplementation(async () => Response.json({ ok: true }));
  const service = createApprovalNotifications(
    {} as Db,
    config,
    origin,
    'test-secret',
    fetchFixture,
  );
  await service.notify(approval);
  expect(fetchFixture).toHaveBeenCalledTimes(2);
  const [telegram, whatsapp] = fetchFixture.mock.calls;
  expect(telegram[0]).toBe(
    'https://api.telegram.org/bot123:fixture/sendMessage',
  );
  expect(whatsapp[0]).toBe('https://graph.facebook.com/v24.0/123/messages');
  const telegramMessage = JSON.parse(String(telegram[1]?.body));
  const whatsappMessage = JSON.parse(String(whatsapp[1]?.body));
  const token = new URL(
    telegramMessage.reply_markup.inline_keyboard[0][0].url,
  ).hash.slice(1);
  expect(whatsappMessage.template.components[0].parameters[0].text).toBe(token);
  expect(service.verify(token, 'owner')?.id).toBe(approval._id);
  expect(String(telegram[1]?.body) + String(whatsapp[1]?.body)).not.toContain(
    'Private body',
  );
});

it('authenticates WhatsApp webhook verification and status fixtures against the raw body', async () => {
  const verifyToken = 'fixture-verify-token';
  const secret = 'fixture-app-secret';
  const app = request(
    express().use(createApprovalWebhook(verifyToken, secret)),
  );
  await app
    .get('/')
    .query({
      'hub.mode': 'subscribe',
      'hub.challenge': '123',
      'hub.verify_token': verifyToken,
    })
    .expect(200, '123');
  await app
    .get('/')
    .query({
      'hub.mode': 'subscribe',
      'hub.challenge': '123',
      'hub.verify_token': 'wrong',
    })
    .expect(403);
  const body = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          { field: 'messages', value: { statuses: [{ status: 'delivered' }] } },
        ],
      },
    ],
  });
  const signature =
    'sha256=' + createHmac('sha256', secret).update(body).digest('hex');
  await app
    .post('/')
    .type('json')
    .set('x-hub-signature-256', signature)
    .send(body)
    .expect(200);
  await app
    .post('/')
    .type('json')
    .set('x-hub-signature-256', signature)
    .send(body + ' ')
    .expect(403);
  await app.post('/').type('json').send(body).expect(403);
});
