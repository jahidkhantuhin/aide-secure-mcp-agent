'use client';

import { useState, type FormEvent } from 'react';
import {
  researchReportSchema,
  type ResearchReport,
} from '@aide/shared/security';
import { Button } from '@/components/ui/button';

const providerLabels = {
  brave: 'Live · Brave',
  tavily: 'Live · Tavily',
  stub: 'Demo fixtures',
};

export function ResearchPanel({
  provider,
}: {
  provider: keyof typeof providerLabels;
}) {
  const [result, setResult] = useState<{
    query: string;
    report: ResearchReport;
  }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = String(new FormData(event.currentTarget).get('q') ?? '').trim();
    if (!q || busy) return;
    setBusy(true);
    setError('');
    setResult(undefined);
    try {
      const response = await fetch(
        '/api/research?' + new URLSearchParams({ q }),
      );
      if (response.status === 403)
        throw new Error(
          'Trust settings blocked web research. Check the web_search permission.',
        );
      if (response.status === 429)
        throw new Error('Search limit reached. Try again in a minute.');
      if (!response.ok)
        throw new Error(
          'The search provider is unavailable. Try again shortly.',
        );
      const report = researchReportSchema.safeParse(await response.json());
      if (!report.success)
        throw new Error('Could not load search results. Try again.');
      setResult({ query: q, report: report.data });
    } catch (failure) {
      setError(
        failure instanceof Error && failure.name === 'Error'
          ? failure.message
          : 'Could not load search results. Try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  const citations = result?.report.citations ?? [];
  const findings = citations.flatMap((citation, index) =>
    !citation.withheld &&
    (citation.dates?.length || (citation.intent && citation.intent !== 'other'))
      ? [{ citation, index }]
      : [],
  );
  return (
    <section
      aria-labelledby="research-title"
      aria-busy={busy}
      className="mt-8 space-y-5 rounded-2xl border border-[#364b41] bg-[#141e19] p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="research-title" className="text-xl font-semibold">
          Web research
        </h2>
        <span className="rounded-full border border-emerald-300/25 bg-emerald-300/10 px-3 py-1 text-xs font-medium text-emerald-200">
          {providerLabels[provider]}
        </span>
      </div>
      <form className="grid gap-2" onSubmit={search}>
        <label htmlFor="research-query" className="text-sm text-neutral-200">
          Search query
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="research-query"
            name="q"
            maxLength={200}
            required
            placeholder={
              provider !== 'stub'
                ? 'e.g. Next.js App Router caching'
                : 'e.g. design review checklist'
            }
            className="min-w-0 flex-1 rounded-lg border border-[#496258] bg-[#101814] px-3 py-2.5 focus-visible:outline-2 focus-visible:outline-emerald-300"
          />
          <Button type="submit" disabled={busy}>
            {busy ? 'Searching…' : 'Search sources'}
          </Button>
        </div>
      </form>
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-rose-300/20 bg-rose-300/5 p-3 text-sm text-rose-200"
        >
          {error}
        </p>
      )}
      {result && (
        <div className="space-y-4">
          <p role="status" className="break-words text-sm text-neutral-300">
            {citations.length
              ? citations.length +
                (citations.length === 1 ? ' source' : ' sources') +
                ' for “' +
                result.query +
                '”'
              : 'No matching sources for “' + result.query + '”.'}
          </p>
          {!!findings.length && (
            <div className="rounded-xl border border-emerald-300/20 bg-emerald-300/5 p-4">
              <h3 className="font-semibold">Source highlights</h3>
              <ul className="mt-2 space-y-2 text-sm text-neutral-200">
                {findings.map(({ citation, index }) => (
                  <li key={citation.url}>
                    {citation.intent && citation.intent !== 'other' && (
                      <span className="capitalize">
                        {citation.intent}
                        {citation.dates?.length ? ' · ' : ''}
                      </span>
                    )}
                    {citation.dates?.join(', ')}{' '}
                    <a
                      href={'#research-source-' + (index + 1)}
                      aria-label={'Go to source ' + (index + 1)}
                      className="inline-flex min-h-6 items-center rounded bg-emerald-300/15 px-1.5 font-medium text-emerald-200 hover:bg-emerald-300/25"
                    >
                      [{index + 1}]
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!!citations.length && (
            <>
              <h3 className="font-semibold">Sources</h3>
              <ol className="grid gap-3 sm:grid-cols-2">
                {citations.map((citation, index) => {
                  const url = new URL(citation.url);
                  return (
                    <li
                      key={citation.url}
                      id={'research-source-' + (index + 1)}
                      className="flex min-w-0 scroll-mt-6 flex-col gap-2 rounded-xl border border-[#3b5047] bg-[#1a2821] p-4 break-words target:border-emerald-400"
                    >
                      <p className="flex items-baseline gap-2 text-xs text-[#b0c8bb]">
                        <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 font-semibold">
                          [{index + 1}]
                        </span>
                        {url.hostname}
                      </p>
                      {citation.withheld ? (
                        <p className="text-sm text-amber-200">
                          Source details withheld by quarantine.
                        </p>
                      ) : (
                        <>
                          <h4 className="font-semibold leading-snug">
                            {citation.title ?? url.hostname}
                          </h4>
                          {citation.snippet && (
                            <p className="text-sm leading-relaxed text-neutral-300">
                              {citation.snippet}
                            </p>
                          )}
                          {provider !== 'stub' ? (
                            <a
                              href={url.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-auto inline-flex min-h-9 w-fit items-center rounded text-sm font-medium text-emerald-200 underline-offset-4 hover:underline"
                            >
                              Open source
                              <span aria-hidden="true" className="ml-1">
                                ↗
                              </span>
                            </a>
                          ) : (
                            <p className="mt-auto text-xs text-neutral-400">
                              Offline fixture
                            </p>
                          )}
                        </>
                      )}
                    </li>
                  );
                })}
              </ol>
            </>
          )}
        </div>
      )}
    </section>
  );
}
