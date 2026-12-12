'use client';

import { useEffect, useState } from 'react';
import { approvalViewSchema, type ApprovalView } from '@aide/shared/approval';
import { Button } from '@/components/ui/button';
import { LoginForm } from '../../login/login-form';

function requestApproval(path: string, signal?: AbortSignal) {
  return fetch('/api/approvals/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: window.location.hash.slice(1) }),
    signal,
  });
}

export function MobileApproval() {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<
    'loading' | 'signin' | 'ready' | 'unavailable' | 'done'
  >('loading');
  const [approval, setApproval] = useState<ApprovalView>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await requestApproval(
          'mobile-preview',
          controller.signal,
        );
        if (response.status === 401) setState('signin');
        else if (!response.ok) setState('unavailable');
        else {
          setApproval(approvalViewSchema.parse(await response.json()));
          setState('ready');
        }
      } catch {
        if (!controller.signal.aborted) setState('unavailable');
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  async function approve(id: string) {
    setBusy(true);
    setError('');
    try {
      const response = await requestApproval(id + '/resolve');
      if (response.status === 401) {
        setState('signin');
      } else if (response.ok) {
        window.history.replaceState(null, '', window.location.pathname);
        setState('done');
      } else {
        setError(
          'Approval could not be confirmed. Check its status on the Approvals page.',
        );
      }
    } catch {
      setError(
        'Connection lost. Check the approval status before trying again.',
      );
    } finally {
      setBusy(false);
    }
  }

  const board = approval ? '/approvals#approval-' + approval._id : '/approvals';
  const action = approval?.action;
  const preview = approval?.preview;
  return (
    <div className="mt-6 space-y-5">
      {state === 'loading' && <p role="status">Checking approval link…</p>}
      {state === 'signin' && (
        <>
          <p>Sign in to see the approval preview.</p>
          <LoginForm
            onSignedIn={() => {
              setState('loading');
              setAttempt(attempt + 1);
            }}
          />
        </>
      )}
      {state === 'unavailable' && (
        <p role="alert">
          This link is expired, invalid, or the approval has changed.
        </p>
      )}
      {state === 'done' && (
        <p role="status">
          Approval saved. Open Approvals to check the status or undo before
          execution.
        </p>
      )}
      {state === 'ready' && approval && action && preview && (
        <>
          <dl className="space-y-3 break-words rounded-lg border border-neutral-700 p-4">
            {action.tool === 'send' && (
              <>
                <dt className="font-medium">
                  Send {action.provider === 'google' ? 'Gmail' : 'mock email'}
                </dt>
                <dd>{action.content.to}</dd>
                <dd>{action.content.subject}</dd>
                <dd className="whitespace-pre-wrap">{action.content.body}</dd>
              </>
            )}
            {action.tool === 'apply_change' && preview.calendar && (
              <>
                <dt className="font-medium">
                  Move {preview.calendar.before.title}
                </dt>
                <dd>
                  Current time {preview.calendar.before.start}–
                  {preview.calendar.before.end}
                </dd>
                <dd>
                  Proposed time {preview.calendar.after.start}–
                  {preview.calendar.after.end}
                </dd>
              </>
            )}
            {action.tool === 'publish_social' && (
              <>
                <dt className="font-medium">
                  Publish to{' '}
                  {preview.social
                    ? preview.social.handle + ' on ' + preview.social.origin
                    : 'the mock account'}
                </dt>
                <dd className="whitespace-pre-wrap">{action.content.text}</dd>
              </>
            )}
            <dt className="font-medium">Risk and undo</dt>
            <dd>
              {preview.riskReason} {preview.reversibility}
            </dd>
          </dl>
          <Button
            type="button"
            className="min-h-11 w-full"
            disabled={busy}
            onClick={() => void approve(approval._id)}
          >
            {busy ? 'Approving…' : 'Approve'}
          </Button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <a
        href={board}
        className="inline-flex min-h-11 items-center text-emerald-300"
      >
        Open Approvals
      </a>
    </div>
  );
}
