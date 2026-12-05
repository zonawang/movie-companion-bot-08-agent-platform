import { Runner, InMemoryRunner, VertexAiSessionService } from '@google/adk';
import { z } from 'zod';
import { MovieCompanion } from '../src/agent.mjs';
import { ToolBridgeClient } from './tool-bridge.mjs';
import { BufferedSessionService } from './buffered-session.mjs';

export const fullInputSchema = z.object({
  user_id: z.string().regex(/^u_[a-f0-9]{64}$/), message:z.string().min(1).max(10000), request_id:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  invocation_context:z.string().min(40).max(200000), session_id:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/).nullable().optional(),
  image:z.object({mimeType:z.enum(['image/jpeg','image/png','image/webp']),data:z.string().max(7000000)}).strict().optional(),
  location:z.object({latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180)}).strict().optional(),
  data_mode:z.enum(['demo','tmdb']),
}).strict();

export const cleanupInputSchema=fullInputSchema.pick({user_id:true,request_id:true,invocation_context:true}).extend({session_id:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)}).strict();
export function createSessionCleaner({bridgeUrl,resource,sessionService,bridgeFetcher,allowLocal=false}) {
  const sessions=sessionService || new VertexAiSessionService({projectId:process.env.MOVIE_GCP_PROJECT,location:process.env.MOVIE_GCP_REGION,agentEngineId:resource.split('/').pop()});
  return async raw=>{
    const input=cleanupInputSchema.parse(raw);
    const bridge=new ToolBridgeClient({url:bridgeUrl,context:input.invocation_context,fetcher:bridgeFetcher,allowLocal});
    const attestation=await bridge.call('attest',{user_id:input.user_id,request_id:input.request_id,session_id:input.session_id});
    if(!attestation?.valid)throw new Error('invalid_cleanup_attestation');
    // VertexAiSessionService verifies session ownership before deletion.
    const args={appName:resource,userId:input.user_id,sessionId:input.session_id};
    await sessions.deleteSession(args);
    const remaining=await sessions.getSession(args);
    return {request_id:input.request_id,status:remaining?'pending':'deleted',session_policy:'cleanup'};
  };
}

export function createFullResponder({ bridgeUrl, resource, model = 'gemini-3.8-flash', sessionService, bridgeFetcher, allowLocal=false, diagnostics=false, telemetry=()=>{} }) {
  const sessions = sessionService || new VertexAiSessionService({ projectId:process.env.MOVIE_GCP_PROJECT, location:process.env.MOVIE_GCP_REGION, agentEngineId:resource.split('/').pop() });
  return async raw => {
    const input = fullInputSchema.parse(raw), started=Date.now(), tools=[];
    const bridge = new ToolBridgeClient({url:bridgeUrl,context:input.invocation_context,fetcher:bridgeFetcher,allowLocal});
    // Authenticate and bind the invocation before loading any conversation history or running a model.
    const attestation=await bridge.call('attest',{user_id:input.user_id,request_id:input.request_id,session_id:input.session_id||null});
    if(!attestation?.valid || Boolean(input.image)!==Boolean(attestation.image_turn) || input.data_mode!==attestation.data_mode)throw new Error('invalid_invocation_attestation');
    let sessionId=null,buffer,lastError;
    const ephemeral=Boolean(input.image || input.location || attestation.private_turn);
    const bot = new MovieCompanion({
      model,runnerTimeoutMs:45000, trace:name=>tools.push(name), onError:error=>{lastError=error;},
      store:{prepare:(_actor,_request,ticket)=>bridge.call('prepare_ticket',{ticket}),list:(_actor,keyword)=>bridge.call('list_tickets',{keyword})},
      movies:{mode:input.data_mode,movies:(query='')=>bridge.call('movies',{query}),reviews:movieId=>bridge.call('reviews',{movieId}),recommendationCandidates:()=>bridge.call('recommendation_candidates',{})},
      cinema:{schedule:args=>bridge.call('cinema_schedule',args),compare:args=>bridge.call('cinema_compare',args)},
      nearby:{search:args=>bridge.call('nearby',args)},
      navigation:{open:feature=>bridge.call('navigation',{feature})},
      cards:{present:(_actor,results)=>bridge.call('cards',{results})},
      runnerFactory:async ({agent,actor})=>{
        // Raw image bytes and exact location turns are never appended to managed Sessions.
        if(ephemeral) {
          const runner=new InMemoryRunner({agent,appName:'movie_private_ephemeral'});
          const state=await runner.sessionService.createSession({appName:runner.appName,userId:actor});
          return {runner,state};
        }
        let state=input.session_id ? await sessions.getSession({appName:resource,userId:actor,sessionId:input.session_id}):null;
        if(state && state.userId!==actor) throw new Error('session_owner_mismatch');
        if(!state) state=await sessions.createSession({appName:resource,userId:actor,ttl:'86400s'});
        sessionId=state.id;
        buffer=new BufferedSessionService({session:state,upstream:sessions});
        const runner=new Runner({agent,appName:resource,sessionService:buffer});
        return {runner,state};
      },
    });
    try {
      const result=await bot.respond(input.user_id,input.message,input.request_id,{image:input.image,location:input.location});
      const failure=result.text?.includes('AI 這次連線失敗或逾時');
      if(failure && diagnostics && lastError)throw new Error('full_agent_execution_failed',{cause:lastError});
      const publicTools=new Set(['now_playing','search_movies','movie_reviews','list_cinemas','cinema_schedule','cinema_compare','recommend_movies','showtime_links']);
      const privateToolUsed=tools.some(name=>!publicTools.has(name));
      const degraded=Boolean(lastError&&!failure),executionStatus=failure?'failed':degraded?'degraded':'ok';
      if(buffer)await buffer.commit({privateTurn:privateToolUsed||Boolean(lastError)||failure});
      telemetry({severity:failure?'ERROR':degraded?'WARNING':'INFO',event:'full_agent_query',request_id:input.request_id,duration_ms:Date.now()-started,tool_names:tools,session_policy:ephemeral||privateToolUsed?'ephemeral_private':'managed',status:executionStatus});
      return {...result,request_id:input.request_id,session_id:sessionId,session_policy:ephemeral||privateToolUsed?'ephemeral_private':'managed',execution_status:executionStatus,managed_ttl_seconds:86400,gateway_idle_seconds:1800,tools};
    } finally {
      for(const session of bot.sessions.values()) clearTimeout(session.locationTimer);
      bot.sessions.clear();
    }
  };
}
