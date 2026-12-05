import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const root=process.env.GATEWAY_APP_ROOT || '/opt/movie-agent-platform/current';
if(process.env.PUBLIC_BASE_URL!=='https://movie-agent-platform.136-67-154-252.sslip.io')throw new Error('Synthetic smoke requires the isolated gateway');
const {Store}=await import(pathToFileURL(root+'/src/store.mjs'));
const {GatewayAgentState}=await import(pathToFileURL(root+'/migration/gateway-state.mjs'));
const {InvocationContext}=await import(pathToFileURL(root+'/migration/tool-bridge.mjs'));
const {FullRemoteMovieAgent}=await import(pathToFileURL(root+'/migration/full-client.mjs'));
const path=process.env.CLEANUP_RECEIPT || '/tmp/movie-bot08-session-cleanup.json';
const phase=process.env.CLEANUP_PHASE || 'create';
const receipt=phase==='create'?{timestamp:new Date().toISOString(),actor:'bot08-cleanup-synthetic-'+Date.now(),checks:[]}:JSON.parse(readFileSync(path,'utf8'));
const store=new Store(process.env.SQLITE_PATH),state=new GatewayAgentState(store);
let deletion;
const client=new FullRemoteMovieAgent({resource:process.env.AGENT_RUNTIME_RESOURCE,actorSecret:process.env.AGENT_ACTOR_HMAC_SECRET,context:new InvocationContext({secret:process.env.AGENT_BRIDGE_CONTEXT_SECRET,audience:process.env.AGENT_BRIDGE_URL}),state,store,mode:process.env.MOVIE_DATA_MODE,fetcher:async(...args)=>{
  const response=await fetch(...args);
  if(JSON.parse(args[1].body).class_method==='delete_session')deletion={http_status:response.status,...await response.clone().json()};
  return response;
}});
try{
  if(phase==='create'){
    const output=await client.respond(receipt.actor,'請用 search_movies 搜尋「魔法壞女巫」，只簡短回覆片名與來源。','cleanup-create-'+Date.now());
    receipt.session_id=output.session_id;
    receipt.checks.push({step:'real_managed_session_created',status:output.session_id&&output.execution_status==='ok'?'PASS':'FAIL',session_id:output.session_id,trace_id:output.trace_id});
  }else{
    const recovered=state.read(receipt.actor);
    receipt.checks.push({step:'mapping_survives_process_restart',status:recovered.sessionId===receipt.session_id?'PASS':'FAIL'});
    const result=await client.clearLocation(receipt.actor);
    receipt.checks.push({step:'authenticated_runtime_delete_and_get_absent',status:deletion?.http_status===200&&deletion.output?.status==='deleted'&&!state.pendingCleanup(receipt.actor).length?'PASS':'FAIL',deletion,result:result.text});
    receipt.checks.push({step:'local_mapping_and_retry_queue_cleared',status:!state.read(receipt.actor).sessionId&&!state.pendingCleanup(receipt.actor).length?'PASS':'FAIL'});
  }
  receipt.overall=receipt.checks.every(c=>c.status==='PASS')?'PASS':'FAIL';receipt.updated_at=new Date().toISOString();
  writeFileSync(path,JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify(receipt,null,2));
}finally{client.close();state.close();store.close();}
