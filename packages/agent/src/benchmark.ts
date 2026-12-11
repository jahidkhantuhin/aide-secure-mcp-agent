import { MemorySaver } from '@langchain/langgraph';
import { seedWorld } from '@aide/mock-world';
import { MockLLM, callMockTool, runGraph } from './index.js';

export const benchmarkVersion = 1;
export const minimumSuccessRate = 1;

const cases = [
  {
    id: 'calendar',
    prompt: "What's on Sam's calendar?",
    expected: [{ tool: 'list_events', count: 2 }],
  },
  {
    id: 'mail',
    prompt: 'Find design mail in the inbox.',
    expected: [{ tool: 'search', count: 1 }],
  },
  {
    id: 'calendar-and-mail',
    prompt: 'Check the calendar and design mail.',
    expected: [
      { tool: 'list_events', count: 2 },
      { tool: 'search', count: 1 },
    ],
  },
] as const;

export async function runBenchmark() {
  const results = [];
  for (const scenario of cases) {
    const world = seedWorld(`benchmark-${scenario.id}`);
    const allowed = new Set<string>(scenario.expected.map(({ tool }) => tool));
    let steps = 0;
    let response = '';
    const start = performance.now();
    const result = await runGraph({
      id: scenario.id,
      prompt: scenario.prompt,
      signal: AbortSignal.timeout(5000),
      llm: new MockLLM(),
      checkpointer: new MemorySaver(),
      authorizeTool: async (tool) => {
        if (!allowed.has(tool))
          throw new Error(`Unexpected benchmark tool: ${tool}`);
      },
      tool: (tool, query, signal) => callMockTool(world, tool, query, signal),
      emit: async (event) => {
        if (event.type === 'STEP_FINISHED') steps++;
        if (event.type === 'TEXT_MESSAGE_CONTENT') response += event.delta;
      },
    });
    const passed =
      result.observations.length === scenario.expected.length &&
      scenario.expected.every((expected, index) => {
        const observed = result.observations[index];
        return (
          observed.tool === expected.tool && observed.count === expected.count
        );
      }) &&
      response.trim().length > 0;
    results.push({
      task: scenario.id,
      passed,
      steps,
      latencyMs: Math.round(performance.now() - start),
      providerTokens: 0,
      providerCostUsd: 0,
    });
  }
  const passed = results.filter((result) => result.passed).length;
  return {
    version: benchmarkVersion,
    model: 'MockLLM',
    seed: 'mock-world-v1',
    passed,
    total: results.length,
    successRate: passed / results.length,
    minimumSuccessRate,
    results,
  };
}
