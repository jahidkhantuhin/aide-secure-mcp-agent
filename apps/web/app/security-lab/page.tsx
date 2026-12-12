import { DemoButton } from '../demo-button';
import { sessionRequest } from '@/lib/session-api';
import { FixtureCheck } from './fixture-check';

export default async function SecurityLabPage() {
  const session = await sessionRequest('/api/sandbox');
  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <h1 className="text-3xl font-semibold">Security Lab</h1>
      <p className="mt-3 text-neutral-300">
        Check how Aide screens sample outbound mail. The check sends no mail.
        Fixture results expire with your demo session.
      </p>
      {session?.ok ? (
        <FixtureCheck />
      ) : (
        <div className="mt-6">
          {session?.status === 429 ? (
            <p role="alert">Demo request limit reached. Refresh in a minute.</p>
          ) : (
            <DemoButton
              label="Start Security Lab"
              destination="/security-lab"
            />
          )}
        </div>
      )}
    </main>
  );
}
