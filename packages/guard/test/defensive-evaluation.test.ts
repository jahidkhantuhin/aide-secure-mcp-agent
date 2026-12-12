import { expect, it } from 'vitest';
import { runDefensiveEvaluation } from '../defensive-evaluation.js';

it('meets the defensive fixture expectations', () => {
  const report = runDefensiveEvaluation();
  expect(report.results.filter((fixture) => !fixture.passed)).toEqual([]);
  expect(report.passed).toBe(report.total);
});
