import type { GoogleReadResult } from '@aide/shared/domain';

const eventDate = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
});
const eventTime = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
});

function timeRange(start: string, end: string) {
  const from = new Date(start);
  const to = new Date(end);
  return from.toDateString() === to.toDateString()
    ? eventTime.formatRange(from, to)
    : eventTime.format(from) +
        ' – ' +
        eventDate.format(to) +
        ', ' +
        eventTime.format(to);
}

export function GoogleResultCards({
  results,
}: {
  results: GoogleReadResult[];
}) {
  return (
    <section
      aria-label="Connected Google results"
      className="mt-6 grid gap-4 sm:grid-cols-2"
    >
      {results.map((result) =>
        result.service === 'calendar' ? (
          <article
            key={result.service}
            className="min-w-0 rounded-2xl border border-sky-300/20 bg-sky-300/5 p-5"
          >
            <h3 className="font-semibold text-sky-200">Google Calendar</h3>
            <p className="mt-3 text-3xl font-semibold tabular-nums">
              {result.events.length}
            </p>
            <p className="mt-1 text-sm text-neutral-300">
              {result.events.length === 1 ? 'Timed event' : 'Timed events'} ·
              Next 7 days
            </p>
            {!!result.events.length && (
              <>
                <p className="mt-4 text-xs text-neutral-400">Your local time</p>
                <ul className="mt-2 max-h-64 space-y-2 overflow-y-auto">
                  {result.events.map(({ start, end, title }, index) => (
                    <li
                      key={start + end + index}
                      className="rounded-lg border border-sky-300/15 bg-[#142127] px-3 py-2"
                    >
                      <p className="break-words text-sm font-semibold">
                        {title === undefined
                          ? 'Calendar event'
                          : title || 'Untitled event'}
                      </p>
                      <p className="mt-1 text-xs text-sky-200">
                        {eventDate.format(new Date(start))}
                      </p>
                      <p className="text-sm text-neutral-300">
                        {timeRange(start, end)}
                      </p>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </article>
        ) : (
          <article
            key={result.service}
            className="min-w-0 rounded-2xl border border-rose-300/20 bg-rose-300/5 p-5"
          >
            <h3 className="font-semibold text-rose-200">Gmail</h3>
            <p className="mt-3 text-3xl font-semibold tabular-nums">
              {result.visible}
            </p>
            <p className="mt-1 text-sm text-neutral-300">
              {result.visible === 1 ? 'Message' : 'Messages'} in the recent
              inbox sample
            </p>
            <p className="mt-4 text-xs text-neutral-400">
              {result.checked} of up to 10 messages checked
            </p>
            {!!result.subjects?.length && (
              <ul
                aria-label="Recent Gmail subjects"
                className="mt-2 max-h-64 space-y-2 overflow-y-auto"
              >
                {result.subjects.map((subject, index) => (
                  <li
                    key={index}
                    className="break-words rounded-lg border border-rose-300/15 bg-[#271b22] px-3 py-2 text-sm"
                  >
                    {subject || '(No subject)'}
                  </li>
                ))}
              </ul>
            )}
          </article>
        ),
      )}
    </section>
  );
}
