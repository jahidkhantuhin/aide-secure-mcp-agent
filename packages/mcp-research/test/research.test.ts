import { expect, it, vi } from 'vitest';
import { createBraveSearch, createResearch } from '../src/index.js';
import { resolvePublicAddresses, sourceUrl } from '../src/public-page.js';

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
