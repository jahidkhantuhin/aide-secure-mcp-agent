import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { NodeSDK } from '@opentelemetry/sdk-node';

export function startTracing(serviceName: string, target?: string) {
  if (!target) return;
  const sdk = new NodeSDK({
    serviceName,
    autoDetectResources: false,
    metricReaders: [],
    logRecordProcessors: [],
    traceExporter: new OTLPTraceExporter({ url: target }),
  });
  sdk.start();
  return sdk;
}
