import { MongoClient } from 'mongodb';
import { configSchema } from './config.js';
import { calendarReadScope, GoogleCalendarError } from './google-calendar.js';
import { checkGoogleCalendar, checkGoogleGmail } from './google-check.js';
import { gmailScopes } from './google-gmail.js';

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
  const flags = process.argv.slice(3);
  if (
    flags.some(
      (flag) =>
        !smoke || !['--gmail-draft', '--gmail-send-self'].includes(flag),
    )
  )
    throw new Error(
      'Supported smoke flags are --gmail-draft and --gmail-send-self.',
    );
  if (flags.length && config.AIDE_GOOGLE_GMAIL_ENABLED !== 'true')
    throw new Error(
      'Enable the owner Gmail connection before running Gmail smoke actions.',
    );
  try {
    const result = await checkGoogleCalendar(config, client.db(), smoke);
    console.info('Calendar redirect URI', result.redirectUri);
    console.info('Calendar scope', calendarReadScope);
    console.info('Calendar state', result.state);
    if (result.state === 'read-succeeded')
      console.info('Timed events in the next seven days', result.eventCount);
    if (smoke && !['disabled', 'read-succeeded'].includes(result.state))
      process.exitCode = 1;
    const gmail = await checkGoogleGmail(
      config,
      client.db(),
      smoke ? 'smoke' : 'check',
      {
        createDraft: flags.includes('--gmail-draft'),
        sendSelf: flags.includes('--gmail-send-self'),
      },
    );
    console.info('Gmail redirect URI', gmail.redirectUri);
    console.info('Gmail scopes', gmailScopes.join(' '));
    console.info('Gmail state', gmail.state);
    if (gmail.state === 'smoke-succeeded') {
      console.info('Gmail message read', gmail.messageRead);
      console.info('Gmail draft created', gmail.draftCreated);
      console.info('Gmail self-mail sent', gmail.selfMailSent);
    }
    if (
      smoke &&
      (!['disabled', 'smoke-succeeded'].includes(gmail.state) ||
        (gmail.state === 'disabled' && result.state === 'disabled'))
    )
      process.exitCode = 1;
  } catch (error) {
    const message =
      error instanceof GoogleCalendarError ||
      (error instanceof Error &&
        error.message.startsWith(
          'Google authorization expired or was revoked.',
        ))
        ? error.message
        : 'Google check failed. Verify MongoDB, the token key and the OAuth client settings.';
    console.error(message);
    process.exitCode = 1;
  } finally {
    await client.close();
  }
}
