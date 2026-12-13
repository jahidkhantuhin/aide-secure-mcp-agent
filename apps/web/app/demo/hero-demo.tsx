'use client';

import { useEffect, useState } from 'react';
import { heroFixture, heroViewSchema, type HeroView } from '@aide/shared/demo';
import { Button } from '@/components/ui/button';

type Command = 'preview' | 'approve' | 'undo';

async function requestHero(command?: Command, signal?: AbortSignal) {
  const response = await fetch('/api/sandbox/hero', {
    cache: 'no-store',
    signal,
    ...(command && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command }),
    }),
  });
  if (!response.ok) throw new Error('Demo task unavailable');
  return heroViewSchema.parse(await response.json());
}

export function HeroDemo() {
  const [view, setView] = useState<HeroView>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (view && view.status !== 'approved') return;
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        void requestHero(undefined, controller.signal)
          .then(setView)
          .catch(() => {
            if (!controller.signal.aborted)
              setError(
                'Could not check the demo task. Refresh the page to retry.',
              );
          });
      },
      view?.status === 'approved' ? view.remainingMs + 150 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [view]);

  async function run(command: Command) {
    setBusy(true);
    setError('');
    try {
      setView(await requestHero(command));
    } catch {
      setError(
        'Could not update the demo task. Refresh the page for its latest status.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="hero-heading"
      className="mt-8 space-y-4 rounded-lg border border-[#32403a] p-5"
    >
      <h2 id="hero-heading" className="text-xl font-semibold">
        Try an approval
      </h2>
      <p>“{heroFixture.prompt}”</p>
      {view?.status === 'ready' && (
        <Button
          type="button"
          disabled={busy}
          onClick={() => void run('preview')}
        >
          Run demo task
        </Button>
      )}
      {(view?.status === 'pending' || view?.status === 'approved') && (
        <div className="grid gap-3 sm:grid-cols-2">
          <article className="rounded-md border border-[#43564c] p-3">
            <h3 className="font-semibold">Calendar preview</h3>
            <p>{heroFixture.before.title}</p>
            <p>15:00 → 16:00 UTC</p>
          </article>
          <article className="break-words rounded-md border border-[#43564c] p-3">
            <h3 className="font-semibold">Email preview</h3>
            <p>To {heroFixture.recipients.join(', ')}</p>
            <p>{heroFixture.subject}</p>
            <p>{heroFixture.body}</p>
          </article>
        </div>
      )}
      {view?.status === 'pending' && (
        <>
          <p>Policy requires approval for both actions.</p>
          <Button
            type="button"
            disabled={busy}
            onClick={() => void run('approve')}
          >
            Approve both
          </Button>
        </>
      )}
      {view?.status === 'approved' && (
        <>
          <p role="status">Approved. The undo window is open.</p>
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={() => void run('undo')}
          >
            Undo
          </Button>
        </>
      )}
      {view?.status === 'undone' && (
        <p role="status">
          Undone. The calendar stays at 15:00 UTC and the mock outbox is empty.
        </p>
      )}
      {view?.status === 'executed' && (
        <div role="status">
          <p>{heroFixture.after.title} moved to 16:00 UTC.</p>
          <p>Mock outbox · {heroFixture.subject}</p>
        </div>
      )}
      {error && (
        <p role="alert" className="text-red-300">
          {error}
        </p>
      )}
    </section>
  );
}
