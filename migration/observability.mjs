import { trace, SpanStatusCode } from '@opentelemetry/api';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchSpanProcessor } from '@opentelemetry/sdk-trace-base';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { maybeSetOtelProviders } from '@google/adk';
import { GoogleAuth } from 'google-auth-library';

// ADK 2.3 captures content by default. Disable it and also filter at export time.
process.env.ADK_CAPTURE_MESSAGE_CONTENT_IN_SPANS = 'false';
const allowed = new Set([
  'gen_ai.operation.name', 'gen_ai.system', 'gen_ai.agent.name',
  'gen_ai.tool.name', 'gen_ai.tool.type', 'gen_ai.request.model',
  'gen_ai.usage.input_tokens', 'gen_ai.usage.output_tokens',
  'gen_ai.response.finish_reasons', 'gen_ai.conversation.id',
  'gcp.vertex.agent.session_id', 'gcp.vertex.agent.invocation_id',
  'gcp.vertex.agent.event_id', 'gcp.vertex.agent.engine_id',
  'movie.request_id', 'movie.session_policy', 'movie.execution_status',
]);

export function sanitizeSpan(span) {
  // Preserve the SDK's spanContext method while replacing content-bearing fields.
  return Object.create(span, {
    attributes: { value: Object.fromEntries(Object.entries(span.attributes).filter(([key]) => allowed.has(key))) },
    events: { value: [] }, links: { value: [] },
    status: { value: { code: span.status.code } },
  });
}

export class SafeTraceExporter {
  constructor(exporter) { this.exporter = exporter; }
  export(spans, callback) { this.exporter.export(spans.map(sanitizeSpan), callback); }
  shutdown() { return this.exporter.shutdown(); }
}

let processor;
export function setupObservability({ project, resource, enabled = false } = {}) {
  if (!enabled || processor) return;
  if (!project || !resource) throw new Error('Tracing requires an explicit project and runtime resource');
  const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] });
  const exporter = new OTLPTraceExporter({
    url: 'https://telemetry.googleapis.com/v1/traces', timeoutMillis: 3000,
    headers: async () => {
      const client = await auth.getClient();
      const { token } = await client.getAccessToken();
      if (!token) throw new Error('missing_telemetry_access_token');
      return { Authorization: `Bearer ${token}`, 'x-goog-user-project': project };
    },
  });
  processor = new BatchSpanProcessor(new SafeTraceExporter(exporter), {
    scheduledDelayMillis: 1000, exportTimeoutMillis: 3500, maxExportBatchSize: 64,
  });
  maybeSetOtelProviders([{ spanProcessors: [processor] }], resourceFromAttributes({
    'service.name': 'movie-companion-bot-08-agent-platform',
    'cloud.provider': 'gcp', 'cloud.account.id': project, 'gcp.project_id': project,
    'cloud.region': process.env.MOVIE_GCP_REGION || 'us-central1',
    'gcp.vertex.agent.engine_id': resource.split('/').pop(),
    'cloud.resource_id': '//aiplatform.googleapis.com/' + resource,
  }));
}

export function structuredLog(event) {
  const context = trace.getActiveSpan()?.spanContext();
  const project = process.env.MOVIE_GCP_PROJECT;
  console.log(JSON.stringify({ ...event, ...(context?.traceId && project ? {
    'logging.googleapis.com/trace': `projects/${project}/traces/${context.traceId}`,
    'logging.googleapis.com/spanId': context.spanId,
  } : {}) }));
}

export function observeResponder(method, respond) {
  return input => trace.getTracer('movie-bot-08').startActiveSpan(`movie.${method}`, async span => {
    try {
      span.setAttribute('movie.request_id', input.request_id);
      span.setAttribute('gcp.vertex.agent.engine_id', process.env.MOVIE_RUNTIME_RESOURCE?.split('/').pop() || '');
      const output = await respond(input);
      span.setAttribute('movie.session_policy', output.session_policy);
      span.setAttribute('movie.execution_status', output.execution_status || 'ok');
      if (output.session_id) span.setAttribute('gcp.vertex.agent.session_id', output.session_id);
      span.setStatus({ code: output.execution_status === 'failed' ? SpanStatusCode.ERROR : SpanStatusCode.OK });
      return { ...output, trace_id: span.spanContext().traceId };
    } catch (error) {
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw error;
    } finally {
      span.end();
      // Flush before returning: an idle serverless container can throttle its CPU.
      try { await processor?.forceFlush(); }
      catch { structuredLog({ severity: 'WARNING', event: 'trace_export_failed' }); }
    }
  });
}
