import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { BaseLlm } from '@google/adk';
import { Store } from '../src/store.mjs';
import { createWebhookServer } from '../src/app.mjs';
import { MovieSource } from '../src/movies.mjs';
import { createRuntimeServer } from '../migration/runtime-server.mjs';
import { createReadonlyAgent, createReadonlyResponder } from '../migration/readonly-agent.mjs';
import { RemoteMovieAgent, routeMovieAgent, runtimeQueryUrl } from '../migration/remote-agent.mjs';

// QA-authored integration tests. All network traffic stays on loopback; the model
// below is scripted and must never be reported as a real Gemini/cloud success.
const resource = 'projects/free-9000/locations/us-central1/reasoningEngines/123456789';
const actorSecret = 'qa-test-only-secret-32-characters-or-more';
const user_id = 'u_' + 'a'.repeat(64);
const input = { user_id, message: '請查電影', request_id: 'qa-event-1' };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function serve(t, server) {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  return `http://127.0.0.1:${server.address().port}`;
}
async function post(url, body, headers = {}) {
  return fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
}
class QaToolModel extends BaseLlm {
  constructor() { super({ model: 'qa-scripted-model' }); this.responses = []; }
  async *generateContentAsync(request) {
    const response = request.contents.flatMap(content => content.parts || []).findLast(part => part.functionResponse)?.functionResponse;
    if (!response) yield { content: { role: 'model', parts: [{ functionCall: { name: 'now_playing', args: {} } }] } };
    else {
      this.responses.push(response);
      yield { content: { role: 'model', parts: [{ text: 'QA 模型讀到電影工具：' + response.response.movies.map(movie => movie.title).join('、') }] }, turnComplete: true };
    }
  }
}

test('QA runtime contract: health, unary/NDJSON envelopes and route/method allowlist', async t => {
  const calls = [];
  const base = await serve(t, createRuntimeServer({ respond: async value => { calls.push(value); return { text: 'fixture-result', request_id: value.request_id }; } }));
  assert.equal((await fetch(base + '/')).status, 200);
  const unary = await post(base + '/api/reasoning_engine', { class_method: 'query', input });
  assert.equal(unary.status, 200);
  assert.deepEqual(await unary.json(), { output: { text: 'fixture-result', request_id: input.request_id } });
  const stream = await post(base + '/api/stream_reasoning_engine', { class_method: 'stream_query', input });
  assert.match(stream.headers.get('content-type'), /ndjson/);
  assert.deepEqual((await stream.text()).trim().split('\n').map(JSON.parse), [{ output: { text: 'fixture-result', request_id: input.request_id } }]);
  for (const [path, payload] of [
    ['/api/reasoning_engine', { class_method: 'stream_query', input }],
    ['/api/stream_reasoning_engine', { class_method: 'query', input }],
    ['/api/reasoning_engine', { class_method: 'constructor', input }],
    ['/api/reasoning_engine', { class_method: 'query', input: { ...input, actor: 'other-user' } }],
    ['/api/reasoning_engine', { class_method: 'query', input: { ...input, user_id: 'raw-line-user' } }],
    ['/api/reasoning_engine', { class_method: 'query', input: { ...input, request_id: '../../secret' } }],
  ]) assert.equal((await post(base + path, payload)).status, 400);
  assert.equal((await post(base + '/api/reasoning_engine', '{broken')).status, 400);
  assert.equal((await post(base + '/api/reasoning_engine', { class_method: 'query', input: { ...input, message: 'x'.repeat(4001) } })).status, 400);
  assert.equal((await post(base + '/api/reasoning_engine', 'x'.repeat(8000001))).status, 413);
  assert.equal((await post(base + '/api/reasoning_engine', '{}', { 'content-type': 'text/plain' })).status, 415);
  assert.equal(calls.length, 2, 'invalid requests must never invoke ADK');
});

test('QA runtime failure is sanitized; concurrency is bounded and recovers', async t => {
  const logs = [];
  const broken = await serve(t, createRuntimeServer({ respond: async () => { throw new Error('secret-token image-base64 raw-line-user'); }, telemetry: value => logs.push(value) }));
  const response = await post(broken + '/api/reasoning_engine', { class_method: 'query', input });
  assert.equal(response.status, 502);
  assert.doesNotMatch(JSON.stringify({ body: await response.json(), logs }), /secret-token|image-base64|raw-line-user/);
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const bounded = await serve(t, createRuntimeServer({ respond: async () => { await gate; return { text: 'ok' }; } }));
  const pending = Array.from({ length: 8 }, (_, n) => post(bounded + '/api/reasoning_engine', { class_method: 'query', input: { ...input, request_id: `load-${n}` } }));
  await wait(80);
  assert.equal((await post(bounded + '/api/reasoning_engine', { class_method: 'query', input })).status, 429);
  release();
  for (const result of await Promise.all(pending)) assert.equal(result.status, 200);
  assert.equal((await post(bounded + '/api/reasoning_engine', { class_method: 'query', input })).status, 200);
});

test('QA remote client rejects SSRF resources; OAuth request binds request and pseudonymous user', async () => {
  for (const invalid of ['https://attacker.example/run', resource + '?token=leak', resource + '/extra', resource.replace('us-central1', '../../evil'), resource.replace('123456789', 'name')]) assert.throws(() => runtimeQueryUrl(invalid));
  const seen = [];
  const remote = new RemoteMovieAgent({ resource, actorSecret, tokenProvider: async () => 'qa-oauth-token', fetcher: async (url, options) => {
    assert.equal(url, 'https://us-central1-aiplatform.googleapis.com/v1/' + resource + ':query');
    assert.equal(options.headers.Authorization, 'Bearer qa-oauth-token');
    const body = JSON.parse(options.body); seen.push(body);
    assert.doesNotMatch(options.body, /alice-private-line-id|bob-private-line-id/);
    return Response.json({ output: { text: 'fixture-ok', request_id: body.input.request_id, session_policy: 'stateless' } });
  } });
  assert.match((await remote.respond('alice-private-line-id', '/agent 查電影', 'qa-a')).text, /fixture-ok/);
  await remote.respond('alice-private-line-id', '/agent 查電影', 'qa-b');
  await remote.respond('bob-private-line-id', '/agent 查電影', 'qa-c');
  assert.equal(seen[0].class_method, 'query');
  assert.equal(seen[0].input.message, '查電影');
  assert.equal(seen[0].input.user_id, seen[1].input.user_id);
  assert.notEqual(seen[0].input.user_id, seen[2].input.user_id);
  assert.match(seen[0].input.user_id, /^u_[a-f0-9]{64}$/);
});

test('QA remote errors: HTTP denial, malformed output, request mismatch and network timeout do not leak upstream body', async () => {
  const cases = [
    async () => new Response('oauth-secret raw-image', { status: 403 }),
    async () => new Response('{broken', { status: 200 }),
    async () => Response.json({ output: { text: 'wrong', request_id: 'other-request', session_policy: 'stateless' } }),
    async () => Response.json({ output: { text: 'wrong', request_id: 'qa-a', session_policy: 'shared-global' } }),
    async (_url, options) => { await new Promise((resolve, reject) => { options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true }); }); },
  ];
  for (const fetcher of cases) {
    const remote = new RemoteMovieAgent({ resource, actorSecret, tokenProvider: async () => 'qa-oauth-token', fetcher, timeoutMs: 40 });
    const output = await remote.respond('alice', '/agent hi', 'qa-a');
    assert.match(output.text, /連線失敗或逾時/);
    assert.doesNotMatch(output.text, /oauth-secret|raw-image|qa-oauth-token/);
  }
});

test('QA remote deadline also bounds stalled OAuth token acquisition', async () => {
  const remote = new RemoteMovieAgent({ resource, actorSecret, timeoutMs: 40, tokenProvider: async () => new Promise(() => {}), fetcher: async () => { throw new Error('must not fetch'); } });
  const output = await Promise.race([remote.respond('alice', '/agent hi', 'qa-a'), wait(350).then(() => ({ text: 'QA_DEADLINE_NOT_ENFORCED' }))]);
  assert.match(output.text, /連線失敗或逾時/, 'OAuth stalls must be covered by the same caller deadline');
});

test('QA pilot router preserves image/location/legacy paths and clearLocation', async () => {
  const calls = [];
  const legacy = { respond: (...args) => { calls.push(['legacy', ...args]); return { text: 'legacy' }; }, clearLocation: actor => ({ text: actor }) };
  const remote = { respond: (...args) => { calls.push(['remote', ...args]); return { text: 'remote' }; } };
  const bot = routeMovieAgent(legacy, remote);
  assert.equal(bot.respond('alice', '/agent 查電影', 'one').text, 'remote');
  assert.equal(bot.respond('alice', '/agentx 查電影', 'two').text, 'legacy');
  assert.equal(bot.respond('alice', '/agent 圖片', 'three', { image: { data: 'fixture' } }).text, 'legacy');
  assert.equal(bot.respond('alice', '/agent 定位', 'four', { location: { latitude: 25, longitude: 121 } }).text, 'legacy');
  assert.equal(bot.respond('alice', '確認草稿', 'five').text, 'legacy');
  assert.equal(bot.clearLocation('alice').text, 'alice');
  assert.deepEqual(calls.map(call => call[0]), ['remote', 'legacy', 'legacy', 'legacy', 'legacy']);
});

test('QA runtime has structural readonly tools; actual ADK tool flow is stateless and demo-labelled', async () => {
  const model = new QaToolModel();
  const agent = createReadonlyAgent({ movies: new MovieSource(), cinema: {}, model });
  const names = agent.tools.map(tool => tool.name).sort();
  assert.deepEqual(names, ['cinema_schedule', 'list_cinemas', 'movie_reviews', 'now_playing', 'search_movies']);
  assert.doesNotMatch(JSON.stringify(names), /prepare_ticket|list_tickets|confirm|nearby|image/);
  const logs = [];
  const respond = createReadonlyResponder({ movies: new MovieSource(), model, telemetry: item => logs.push(item) });
  const output = await respond(input);
  assert.match(output.text, /虛構示範/);
  assert.match(output.text, /月台上的貓/);
  assert.equal(output.session_policy, 'stateless');
  assert.deepEqual(output.tools, ['now_playing']);
  assert.equal(model.responses[0].response.status, 'demo');
  assert.doesNotMatch(JSON.stringify(logs), new RegExp(user_id + '|請查電影'));
});

test('QA upstream model error payload cannot leak credentials or image markers into telemetry', async () => {
  class FailedModel extends BaseLlm {
    constructor() { super({ model: 'qa-failed-model' }); }
    async *generateContentAsync() { yield { errorCode: '500', errorMessage: 'Authorization: Bearer QA_ACCESS_TOKEN_SECRET; inlineData=QA_TICKET_IMAGE_SECRET' }; }
  }
  const logs = [];
  const respond = createReadonlyResponder({ movies: new MovieSource(), model: new FailedModel(), telemetry: value => logs.push(value) });
  await assert.rejects(respond(input));
  assert.doesNotMatch(JSON.stringify(logs), /QA_ACCESS_TOKEN_SECRET|QA_TICKET_IMAGE_SECRET/);
});

test('QA local signed LINE -> OAuth adapter -> HTTP Runtime -> ADK Tool -> LINE reply', async t => {
  const store = new Store(), replies = [], model = new QaToolModel();
  t.after(() => store.close());
  const runtime = await serve(t, createRuntimeServer({ respond: createReadonlyResponder({ movies: new MovieSource(), model }) }));
  let googleCalls = 0;
  const remote = new RemoteMovieAgent({ resource, actorSecret, tokenProvider: async () => 'qa-only-token', fetcher: async (_url, options) => {
    googleCalls++;
    assert.equal(options.headers.Authorization, 'Bearer qa-only-token');
    return fetch(runtime + '/api/reasoning_engine', options);
  } });
  const gateway = await serve(t, createWebhookServer({ secret: 'qa-line-secret', store, bot: routeMovieAgent({ respond: async () => ({ text: 'legacy' }), clearLocation: () => ({ text: 'cleared' }) }, remote), reply: async (...args) => { replies.push(args); }, log: () => {} }));
  const event = { type: 'message', webhookEventId: 'qa-line-event', replyToken: 'qa-reply-token', source: { type: 'user', userId: 'qa-private-user' }, message: { type: 'text', text: '/agent 最近有什麼電影' } };
  const raw = JSON.stringify({ events: [event] });
  const signature = createHmac('sha256', 'qa-line-secret').update(raw).digest('base64');
  assert.equal((await post(gateway + '/webhook', raw, { 'x-line-signature': 'invalid' })).status, 401);
  assert.equal(googleCalls, 0);
  assert.equal((await post(gateway + '/webhook', raw, { 'x-line-signature': signature })).status, 200);
  for (let i = 0; i < 100 && !replies.length; i++) await wait(10);
  assert.equal(replies.length, 1);
  assert.match(replies[0][1][0].text, /Agent Platform.*獨立唯讀查詢/s);
  assert.match(replies[0][1][0].text, /虛構示範.*月台上的貓/s);
  await post(gateway + '/webhook', raw, { 'x-line-signature': signature });
  await wait(50);
  assert.equal(googleCalls, 1, 'LINE redelivery must not execute the remote ADK twice');
});
