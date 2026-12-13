import { redirect } from 'next/navigation';
import { ownerViewSchema } from '@aide/shared/domain';
import { ownerSession, sessionRequest } from '@/lib/session-api';
import { Assistant } from '../assistant';
import { ResearchPanel } from './research-panel';
import { GoogleConnections } from './google-connections';
import { BriefCard, type Brief } from './brief-card';

export default async function WorkspacePage({
  searchParams,
}: {
  searchParams: Promise<{ calendar?: string; gmail?: string }>;
}) {
  const response = await ownerSession();
  if (!response || response.status === 401) redirect('/login');
  if (!response.ok) throw new Error('Owner session lookup failed');
  const owner = ownerViewSchema.parse(await response.json());
  const result = await searchParams;
  const searchProvider = process.env.AIDE_SEARCH_PROVIDER;
  const briefEnabled =
    process.env.AIDE_MORNING_BRIEF_ENABLED === 'true' &&
    process.env.SANDBOX_PUBLIC !== 'true';
  const briefResponse = briefEnabled
    ? await sessionRequest('/api/brief')
    : null;
  const brief: Brief | null = briefResponse?.ok
    ? await briefResponse.json()
    : null;

  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-3xl font-semibold">Owner workspace</h1>
      <p className="my-5">Signed in as {owner.name}</p>
      <GoogleConnections result={result} />
      <Assistant
        scope="owner"
        googleAvailable={
          process.env.SANDBOX_PUBLIC !== 'true' &&
          (process.env.AIDE_GOOGLE_CALENDAR_ENABLED === 'true' ||
            process.env.AIDE_GOOGLE_GMAIL_ENABLED === 'true')
        }
      />
      {briefEnabled && (
        <BriefCard brief={brief} unavailable={!briefResponse?.ok} />
      )}
      <ResearchPanel
        provider={
          searchProvider === 'brave' || searchProvider === 'tavily'
            ? searchProvider
            : 'stub'
        }
      />
      <a href="/approvals" className="mt-5 inline-block text-emerald-300">
        Request approval for a mock action
      </a>
    </main>
  );
}
