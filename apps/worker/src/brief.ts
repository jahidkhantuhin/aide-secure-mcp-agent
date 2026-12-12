import { seedWorld } from '@aide/mock-world';
import type { Action } from '@aide/shared/approval';
import type { CalendarEvent, MailContent } from '@aide/shared/mock-world';
import type { Db } from 'mongodb';

export const morningSchedule = { pattern: '0 0 8 * * *', tz: 'UTC' };

export async function refreshMorningBrief(db: Db, now = new Date()) {
  const owner = await db
    .collection<{ _id: string; ownerSlot: number }>('users')
    .findOne({ ownerSlot: 1 }, { projection: { _id: 1 } });
  if (!owner) return;
  const ownerId = String(owner._id);
  const day = now.toISOString().slice(0, 10);
  const midnight = Date.parse(day + 'T00:00:00Z');
  const dayEnd = midnight + 86_400_000;
  const world = seedWorld(ownerId);
  const [changes, replies] = await Promise.all([
    db
      .collection<{ event: CalendarEvent }>('mockCalendar')
      .find({ ownerId })
      .toArray(),
    db
      .collection<{ content: MailContent }>('mockOutbox')
      .find({ ownerId })
      .toArray(),
  ]);
  const calendar = new Map(world.calendar.map((event) => [event.id, event]));
  for (const { event } of changes) calendar.set(event.id, event);
  const events = [...calendar.values()]
    .filter(
      (event) =>
        Date.parse(event.start) < dayEnd && Date.parse(event.end) > midnight,
    )
    .sort(
      (first, second) => Date.parse(first.start) - Date.parse(second.start),
    );
  const overlaps = events.flatMap((first, index) =>
    events
      .slice(index + 1)
      .filter((second) => Date.parse(second.start) < Date.parse(first.end))
      .map((second) => ({ first, second })),
  );
  const conflicts = overlaps.map(({ first, second }) => ({
    first: first.title,
    second: second.title,
  }));
  const unanswered = world.mailbox.filter((message) => {
    const subject = 'Re: ' + message.subject;
    return (
      Date.parse(message.receivedAt) <= now.getTime() &&
      !replies.some(
        ({ content }) =>
          content.to === message.from && content.subject === subject,
      )
    );
  });
  const proposals: { id: string; label: string; action: Action }[] =
    unanswered.map((message) => ({
      id: message.id,
      label: 'Reply to ' + message.subject,
      action: {
        tool: 'send',
        content: {
          to: message.from,
          subject: 'Re: ' + message.subject,
          body: 'Thanks for the update. I’ll review it and follow up.',
        },
      },
    }));
  let nextSlot = Math.max(
    now.getTime(),
    ...events.map((event) => Date.parse(event.end)),
  );
  for (const event of new Set(overlaps.map(({ second }) => second))) {
    const start = Date.parse(event.start);
    const until = nextSlot + Date.parse(event.end) - start;
    if (start < now.getTime() || until > dayEnd) continue;
    proposals.push({
      id: 'calendar-' + event.id,
      label: 'Move ' + event.title,
      action: {
        tool: 'apply_change',
        eventId: event.id,
        when: {
          start: new Date(nextSlot).toISOString(),
          end: new Date(until).toISOString(),
        },
      },
    });
    nextSlot = until;
  }
  await db
    .collection<{ _id: string }>('morningBriefs')
    .updateOne(
      { _id: ownerId },
      { $set: { day, conflicts, proposals } },
      { upsert: true },
    );
}
