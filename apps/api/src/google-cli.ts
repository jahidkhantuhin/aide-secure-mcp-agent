import { MongoClient } from 'mongodb';
import { configSchema } from './config.js';
import { calendarReadScope, GoogleCalendarError } from './google-calendar.js';
import { checkGoogleCalendar } from './google-check.js';

const parsed = configSchema.safeParse(process.env);
if (!parsed.success) {
  for (const issue of parsed.error.issues)
    console.error(issue.path.join('.') + ' — ' + issue.message);
  process.exitCode = 1;
} else {
  const config = parsed.data;
  const client = new MongoClient(config.MONGODB_URI, {
    serverSelectionTimeoutMS: 3000,
  });
  const smoke = process.argv[2] === 'smoke';
  try {
    const result = await checkGoogleCalendar(config, client.db(), smoke);
    console.info('Calendar redirect URI', result.redirectUri);
    console.info('Calendar scope', calendarReadScope);
    console.info('Calendar state', result.state);
    if (result.state === 'read-succeeded')
      console.info('Timed events in the next seven days', result.eventCount);
    if (smoke && result.state !== 'read-succeeded') process.exitCode = 1;
  } catch (error) {
    const message =
      error instanceof GoogleCalendarError ||
      (error instanceof Error &&
        error.message ===
          'Google authorization expired or was revoked. Reconnect Google Calendar.')
        ? error.message
        : 'Calendar check failed. Verify MongoDB, the token key and the OAuth client settings.';
    console.error(message);
    process.exitCode = 1;
  } finally {
    await client.close();
  }
}
