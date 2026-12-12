import { z } from 'zod';

const tokens = z.number().int().nonnegative();
export const taskUsageSchema = z.strictObject({
  provider: z.enum(['mock', 'gemini', 'ollama']),
  model: z.string().optional(),
  inputTokens: tokens,
  outputTokens: tokens,
  complete: z.boolean(),
  estimatedUsd: z.number().nonnegative().nullable(),
});
export type ModelTokens = { inputTokens?: number; outputTokens?: number };
export type TaskUsage = z.infer<typeof taskUsageSchema>;
export const usageRowsSchema = z.array(
  z.object({
    id: z.string(),
    createdAt: z.iso.datetime(),
    status: z.string(),
    usage: taskUsageSchema,
    traceId: z.string().optional(),
  }),
);

export function createTaskUsage(
  provider: TaskUsage['provider'],
  model?: string,
  rates?: { input: number; output: number },
) {
  let inputTokens = 0;
  let outputTokens = 0;
  let complete = true;
  return {
    record(report?: ModelTokens) {
      const input = tokens.safeParse(report?.inputTokens);
      const output = tokens.safeParse(report?.outputTokens);
      if (!input.success || !output.success) complete = false;
      inputTokens += input.success ? input.data : 0;
      outputTokens += output.success ? output.data : 0;
    },
    snapshot(): TaskUsage {
      return {
        provider,
        ...(model && { model }),
        inputTokens,
        outputTokens,
        complete,
        estimatedUsd:
          provider === 'mock'
            ? 0
            : complete && rates
              ? (inputTokens * rates.input + outputTokens * rates.output) /
                1_000_000
              : null,
      };
    },
  };
}
