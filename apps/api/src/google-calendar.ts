import {
  calendarEventSchema,
  timeRange,
  type TimeRange,
} from '@aide/shared/mock-world';
import { z } from 'zod';

export const calendarReadScope =
  'https://www.googleapis.com/auth/calendar.events.readonly';
export const calendarWriteScope =
  'https://www.googleapis.com/auth/calendar.events.owned';

export function createGoogleCalendarWriter(
  getAccessToken: () => Promise<string>,
  request: typeof fetch = fetch,
) {
  return {
    async reschedule(eventId: string, etag: string, range: TimeRange) {
      const id = z
        .string()
        .regex(/^[\w-]{1,1024}$/)
        .parse(eventId);
      const version = z
        .string()
        .regex(/^"[^"\s\x00-\x1f\x7f]{1,250}"$/)
        .parse(etag);
      const { start, end } = timeRange.parse(range);
      const accessToken = await getAccessToken();
      const response = await request(
        'https://www.googleapis.com/calendar/v3/calendars/primary/events/' +
          encodeURIComponent(id),
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'If-Match': version,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            start: { dateTime: start },
            end: { dateTime: end },
          }),
          redirect: 'error',
          signal: AbortSignal.timeout(10_000),
        },
      );
      if (response.status === 412)
        throw new Error(
          'Google Calendar event changed. Review a fresh preview before retrying.',
        );
      if (!response.ok) throw new GoogleCalendarError(response.status);
      return z
        .object({ id: z.literal(id), etag: z.string() })
        .parse(await response.json());
    },
  };
}

const eventTime = z.object({
  dateTime: z.iso.datetime({ offset: true }).optional(),
  date: z.iso.date().optional(),
});

export async function readGoogleEvent(
  id: string,
  token: string,
  request: typeof fetch = fetch,
) {
  const eventId = z
    .string()
    .regex(/^[\w-]{1,1024}$/)
    .parse(id);
  const response = await request(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events/' +
      encodeURIComponent(eventId),
    {
      headers: { Authorization: `Bearer ${token}` },
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!response.ok) throw new GoogleCalendarError(response.status);
  const item = z
    .object({
      id: z.literal(id),
      etag: z.string(),
      summary: z.string().default(''),
      status: z.string().optional(),
      start: eventTime,
      end: eventTime,
      sequence: z.int().nonnegative().default(0),
    })
    .parse(await response.json());
  if (item.status === 'cancelled')
    throw new Error('Calendar event is cancelled.');
  return {
    etag: item.etag,
    event: calendarEventSchema.parse({
      id,
      title: item.summary,
      start: item.start.dateTime,
      end: item.end.dateTime,
      revision: item.sequence,
    }),
  };
}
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
