import { redirect } from 'next/navigation';
import { sessionRequest } from '@/lib/session-api';
import { ApprovalBoard } from './board';

export default async function ApprovalsPage() {
  const session = await sessionRequest('/api/auth/me');
  if (!session?.ok) redirect('/login');
  return (
    <main className="mx-auto max-w-4xl px-6 py-12">
      <a href="/workspace" className="text-emerald-300">
        Workspace
      </a>
      <h1 className="mt-5 text-3xl font-semibold">Approvals</h1>
      <ApprovalBoard
        mastodon={
          process.env.AIDE_MASTODON_TEST_ENABLED === 'true' &&
          process.env.SANDBOX_PUBLIC !== 'true'
        }
        googleCalendar={
          process.env.AIDE_GOOGLE_WRITES_ENABLED === 'true' &&
          process.env.AIDE_GOOGLE_CALENDAR_ENABLED === 'true'
        }
        gmail={
          process.env.AIDE_GOOGLE_WRITES_ENABLED === 'true' &&
          process.env.AIDE_GOOGLE_GMAIL_ENABLED === 'true'
        }
      />
    </main>
  );
}
