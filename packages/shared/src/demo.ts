import { z } from 'zod';
import { teamRecipients } from '@aide/shared/policy';

export const heroFixture = {
  prompt: 'Move my 3pm and email the team.',
  before: {
    id: 'design-review',
    title: 'Design review',
    start: '2026-11-24T15:00:00Z',
    end: '2026-11-24T15:30:00Z',
    revision: 0,
  },
  after: {
    id: 'design-review',
    title: 'Design review',
    start: '2026-11-24T16:00:00Z',
    end: '2026-11-24T16:30:00Z',
    revision: 1,
  },
  recipients: teamRecipients,
  subject: 'Design review moved to 4pm UTC',
  body: 'The design review has moved to 4pm UTC. See you there!',
};

export const heroStateSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('pending') }),
  z.strictObject({ status: z.literal('approved'), undoUntil: z.date() }),
  z.strictObject({ status: z.literal('undone') }),
  z.strictObject({ status: z.literal('executed') }),
]);
export type HeroState = z.infer<typeof heroStateSchema>;

export const heroViewSchema = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.enum(['ready', 'pending', 'undone', 'executed']),
  }),
  z.strictObject({
    status: z.literal('approved'),
    undoUntil: z.iso.datetime(),
    remainingMs: z.int().nonnegative(),
  }),
]);
export type HeroView = z.infer<typeof heroViewSchema>;
