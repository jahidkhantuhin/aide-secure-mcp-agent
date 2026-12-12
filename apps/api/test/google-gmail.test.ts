import { expect, it, vi } from 'vitest';
import {
  createGoogleGmailClient,
  encodeGmailMessage,
} from '../src/google-gmail.js';

const content = {
  to: 'owner@example.test',
  subject: 'Re: Résumé',
  body: 'Fixture text',
};
const reply = { threadId: 'thread1', inReplyTo: '<previous@example.test>' };

it('encodes plain MIME with the thread headers and refuses malformed header values', () => {
  const { raw, threadId } = encodeGmailMessage(content, reply);
  const mime = Buffer.from(raw, 'base64url').toString();
  expect(threadId).toBe(reply.threadId);
  expect(mime).toContain('In-Reply-To: <previous@example.test>\r\n');
  expect(mime).toContain('References: <previous@example.test>\r\n');
  expect(mime).toContain(Buffer.from(content.body).toString('base64'));
  expect(() =>
    encodeGmailMessage({ ...content, subject: 'one\r\ntwo' }),
  ).toThrow();
});

it('uses separate operations for Gmail search, read, draft, and send', async () => {
  const message = { id: 'message1', threadId: 'thread1' };
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ messages: [message] }))
    .mockResolvedValueOnce(Response.json({ ...message, raw: 'cmF3' }))
    .mockResolvedValueOnce(Response.json({ id: 'draft1', message }))
    .mockResolvedValueOnce(Response.json(message));
  const client = createGoogleGmailClient(
    async (operation) => operation + '-token',
    request,
  );
  await expect(client.search('in:inbox')).resolves.toMatchObject({
    messages: [message],
  });
  await expect(client.read(message.id)).resolves.toMatchObject({ raw: 'cmF3' });
  await expect(client.createDraft(content, reply)).resolves.toMatchObject({
    id: 'draft1',
  });
  await expect(client.send(content, reply)).resolves.toEqual(message);
  expect(request.mock.calls.map((call) => call[1]?.headers)).toMatchObject([
    { Authorization: 'Bearer read-token' },
    { Authorization: 'Bearer read-token' },
    { Authorization: 'Bearer draft-token' },
    { Authorization: 'Bearer send-token' },
  ]);
});
