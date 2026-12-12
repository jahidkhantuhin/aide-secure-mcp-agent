import { randomUUID } from 'node:crypto';
import { getNextMillis } from 'bullmq';
import { MongoClient } from 'mongodb';
import { expect, it, vi } from 'vitest';
import { morningSchedule, refreshMorningBrief } from '../src/brief.js';

it('schedules the next 08:00 UTC across the daily boundary', () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    vi.setSystemTime(new Date('2026-11-24T07:59:59Z'));
    expect(getNextMillis(Date.now(), morningSchedule)).toBe(
      Date.parse('2026-11-24T08:00:00Z'),
    );
    vi.setSystemTime(new Date('2026-11-24T08:00:00Z'));
    expect(getNextMillis(Date.now(), morningSchedule)).toBe(
      Date.parse('2026-11-25T08:00:00Z'),
    );
  } finally {
    vi.useRealTimers();
  }
});

const uri = process.env.TEST_MONGODB_URI;
it.skipIf(!uri)(
  'records overlapping events and unanswered mock mail without approving or executing',
  async () => {
    const mongo = new MongoClient(uri!);
    const db = mongo.db('aide_test_' + randomUUID().replaceAll('-', ''));
    const now = new Date('2026-11-24T08:00:00Z');
    try {
      await refreshMorningBrief(db, now);
      expect(await db.collection('morningBriefs').countDocuments()).toBe(0);
      await db
        .collection<{ _id: string; ownerSlot: number }>('users')
        .insertOne({ _id: 'owner', ownerSlot: 1 });
      await db.collection('mockCalendar').insertOne({
        ownerId: 'owner',
        eventId: 'project-sync',
        event: {
          id: 'project-sync',
          title: 'Project sync',
          start: '2026-11-24T15:15:00Z',
          end: '2026-11-24T15:45:00Z',
          revision: 1,
        },
      });
      await db.collection('mockOutbox').insertOne({
        ownerId: 'owner',
        content: {
          to: 'ari@example.test',
          subject: 'Re: Design review agenda',
        },
      });
      await refreshMorningBrief(db, now);
      await refreshMorningBrief(db, now);
      const briefs = await db.collection('morningBriefs').find().toArray();
      expect(briefs).toHaveLength(1);
      expect(briefs[0]).toMatchObject({
        _id: 'owner',
        day: '2026-11-24',
        conflicts: [{ first: 'Design review', second: 'Project sync' }],
        proposals: [
          { id: 'sync-notes', action: { tool: 'send' } },
          { id: 'calendar-project-sync', action: { tool: 'apply_change' } },
        ],
      });
      expect(await db.collection('approvals').countDocuments()).toBe(0);
      expect(await db.collection('mockOutbox').countDocuments()).toBe(1);
      expect(await db.collection('mockCalendar').countDocuments()).toBe(1);
      expect(
        (await db.collection('mockCalendar').findOne({ ownerId: 'owner' }))
          ?.event.revision,
      ).toBe(1);
    } finally {
      await db.dropDatabase();
      await mongo.close();
    }
  },
);
