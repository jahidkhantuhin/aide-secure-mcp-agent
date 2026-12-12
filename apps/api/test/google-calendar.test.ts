import { expect, it, vi } from 'vitest';
import {
  createGoogleCalendarReader,
  createGoogleCalendarWriter,
} from '../src/google-calendar.js';

const range = {
  start: '2026-11-24T00:00:00Z',
  end: '2026-11-25T00:00:00Z',
};

it('sends the reviewed ETag with Calendar writes and rejects a stale preview', async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response(null, { status: 412 }));
  const writer = createGoogleCalendarWriter(
    async () => 'fixture-token',
    request,
  );
  await expect(
    writer.reschedule('event-one', '"reviewed"', range),
  ).rejects.toThrow('fresh preview');
  expect(request).toHaveBeenCalledOnce();
  expect(request.mock.calls[0][1]).toMatchObject({
    method: 'PATCH',
    headers: { 'If-Match': '"reviewed"' },
    body: JSON.stringify({
      start: { dateTime: range.start },
      end: { dateTime: range.end },
    }),
  });
});

it('reads paginated timed events from the primary Calendar using a bearer token', async () => {
  const event = {
    id: 'event-one',
    summary: 'Design review',
    start: { dateTime: '2026-11-24T15:00:00Z' },
    end: { dateTime: '2026-11-24T15:30:00Z' },
    sequence: 2,
  };
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json({
        nextPageToken: 'page-two',
        items: [
          {
            id: 'all-day',
            start: { date: '2026-11-24' },
            end: { date: '2026-11-25' },
          },
        ],
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        items: [event, { id: 'cancelled', status: 'cancelled' }],
      }),
    );
  const reader = createGoogleCalendarReader(
    async () => 'fixture-token',
    request,
  );
  await expect(reader.listEvents(range)).resolves.toEqual([
    {
      id: event.id,
      title: event.summary,
      start: event.start.dateTime,
      end: event.end.dateTime,
      revision: 2,
    },
  ]);
  const [firstUrl, options] = request.mock.calls[0];
  expect(new URL(String(firstUrl)).searchParams.get('timeMin')).toBe(
    range.start,
  );
  expect(options).toMatchObject({
    headers: { Authorization: 'Bearer fixture-token' },
    redirect: 'error',
  });
  expect(
    new URL(String(request.mock.calls[1][0])).searchParams.get('pageToken'),
  ).toBe('page-two');
});

it('maps revoked access without exposing the response body', async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response('sensitive response', { status: 401 }));
  const reader = createGoogleCalendarReader(
    async () => 'fixture-token',
    request,
  );
  await expect(reader.listEvents(range)).rejects.toThrow(
    'Reconnect Google Calendar',
  );
});
