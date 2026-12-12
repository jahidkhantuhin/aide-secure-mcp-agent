import { redirect } from 'next/navigation';
import { usageRowsSchema } from '@aide/shared/usage';
import { sessionRequest } from '@/lib/session-api';

const costFormat = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumSignificantDigits: 4,
});

export default async function UsagePage() {
  const response = await sessionRequest('/api/usage');
  if (!response || response.status === 401 || response.status === 404)
    redirect('/login');
  const rows = response.ok
    ? usageRowsSchema.parse(await response.json())
    : null;
  return (
    <main className="mx-auto max-w-5xl px-6 py-12">
      <a className="text-emerald-300" href="/workspace">
        Workspace
      </a>
      <h1 className="mt-5 text-3xl font-semibold">Task usage</h1>
      <p className="mt-3">
        Latest 25 tasks. Costs are estimates based on configured token rates.
      </p>
      {!rows && (
        <p className="mt-6" role="alert">
          Usage is temporarily unavailable.
        </p>
      )}
      {rows?.length === 0 && (
        <p className="mt-6">Run a task in Workspace to see its usage here.</p>
      )}
      {!!rows?.length && (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-b border-neutral-600">
              <tr>
                {[
                  'Task',
                  'Status',
                  'Provider',
                  'Input tokens',
                  'Output tokens',
                  'Estimated cost',
                ].map((label) => (
                  <th className="px-3 py-2" scope="col" key={label}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.id}
                  className="border-b border-neutral-700 align-top"
                >
                  <td className="px-3 py-3">
                    <time dateTime={row.createdAt}>
                      {row.createdAt.replace('T', ' ').slice(0, 16)} UTC
                    </time>
                    <p className="font-mono text-xs">{row.id}</p>
                    {row.traceId && (
                      <details>
                        <summary className="cursor-pointer">Trace ID</summary>
                        <code>{row.traceId}</code>
                      </details>
                    )}
                  </td>
                  <td className="px-3 py-3">{row.status}</td>
                  <td className="px-3 py-3">
                    {row.usage.model ?? row.usage.provider}
                  </td>
                  <td className="px-3 py-3">
                    {row.usage.inputTokens}
                    {!row.usage.complete && ' reported'}
                  </td>
                  <td className="px-3 py-3">
                    {row.usage.outputTokens}
                    {!row.usage.complete && ' reported'}
                  </td>
                  <td className="px-3 py-3">
                    {row.usage.estimatedUsd === null
                      ? 'Unavailable'
                      : costFormat.format(row.usage.estimatedUsd)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
