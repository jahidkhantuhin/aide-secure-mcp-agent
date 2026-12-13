import { MongoClient } from 'mongodb';
import { heroFixture } from '@aide/shared/demo';
import { configSchema } from './config.js';
import { ensureIndexes } from './database.js';
import { SandboxRepository } from './sandbox-repository.js';

const config = configSchema.parse(process.env);
const mongo = new MongoClient(config.MONGODB_URI, {
  serverSelectionTimeoutMS: 3000,
});
try {
  const db = mongo.db();
  await ensureIndexes(db);
  const fixture = await new SandboxRepository(db).create(
    new Date(),
    config.SANDBOX_TTL_SECONDS,
    config.SANDBOX_TOKEN_BUDGET,
  );
  if (
    !fixture.world.calendar.some(
      (event) =>
        event.id === heroFixture.before.id &&
        event.start === heroFixture.before.start,
    ) ||
    fixture.world.mailbox.length === 0
  ) {
    throw new Error('Release demo calendar or inbox fixture is missing');
  }
  console.info(
    'Demo fixtures seeded. Each new browser session gets an isolated copy.',
  );
  console.info(
    'Open %s and select Try the demo, no signup.',
    new URL(config.WEB_ORIGIN).origin,
  );
} finally {
  await mongo.close();
}
