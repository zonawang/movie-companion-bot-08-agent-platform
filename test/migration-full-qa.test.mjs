import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { BaseLlm, InMemorySessionService } from '@google/adk';
import { createHmac } from 'node:crypto';
import { Store } from '../src/store.mjs';
import { MovieSource } from '../src/movies.mjs';
import { InvocationContext, createToolBridge } from '../migration/tool-bridge.mjs';
import { GatewayAgentState } from '../migration/gateway-state.mjs';
import { createFullResponder } from '../migration/full-agent.mjs';
import { FullRemoteMovieAgent } from '../migration/full-client.mjs';

// QA fixtures exercise the real ADK Runner, tools, encryption and SQLite. This
// fake session service is an append spy; it is NOT evidence of cloud persistence.
const resource = 'projects/free-9000/locations/us-central1/reasoningEngines/123456789';
const audience = 'https://qa-gateway.example/internal/agent-tools';
const secret = 'qa-bridge-context-strong-test-only-secret';
const actorSecret = 'qa-actor-hmac-strong-test-only-secret';
const uid = actor => 'u_' + createHmac('sha256', actorSecret).update(actor).digest('hex');
const png = { mimeType: 'image/png', data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', byteLength: 67 };
const ticket = { movieTitle: 'QA月台上的貓', watchedOn: '2026-12-01', cinema: 'QA影城', companions: '', note: '' };
class AppendSpy extends InMemorySessionService {
  constructor() { super(); this.appended = []; this.created = []; this.loaded = []; }
  async createSession(args) { this.created.push(structuredClone(args)); return super.createSession(args); }
  async getSession(args) { this.loaded.push(structuredClone(args)); return super.getSession(args); }
  async appendEvent(args) { this.appended.push(structuredClone(args.event)); return super.appendEvent(args); }
}
class QaFunctionModel extends BaseLlm {
  constructor(name, args) { super({ model: 'qa-full-scripted-model' }); this.toolName = name; this.args = args; this.calls = []; this.responses = []; }
  async *generateContentAsync(request) {
    this.calls.push(JSON.parse(JSON.stringify(request.contents)));
    const response = request.contents.at(-1)?.parts?.find(part => part.functionResponse)?.functionResponse;
    if (response) {
      this.responses.push(response);
      yield { content: { role: 'model', parts: [{ text: this.finalText ? this.finalText(response) : 'QA工具處理完成，請確認資料。' }] }, turnComplete: true };
    } else {
      const args = typeof this.args === 'function' ? this.args(request) : this.args;
      yield { content: { role: 'model', parts: [{ functionCall: { name: this.toolName, args } }] } };
    }
  }
}
function fixture(t, options = {}) {
  const store = new Store(); t.after(() => store.close());
  let clock = 1000000;
  const context = new InvocationContext({ secret, audience, now: () => clock });
  const calls = [];
  const bridge = createToolBridge({ context, store, movies: new MovieSource(), cinema: { schedule: async args => ({ status: 'ok', cinema: args.cinema, movies: [{ title: 'QA電影', times: ['21:00'] }] }), compare: async () => [] }, nearby: { search: async (args, location) => { calls.push({ args, location }); return { status: 'needs_location', message: 'QA fixture nearby' }; } }, navigation: { open: feature => ({ text: 'QA入口-' + feature }) }, cards: { present: async () => null } });
  const operations = [];
  const bridgeFetcher = async (_url, options) => {
    try { const body = JSON.parse(options.body); operations.push(body.tool); return Response.json({ output: await bridge.invoke(body) }); }
    catch { return Response.json({ error: 'bridge_request_rejected' }, { status: 403 }); }
  };
  const sessions = new AppendSpy();
  const model = options.model || new QaFunctionModel('now_playing', {});
  const telemetry = [];
  const responder = createFullResponder({ bridgeUrl: audience, resource, model, sessionService: sessions, bridgeFetcher, telemetry: value => telemetry.push(value) });
  const makeInput = (actor, request, extra = {}) => {
    const base = { user_id: uid(actor), message: 'QA請查詢', request_id: request, session_id: null, data_mode: 'demo', ...extra };
    return { ...base, invocation_context: context.issue({ actor, request_id: request, user_id: base.user_id, session_id: base.session_id, originals: extra.originals || [base.message], imageTurn: Boolean(base.image), location: base.location }) };
  };
  return { store, context, bridge, bridgeFetcher, sessions, model, responder, makeInput, calls, operations, telemetry, advance: ms => { clock += ms; } };
}

test('QA capability: encryption, tamper/audience/expiry, actor allowlist and two-user parallel isolation', async t => {
  const f = fixture(t);
  const alice = f.context.issue({ actor: 'alice-private-id', request_id: 'a1', user_id: uid('alice-private-id'), originals: ['QA私密心得逐字'], session_id: null });
  assert.doesNotMatch(Buffer.from(alice, 'base64url').toString('utf8'), /alice-private-id|QA私密心得逐字/);
  const prepared = await f.bridge.invoke({ context: alice, tool: 'prepare_ticket', input: { ticket: { ...ticket, note: 'QA私密心得逐字' } } });
  assert.equal(typeof prepared.id, 'string');
  assert.equal(f.store.list('alice-private-id').length, 0, 'preparation cannot confirm a ticket');
  assert.equal(f.store.decide('bob', prepared.id, 'confirm').status, 'not_found');
  assert.equal(f.store.decide('alice-private-id', prepared.id, 'confirm').status, 'saved');
  const bob = f.context.issue({ actor: 'bob', request_id: 'b1', user_id: uid('bob'), originals: [], session_id: null });
  const [a, b] = await Promise.all([f.bridge.invoke({ context: alice, tool: 'list_tickets', input: { keyword: '' } }), f.bridge.invoke({ context: bob, tool: 'list_tickets', input: { keyword: '' } })]);
  assert.equal(a.length, 1); assert.deepEqual(b, []);
  for (const invalid of [
    { context: alice, tool: 'list_tickets', input: { keyword: '', actor: 'bob' } },
    { context: alice, tool: 'confirm_ticket', input: { id: prepared.id } },
    { context: alice, tool: '__proto__', input: {} },
    { context: alice, tool: 'attest', input: { user_id: uid('bob'), request_id: 'a1', session_id: null } },
    { context: alice, tool: 'attest', input: { user_id: uid('alice-private-id'), request_id: 'a2', session_id: null } },
    { context: alice, tool: 'attest', input: { user_id: uid('alice-private-id'), request_id: 'a1', session_id: 'foreign-session' } },
  ]) await assert.rejects(f.bridge.invoke(invalid));
  const tampered = alice.slice(0, 20) + (alice[20] === 'A' ? 'B' : 'A') + alice.slice(21);
  assert.throws(() => f.context.verify(tampered), /invalid_invocation_context/);
  assert.throws(() => new InvocationContext({ secret, audience: 'https://other.example/internal/agent-tools', now: () => 1000000 }).verify(alice), /invalid_invocation_context/);
  f.advance(120001);
  assert.throws(() => f.context.verify(alice), /invalid_invocation_context/);
});

test('QA bridge HTTP: no context/unknown tool/malformed/oversize are denied without database mutation', async t => {
  const f = fixture(t);
  const server = createServer(async (req, res) => { if (!await f.bridge.handle(req, res)) { res.writeHead(404); res.end(); } });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const url = `http://127.0.0.1:${server.address().port}/internal/agent-tools`;
  for (const body of ['{broken', '{}', JSON.stringify({ context: 'forged', tool: 'list_tickets', input: { keyword: '' } })]) assert.equal((await fetch(url, { method: 'POST', body })).status, 403);
  assert.equal((await fetch(url)).status, 405);
  assert.equal((await fetch(url, { method: 'POST', body: 'x'.repeat(300001) })).status, 413);
  assert.equal(f.store.db.prepare('SELECT COUNT(*) AS total FROM drafts').get().total, 0);
});

test('QA full runtime rejects forged/expired/mixed identity capability before session access or model execution', async t => {
  const f = fixture(t);
  const valid = f.makeInput('alice', 'one');
  const cases = [
    { ...valid, invocation_context: 'A'.repeat(60) },
    { ...valid, user_id: uid('bob') },
    { ...valid, request_id: 'different' },
    { ...valid, session_id: 'foreign-session' },
    { ...valid, data_mode: 'tmdb' },
    { ...valid, image: { mimeType: png.mimeType, data: png.data } },
  ];
  for (const value of cases) await assert.rejects(f.responder(value));
  f.advance(120001);
  await assert.rejects(f.responder(valid));
  assert.equal(f.sessions.created.length, 0);
  assert.equal(f.sessions.loaded.length, 0);
  assert.equal(f.model.calls.length, 0);
});

test('QA async full tool bridge returns real draft/ticket objects; confirmation remains gateway-owned', async t => {
  const model = new QaFunctionModel('prepare_ticket', { ...ticket, note: 'QA逐字心得' });
  const f = fixture(t, { model });
  const output = await f.responder(f.makeInput('alice', 'draft1', { message: 'QA逐字心得' }));
  assert.ok(output.draft?.id, JSON.stringify(output));
  assert.equal(output.draft.note, 'QA逐字心得');
  assert.equal(typeof output.draft.then, 'undefined', 'draft must not be a leaked Promise');
  assert.equal(f.store.list('alice').length, 0);
  assert.equal(f.store.decide('bob', output.draft.id, 'confirm').status, 'not_found');
  assert.equal(f.store.decide('alice', output.draft.id, 'confirm').status, 'saved');
  model.toolName = 'list_tickets'; model.args = { keyword: '', actor: 'bob' };
  const listed = await f.responder(f.makeInput('alice', 'list1', { session_id: output.session_id }));
  assert.equal(listed.tools.at(-1), 'list_tickets');
  assert.equal(model.responses.at(-1).response.tickets.length, 1);
  assert.equal(model.responses.at(-1).response.tickets[0].note, 'QA逐字心得');
});

test('QA image normalization, ephemeral session, second-turn draft completion and original-byte exclusion', async t => {
  const model = new QaFunctionModel('prepare_ticket', request => {
    const hasImage = request.contents.flatMap(content => content.parts || []).some(part => part.inlineData);
    return { ...ticket, companions: hasImage ? '' : 'QA同伴', note: hasImage ? '' : 'QA後半心得' };
  });
  const f = fixture(t, { model });
  const state = new GatewayAgentState(f.store);
  const outputs = [];
  const client = new FullRemoteMovieAgent({ resource, actorSecret, context: f.context, state, store: f.store, mode: 'demo', tokenProvider: async () => 'qa-token', fetcher: async (_url, options) => {
    const request = JSON.parse(options.body);
    assert.equal(request.class_method, 'full_query');
    if (request.input.image) assert.deepEqual(Object.keys(request.input.image).sort(), ['data', 'mimeType']);
    const output = await f.responder(request.input); outputs.push(output);
    return Response.json({ output });
  } });
  const photo = await client.respond('alice', 'QA電影票根', 'photo1', { image: png });
  assert.ok(photo.draft?.id, JSON.stringify(photo));
  assert.equal(photo.session_policy, 'ephemeral_private');
  assert.equal(photo.draft.note, '');
  assert.equal(f.sessions.appended.length, 0, 'image turn must not use managed session service');
  const text = await client.respond('alice', '跟QA同伴去看，QA後半心得', 'text2');
  assert.ok(text.draft?.id, JSON.stringify(text));
  assert.equal(text.draft.note, 'QA後半心得');
  assert.equal(text.draft.companions, 'QA同伴');
  assert.equal(text.session_policy, 'ephemeral_private', 'pending draft details must keep the continuation out of managed sessions');
  assert.equal(f.sessions.appended.length, 0, 'neither image nor pending private draft continuation may be persisted to managed sessions');
  assert.equal(f.store.decide('alice', text.draft.id, 'confirm').status, 'saved');
  assert.doesNotMatch(JSON.stringify(f.sessions.appended), new RegExp(png.data));
  assert.doesNotMatch(JSON.stringify(state.read('alice')), new RegExp(png.data));
});

test('QA managed adapter uses shared service across responder recreation and isolates two users', async t => {
  const f = fixture(t);
  const first = await f.responder(f.makeInput('alice', 'session1', { message: 'QA第一輪' }));
  assert.equal(first.session_policy, 'managed');
  assert.ok(first.session_id);
  const recreated = createFullResponder({ bridgeUrl: audience, resource, model: f.model, sessionService: f.sessions, bridgeFetcher: f.bridgeFetcher });
  const second = await recreated(f.makeInput('alice', 'session2', { session_id: first.session_id, message: 'QA第二輪' }));
  assert.equal(second.session_id, first.session_id);
  const other = await recreated(f.makeInput('bob', 'session3', { session_id: first.session_id, message: 'QA其他使用者' }));
  assert.notEqual(other.session_id, first.session_id);
  assert.equal(f.sessions.created.length, 2);
  assert.ok(f.sessions.created.every(args => args.ttl === '86400s'), 'managed service enforces a minimum 24-hour TTL; gateway idle expiry is separate');
  assert.ok(f.model.calls.some(contents => JSON.stringify(contents).includes('QA第一輪') && JSON.stringify(contents).includes('QA第二輪')));
});

test('QA managed append excludes private ticket payload even when ordinary text model selects private tool', async t => {
  const model = new QaFunctionModel('list_tickets', { keyword: '' });
  model.finalText = response => '模型重述私人資料：' + JSON.stringify(response.response);
  const f = fixture(t, { model });
  const draft = f.store.prepare('alice', 'seed', { ...ticket, note: 'QA_PRIVATE_TICKET_SECRET' }, ['QA_PRIVATE_TICKET_SECRET']);
  f.store.decide('alice', draft.id, 'confirm');
  const result = await f.responder(f.makeInput('alice', 'privacy1', { message: '一般問候，測試模型仍選私人工具' }));
  assert.match(result.text, /QA_PRIVATE_TICKET_SECRET/, 'test must prove the model actually saw and paraphrased the private record');
  assert.equal(result.session_policy, 'ephemeral_private');
  assert.equal(f.sessions.appended.length, 0, 'the whole private turn must be discarded before upstream append');
  assert.doesNotMatch(JSON.stringify(f.sessions.appended), /QA_PRIVATE_TICKET_SECRET/, 'private tool output must be redacted before managed session append, or the turn must be ephemeral');
});

test('QA GatewayAgentState survives reconnect, isolates users and expires logical session mapping', t => {
  const f = fixture(t);
  let now = 1000000;
  const first = new GatewayAgentState(f.store, () => now);
  const state = first.append('alice', 'QA原文'); state.sessionId = 'qa-session'; first.write('alice', state);
  const recreated = new GatewayAgentState(f.store, () => now);
  assert.deepEqual(recreated.read('alice'), { messages: ['QA原文'], sessionId: 'qa-session' });
  assert.deepEqual(recreated.read('bob'), { messages: [], sessionId: null });
  now += 30 * 60000 + 1;
  assert.deepEqual(recreated.read('alice'), { messages: [], sessionId: null });
});

test('QA original ADK tool set executes through full runtime with expected gateway/data boundary', async t => {
  const f = fixture(t);
  const cases = [
    ['open_movie_feature', { feature: 'movies' }, 'navigation'],
    ['nearby_cinemas', { locationQuery: '台北車站' }, 'nearby'],
    ['recommend_movies', { mood: 'any', genres: [], excludeGenres: [], matchAll: false }, 'recommendation_candidates'],
    ['now_playing', {}, 'movies'],
    ['search_movies', { query: '月台上的貓' }, 'movies'],
    ['movie_reviews', { movieId: 1 }, 'reviews'],
    ['list_cinemas', { brand: '威秀', city: '台北' }, null],
    ['cinema_schedule', { cinema: 'QA影城', date: '', afterTime: '', onlyUpcoming: false }, 'cinema_schedule'],
    ['cinema_compare', { cinemas: ['甲影城', '乙影城'], date: '', afterTime: '', onlyUpcoming: false, movieTitle: '' }, 'cinema_compare'],
    ['showtime_links', {}, null],
    ['prepare_ticket', ticket, 'prepare_ticket'],
    ['list_tickets', { keyword: '' }, 'list_tickets'],
  ];
  for (const [index, [name, args, bridgeOperation]] of cases.entries()) {
    await t.test(name, async () => {
      f.model.toolName = name; f.model.args = args;
      const before = f.operations.length;
      const result = await f.responder(f.makeInput('qa-tool-user', 'tool-' + index));
      assert.deepEqual(result.tools, [name]);
      assert.doesNotMatch(result.text || '', /AI 這次連線失敗或逾時/);
      assert.notEqual(f.model.responses.at(-1)?.response?.status, 'invalid');
      if (bridgeOperation) assert.ok(f.operations.slice(before).includes(bridgeOperation), name + ' must execute original data operation through bridge');
      else assert.deepEqual(f.operations.slice(before), ['attest'], name + ' is deterministic local logic and should not perform an unrelated data operation');
    });
  }
});

test('QA full gateway serializes same-user turns while allowing other users; timeout is sanitized', async t => {
  const f = fixture(t);
  const state = new GatewayAgentState(f.store);
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const calls = [];
  const client = new FullRemoteMovieAgent({ resource, actorSecret, context: f.context, state, store: f.store, mode: 'demo', tokenProvider: async () => 'qa-token', fetcher: async (_url, options) => {
    const request = JSON.parse(options.body); calls.push(request.input.request_id);
    if (request.input.request_id === 'a1') await pending;
    return Response.json({ output: { text: 'QA response', request_id: request.input.request_id, session_policy: 'managed', session_id: 'session-' + request.input.request_id } });
  } });
  const first = client.respond('alice', 'first', 'a1');
  assert.match((await client.respond('alice', 'second', 'a2')).text, /上一則訊息還在處理/);
  assert.equal((await client.respond('bob', 'other', 'b1')).text, 'QA response');
  release(); await first;
  assert.deepEqual(calls.sort(), ['a1', 'b1']);
  const stalled = new FullRemoteMovieAgent({ resource, actorSecret, context: f.context, state, store: f.store, mode: 'demo', tokenProvider: async () => new Promise(() => {}), timeoutMs: 40 });
  assert.match((await stalled.respond('alice', 'timeout', 'a3')).text, /連線失敗或逾時/);
  assert.equal(stalled.active.size, 0);
});

test('QA full gateway expires exact location even when user sends no later message', async t => {
  const f = fixture(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const client = new FullRemoteMovieAgent({ resource, actorSecret, context: f.context, state: new GatewayAgentState(f.store), store: f.store, mode: 'demo', tokenProvider: async () => 'qa-token', fetcher: async (_url, options) => {
    const request = JSON.parse(options.body);
    return Response.json({ output: { text: 'QA nearby fixture', request_id: request.input.request_id, session_policy: 'ephemeral_private' } });
  } });
  await client.respond('alice', '附近影院', 'location1', { location: { latitude: 25.0478, longitude: 121.517 } });
  assert.equal(client.locations.has('alice'), true);
  t.mock.timers.tick(15 * 60000 + 1);
  assert.equal(client.locations.has('alice'), false, 'exact coordinates cannot stay resident after retention timer without requiring another user message');
});

class QaFailAfterPrepare extends BaseLlm {
  constructor(args) { super({ model: 'qa-model-fails-after-tool' }); this.args = args; }
  async *generateContentAsync(request) {
    const response = request.contents.at(-1)?.parts?.find(part => part.functionResponse);
    if (response) yield { errorCode: '504', errorMessage: 'QA simulated model tail timeout' };
    else yield { content: { role: 'model', parts: [{ functionCall: { name: 'prepare_ticket', args: this.args } }] } };
  }
}

test('QA model failure after validated prepare preserves unconfirmed draft and reports degraded execution', async t => {
  const f = fixture(t, { model: new QaFailAfterPrepare({ ...ticket, note: 'QA exact fallback note' }) });
  const output = await f.responder(f.makeInput('alice', 'fallback1', { message: 'QA exact fallback note' }));
  assert.ok(output.draft?.id, 'a real gateway-validated draft must survive model tail failure');
  assert.equal(output.draft.note, 'QA exact fallback note');
  assert.match(output.text, /尚未.*存|確認後.*儲存/);
  assert.equal(f.store.pending('alice')?.id, output.draft.id);
  assert.equal(f.store.list('alice').length, 0, 'fallback must never confirm a draft');
  assert.equal(f.store.decide('bob', output.draft.id, 'confirm').status, 'not_found');
  assert.equal(f.sessions.appended.length, 0, 'degraded private turn must not be persisted');
  assert.equal(f.telemetry.at(-1)?.status, 'degraded', 'a usable tool fallback is not a fully successful model completion');
});

test('QA model failure after rejected prepare never invents a draft or bypasses exact-note validation', async t => {
  const f = fixture(t, { model: new QaFailAfterPrepare({ ...ticket, note: 'QA model invented note' }) });
  const output = await f.responder(f.makeInput('alice', 'fallback2', { message: 'QA only actual user words' }));
  assert.ok(!output.draft, 'a rejected prepare cannot become a fallback draft');
  assert.equal(f.store.pending('alice'), undefined);
  assert.equal(f.store.list('alice').length, 0);
  assert.match(output.text, /AI.*連線失敗或逾時/);
  assert.equal(f.sessions.appended.length, 0);
  assert.equal(f.telemetry.at(-1)?.status, 'failed');
});
