import { MockLLM, type LLM } from '@aide/agent';
import { quarantine } from '@aide/guard/quarantine';
import type { GuardNotice } from '@aide/shared/security';
import type { GoogleReadResult } from '@aide/shared/domain';
import { traced } from '@aide/shared/tracing';
import type { createGoogleActions } from './google-actions.js';

type GoogleActions = ReturnType<typeof createGoogleActions>;
const displayLabel = (value: string) =>
  value.replace(/\s+/g, ' ').trim().slice(0, 180);
const utcTime = (value: string) =>
  new Date(value).toISOString().slice(0, 16).replace('T', ' ');
export type GoogleTaskReaders = {
  readCalendar(
    ownerId: string,
  ): Promise<
    Pick<Awaited<ReturnType<GoogleActions['readCalendar']>>, 'listEvents'>
  >;
  readGmail(
    ownerId: string,
  ): Promise<
    Pick<Awaited<ReturnType<GoogleActions['readGmail']>>, 'search' | 'metadata'>
  >;
};

export function googleTask(
  provider: GoogleTaskReaders,
  ownerId: string,
  notify: (notice: GuardNotice) => Promise<void>,
  report: (result: GoogleReadResult) => Promise<void>,
  now = new Date(),
) {
  const planner = new MockLLM();
  const summaries: string[] = [];
  const llm: LLM = {
    plan: (prompt, signal) => planner.plan(prompt, signal),
    async *respond(_prompt, _observations, signal) {
      signal.throwIfAborted();
      yield (
        summaries.join('\n\n') ||
        'Ask about your Google Calendar or Gmail inbox.'
      );
    },
  };
  return {
    llm,
    async read(tool: 'list_events' | 'search', signal: AbortSignal) {
      const data = await traced(
        tool === 'list_events' ? 'task.google.calendar' : 'task.google.gmail',
        async () => {
          if (tool === 'list_events') {
            const client = await provider.readCalendar(ownerId);
            const events = await client.listEvents({
              start: now.toISOString(),
              end: new Date(now.getTime() + 7 * 86_400_000).toISOString(),
            });
            return events.slice(0, 20).map(({ title, start, end }) => ({
              fact: quarantine({ source: 'invite', content: title }),
              event: { start, end, title: displayLabel(title) },
            }));
          }
          const client = await provider.readGmail(ownerId);
          const { messages } = await client.search('in:inbox');
          return Promise.all(
            messages.slice(0, 10).map(async ({ id }) => {
              signal.throwIfAborted();
              const { from, subject } = await client.metadata(id);
              return {
                subject: displayLabel(subject),
                fact: quarantine({
                  source: 'email',
                  sender: from,
                  content: subject,
                }),
              };
            }),
          );
        },
      );
      signal.throwIfAborted();
      const safe = data.filter(({ fact }) => fact.riskScore < 70);
      const flagged = data.filter(({ fact }) => fact.signals.length > 0).length;
      if (flagged)
        await notify({
          layer: 'quarantine',
          outcome: safe.length === data.length ? 'flagged' : 'blocked',
          reason:
            flagged +
            ' Google item(s) flagged. ' +
            (data.length - safe.length) +
            ' high-risk item(s) withheld.',
        });
      if (tool === 'list_events') {
        const events = safe.flatMap((entry) =>
          'event' in entry ? [entry.event] : [],
        );
        await report({ service: 'calendar', events });
        const times = events.map(
          ({ start, end }) =>
            '• ' + utcTime(start) + ' → ' + utcTime(end) + ' UTC',
        );
        summaries.push(
          'Google Calendar · Next 7 days · ' +
            safe.length +
            ' timed event(s) in the results' +
            (times.length ? '\n' + times.join('\n') : '.'),
        );
      } else {
        await report({
          service: 'gmail',
          visible: safe.length,
          checked: data.length,
          subjects: safe.flatMap((entry) =>
            'subject' in entry ? [entry.subject] : [],
          ),
        });
        summaries.push(
          'Gmail · ' +
            safe.length +
            ' inbox message(s) in the recent sample (up to 10).',
        );
      }
      return safe.length;
    },
  };
}
