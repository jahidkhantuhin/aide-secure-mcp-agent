import { expect, it } from 'vitest';
import { runBenchmark } from '../src/benchmark.js';

it('meets the mock task benchmark threshold', async () => {
  const report = await runBenchmark();
  expect(report.results.filter((result) => !result.passed)).toEqual([]);
  expect(report.successRate).toBeGreaterThanOrEqual(report.minimumSuccessRate);
});
