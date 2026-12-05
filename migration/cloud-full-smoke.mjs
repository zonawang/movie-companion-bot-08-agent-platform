import { writeFileSync,readFileSync,existsSync } from 'node:fs';
import {createHmac} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const appRoot=process.env.GATEWAY_APP_ROOT||'/opt/movie-agent-platform/current';
const {Store}=await import(pathToFileURL(appRoot+'/src/store.mjs'));
const {InvocationContext}=await import(pathToFileURL(appRoot+'/migration/tool-bridge.mjs'));
const {GatewayAgentState}=await import(pathToFileURL(appRoot+'/migration/gateway-state.mjs'));
const {FullRemoteMovieAgent}=await import(pathToFileURL(appRoot+'/migration/full-client.mjs'));

// Invoke on the isolated VM using node --env-file=/etc/movie-agent-platform/environment.
// Uses synthetic actors only and never sends a LINE reply or reads production database rows.
if(process.env.PUBLIC_BASE_URL!=='https://movie-agent-platform.136-67-154-252.sslip.io')throw new Error('Smoke is restricted to the isolated gateway before production cutover');
const store=new Store(process.env.SQLITE_PATH),state=new GatewayAgentState(store);
const context=new InvocationContext({secret:process.env.AGENT_BRIDGE_CONTEXT_SECRET,audience:process.env.AGENT_BRIDGE_URL});
const createClient=()=>new FullRemoteMovieAgent({resource:process.env.AGENT_RUNTIME_RESOURCE,actorSecret:process.env.AGENT_ACTOR_HMAC_SECRET,context,state,store,mode:process.env.MOVIE_DATA_MODE,timeoutMs:50000,
  fetcher:async(...args)=>{const response=await fetch(...args);if(!response.ok){const body=await response.clone().json();console.error(JSON.stringify({event:'synthetic_full_smoke_error',http_status:response.status,message:body.error?.message?.slice(0,2500)}));}return response;}});
const id='engineering-cloud-smoke-'+Date.now(),actor='engineering-cloud-synthetic-user';
state.clear(actor);
let client=createClient();
const checks=[];
const record=entry=>{checks.push(entry);writeFileSync('/tmp/movie-full-smoke-progress.json',JSON.stringify({updated_at:new Date().toISOString(),resource:process.env.AGENT_RUNTIME_RESOURCE,checks},null,2));console.error(JSON.stringify({event:'synthetic_smoke_step',step:entry.step,status:entry.status,duration_ms:entry.duration_ms}));};
let stepStart;
try {
  stepStart=Date.now();
  const first=await client.respond(actor,'請呼叫 search_movies 搜尋電影「魔法壞女巫」，只簡短回覆查到什麼與來源。',id+'-1');
  record({step:'real_tmdb_search',duration_ms:Date.now()-stepStart,status:first.tools?.includes('search_movies')&&first.session_id?'PASS':'FAIL',...first});
  client.close();client=createClient();
  stepStart=Date.now();
  const second=await client.respond(actor,'剛才查的是哪一部電影？請依這段對話回答。',id+'-2');
  record({step:'new_client_managed_session_continuity',duration_ms:Date.now()-stepStart,status:first.session_id&&second.session_id===first.session_id&&second.text?.includes('魔法壞女巫')?'PASS':'FAIL',...second});
  stepStart=Date.now();
  const draft=await client.respond(actor,'請建立票根草稿：電影魔法壞女巫，2026-11-30，信義威秀，同伴工程測試，心得是「這是測試用心得」。',id+'-3');
  record({step:'prepare_requires_confirmation',duration_ms:Date.now()-stepStart,status:draft.draft?.status==='pending'&&draft.draft?.note==='這是測試用心得'?'PASS':'FAIL',...draft});
  const pending=store.pending(actor);
  if(pending){
    const denied=store.decide('engineering-another-synthetic-user',pending.id,'confirm');
    const confirmed=store.decide(actor,pending.id,'confirm');
    record({step:'ownership_and_confirmation',status:denied.status==='not_found'&&confirmed.status==='saved'?'PASS':'FAIL',other_actor_status:denied.status,owner_status:confirmed.status,ticket_count:store.list(actor).length});
  }
  const photoActor='engineering-photo-synthetic-user';
  const photoUserId='u_'+createHmac('sha256',process.env.AGENT_ACTOR_HMAC_SECRET).update(photoActor).digest('hex');
  const photoPath=process.env.PHOTO_FIXTURE_PATH||'/tmp/sample-ticket-complete.png';
  if(existsSync(photoPath)) {
    const bytes=readFileSync(photoPath);
    state.clear(photoActor);
    stepStart=Date.now();
    const image=await client.respond(photoActor,'請讀取這張電影票根並建立待確認草稿。圖片沒有同伴或心得，這兩欄必須留空。',id+'-photo',{image:{mimeType:'image/png',data:bytes.toString('base64'),byteLength:bytes.length}});
    record({step:'synthetic_image_ephemeral_draft',duration_ms:Date.now()-stepStart,status:image.draft?.note===''&&image.draft?.companions===''&&image.session_policy==='ephemeral_private'?'PASS':'FAIL',...image,saved_before_confirm:store.list(photoActor).length});
    stepStart=Date.now();
    const supplement=await client.respond(photoActor,'同伴是測試朋友，心得是「這是補述原文」。請更新草稿，先不要儲存。',id+'-supplement');
    record({step:'image_then_exact_text_supplement',duration_ms:Date.now()-stepStart,status:supplement.draft?.note==='這是補述原文'&&supplement.draft?.companions==='測試朋友'?'PASS':'FAIL',...supplement,saved_before_confirm:store.list(photoActor).length});
  }
  const receipt={timestamp:new Date().toISOString(),overall:checks.every(step=>step.status==='PASS')?'PASS':'FAIL',synthetic_actor:true,photo_user_id:photoUserId,production_database:false,line_reply_sent:false,resource:process.env.AGENT_RUNTIME_RESOURCE,checks};
  writeFileSync(process.env.FULL_SMOKE_RECEIPT||'/tmp/movie-full-smoke-latest.json',JSON.stringify(receipt,null,2));
  console.log(JSON.stringify(receipt,null,2));
}finally{client.close();state.close();store.close();}
