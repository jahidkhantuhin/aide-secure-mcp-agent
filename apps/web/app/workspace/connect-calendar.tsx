'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';

export function ConnectCalendar() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  async function connect() {
    setPending(true);
    setError(false);
    try {
      const response = await fetch('/api/google/calendar/connect', {
        method: 'POST',
      });
      if (!response.ok) throw new Error('Calendar setup unavailable');
      const url = new URL((await response.json()).url);
      if (url.origin !== 'https://accounts.google.com')
        throw new Error('Unexpected consent URL');
      window.location.assign(url.href);
    } catch {
      setError(true);
      setPending(false);
    }
  }
  return (
    <div className="mt-5">
      <Button variant="secondary" disabled={pending} onClick={connect}>
        Connect or reconnect Google Calendar
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-rose-300">
          Could not start Google Calendar consent. Check your setup and try
          again.
        </p>
      )}
    </div>
  );
}
