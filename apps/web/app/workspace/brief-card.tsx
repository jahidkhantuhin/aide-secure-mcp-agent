'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import type { Action } from '@aide/shared/approval';

export type Brief = {
  day: string;
  conflicts: { first: string; second: string }[];
  proposals: { id: string; label: string; action: Action }[];
};

export function BriefCard({
  brief,
  unavailable,
}: {
  brief: Brief | null;
  unavailable: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function openPreview(action: Action) {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/approvals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action),
      });
      if (!response.ok) throw new Error('Preview unavailable');
      const { id } = await response.json();
      router.push('/approvals#approval-' + encodeURIComponent(id));
    } catch {
      setError(
        'Could not open the approval preview. Check your trust settings and try again.',
      );
      setBusy(false);
    }
  }

  return (
    <section className="my-8 rounded-lg border border-emerald-300/20 p-5">
      <h2 className="text-xl font-semibold">Morning brief</h2>
      {unavailable && <p role="alert">The morning brief is unavailable.</p>}
      {!unavailable && !brief && (
        <p>The first brief is scheduled for 08:00 UTC.</p>
      )}
      {brief && (
        <>
          <p className="mt-2">Mock calendar and inbox · {brief.day} UTC</p>
          <h3 className="mt-4 font-medium">Calendar conflicts</h3>
          {brief.conflicts.length === 0 && <p>No conflicts for this date.</p>}
          <ul>
            {brief.conflicts.map(({ first, second }, index) => (
              <li key={index}>
                {first} overlaps {second}
              </li>
            ))}
          </ul>
          <h3 className="mt-4 font-medium">Suggested actions</h3>
          {brief.proposals.length === 0 && <p>No suggestions.</p>}
          <ul className="space-y-2">
            {brief.proposals.map(({ id, label, action }) => (
              <li className="flex items-center justify-between gap-4" key={id}>
                <span>{label}</span>
                <Button
                  type="button"
                  aria-label={'Do it: ' + label}
                  disabled={busy}
                  onClick={() => void openPreview(action)}
                >
                  Do it
                </Button>
              </li>
            ))}
          </ul>
          {error && <p role="alert">{error}</p>}
        </>
      )}
    </section>
  );
}
