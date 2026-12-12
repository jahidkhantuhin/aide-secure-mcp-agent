'use client';

import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';

type SearchResult = { summary: string; citations: { url: string }[] };

export function ResearchPanel() {
  const [result, setResult] = useState<SearchResult>();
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
      if (!response.ok)
        throw new Error(
          'Research could not run. Check your trust settings and try again.',
        );
      setResult(await response.json());
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : 'Research could not run.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="mt-8 space-y-4 border-t border-[#32403a] pt-6">
      <h2 className="text-xl font-semibold">Web research</h2>
      <form className="grid gap-2" onSubmit={search}>
        <label htmlFor="research-query">Search query</label>
        <input
          id="research-query"
          name="q"
          maxLength={200}
          required
          className="rounded border border-neutral-600 bg-neutral-900 px-3 py-2"
        />
        <Button type="submit" disabled={busy} className="justify-self-start">
          Search sources
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-rose-300">
          {error}
        </p>
      )}
      {result && (
        <div role="status">
          <p className="whitespace-pre-wrap">{result.summary}</p>
          {result.citations.length > 0 && (
            <>
              <h3 className="mt-3 font-medium">Sources</h3>
              <ol className="list-decimal pl-5">
                {result.citations.map(({ url }, index) => {
                  const parsed = URL.parse(url);
                  return (
                    parsed?.protocol === 'https:' && (
                      <li key={index}>
                        <a
                          href={parsed.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="break-all text-emerald-300"
                        >
                          {parsed.href}
                        </a>
                      </li>
                    )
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
