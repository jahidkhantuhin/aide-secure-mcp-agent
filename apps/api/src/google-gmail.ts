import { mailContentSchema, type MailContent } from '@aide/shared/mock-world';
import { z } from 'zod';

const gmailBase = 'https://gmail.googleapis.com/gmail/v1/users/me/';
export const gmailScopes = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
] as const;
const gmailId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const messageRef = z.object({ id: gmailId, threadId: gmailId });
const threading = z.strictObject({
  threadId: gmailId,
  inReplyTo: z
    .string()
    .regex(/^<[!-~]{1,240}>$/)
    .refine((value) => !/[<>]/.test(value.slice(1, -1))),
  references: z
    .array(z.string().regex(/^<[^<>\s\x00-\x1f\x7f]{1,240}>$/))
    .max(10)
    .default([]),
});
type Threading = z.input<typeof threading>;

export function encodeGmailMessage(content: MailContent, reply?: Threading) {
  const mail = mailContentSchema.parse(content);
  if (/[\r\n]/.test(mail.subject))
    throw new Error('Mail subject must be a single line.');
  const thread = reply && threading.parse(reply);
  // Keep encoded words short enough for RFC 2047 header folding.
  const words: string[] = [];
  let chunk = '';
  for (const character of mail.subject) {
    if (Buffer.byteLength(chunk + character) > 42) {
      words.push(`=?UTF-8?B?${Buffer.from(chunk).toString('base64')}?=`);
      chunk = '';
    }
    chunk += character;
  }
  if (chunk) words.push(`=?UTF-8?B?${Buffer.from(chunk).toString('base64')}?=`);
  const lines = [`To: ${mail.to}`, `Subject: ${words.join('\r\n ')}`];
  if (thread) {
    lines.push(`In-Reply-To: ${thread.inReplyTo}`);
    lines.push(
      `References: ${[...thread.references, thread.inReplyTo].join('\r\n ')}`,
    );
  }
  lines.push(
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
  );
  const body =
    Buffer.from(mail.body, 'utf8')
      .toString('base64')
      .match(/.{1,76}/g)
      ?.join('\r\n') ?? '';
  return {
    raw: Buffer.from(lines.join('\r\n') + '\r\n' + body + '\r\n').toString(
      'base64url',
    ),
    ...(thread && { threadId: thread.threadId }),
  };
}

export function createGoogleGmailClient(
  getAccessToken: (operation: 'read' | 'draft' | 'send') => Promise<string>,
  request: typeof fetch = fetch,
) {
  async function call(
    path: string,
    operation: 'read' | 'draft' | 'send',
    body?: object,
  ) {
    const token = await getAccessToken(operation);
    const response = await request(gmailBase + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body && { 'Content-Type': 'application/json' }),
      },
      body: body && JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      if (
        response.status === 429 ||
        (response.status === 403 && response.headers.has('Retry-After'))
      )
        throw new Error('Gmail quota reached. Try again later.');
      if (response.status === 401)
        throw new Error('Reconnect Gmail and try again.');
      if (response.status === 403)
        throw new Error(
          'Gmail access was denied. Check consent scopes and account policy.',
        );
      throw new Error(`Gmail request failed (HTTP ${response.status}).`);
    }
    return response.json() as Promise<unknown>;
  }
  return {
    async profile() {
      return z
        .object({ emailAddress: z.email() })
        .parse(await call('profile', 'read'));
    },
    async search(query: string) {
      const params = new URLSearchParams({
        q: z.string().max(1000).parse(query),
        maxResults: '25',
      });
      return z
        .object({
          messages: z.array(messageRef).default([]),
          nextPageToken: z.string().optional(),
        })
        .parse(await call('messages?' + params, 'read'));
    },
    async read(id: string) {
      return z
        .object({ raw: z.string(), id: gmailId, threadId: gmailId })
        .parse(
          await call('messages/' + gmailId.parse(id) + '?format=raw', 'read'),
        );
    },
    async metadata(id: string) {
      const params = new URLSearchParams({ format: 'metadata' });
      params.append('metadataHeaders', 'From');
      params.append('metadataHeaders', 'Subject');
      const message = z
        .object({
          id: gmailId,
          threadId: gmailId,
          payload: z.object({
            headers: z
              .array(z.object({ name: z.string(), value: z.string() }))
              .default([]),
          }),
        })
        .parse(
          await call('messages/' + gmailId.parse(id) + '?' + params, 'read'),
        );
      const header = (name: string) =>
        message.payload.headers.find((item) => item.name.toLowerCase() === name)
          ?.value ?? '';
      return {
        id: message.id,
        threadId: message.threadId,
        from: header('from'),
        subject: header('subject'),
      };
    },
    async createDraft(content: MailContent, reply?: Threading) {
      return z.object({ id: gmailId, message: messageRef }).parse(
        await call('drafts', 'draft', {
          message: encodeGmailMessage(content, reply),
        }),
      );
    },
    async send(content: MailContent, reply?: Threading) {
      return messageRef.parse(
        await call('messages/send', 'send', encodeGmailMessage(content, reply)),
      );
    },
  };
}
