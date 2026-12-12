import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';

const lengthInMeters = {
  mm: 0.001,
  cm: 0.01,
  m: 1,
  km: 1000,
  in: 0.0254,
  ft: 0.3048,
  mi: 1609.344,
};
const unit = z.enum(['mm', 'cm', 'm', 'km', 'in', 'ft', 'mi']);
const readOnly = {
  readOnlyHint: true,
  idempotentHint: true,
  openWorldHint: false,
};

export function calculate(
  operation: 'add' | 'subtract' | 'multiply' | 'divide',
  left: number,
  right: number,
) {
  const result = {
    add: () => left + right,
    subtract: () => left - right,
    multiply: () => left * right,
    divide: () => left / right,
  }[operation]();
  if (!Number.isFinite(result))
    throw new Error('The result must be finite. Check the operands.');
  return result;
}

export function createUtilitiesHandler() {
  return createMcpHandler(
    () => {
      const server = new McpServer({ name: 'aide-utils', version: '0.1.0' });
      function result(structuredContent: Record<string, unknown>) {
        return {
          structuredContent,
          content: [
            { type: 'text' as const, text: JSON.stringify(structuredContent) },
          ],
        };
      }
      server.registerTool(
        'calculate',
        {
          description: 'Calculate with two numbers.',
          inputSchema: z.strictObject({
            operation: z.enum(['add', 'subtract', 'multiply', 'divide']),
            left: z.number(),
            right: z.number(),
          }),
          annotations: readOnly,
        },
        async ({ operation, left, right }) =>
          result({ value: calculate(operation, left, right) }),
      );
      server.registerTool(
        'convert_length',
        {
          description: 'Convert a length between supported units.',
          inputSchema: z.strictObject({
            value: z.number(),
            from: unit,
            to: unit,
          }),
          annotations: readOnly,
        },
        async ({ value, from, to }) =>
          result({
            value: calculate(
              'multiply',
              value,
              lengthInMeters[from] / lengthInMeters[to],
            ),
            unit: to,
          }),
      );
      server.registerTool(
        'convert_timezone',
        {
          description: 'Express an absolute instant in an IANA time zone.',
          inputSchema: z.strictObject({
            instant: z.iso.datetime({ offset: true }),
            timeZone: z.string().min(1).max(80),
          }),
          annotations: readOnly,
        },
        async ({ instant, timeZone }) =>
          result({
            instant,
            local: new Intl.DateTimeFormat('en-GB', {
              timeZone,
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
              timeZoneName: 'longOffset',
            }).format(new Date(instant)),
          }),
      );
      return server;
    },
    { responseMode: 'json' },
  );
}
