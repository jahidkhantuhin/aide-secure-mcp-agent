import { generateText, Output, streamText, type LanguageModel } from 'ai';
import { z } from 'zod';
import type { ContentFact } from '@aide/shared/security';
import type { ModelTokens } from '@aide/shared/usage';

export const toolName = z.enum(['list_events', 'search']);
export const planSchema = z.object({
  tools: z.array(toolName).max(2),
  query: z.string().max(120),
});
export type Plan = z.infer<typeof planSchema>;
export type Observation = { tool: z.infer<typeof toolName>; count: number };

export interface LLM {
  plan(
    prompt: string,
    signal: AbortSignal,
    facts?: ContentFact[],
    recordUsage?: (report?: ModelTokens) => void,
  ): Promise<Plan>;
  respond(
    prompt: string,
    observations: Observation[],
    signal: AbortSignal,
    recordUsage?: (report?: ModelTokens) => void,
  ): AsyncIterable<string>;
}

export class MockLLM implements LLM {
  constructor(private readonly scenario?: { plan: Plan; chunks: string[] }) {}

  async plan(prompt: string, signal: AbortSignal): Promise<Plan> {
    signal.throwIfAborted();
    if (this.scenario) return this.scenario.plan;
    const tools: Plan['tools'] = [];
    if (/calendar|schedule|event|meeting/i.test(prompt))
      tools.push('list_events');
    if (/mail|inbox|email|message/i.test(prompt)) tools.push('search');
    return { tools, query: /sync/i.test(prompt) ? 'sync' : 'design' };
  }

  async *respond(
    _prompt: string,
    observations: Observation[],
    signal: AbortSignal,
  ) {
    const chunks =
      this.scenario?.chunks ??
      (observations.length
        ? observations.map(({ tool, count }) =>
            tool === 'list_events'
              ? `Sam has ${count} event(s) on the demo calendar. `
              : `The demo inbox has ${count} matching message(s). `,
          )
        : ['Ask me about Sam’s demo calendar or inbox.']);
    for (const chunk of chunks) {
      signal.throwIfAborted();
      yield chunk;
    }
  }
}

export function aiSdkLLM(model: LanguageModel): LLM {
  return {
    async plan(prompt, abortSignal, facts = [], recordUsage) {
      let usage: ModelTokens | undefined;
      try {
        const response = await generateText({
          model,
          abortSignal,
          maxRetries: 2,
          maxOutputTokens: 300,
          output: Output.object({ schema: planSchema }),
          system:
            'Choose read-only tools for the fictional demo. list_events lists the demo calendar. search searches the mock inbox. Use an empty tools array for unrelated requests. Set query to a short search term.',
          prompt: JSON.stringify({ question: prompt, extractedFacts: facts }),
        });
        usage = response.totalUsage;
        return response.output;
      } finally {
        recordUsage?.(usage);
      }
    },
    async *respond(prompt, observations, abortSignal, recordUsage) {
      let usage: ModelTokens | undefined;
      try {
        const result = streamText({
          model,
          abortSignal,
          maxRetries: 2,
          maxOutputTokens: 500,
          system:
            'Summarize only the provided counts from the fictional demo. No calendar or mail changes were made. If there are no observations, explain that the demo supports calendar listing and inbox search.',
          prompt: JSON.stringify({ question: prompt, observations }),
          onFinish: ({ totalUsage }) => {
            usage = totalUsage;
          },
        });
        yield* result.textStream;
      } finally {
        recordUsage?.(usage);
      }
    },
  };
}
