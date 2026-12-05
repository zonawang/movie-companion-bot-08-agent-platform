import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const project=process.env.DEPLOY_PROJECT,account=process.env.DEPLOY_ACCOUNT;
if(!project || !account)throw new Error('Explicit project and account required');
const smoke=JSON.parse(readFileSync('docs/presentation/evidence/cloud-full-smoke.json','utf8'));
const resource=smoke.resource,sessionId=smoke.checks[0].session_id;
const token=execFileSync('gcloud',['auth','print-access-token',`--account=${account}`,`--project=${project}`],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const headers={Authorization:`Bearer ${token}`};
const base=`https://us-central1-aiplatform.googleapis.com/v1beta1/${resource}/sessions`;
async function get(url){const response=await fetch(url,{headers,signal:AbortSignal.timeout(20000)});return {http_status:response.status,body:await response.json()};}
const metadata=await get(`${base}/${sessionId}`);
const events=[];let nextPage,status;
do{
 const url=new URL(`${base}/${sessionId}/events`);url.searchParams.set('pageSize','100');if(nextPage)url.searchParams.set('pageToken',nextPage);
 const result=await get(url);status=result.http_status;if(status!==200)break;
 events.push(...(result.body.sessionEvents || result.body.events || []));nextPage=result.body.nextPageToken;
}while(nextPage);
const raw=JSON.stringify(events);
const photoUrl=new URL(base);photoUrl.searchParams.set('filter',`user_id="${smoke.photo_user_id}"`);
const photo=await get(photoUrl);
const metrics={};
for(const name of ['request_count','request_latencies']){
 const url=new URL(`https://monitoring.googleapis.com/v3/projects/${project}/timeSeries`);
 url.searchParams.set('filter',`metric.type="aiplatform.googleapis.com/reasoning_engine/${name}" AND resource.labels.reasoning_engine_id="${resource.split('/').pop()}"`);
 url.searchParams.set('interval.startTime',new Date(Date.now()-3600000).toISOString());url.searchParams.set('interval.endTime',new Date().toISOString());url.searchParams.set('pageSize','100');
 const result=await get(url);metrics[name]={http_status:result.http_status,series_count:result.body.timeSeries?.length || 0,series:(result.body.timeSeries || []).map(s=>({metric:s.metric,point_count:s.points?.length,latest_points:s.points?.slice(0,3)}))};
}
const receipt={timestamp:new Date().toISOString(),scope:'Only the known synthetic test session and image actor; event contents are inspected in memory and omitted.',session:{id:sessionId,metadata_http_status:metadata.http_status,events_http_status:status,create_time:metadata.body.createTime,expire_time:metadata.body.expireTime,event_count:events.length,all_pages_read:!nextPage,inline_data_present:/"inline_?Data"|"inline_data"/.test(raw),private_marker_present:['這是測試用心得','這是補述原文'].some(marker=>raw.includes(marker)),private_tool_event_present:/"(?:prepare_ticket|list_tickets)"/.test(raw)},photo_actor:{http_status:photo.http_status,session_count:photo.body.sessions?.length || 0,all_pages_read:!photo.body.nextPageToken},metrics};
writeFileSync('docs/presentation/evidence/cloud-data-and-metrics.json',JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify(receipt,null,2));
