import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { MovieSource } from '../src/movies.mjs';
import { createReadonlyResponder } from './readonly-agent.mjs';
import { createFullResponder, fullInputSchema, createSessionCleaner, cleanupInputSchema } from './full-agent.mjs';
import { setupObservability, structuredLog, observeResponder } from './observability.mjs';

const inputSchema = z.object({
  user_id: z.string().regex(/^u_[a-f0-9]{64}$/),
  message: z.string().trim().min(1).max(4000),
  request_id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
}).strict();
export const querySchema = z.union([
  z.object({ class_method: z.enum(['query', 'stream_query']), input: inputSchema }).strict(),
  z.object({ class_method: z.literal('full_query'), input: fullInputSchema }).strict(),
  z.object({ class_method: z.literal('delete_session'), input: cleanupInputSchema }).strict(),
]);

export function createRuntimeServer({ respond, respondFull, cleanSession, telemetry = () => {} }) {
  let active = 0;
  const server = createServer(async (req, res) => {
    const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(body)); };
    if (req.method === 'GET' && ['/', '/health'].includes(req.url)) return send(200, { status: 'ok', service: 'managed-movie-runtime', session_policy: respondFull?'mixed_managed_and_ephemeral':'stateless',...(respondFull?{managed_ttl_seconds:86400,gateway_idle_seconds:1800}:{}) });
    if (req.method !== 'POST' || !['/api/reasoning_engine', '/api/stream_reasoning_engine'].includes(req.url)) return send(404, { error: 'not_found' });
    if (!req.headers['content-type']?.startsWith('application/json')) return send(415, { error: 'json_required' });
    try {
      const chunks = []; let length = 0;
      for await (const chunk of req) { length += chunk.length; if (length > 8000000) return send(413, { error: 'body_too_large' }); chunks.push(chunk); }
      let parsed;
      try { parsed = querySchema.parse(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { return send(400, { error: 'invalid_request' }); }
      const streaming = req.url === '/api/stream_reasoning_engine';
      if ((streaming && parsed.class_method !== 'stream_query') || (!streaming && parsed.class_method === 'stream_query')) return send(400, { error: 'method_route_mismatch' });
      if (parsed.class_method === 'full_query' && !respondFull) return send(503, { error: 'full_migration_not_configured' });
      if (parsed.class_method === 'delete_session' && !cleanSession) return send(503, { error: 'session_cleanup_not_configured' });
      if (active >= 8) return send(429, { error: 'capacity_exceeded' });
      active++;
      try {
        const output = await (parsed.class_method === 'delete_session' ? cleanSession : parsed.class_method === 'full_query' ? respondFull : respond)(parsed.input);
        if (streaming) { res.writeHead(200, { 'content-type': 'application/x-ndjson' }); res.end(JSON.stringify({ output }) + '\n'); }
        else send(200, { output });
      } finally { active--; }
    } catch (error) {
      telemetry({ severity: 'ERROR', event: 'runtime_request_failed' });
      if (!res.headersSent) send(502, { error: 'agent_unavailable', ...(process.env.MOVIE_DIAGNOSTICS==='true'?{error_type:error.cause?.name,error_code:error.cause?.code||error.cause?.status,error_message:String(error.cause?.message||error.message).slice(0,1500)}:{}) }); else res.end();
    }
  });
  server.requestTimeout = 35000;
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.env.GOOGLE_CLOUD_PROJECT ||= process.env.MOVIE_GCP_PROJECT;
  // Model inference is global; managed Sessions explicitly use MOVIE_GCP_REGION.
  process.env.GOOGLE_CLOUD_LOCATION = process.env.MOVIE_MODEL_LOCATION || 'global';
  const mode = process.env.MOVIE_DATA_MODE || 'demo';
  if (mode === 'tmdb' && !process.env.TMDB_READ_ACCESS_TOKEN) throw new Error('TMDB_READ_ACCESS_TOKEN is required for tmdb mode');
  setupObservability({ project: process.env.MOVIE_GCP_PROJECT, resource: process.env.MOVIE_RUNTIME_RESOURCE, enabled: process.env.MOVIE_ENABLE_TRACING === 'true' });
  const telemetry = structuredLog;
  const respond = createReadonlyResponder({ movies: new MovieSource({ mode, token: process.env.TMDB_READ_ACCESS_TOKEN }), telemetry });
  const resource=process.env.MOVIE_RUNTIME_RESOURCE;
  const respondFull=process.env.MOVIE_BRIDGE_URL && resource ? createFullResponder({bridgeUrl:process.env.MOVIE_BRIDGE_URL,resource,model:process.env.GEMINI_MODEL,diagnostics:process.env.MOVIE_DIAGNOSTICS==='true',telemetry}):undefined;
  const cleanSession=respondFull && createSessionCleaner({bridgeUrl:process.env.MOVIE_BRIDGE_URL,resource});
  createRuntimeServer({ respond: observeResponder('query', respond), respondFull: respondFull && observeResponder('full_query', respondFull), cleanSession:cleanSession && observeResponder('delete_session',cleanSession), telemetry }).listen(8080, '0.0.0.0', () => telemetry({ severity: 'INFO', event: 'runtime_started', mode, tracing: process.env.MOVIE_ENABLE_TRACING === 'true' }));
}
