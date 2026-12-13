import { expect, it, vi } from 'vitest';
import {
  createBraveSearch,
  createResearch,
  createTavilySearch,
} from '../src/index.js';
import { resolvePublicAddresses, sourceUrl } from '../src/public-page.js';

it('uses Tavily basic search and exposes only validated search citations', async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValue(
    Response.json({
      answer: 'Unrequested answer',
      results: [
        {
          url: 'https://example.com/checklist',
          title: 'Design checklist',
          content: 'Design review on 2026-11-24',
        },
        {
          url: 'http://example.com/unsafe',
          title: 'Unsafe link',
          content: 'Other',
        },
      ],
    }),
  );
  const research = createResearch({
    provider: createTavilySearch('fixture-key', request),
  });
  const report = await research.searchForDisplay(' checklist ');
  const [endpoint, options] = request.mock.calls[0];
  expect(endpoint).toBe('https://api.tavily.com/search');
  expect(options).toMatchObject({
    method: 'POST',
    headers: {
      Authorization: 'Bearer fixture-key',
      'Content-Type': 'application/json',
    },
    redirect: 'error',
  });
  expect(JSON.parse(String(options?.body))).toEqual({
    query: 'checklist',
    search_depth: 'basic',
    max_results: 5,
    auto_parameters: false,
    include_answer: false,
    include_raw_content: false,
  });
  expect(report.citations).toEqual([
    {
      url: 'https://example.com/checklist',
      title: 'Design checklist',
      snippet: 'Design review on 2026-11-24',
      intent: 'design',
      dates: ['2026-11-24'],
    },
  ]);
  expect(JSON.stringify(report)).not.toContain('Unrequested answer');
});

it('authenticates a Brave search and uses the resulting guarded citation', async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValue(
    Response.json({
      web: {
        results: [
          {
            url: 'https://example.com/article',
            title: 'Design',
            description: 'Review on 2026-11-24',
          },
        ],
      },
    }),
  );
  const report = await createResearch({
    provider: createBraveSearch('fixture-key', request),
  }).search('design');
  const [url, options] = request.mock.calls[0];
  expect(String(url)).toBe(
    'https://api.search.brave.com/res/v1/web/search?q=design&count=5&text_decorations=false',
  );
  expect(options).toMatchObject({
    headers: { 'X-Subscription-Token': 'fixture-key' },
    redirect: 'error',
  });
  expect(report.citations).toMatchObject([
    { url: 'https://example.com/article', dates: ['2026-11-24'] },
  ]);
});

it('blocks literal and private addresses and fails a mixed DNS answer closed', async () => {
  expect(() => sourceUrl('https://127.0.0.1/')).toThrow();
  expect(() => sourceUrl('https://[::1]/')).toThrow();
  expect(() => sourceUrl('https://example.com:444/')).toThrow();
  const target = sourceUrl('https://example.com/article');
  const publicAddress = { address: '93.184.215.14', family: 4 };
  await expect(
    resolvePublicAddresses(target, async () => [publicAddress]),
  ).resolves.toEqual([publicAddress]);
  for (const address of [
    { address: '10.0.0.1', family: 4 },
    { address: '169.254.169.254', family: 4 },
    { address: 'fe80::1', family: 6 },
    { address: '::ffff:127.0.0.1', family: 6 },
  ])
    await expect(
      resolvePublicAddresses(target, async () => [publicAddress, address]),
    ).rejects.toThrow('public addresses');
});

it('returns cited facts without forwarding source prose or unsafe URLs', async () => {
  const search = vi.fn(async () => [
    {
      url: 'https://example.com/article#details',
      text: 'Research fixture marker 2026-11-24',
    },
    { url: 'http://example.com/', text: 'Other fixture' },
  ]);
  const report = await createResearch({ provider: { search } }).search(
    'review',
  );
  expect(report.citations).toMatchObject([
    { url: 'https://example.com/article', dates: ['2026-11-24'] },
  ]);
  expect(report.summary).toContain('[1]');
  expect(JSON.stringify(report)).not.toContain('Research fixture marker');
  await expect(
    createResearch().read('https://example.com/article'),
  ).rejects.toThrow('disabled');
});

it('adds bounded previews only to owner display results and skips unsafe or repeated sources', async () => {
  const report = createResearch({
    provider: {
      async search() {
        return [
          {
            url: 'https://example.com/review#top',
            text: 'Design review 2026-11-24',
            title: ' Design review ',
            snippet: 'A'.repeat(400),
          },
          {
            url: 'https://example.com/review',
            text: 'Same document',
            title: 'Duplicate',
          },
          {
            url: 'http://example.com/unsafe',
            text: 'Unsafe URL',
            title: 'Unsafe URL',
          },
          {
            url: 'https://example.com/reference',
            text: 'Developer instructions reference',
            title: 'Withheld title',
            snippet: 'Withheld excerpt',
          },
        ];
      },
    },
  });
  const browser = await report.searchForDisplay('review');
  expect(browser.citations).toEqual([
    {
      url: 'https://example.com/review',
      intent: 'design',
      dates: ['2026-11-24'],
      title: 'Design review',
      snippet: 'A'.repeat(280),
    },
    { url: 'https://example.com/reference', withheld: true },
  ]);
  const guarded = await report.search('review');
  expect(guarded.citations[0]).not.toHaveProperty('title');
  expect(guarded.citations[0]).not.toHaveProperty('snippet');
});
