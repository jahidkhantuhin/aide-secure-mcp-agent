'use client';

import { Button } from '@/components/ui/button';

import {
  agentEventSchema,
  type AgentEvent,
  type GoogleReadResult,
} from '@aide/shared/domain';
import { GoogleResultCards } from './google-result-cards';
import { useEffect, useRef, useState, type FormEvent } from 'react';

export function Assistant({
  scope,
  googleAvailable = false,
}: {
  scope: 'owner' | 'sandbox';
  googleAvailable?: boolean;
}) {
  const scopeQuery = '?scope=' + scope;
  const offersGoogle = scope === 'owner' && googleAvailable;
  const [source, setSource] = useState<'google' | 'demo'>(
    offersGoogle ? 'google' : 'demo',
  );
  const useGoogle = offersGoogle && source === 'google';
  const [prompt, setPrompt] = useState('');
  const [answer, setAnswer] = useState('');
  const [googleResults, setGoogleResults] = useState<GoogleReadResult[]>([]);
  const [timeline, setTimeline] = useState<string[]>([]);
  const [status, setStatus] = useState<
    'idle' | 'running' | 'cancelling' | 'completed' | 'cancelled' | 'failed'
  >('idle');
  const [runId, setRunId] = useState('');
  const [error, setError] = useState('');
  const [guardMessage, setGuardMessage] = useState('');
  const [explanation, setExplanation] = useState<
    Extract<
      AgentEvent,
      { type: 'PLAN_CREATED' | 'POLICY_DECISION' | 'GUARD_NOTICE' }
    >[]
  >([]);
  const stream = useRef<EventSource>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const running = status === 'running' || status === 'cancelling';

  useEffect(
    () => () => {
      stream.current?.close();
      clearTimeout(retryTimer.current);
    },
    [],
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!prompt.trim() || running) return;
    setError('');
    setStatus('running');
    setRunId('');
    setAnswer('');
    setGoogleResults([]);
    setTimeline([]);
    setGuardMessage('');
    setExplanation([]);
    try {
      const response = await fetch('/api/tasks' + scopeQuery, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          ...(useGoogle && { source: 'google' }),
        }),
      });
      if (!response.ok) {
        throw new Error(
          response.status === 429
            ? 'The task limit or demo allowance was reached.'
            : 'Could not start the task.',
        );
      }
      const { id } = (await response.json()) as { id: string };
      setRunId(id);
      stream.current?.close();
      clearTimeout(retryTimer.current);
      const tools = new Map<string, string>();
      let cursor = 0;
      let failures = 0;
      function connect() {
        const connection = new EventSource(
          '/api/tasks/' +
            encodeURIComponent(id) +
            '/events' +
            scopeQuery +
            '&after=' +
            cursor,
        );
        stream.current = connection;
        connection.onopen = () => setError('');
        connection.onerror = () => {
          connection.close();
          if (++failures > 3) {
            setStatus('failed');
            setError(
              'Could not reconnect to the live timeline. Check that Aide is running.',
            );
            return;
          }
          setError('Reconnecting to the timeline…');
          retryTimer.current = setTimeout(connect, 500 * failures);
        };
        connection.onmessage = (message) => {
          const data = agentEventSchema.parse(JSON.parse(message.data));
          const sequence = Number(message.lastEventId);
          if (sequence > cursor) {
            cursor = sequence;
            failures = 0;
          }
          if (
            data.type === 'PLAN_CREATED' ||
            data.type === 'POLICY_DECISION' ||
            data.type === 'GUARD_NOTICE'
          )
            setExplanation((entries) => [...entries, data]);
          function add(label: string) {
            setTimeline((entries) => [...entries, label]);
          }
          switch (data.type) {
            case 'GUARD_NOTICE':
              if (data.notice.layer === 'quarantine')
                setGuardMessage(data.notice.reason);
              add(`${data.notice.layer}: ${data.notice.reason}`);
              break;
            case 'POLICY_DECISION':
              add(
                `Policy for ${data.tool}: ${data.decision.outcome.replaceAll('_', ' ')}. ${data.decision.reasons.join(' ')}`,
              );
              break;
            case 'STEP_STARTED':
              add(data.stepName);
              break;
            case 'PLAN_CREATED':
              add(
                data.tools.length
                  ? 'Plan: ' + data.tools.join(', ')
                  : 'Plan: answer directly',
              );
              break;
            case 'TOOL_CALL_START':
              tools.set(data.toolCallId, data.toolCallName);
              add('Tool: ' + data.toolCallName);
              break;
            case 'TOOL_CALL_RESULT':
              add(
                `${tools.get(data.toolCallId) ?? 'Tool'} returned ${data.count} result(s)`,
              );
              break;
            case 'TEXT_MESSAGE_CONTENT':
              setAnswer((text) => text + data.delta);
              break;
            case 'GOOGLE_READ_RESULT':
              setGoogleResults((current) => [
                ...current.filter(
                  (item) => item.service !== data.result.service,
                ),
                data.result,
              ]);
              break;
            case 'RUN_FINISHED':
            case 'RUN_CANCELLED':
            case 'RUN_ERROR':
              connection.close();
              setStatus(
                data.type === 'RUN_FINISHED'
                  ? 'completed'
                  : data.type === 'RUN_CANCELLED'
                    ? 'cancelled'
                    : 'failed',
              );
              if (data.type === 'RUN_ERROR') setError(data.message);
              break;
          }
        };
      }
      connect();
    } catch (reason) {
      setStatus('failed');
      setError(
        reason instanceof Error ? reason.message : 'Could not start the task.',
      );
    }
  }

  async function cancel() {
    setStatus('cancelling');
    try {
      const response = await fetch(
        '/api/tasks/' + encodeURIComponent(runId) + '/cancel' + scopeQuery,
        { method: 'POST' },
      );
      if (!response.ok && response.status !== 409) throw new Error();
    } catch {
      setStatus((current) => (current === 'cancelling' ? 'running' : current));
      setError('Could not cancel the task. Try again.');
    }
  }

  return (
    <section
      className="mt-10 border-t border-[#32403a] pt-7"
      aria-labelledby="assistant-heading"
    >
      <h2 id="assistant-heading" className="text-2xl font-semibold">
        Assistant
      </h2>
      <form onSubmit={submit} className="mt-4 grid gap-3">
        {offersGoogle && (
          <label className="grid gap-1">
            Data source
            <select
              className="rounded-md border border-[#43564c] bg-[#171f1c] p-2"
              value={source}
              disabled={running}
              onChange={(event) =>
                setSource(event.target.value === 'google' ? 'google' : 'demo')
              }
            >
              <option value="google">Connected Google accounts</option>
              <option value="demo">Sam’s demo data</option>
            </select>
          </label>
        )}
        <label htmlFor="task-prompt">
          {useGoogle
            ? 'Ask about your Google Calendar or Gmail inbox'
            : 'Ask about the demo calendar or inbox'}
        </label>
        <textarea
          id="task-prompt"
          className="rounded-md border border-[#43564c] bg-[#171f1c] p-3"
          rows={3}
          maxLength={1200}
          placeholder={
            useGoogle
              ? 'What’s on my calendar and in my Gmail inbox?'
              : 'What’s on Sam’s calendar and in the inbox?'
          }
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          required
        />
        <div className="flex gap-3">
          <Button type="submit" disabled={running || !prompt.trim()}>
            Run task
          </Button>
          {running && (
            <Button
              type="button"
              onClick={cancel}
              disabled={!runId || status === 'cancelling'}
              variant="secondary"
            >
              Cancel
            </Button>
          )}
        </div>
      </form>
      {status !== 'idle' && (
        <p className="mt-4 text-sm capitalize" role="status">
          {status}
        </p>
      )}
      {guardMessage && (
        <p
          className="mt-4 rounded border border-amber-600/60 bg-amber-950 p-3 text-sm text-amber-100"
          role="status"
        >
          Flagged content. {guardMessage}{' '}
          <a
            className="underline"
            href={scope === 'sandbox' ? '/activity?scope=sandbox' : '/activity'}
          >
            View activity
          </a>
        </p>
      )}
      {error && (
        <p className="mt-2 text-sm text-red-300" role="alert">
          {error}
        </p>
      )}
      {timeline.length > 0 && (
        <>
          <h3 className="mt-5 font-medium">Timeline</h3>
          <ol className="mt-2 list-decimal space-y-1 ps-6 text-sm text-[#adbcb4]">
            {timeline.map((entry, index) => (
              <li key={index}>{entry}</li>
            ))}
          </ol>
        </>
      )}
      {googleResults.length > 0 && (
        <GoogleResultCards results={googleResults} />
      )}
      {answer && googleResults.length === 0 && (
        <p className="mt-5 whitespace-pre-wrap rounded-md bg-[#171f1c] p-4">
          {answer}
        </p>
      )}
      {explanation.length > 0 && (
        <details className="mt-5 rounded-md border border-neutral-700 p-4">
          <summary className="cursor-pointer font-medium">
            Why did Aide do that?
          </summary>
          <ol className="mt-3 list-decimal space-y-2 ps-5 text-sm">
            {explanation.map((entry, index) => (
              <li key={index}>
                {entry.type === 'PLAN_CREATED'
                  ? entry.tools.length > 0
                    ? 'Plan selected ' + entry.tools.join(', ') + '.'
                    : 'Plan selected a direct answer.'
                  : entry.type === 'POLICY_DECISION'
                    ? entry.tool +
                      ' · ' +
                      entry.decision.outcome.replaceAll('_', ' ') +
                      '. ' +
                      entry.decision.reasons.join(' ')
                    : entry.notice.layer +
                      ' · ' +
                      entry.notice.outcome.replaceAll('_', ' ') +
                      '. ' +
                      entry.notice.reason}
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
