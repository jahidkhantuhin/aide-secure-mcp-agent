'use client';

import { useEffect, useState } from 'react';
import {
  calendarEventSchema,
  type CalendarEvent,
} from '@aide/shared/mock-world';

export const localCalendarTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function localInput(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function GoogleCalendarFields({ field }: { field: string }) {
  const [day, setDay] = useState('');
  const [events, setEvents] = useState<CalendarEvent[]>();
  const [error, setError] = useState('');
  const [selected, setSelected] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const event = events?.find((candidate) => candidate.id === selected);

  useEffect(() => {
    if (!day) return;
    const controller = new AbortController();
    async function load() {
      try {
        const from = new Date(day + 'T00:00');
        const to = new Date(from);
        to.setDate(to.getDate() + 1);
        const query = new URLSearchParams({
          start: from.toISOString(),
          end: to.toISOString(),
        });
        const response = await fetch('/api/google/calendar/events?' + query, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(
            response.status === 409
              ? 'Connect Google Calendar from Workspace, then return here.'
              : response.status === 429
                ? 'Calendar is rate limited. Try again in a minute.'
                : 'Could not load Calendar events. Check the connection in Workspace and try again.',
          );
        }
        const payload = await response.json();
        const parsed = calendarEventSchema.array().safeParse(payload?.events);
        if (!parsed.success)
          throw new Error('Calendar returned an unexpected response.');
        if (!controller.signal.aborted) setEvents(parsed.data);
      } catch (reason) {
        if (!controller.signal.aborted)
          setError(
            reason instanceof Error
              ? reason.message
              : 'Could not load Calendar events.',
          );
      }
    }
    void load();
    return () => controller.abort();
  }, [day]);

  function choose(id: string) {
    setSelected(id);
    const chosen = events?.find((item) => item.id === id);
    setStart(chosen ? localInput(new Date(chosen.start)) : '');
    setEnd(chosen ? localInput(new Date(chosen.end)) : '');
  }

  function changeStart(value: string) {
    const previousStart = new Date(start).getTime();
    const duration = new Date(end).getTime() - previousStart;
    const nextStart = new Date(value).getTime();
    setStart(value);
    if (duration > 0 && Number.isFinite(nextStart))
      setEnd(localInput(new Date(nextStart + duration)));
  }

  return (
    <>
      <label className="grid gap-1">
        Current event date (local time)
        <input
          type="date"
          className={field}
          value={day}
          required
          onChange={(change) => {
            setDay(change.target.value);
            setEvents(undefined);
            setError('');
            choose('');
          }}
        />
      </label>
      {day && !events && !error && (
        <p role="status" className="text-sm text-neutral-300">
          Loading Google Calendar events…
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-rose-200">
          {error}
        </p>
      )}
      {events?.length === 0 && (
        <p role="status" className="text-sm text-neutral-300">
          No timed events on your primary calendar for this date.
        </p>
      )}
      <label className="grid gap-1">
        Event
        <select
          className={field}
          name="eventId"
          required
          value={selected}
          onChange={(change) => choose(change.target.value)}
        >
          <option value="">Select a Google Calendar event</option>
          {events?.map((item) => (
            <option key={item.id} value={item.id}>
              {item.title || 'Untitled event'} ·{' '}
              {localCalendarTime.format(new Date(item.start))}
            </option>
          ))}
        </select>
      </label>
      {event && (
        <p className="text-sm text-neutral-300">
          Current time · {localCalendarTime.format(new Date(event.start))} –{' '}
          {localCalendarTime.format(new Date(event.end))}
        </p>
      )}
      <label className="grid gap-1">
        New start (local time)
        <input
          className={field}
          name="start"
          type="datetime-local"
          required
          value={start}
          onChange={(change) => changeStart(change.target.value)}
        />
      </label>
      <label className="grid gap-1">
        New end (local time)
        <input
          className={field}
          name="end"
          type="datetime-local"
          required
          value={end}
          onChange={(change) => setEnd(change.target.value)}
        />
      </label>
    </>
  );
}
