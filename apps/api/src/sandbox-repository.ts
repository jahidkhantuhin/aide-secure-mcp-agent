import { randomUUID } from 'node:crypto';
import { seedWorld } from '@aide/mock-world';
import { sandboxSessionSchema, type SandboxSession } from '@aide/shared/domain';
import type { Db } from 'mongodb';
import { heroFixture } from '@aide/shared/demo';

export class SandboxRepository {
  constructor(private readonly db: Db) {}

  async create(now: Date, ttlSeconds: number, budget: number) {
    const record = sandboxSessionSchema.parse({
      _id: randomUUID(),
      createdAt: now,
      expiresAt: new Date(now.getTime() + ttlSeconds * 1000),
      world: seedWorld(randomUUID()),
      tokensRemaining: budget,
      window: Math.floor(now.getTime() / 60_000),
      requests: 0,
    });
    await this.db
      .collection<SandboxSession>('sandboxSessions')
      .insertOne(record);
    return record;
  }

  private collection() {
    return this.db.collection<SandboxSession>('sandboxSessions');
  }

  async read(id: string, now: Date) {
    const doc = await this.collection().findOne({
      _id: id,
      expiresAt: { $gt: now },
    });
    return doc ? sandboxSessionSchema.parse(doc) : null;
  }

  async consume(id: string, now: Date, requestLimit: number, tokenCost = 0) {
    if (!Number.isSafeInteger(tokenCost) || tokenCost < 0)
      throw new RangeError('Invalid token cost');
    const window = Math.floor(now.getTime() / 60_000);
    const document = await this.collection().findOneAndUpdate(
      {
        _id: id,
        expiresAt: { $gt: now },
        tokensRemaining: { $gte: tokenCost },
        $or: [
          { window: { $lt: window } },
          { window, requests: { $lt: requestLimit } },
        ],
      },
      [
        {
          $set: {
            window,
            requests: {
              $cond: [
                { $eq: ['$window', window] },
                { $add: ['$requests', 1] },
                1,
              ],
            },
            tokensRemaining: { $subtract: ['$tokensRemaining', tokenCost] },
          },
        },
      ],
      { returnDocument: 'after' },
    );
    if (!document) return null;
    if (
      document.hero?.status === 'approved' &&
      document.hero.undoUntil <= now
    ) {
      const completed = await this.collection().findOneAndUpdate(
        {
          _id: id,
          expiresAt: { $gt: now },
          'hero.status': 'approved',
          'hero.undoUntil': { $lte: now },
          'world.calendar': {
            $elemMatch: {
              id: heroFixture.before.id,
              revision: heroFixture.before.revision,
            },
          },
        },
        {
          $set: {
            hero: { status: 'executed' },
            'world.calendar.$': heroFixture.after,
          },
        },
        { returnDocument: 'after' },
      );
      return completed
        ? sandboxSessionSchema.parse(completed)
        : this.read(id, now);
    }
    return sandboxSessionSchema.parse(document);
  }

  async transitionHero(
    id: string,
    command: 'preview' | 'approve' | 'undo',
    now: Date,
    undoMs: number,
  ) {
    const match = { _id: id, expiresAt: { $gt: now } };
    const collection = this.collection();
    const update =
      command === 'preview'
        ? await collection.updateOne(
            { ...match, hero: { $exists: false } },
            { $set: { hero: { status: 'pending' } } },
          )
        : command === 'approve'
          ? await collection.updateOne(
              { ...match, 'hero.status': 'pending' },
              {
                $set: {
                  hero: {
                    status: 'approved',
                    undoUntil: new Date(now.getTime() + undoMs),
                  },
                },
              },
            )
          : await collection.updateOne(
              {
                ...match,
                'hero.status': 'approved',
                'hero.undoUntil': { $gt: now },
              },
              { $set: { hero: { status: 'undone' } } },
            );
    return update.modifiedCount === 1;
  }
}
