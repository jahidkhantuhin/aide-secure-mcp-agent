import { quarantine } from '@aide/guard/quarantine';
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { fetchPublicPage, sourceUrl } from './public-page.js';

export const searchQuery = z.string().trim().min(1).max(200);
export interface SearchProvider {
  search(query: string): Promise<{ url: string; text: string }[]>;
}
const fixture = {
  url: 'https://example.test/research-checklist',
  text: 'The design review checklist is scheduled for 2026-11-24.',
};
const stub: SearchProvider = {
  async search(query) {
    return /review|design|checklist/i.test(query) ? [fixture] : [];
  },
};

export function createBraveSearch(
  key: string,
  request: typeof fetch = fetch,
): SearchProvider {
  return {
    async search(query) {
      const url = new URL('https://api.search.brave.com/res/v1/web/search');
      url.search = new URLSearchParams({
        q: searchQuery.parse(query),
        count: '5',
        text_decorations: 'false',
      }).toString();
      const response = await request(url, {
        headers: { 'X-Subscription-Token': key },
        redirect: 'error',
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok || !response.body)
        throw new Error('Search provider request failed.');
      const reader = response.body.getReader();
      const chunks: Buffer[] = [];
      let bytes = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          if (bytes > 128 * 1024)
            throw new Error('Search provider response was too large.');
          chunks.push(Buffer.from(value));
        }
      } finally {
        await reader.cancel().catch(() => undefined);
        reader.releaseLock();
      }
      const parsed = z
        .object({
          web: z
            .object({
              results: z.array(
                z.object({
                  url: z.string(),
                  title: z.string(),
                  description: z.string().default(''),
                }),
              ),
            })
            .optional(),
        })
        .parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      return (parsed.web?.results ?? []).slice(0, 5).map((result) => ({
        url: result.url,
        text: result.title + '\n' + result.description,
      }));
    },
  };
}

function citedSummary(sources: { url: string; text: string }[]) {
  const citations = sources.flatMap((source) => {
    let url: URL;
    try {
      url = sourceUrl(source.url);
    } catch {
      return [];
    }
    const fact = quarantine({ source: 'web', content: source.text });
    return [
      {
        url: url.href,
        ...(fact.riskScore < 70
          ? { intent: fact.intent, dates: fact.dates }
          : { withheld: true }),
      },
    ];
  });
  const summary = citations.length
    ? citations
        .map(
          (citation, index) =>
            `[${index + 1}] ${'withheld' in citation ? 'Source content withheld.' : `Topic: ${citation.intent}.${citation.dates.length ? ' Dates: ' + citation.dates.join(', ') + '.' : ''}`}`,
        )
        .join('\n')
    : 'No matching sources.';
  return { summary, citations };
}

export function createResearch(
  options: { provider?: SearchProvider; allowLiveFetch?: boolean } = {},
) {
  return {
    async search(query: string) {
      return citedSummary(
        await (options.provider ?? stub).search(searchQuery.parse(query)),
      );
    },
    async read(input: string) {
      const url = sourceUrl(input).href;
      if (url === fixture.url) return citedSummary([fixture]);
      if (!options.allowLiveFetch)
        throw new Error('Live page fetching is disabled.');
      return citedSummary([{ url, text: await fetchPublicPage(url) }]);
    },
  };
}

export function createResearchHandler(
  options: Parameters<typeof createResearch>[0] = {},
) {
  const research = createResearch(options);
  return createMcpHandler(
    () => {
      const server = new McpServer({ name: 'aide-research', version: '0.1.0' });
      const complete = (
        structuredContent: Awaited<ReturnType<typeof research.search>>,
      ) => {
        return {
          structuredContent,
          content: [
            { type: 'text' as const, text: JSON.stringify(structuredContent) },
          ],
        };
      };
      server.registerTool(
        'web_search',
        {
          description:
            'Search for sources and return guarded facts with citations.',
          inputSchema: z.strictObject({ query: searchQuery }),
          annotations: {
            readOnlyHint: true,
            openWorldHint: Boolean(options.provider),
          },
        },
        async ({ query }) => complete(await research.search(query)),
      );
      server.registerTool(
        'fetch_page',
        {
          description:
            'Read a source and return guarded facts with a citation.',
          inputSchema: z.strictObject({ url: z.string().url().max(2048) }),
          annotations: {
            readOnlyHint: true,
            openWorldHint: Boolean(options.allowLiveFetch),
          },
        },
        async ({ url }) => complete(await research.read(url)),
      );
      return server;
    },
    { responseMode: 'json' },
  );
}
