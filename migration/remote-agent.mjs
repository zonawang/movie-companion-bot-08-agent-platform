import { createHmac } from 'node:crypto';
import { GoogleAuth } from 'google-auth-library';

const resourcePattern = /^projects\/(?:[a-z][a-z0-9-]{4,61}[a-z0-9]|[0-9]+)\/locations\/([a-z]+-[a-z]+[0-9])\/reasoningEngines\/[0-9]+$/;
export function runtimeQueryUrl(resource) {
  const match = resourcePattern.exec(resource || '');
  if (!match) throw new Error('AGENT_RUNTIME_RESOURCE must be a complete regional reasoningEngines resource');
  return `https://${match[1]}-aiplatform.googleapis.com/v1/${resource}:query`;
}

export class RemoteMovieAgent {
  constructor({ resource, actorSecret, fetcher = fetch, tokenProvider, timeoutMs = 30000 }) {
    this.url = runtimeQueryUrl(resource);
    if (!actorSecret || actorSecret.length < 32) throw new Error('AGENT_ACTOR_HMAC_SECRET must contain at least 32 characters');
    this.actorSecret = actorSecret; this.fetcher = fetcher; this.timeoutMs = timeoutMs;
    const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] });
    this.tokenProvider = tokenProvider || (async () => { const client = await auth.getClient(); return (await client.getAccessToken()).token; });
  }
  async respond(actor, text, request) {
    const user_id = 'u_' + createHmac('sha256', this.actorSecret).update(actor).digest('hex');
    const message = text.replace(/^\/agent(?:\s+|$)/i, '').trim();
    if (!message) return { text: '請在 /agent 後輸入完整電影問題。這個入口每次是獨立唯讀查詢。' };
    let timer;
    try {
      return await Promise.race([(async () => {
      const token = await this.tokenProvider();
      if (!token) throw new Error('missing_access_token');
      const response = await this.fetcher(this.url, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ class_method: 'query', input: { user_id, message, request_id: request } }), signal: AbortSignal.timeout(this.timeoutMs) });
      if (!response.ok) throw new Error('runtime_http_error');
      const { output } = await response.json();
      if (!output || typeof output.text !== 'string' || !output.text.trim() || output.request_id !== request || output.session_policy !== 'stateless') throw new Error('invalid_runtime_response');
      return { text: '【Agent Platform｜獨立唯讀查詢】\n' + output.text.slice(0, 3800) };
      })(), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('deadline_exceeded')), this.timeoutMs); })]);
    } catch { return { text: 'Agent Platform 目前連線失敗或逾時，請稍後重試。這次沒有寫入票根；其他電影 Bot 功能仍可使用。' }; }
    finally { clearTimeout(timer); }
  }
}

// Explicit pilot routing keeps every existing Bot 07 capability on the legacy path.
export function routeMovieAgent(legacy, remote) {
  return {
    respond: (actor, text, request, context) => /^\/agent(?:\s|$)/i.test(text) && !context?.image && !context?.location
      ? remote.respond(actor, text, request) : legacy.respond(actor, text, request, context),
    clearLocation: actor => legacy.clearLocation(actor),
  };
}
