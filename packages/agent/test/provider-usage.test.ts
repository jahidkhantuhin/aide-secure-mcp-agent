import { simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { expect, it, vi } from 'vitest';
import { aiSdkLLM } from '../src/provider.js';
import { createTaskUsage } from '@aide/shared/usage';

function reported(input: number, output: number) {
  return {
    inputTokens: { total: input, noCache: input, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: output, text: output, reasoning: 0 },
  };
}

it('records each AI SDK call once and totals actual planner and streamed response usage', async () => {
  const finishReason = { unified: 'stop', raw: undefined } as const;
  const model = new MockLanguageModelV4({
    doGenerate: {
      content: [{ type: 'text', text: '{"tools":[],"query":""}' }],
      finishReason,
      usage: reported(600, 100),
      warnings: [],
    },
    doStream: {
      stream: simulateReadableStream({
        chunks: [
          { type: 'stream-start', warnings: [] },
          { type: 'text-start', id: 'text' },
          { type: 'text-delta', id: 'text', delta: 'Done.' },
          { type: 'text-end', id: 'text' },
          { type: 'finish', finishReason, usage: reported(400, 300) },
        ],
      }),
    },
  });
  const llm = aiSdkLLM(model);
  const signal = new AbortController().signal;
  const usage = createTaskUsage('gemini', 'fixture', { input: 2, output: 5 });
  const record = vi.fn(usage.record);
  expect(await llm.plan('Review', signal, [], record)).toEqual({
    tools: [],
    query: '',
  });
  let answer = '';
  for await (const chunk of llm.respond('Review', [], signal, record))
    answer += chunk;
  expect(answer).toBe('Done.');
  expect(record).toHaveBeenCalledTimes(2);
  expect(usage.snapshot()).toMatchObject({
    inputTokens: 1000,
    outputTokens: 400,
    complete: true,
    estimatedUsd: 0.004,
  });
});
