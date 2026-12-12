import {
  calendarEventSchema,
  timeRange,
  type TimeRange,
} from '@aide/shared/mock-world';
import { z } from 'zod';

export const calendarReadScope =
  'https://www.googleapis.com/auth/calendar.events.readonly';

const eventTime = z.object({
  dateTime: z.iso.datetime({ offset: true }).optional(),
  date: z.iso.date().optional(),
});
const eventPage = z.object({
  items: z
    .array(
      z.object({
        id: z.string(),
        summary: z.string().optional(),
        status: z.string().optional(),
        start: eventTime.optional(),
        end: eventTime.optional(),
        sequence: z.int().nonnegative().default(0),
      }),
    )
    .default([]),
  nextPageToken: z.string().min(1).optional(),
});

export class GoogleCalendarError extends Error {
  constructor(public readonly status: number) {
    super(
      status === 401
        ? 'Reconnect Google Calendar and try again.'
        : status === 403
          ? 'Google Calendar access was denied. Check the API and read scope.'
          : status === 429
            ? 'Google Calendar is rate limited. Try again shortly.'
            : 'Google Calendar could not complete the request.',
    );
  }
}

export function createGoogleCalendarReader(
  getAccessToken: () => Promise<string>,
  request: typeof fetch = fetch,
) {
  return {
    async listEvents(range: TimeRange) {
      const { start, end } = timeRange.parse(range);
      const url = new URL(
        'https://www.googleapis.com/calendar/v3/calendars/primary/events',
      );
      url.search = new URLSearchParams({
        timeMin: start,
        timeMax: end,
        singleEvents: 'true',
        orderBy: 'startTime',
        maxResults: '250',
        fields: 'nextPageToken,items(id,summary,status,start,end,sequence)',
      }).toString();
      const accessToken = await getAccessToken();
      const signal = AbortSignal.timeout(10_000);
      const events = [];
      const cursors = new Set<string>();
      while (true) {
        const response = await request(url.toString(), {
          headers: { Authorization: `Bearer ${accessToken}` },
          redirect: 'error',
          signal,
        });
        if (!response.ok) throw new GoogleCalendarError(response.status);
        const page = eventPage.parse(await response.json());
        for (const event of page.items) {
          if (
            event.status === 'cancelled' ||
            !event.start?.dateTime ||
            !event.end?.dateTime
          )
            continue;
          events.push(
            calendarEventSchema.parse({
              id: event.id,
              title: event.summary ?? '',
              start: event.start.dateTime,
              end: event.end.dateTime,
              revision: event.sequence,
            }),
          );
        }
        const token = page.nextPageToken;
        if (!token) return events;
        if (cursors.has(token) || cursors.size >= 19)
          throw new GoogleCalendarError(502);
        cursors.add(token);
        url.searchParams.set('pageToken', token);
      }
    },
  };
}
