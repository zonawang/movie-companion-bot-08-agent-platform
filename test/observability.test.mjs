import test from 'node:test';
import assert from 'node:assert/strict';
import { trace, SpanStatusCode } from '@opentelemetry/api';
import { SimpleSpanProcessor, InMemorySpanExporter } from '@opentelemetry/sdk-trace-base';
import { BaseLlm, maybeSetOtelProviders } from '@google/adk';
import { SafeTraceExporter, observeResponder } from '../migration/observability.mjs';
import { createReadonlyResponder } from '../migration/readonly-agent.mjs';

class ToolModel extends BaseLlm {
  constructor() { super({ model: 'local-observability-fixture' }); }
  async *generateContentAsync(request) {
    const answered = request.contents.at(-1)?.parts?.some(part => part.functionResponse);
    yield { content: { role: 'model', parts: [answered ? { text: '已查詢示範電影。' } : { functionCall: { name: 'now_playing', args: {} } }] }, turnComplete: answered };
  }
}

test('Real ADK model/tool spans export metadata while dropping messages, tool payloads, events and error text', async () => {
  const memory = new InMemorySpanExporter();
  maybeSetOtelProviders([{ spanProcessors: [new SimpleSpanProcessor(new SafeTraceExporter(memory))] }]);
  const marker = 'PRIVATE_OBSERVABILITY_CANARY_測試內容';
  const respond = observeResponder('query', createReadonlyResponder({ model: new ToolModel() }));
  const output = await respond({ user_id: 'u_' + 'a'.repeat(64), message: marker, request_id: 'trace-test' });
  assert.match(output.trace_id, /^[a-f0-9]{32}$/);
  assert.notEqual(output.trace_id, '0'.repeat(32));
  const untrusted = trace.getTracer('test').startSpan('test-error');
  untrusted.setAttribute('gcp.vertex.agent.tool_response', marker);
  untrusted.addEvent('untrusted-content', { data: marker });
  untrusted.setStatus({ code: SpanStatusCode.ERROR, message: marker });
  untrusted.end();
  const spans = memory.getFinishedSpans();
  assert.ok(spans.some(span => span.attributes['gen_ai.tool.name'] === 'now_playing'));
  assert.ok(spans.some(span => span.attributes['gen_ai.request.model'] === 'local-observability-fixture'));
  assert.ok(spans.some(span => span.name === 'movie.query'));
  const exported = JSON.stringify(spans.map(span => ({ name: span.name, attributes: span.attributes, events: span.events, status: span.status })));
  assert.doesNotMatch(exported, new RegExp(marker));
  assert.ok(spans.every(span => span.events.length === 0));
});
