import { createTaskUsage } from '@aide/shared/usage';
import { expect, it } from 'vitest';

it('adds planning and response tokens and uses configured per-million rates', () => {
  const usage = createTaskUsage('gemini', 'fixture-model', {
    input: 2,
    output: 5,
  });
  usage.record({ inputTokens: 600, outputTokens: 100 });
  usage.record({ inputTokens: 400, outputTokens: 300 });
  expect(usage.snapshot()).toEqual({
    provider: 'gemini',
    model: 'fixture-model',
    inputTokens: 1000,
    outputTokens: 400,
    complete: true,
    estimatedUsd: 0.004,
  });
});

it('distinguishes mock, unpriced and incomplete usage', () => {
  expect(createTaskUsage('mock').snapshot()).toMatchObject({
    estimatedUsd: 0,
    inputTokens: 0,
    outputTokens: 0,
    complete: true,
  });
  const unpriced = createTaskUsage('gemini');
  unpriced.record({ inputTokens: 20, outputTokens: 10 });
  expect(unpriced.snapshot()).toMatchObject({
    estimatedUsd: null,
    complete: true,
  });
  const interrupted = createTaskUsage('ollama', 'fixture-model', {
    input: 1,
    output: 2,
  });
  interrupted.record({ inputTokens: 30 });
  interrupted.record();
  expect(interrupted.snapshot()).toMatchObject({
    estimatedUsd: null,
    inputTokens: 30,
    complete: false,
  });
});
