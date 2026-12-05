import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHmac } from 'node:crypto';
import { InMemorySessionService } from '@google/adk';
import { Store } from '../src/store.mjs';
import { GatewayAgentState } from '../migration/gateway-state.mjs';
import { InvocationContext, createToolBridge } from '../migration/tool-bridge.mjs';
import { FullRemoteMovieAgent } from '../migration/full-client.mjs';
import { createSessionCleaner } from '../migration/full-agent.mjs';

const resource='projects/free-9000/locations/us-central1/reasoningEngines/123456789';
const audience='https://cleanup.example/internal/agent-tools';
const actorSecret='cleanup-actor-secret-for-local-tests-only';
const userId=actor=>'u_'+createHmac('sha256',actorSecret).update(actor).digest('hex');

test('Expired mappings become durable cleanup jobs, retry after failure/restart, and delete only the bound user session',async()=>{
  const path=join(mkdtempSync(join(tmpdir(),'bot08-cleanup-')),'test.sqlite');
  let now=1000000;
  let store=new Store(path),state=new GatewayAgentState(store,()=>now);
  const sessions=new InMemorySessionService();
  const alice=await sessions.createSession({appName:resource,userId:userId('alice')});
  const bob=await sessions.createSession({appName:resource,userId:userId('bob')});
  state.write('alice',{messages:['PRIVATE_JOURNAL_CANARY'],sessionId:alice.id});
  now+=31*60000;state.purge();
  assert.equal(state.read('alice').messages.length,0);
  assert.equal(state.pendingCleanup().length,1);
  state.close();store.close();
  store=new Store(path);state=new GatewayAgentState(store,()=>now);
  assert.equal(state.pendingCleanup()[0].session_id,alice.id);
  const context=new InvocationContext({secret:'cleanup-context-secret-for-local-tests-only',audience});
  const bridge=createToolBridge({context,movies:{mode:'demo'}});
  const cleaner=createSessionCleaner({bridgeUrl:audience,resource,sessionService:sessions,bridgeFetcher:async(_url,options)=>{
    try{return Response.json({output:await bridge.invoke(JSON.parse(options.body))});}
    catch{return Response.json({error:'denied'},{status:403});}
  }});
  let failing=true;
  const client=new FullRemoteMovieAgent({resource,actorSecret,context,state,store,mode:'demo',tokenProvider:async()=>'local-test-token',fetcher:async(_url,options)=>{
    if(failing)return Response.json({}, {status:503});
    const body=JSON.parse(options.body);
    assert.equal(body.class_method,'delete_session');
    assert.doesNotMatch(options.body,/PRIVATE_JOURNAL_CANARY/);
    return Response.json({output:await cleaner(body.input)});
  }});
  try{
    await client.cleanupSessions();assert.equal(state.pendingCleanup().length,1);
    failing=false;await client.cleanupSessions();assert.equal(state.pendingCleanup().length,0);
    assert.equal(await sessions.getSession({appName:resource,userId:userId('alice'),sessionId:alice.id}),undefined);
    assert.ok(await sessions.getSession({appName:resource,userId:userId('bob'),sessionId:bob.id}));
    const forged={user_id:userId('bob'),request_id:'forged',session_id:bob.id,invocation_context:context.issue({actor:'alice',user_id:userId('alice'),request_id:'forged',session_id:alice.id})};
    await assert.rejects(cleaner(forged));
    assert.ok(await sessions.getSession({appName:resource,userId:userId('bob'),sessionId:bob.id}));
  }finally{client.close();state.close();store.close();}
});

test('Manual clear acknowledges pending cloud deletion honestly and retains confirmed tickets',async()=>{
  const store=new Store(),state=new GatewayAgentState(store);
  const context=new InvocationContext({secret:'cleanup-context-secret-for-local-tests-only',audience});
  const client=new FullRemoteMovieAgent({resource,actorSecret,context,state,store,mode:'demo',tokenProvider:async()=>'local-test-token',fetcher:async()=>Response.json({}, {status:503})});
  try{
    state.write('alice',{messages:['private text'],sessionId:'owned-session'});
    const draft=store.prepare('alice','ticket',{movieTitle:'測試電影',watchedOn:'2026-12-05',cinema:'',companions:'',note:''},[]);
    store.decide('alice',draft.id,'confirm');
    const output=await client.clearLocation('alice');
    assert.match(output.text,/刪除尚待完成/);
    assert.equal(state.read('alice').sessionId,null);
    assert.equal(state.pendingCleanup('alice').length,1);
    assert.equal(store.list('alice').length,1);
  }finally{client.close();state.close();store.close();}
});
