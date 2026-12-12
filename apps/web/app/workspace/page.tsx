import { redirect } from 'next/navigation';
import { ownerViewSchema } from '@aide/shared/domain';
import { sessionRequest } from '@/lib/session-api';
import { SignOut } from './sign-out';
import { Assistant } from '../assistant';
import { ResearchPanel } from './research-panel';
import { ConnectGoogle } from './connect-google';
import { BriefCard, type Brief } from './brief-card';

export default async function WorkspacePage({
  searchParams,
}: {
  searchParams: Promise<{ calendar?: string; gmail?: string }>;
}) {
  const response = await sessionRequest('/api/auth/me');
  if (!response || response.status === 401) redirect('/login');
  if (!response.ok) throw new Error('Owner session lookup failed');
  const owner = ownerViewSchema.parse(await response.json());
  const { calendar, gmail } = await searchParams;
  const briefEnabled =
    process.env.AIDE_MORNING_BRIEF_ENABLED === 'true' &&
    process.env.SANDBOX_PUBLIC !== 'true';
  const briefResponse = briefEnabled
    ? await sessionRequest('/api/brief')
    : null;
  const brief: Brief | null = briefResponse?.ok
    ? await briefResponse.json()
    : null;
  const gmailEnabled =
    process.env.AIDE_GOOGLE_GMAIL_ENABLED === 'true' &&
    process.env.SANDBOX_PUBLIC !== 'true';
  const gmailResponse = gmailEnabled
    ? await sessionRequest('/api/google/gmail/status')
    : null;
  const gmailState = gmailResponse?.ok
    ? (await gmailResponse.json()).state
    : 'not-connected';

  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <a href="/" className="text-emerald-300">
        Aide
      </a>
      <h1 className="mt-6 text-3xl font-semibold">Owner workspace</h1>
      <p className="my-5">Signed in as {owner.name}</p>
      <div className="flex items-center gap-4">
        <SignOut />
        <a href="/trust" className="text-emerald-300">
          Trust settings
        </a>
        <a href="/activity" className="text-emerald-300">
          Activity
        </a>
        <a href="/usage" className="text-emerald-300">
          Usage
        </a>
      </div>
      {process.env.AIDE_GOOGLE_CALENDAR_ENABLED === 'true' &&
        process.env.SANDBOX_PUBLIC !== 'true' && (
          <>
            <ConnectGoogle
              service="calendar"
              label="Connect or reconnect Google Calendar"
            />
            {calendar === 'connected' && (
              <p role="status">Google Calendar consent saved.</p>
            )}
            {calendar === 'not-connected' && (
              <p role="alert">
                Google Calendar consent did not complete. Check the setup and
                try again.
              </p>
            )}
          </>
        )}
      <div className="mt-5">
        <p>
          {gmailState === 'connected'
            ? 'Gmail connected'
            : gmailState === 'reconnect'
              ? 'Gmail access needs attention'
              : 'Gmail not connected'}
        </p>
        {gmailEnabled && (
          <ConnectGoogle
            service="gmail"
            label={
              gmailState === 'not-connected'
                ? 'Connect Gmail'
                : 'Reconnect Gmail'
            }
          />
        )}
        {gmail === 'not-connected' && (
          <p role="alert">
            Gmail consent did not complete. Check the setup and try again.
          </p>
        )}
      </div>
      <Assistant scope="owner" />
      {briefEnabled && (
        <BriefCard brief={brief} unavailable={!briefResponse?.ok} />
      )}
      <ResearchPanel />
      <a href="/approvals" className="mt-5 inline-block text-emerald-300">
        Request approval for a mock action
      </a>
    </main>
  );
}
