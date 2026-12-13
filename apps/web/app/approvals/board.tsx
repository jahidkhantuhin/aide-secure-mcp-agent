'use client';

import { Button } from '@/components/ui/button';
import {
  GoogleCalendarFields,
  localCalendarTime,
} from './google-calendar-fields';

import { useEffect, useState, type FormEvent } from 'react';
import {
  approvalViewSchema,
  type Action,
  type ApprovalView,
} from '@aide/shared/approval';

const field =
  'w-full rounded border border-neutral-600 bg-neutral-900 px-3 py-2';

function scrollToRequestedApproval(card: HTMLElement | null) {
  if (card && window.location.hash === '#' + card.id) card.scrollIntoView();
}

function draftFrom(form: FormData, provider?: 'google'): Action {
  return {
    tool: 'send',
    provider,
    content: {
      to: String(form.get('to')).trim(),
      subject: String(form.get('subject')).trim(),
      body: String(form.get('body')).trim(),
    },
  };
}

function MailFields({
  action,
}: {
  action?: Extract<Action, { tool: 'send' }>;
}) {
  return (
    <>
      <label className="grid gap-1">
        To
        <input
          className={field}
          name="to"
          type="email"
          defaultValue={action?.content.to ?? 'ari@example.test'}
          required
        />
      </label>
      <label className="grid gap-1">
        Subject
        <input
          className={field}
          name="subject"
          defaultValue={action?.content.subject ?? 'Design review'}
          maxLength={200}
          required
        />
      </label>
      <label className="grid gap-1">
        Body
        <textarea
          className={field}
          name="body"
          defaultValue={
            action?.content.body ?? 'I will bring the latest mockups.'
          }
          maxLength={4000}
          required
        />
      </label>
    </>
  );
}

export function ApprovalBoard({
  googleCalendar,
  gmail,
  mastodon,
}: {
  googleCalendar: boolean;
  gmail: boolean;
  mastodon: boolean;
}) {
  const [rows, setRows] = useState<ApprovalView[]>([]);
  const [now, setNow] = useState(0);
  const [kind, setKind] = useState<
    | 'send'
    | 'apply_change'
    | 'gmail'
    | 'google-calendar'
    | 'social'
    | 'mastodon'
  >('send');
  const [editing, setEditing] = useState<string>();
  const [error, setError] = useState('');
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const signal = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let retryMs = 1000;
    async function load() {
      try {
        const response = await fetch('/api/approvals', {
          cache: 'no-store',
          signal: signal.signal,
        });
        if (!response.ok) throw new Error();
        const result = approvalViewSchema.array().parse(await response.json());
        if (!signal.signal.aborted) {
          setRows(result);
          setNow(Date.now());
          setRefreshFailed(false);
        }
        retryMs = 1000;
      } catch {
        if (!signal.signal.aborted) setRefreshFailed(true);
        retryMs = Math.min(retryMs * 2, 15000);
      } finally {
        if (!signal.signal.aborted)
          timer = setTimeout(() => void load(), retryMs);
      }
    }
    void load();
    return () => {
      signal.abort();
      clearInterval(timer);
    };
  }, []);

  async function post(path: string, data: object) {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/approvals' + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (!response.ok)
        throw new Error(
          response.status === 409
            ? 'This approval changed or its undo window ended.'
            : response.status === 403
              ? 'The current trust settings deny this action.'
              : 'The action could not be updated. Check the input.',
        );
      setEditing(undefined);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'The action could not be updated.',
      );
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (kind === 'social' || kind === 'mastodon') {
      void post('', {
        tool: 'publish_social',
        provider: kind === 'mastodon' ? 'mastodon' : undefined,
        content: { text: String(data.get('text') ?? '') },
      });
      return;
    }
    if (kind === 'send' || kind === 'gmail') {
      void post('', draftFrom(data, kind === 'gmail' ? 'google' : undefined));
      return;
    }
    const start = new Date(String(data.get('start')));
    const end = new Date(String(data.get('end')));
    if (!(start < end)) {
      setError('End must come after start.');
      return;
    }
    void post('', {
      tool: 'apply_change',
      provider: kind === 'google-calendar' ? 'google' : undefined,
      eventId: data.get('eventId'),
      when: { start: start.toISOString(), end: end.toISOString() },
    });
  }

  return (
    <div className="mt-7 space-y-8">
      {refreshFailed && (
        <p role="status" className="text-amber-200">
          Unable to refresh approvals. Retrying…
        </p>
      )}
      {error && (
        <p role="alert" className="text-red-300">
          {error}
        </p>
      )}
      <section aria-labelledby="new-approval">
        <h2 id="new-approval" className="text-xl font-semibold">
          Request approval
        </h2>
        <form
          method="post"
          onSubmit={submit}
          className="mt-4 grid max-w-xl gap-3"
        >
          <label className="grid gap-1">
            Action
            <select
              className={field}
              value={kind}
              onChange={(event) => setKind(event.target.value as typeof kind)}
            >
              <option value="send">Send mock mail</option>
              <option value="apply_change">Move a mock calendar event</option>
              <option value="social">Publish to the mock social account</option>
              {mastodon && (
                <option value="mastodon">
                  Post to the Mastodon test account
                </option>
              )}
              {gmail && <option value="gmail">Send real Gmail</option>}
              {googleCalendar && (
                <option value="google-calendar">
                  Move a real Google Calendar event
                </option>
              )}
            </select>
          </label>
          {kind === 'send' || kind === 'gmail' ? (
            <MailFields />
          ) : kind === 'social' || kind === 'mastodon' ? (
            <label className="grid gap-1">
              Post text
              <textarea
                className={field}
                name="text"
                maxLength={280}
                required
              />
            </label>
          ) : kind === 'google-calendar' ? (
            <GoogleCalendarFields field={field} />
          ) : (
            <>
              <label className="grid gap-1">
                Event
                <select className={field} name="eventId">
                  <option value="design-review">Design review</option>
                  <option value="project-sync">Project sync</option>
                </select>
              </label>
              <label className="grid gap-1">
                New start (local time)
                <input
                  className={field}
                  name="start"
                  type="datetime-local"
                  required
                />
              </label>
              <label className="grid gap-1">
                New end (local time)
                <input
                  className={field}
                  name="end"
                  type="datetime-local"
                  required
                />
              </label>
            </>
          )}
          <Button type="submit" className="justify-self-start" disabled={busy}>
            Request approval
          </Button>
        </form>
      </section>
      <section aria-label="Approval history" className="space-y-4">
        <h2 className="text-xl font-semibold">Approval history</h2>
        {rows.length === 0 && <p>No approval requests.</p>}
        {rows.map((row) => {
          const { action, preview } = row;
          const seconds =
            Math.max(
              0,
              Math.ceil((Date.parse(row.undoUntil ?? '') - now) / 1000),
            ) || 0;
          return (
            <article
              key={row._id}
              id={'approval-' + row._id}
              ref={scrollToRequestedApproval}
              className="space-y-3 rounded-lg border border-[#32403a] bg-[#171f1c] p-5"
            >
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-lg font-semibold">
                  {action.tool === 'send'
                    ? action.content.subject
                    : action.tool === 'publish_social'
                      ? action.provider === 'mastodon'
                        ? 'Mastodon test post'
                        : 'Mock social post'
                      : preview.calendar?.before.title}
                </h3>
                <span className="capitalize" role="status">
                  {row.status}
                </span>
              </div>
              {action.tool === 'send' && (
                <>
                  <ul>
                    {preview.recipients.map(({ email, external }) => (
                      <li
                        key={email}
                        className={external ? 'text-amber-300' : ''}
                      >
                        To {email}
                        {external ? ' · External' : ''}
                      </li>
                    ))}
                  </ul>
                  <p className="whitespace-pre-wrap rounded bg-[#111715] p-3">
                    {action.content.body}
                  </p>
                </>
              )}
              {preview.calendar && (
                <dl className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <dt>Before (local time)</dt>
                    <dd>
                      {localCalendarTime.format(
                        new Date(preview.calendar.before.start),
                      )}{' '}
                      →{' '}
                      {localCalendarTime.format(
                        new Date(preview.calendar.before.end),
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>After (local time)</dt>
                    <dd>
                      {localCalendarTime.format(
                        new Date(preview.calendar.after.start),
                      )}{' '}
                      →{' '}
                      {localCalendarTime.format(
                        new Date(preview.calendar.after.end),
                      )}
                    </dd>
                  </div>
                </dl>
              )}
              {action.tool === 'publish_social' && (
                <p className="whitespace-pre-wrap rounded bg-[#111715] p-3">
                  {action.content.text}
                </p>
              )}
              {preview.social && (
                <p>
                  Destination: {preview.social.handle} on{' '}
                  {new URL(preview.social.origin).hostname} · Followers only
                </p>
              )}
              <p className="text-sm text-neutral-300">
                {action.provider === 'google' ? 'Live Google action. ' : ''}
                Risk: {preview.risk}. {preview.riskReason}
              </p>
              <p className="text-sm text-neutral-300">
                {preview.reversibility}
              </p>
              <details className="text-sm text-neutral-300">
                <summary className="cursor-pointer">
                  Why does this need review?
                </summary>
                <p className="mt-1">{preview.decision.reasons.join(' ')}</p>
              </details>
              <details className="text-sm text-neutral-300">
                <summary className="cursor-pointer">Approval ID</summary>
                <code className="mt-1 block break-all">{row._id}</code>
              </details>
              {row.status === 'pending' && editing !== row._id && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="primary"
                    disabled={busy}
                    onClick={() =>
                      void post('/' + row._id + '/resolve', {
                        version: row.version,
                        decision: 'approved',
                      })
                    }
                  >
                    Approve
                  </Button>
                  {action.tool === 'send' && (
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => setEditing(row._id)}
                    >
                      Edit
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="danger"
                    disabled={busy}
                    onClick={() =>
                      void post('/' + row._id + '/resolve', {
                        version: row.version,
                        decision: 'rejected',
                      })
                    }
                  >
                    Reject
                  </Button>
                </div>
              )}
              {row.status === 'pending' &&
                editing === row._id &&
                action.tool === 'send' && (
                  <form
                    className="grid gap-3"
                    method="post"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void post('/' + row._id + '/edit', {
                        version: row.version,
                        action: draftFrom(
                          new FormData(event.currentTarget),
                          action.provider,
                        ),
                      });
                    }}
                  >
                    <MailFields action={action} />
                    <div className="flex gap-2">
                      <Button type="submit" disabled={busy}>
                        Save edit
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => setEditing(undefined)}
                      >
                        Cancel edit
                      </Button>
                    </div>
                  </form>
                )}
              {row.status === 'approved' && (
                <div className="flex items-center gap-3">
                  <span>
                    {seconds
                      ? `Undo available for ${seconds}s`
                      : 'Waiting for worker'}
                  </span>
                  <Button
                    type="button"
                    variant="warning"
                    disabled={!seconds || busy}
                    onClick={() => void post('/' + row._id + '/undo', {})}
                  >
                    Undo
                  </Button>
                </div>
              )}
            </article>
          );
        })}
      </section>
    </div>
  );
}
