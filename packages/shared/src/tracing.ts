import {
  ROOT_CONTEXT,
  context,
  propagation,
  SpanKind,
  SpanStatusCode,
  trace,
  type SpanOptions,
} from '@opentelemetry/api';

const tracer = trace.getTracer('aide');

export function traceCarrier() {
  const carrier: Record<string, string> = {};
  propagation.inject(context.active(), carrier);
  const { traceparent, tracestate } = carrier;
  return {
    ...(traceparent && { traceparent }),
    ...(tracestate && { tracestate }),
  };
}

function parentFrom(metadata: unknown) {
  const carrier: Record<string, string> = {};
  if (typeof metadata === 'object' && metadata !== null) {
    for (const key of ['traceparent', 'tracestate'] as const) {
      const value = (metadata as Record<string, unknown>)[key];
      if (typeof value === 'string' && value.length <= 512)
        carrier[key] = value;
    }
  }
  return propagation.extract(ROOT_CONTEXT, carrier);
}

export function traced<T>(
  name: string,
  operation: () => T | Promise<T>,
  options: SpanOptions = {},
  parent = context.active(),
): Promise<T> {
  return tracer.startActiveSpan(name, options, parent, async (span) => {
    try {
      return await operation();
    } catch (error) {
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw error;
    } finally {
      span.end();
    }
  });
}

export function tracedMcpHandler<T>(
  tool: string,
  meta: unknown,
  operation: () => T | Promise<T>,
) {
  return traced(
    'mcp.server ' + tool,
    operation,
    {
      kind: SpanKind.SERVER,
      attributes: { 'mcp.tool.name': tool },
    },
    parentFrom(meta),
  );
}

export function tracedMcpCall<T>(
  tool: string,
  operation: () => T | Promise<T>,
) {
  return traced('mcp.client ' + tool, operation, {
    kind: SpanKind.CLIENT,
    attributes: { 'mcp.tool.name': tool },
  });
}

export function tracedApprovalStage<T>(
  stage: 'resolve' | 'execute',
  metadata: ReturnType<typeof traceCarrier> | undefined,
  runId: string,
  operation: () => Promise<T>,
) {
  if (!metadata?.traceparent) return operation();
  return traced(
    'approval.' + stage,
    operation,
    { attributes: { 'aide.run.id': runId } },
    parentFrom(metadata),
  );
}

export function traceApprovalWait(
  meta: unknown,
  id: string,
  outcome: string,
  started: Date,
  ended: Date,
) {
  if (!meta) return;
  tracer
    .startSpan(
      'approval.wait',
      {
        startTime: started,
        attributes: { 'aide.run.id': id, 'aide.approval.outcome': outcome },
      },
      parentFrom(meta),
    )
    .end(ended);
}
