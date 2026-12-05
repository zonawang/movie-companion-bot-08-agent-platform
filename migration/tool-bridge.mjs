import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';

function bridgeUrl(value, allowLocal) {
  const url = new URL(value);
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/internal/agent-tools') throw new Error('Bridge URL must use /internal/agent-tools without credentials/query');
  if (url.protocol !== 'https:' && !(allowLocal && url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname))) throw new Error('Bridge URL requires HTTPS');
  return url.href;
}

export class InvocationContext {
  constructor({ secret, audience, now = () => Date.now(), allowLocal = false }) {
    if (!secret || secret.length < 32) throw new Error('Bridge context secret requires at least 32 characters');
    this.key = createHash('sha256').update(secret).digest(); this.audience = bridgeUrl(audience, allowLocal); this.now = now;
  }
  issue({ actor, request_id, originals = [], location, imageTurn = false, privateTurn = false, user_id, session_id = null }) {
    if (typeof actor !== 'string' || !actor || !/^[A-Za-z0-9_-]{1,128}$/.test(request_id)) throw new Error('Invalid invocation identity');
    const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const claims = { version: 1, aud: this.audience, exp: this.now() + 120000, actor, request_id, user_id, session_id, originals: imageTurn ? [] : originals.slice(-20), location, imageTurn,privateTurn };
    const ciphertext = Buffer.concat([cipher.update(JSON.stringify(claims)), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64url');
  }
  verify(token) {
    try {
      if (typeof token !== 'string' || token.length > 200000 || !/^[A-Za-z0-9_-]+$/.test(token)) throw new Error();
      const data = Buffer.from(token, 'base64url');
      const decipher = createDecipheriv('aes-256-gcm', this.key, data.subarray(0,12)); decipher.setAuthTag(data.subarray(12,28));
      const claims = JSON.parse(Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]));
      if (claims.version !== 1 || claims.aud !== this.audience || claims.exp <= this.now() || claims.exp > this.now() + 120000 || typeof claims.actor !== 'string' || !claims.actor || !Array.isArray(claims.originals)) throw new Error();
      return claims;
    } catch { throw new Error('invalid_invocation_context'); }
  }
}

const short = z.string().max(150);
const schedule = z.object({ cinema: z.string().max(100), date: z.string().max(10), afterTime: z.string().max(5), onlyUpcoming: z.boolean(), movieTitle: short.optional() }).strict();
const schemas = {
  attest: z.object({user_id:z.string().regex(/^u_[a-f0-9]{64}$/),request_id:z.string(),session_id:z.string().nullable()}).strict(),
  prepare_ticket: z.object({ ticket: z.object({ movieTitle: short.min(1), watchedOn: z.string().max(10), cinema: short, companions: z.string().max(200), note: z.string().max(1500) }).strict() }).strict(),
  list_tickets: z.object({ keyword: short }).strict(),
  movies: z.object({ query: short }).strict(),
  reviews: z.object({ movieId: z.number().int().min(1) }).strict(),
  recommendation_candidates: z.object({}).strict(),
  cinema_schedule: schedule,
  cinema_compare: z.object({ cinemas: z.array(z.string().max(100)).min(2).max(3), date: z.string().max(10), afterTime: z.string().max(5), onlyUpcoming: z.boolean(), movieTitle: short }).strict(),
  nearby: z.object({ locationQuery: z.string().max(200), radiusMeters: z.number().min(100).max(10000).optional(), limit: z.number().int().min(1).max(5).optional(), includeShowtimes: z.boolean().optional(), date: z.string().max(10).optional(), afterTime: z.string().max(5).optional(), onlyUpcoming: z.boolean().optional(), movieTitle: short.optional() }).strict(),
  navigation: z.object({ feature: z.enum(['movies','shelf','nearby','recommend','new_ticket']) }).strict(),
  cards: z.object({ results: z.array(z.record(z.string(), z.unknown())).max(3) }).strict(),
};

export function createToolBridge({ context, store, movies, cinema, nearby, navigation, cards }) {
  const invoke = async body => {
    const request = z.object({ context: z.string(), tool: z.enum(Object.keys(schemas)), input: z.record(z.string(), z.unknown()) }).strict().parse(body);
    const claims = context.verify(request.context), input = schemas[request.tool].parse(request.input);
    switch (request.tool) {
      case 'attest': {
        if(input.user_id!==claims.user_id || input.request_id!==claims.request_id || input.session_id!==claims.session_id) throw new Error('invocation_binding_mismatch');
        return {valid:true,data_mode:movies.mode,image_turn:claims.imageTurn,private_turn:Boolean(claims.imageTurn||claims.location||claims.privateTurn)};
      }
      case 'prepare_ticket': {
        if (claims.imageTurn && (input.ticket.note || input.ticket.companions)) throw new Error('image_cannot_supply_note');
        return store.prepare(claims.actor, claims.request_id, input.ticket, claims.originals);
      }
      case 'list_tickets': return store.list(claims.actor, input.keyword);
      case 'movies': return movies.movies(input.query);
      case 'reviews': return movies.reviews(input.movieId);
      case 'recommendation_candidates': return movies.recommendationCandidates();
      case 'cinema_schedule': return cinema.schedule(input);
      case 'cinema_compare': return cinema.compare(input);
      case 'nearby': return nearby.search(input, claims.location);
      case 'navigation': return navigation.open(input.feature);
      case 'cards': return cards.present(claims.actor, input.results);
    }
  };
  return { invoke, async handle(req, res) {
    if (req.url !== '/internal/agent-tools') return false;
    const send = (status, body) => { res.writeHead(status, { 'content-type':'application/json' }); res.end(JSON.stringify(body)); };
    if (req.method !== 'POST') { send(405, { error:'method_not_allowed' }); return true; }
    try {
      const chunks = []; let length = 0;
      for await (const chunk of req) { length += chunk.length; if (length > 300000) { send(413,{error:'body_too_large'}); return true; } chunks.push(chunk); }
      const result = await invoke(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      send(200, { output: result });
    } catch { send(403, { error:'bridge_request_rejected' }); }
    return true;
  } };
}

export class ToolBridgeClient {
  constructor({ url, context, fetcher = fetch, allowLocal = false }) { this.url = bridgeUrl(url, allowLocal); this.context = context; this.fetcher = fetcher; }
  async call(tool, input) {
    const response = await this.fetcher(this.url, { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({context:this.context,tool,input}), signal:AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error('bridge_unavailable');
    const data = await response.json(); if (!Object.hasOwn(data,'output')) throw new Error('invalid_bridge_response'); return data.output;
  }
}
