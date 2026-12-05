import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const project=process.env.DEPLOY_PROJECT,account=process.env.DEPLOY_ACCOUNT;
if(!project || !account)throw new Error('Explicit DEPLOY_PROJECT and DEPLOY_ACCOUNT required');
const query=JSON.parse(readFileSync(process.env.QUERY_RECEIPT || 'docs/presentation/evidence/runtime-tracing-query.json','utf8'));
const traceId=process.env.TRACE_ID || query.result?.output?.trace_id;
if(!/^[a-f0-9]{32}$/.test(traceId || ''))throw new Error('A real trace ID is required');
const token=execFileSync('gcloud',['auth','print-access-token',`--account=${account}`,`--project=${project}`],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const headers={Authorization:`Bearer ${token}`,'Content-Type':'application/json'};
async function request(url,body){const r=await fetch(url,{headers,method:body?'POST':'GET',...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});return {status:r.status,data:await r.json()};}
const trace=await request(`https://cloudtrace.googleapis.com/v1/projects/${project}/traces/${traceId}`);
const logs=await request('https://logging.googleapis.com/v2/entries:list',{resourceNames:[`projects/${project}`],filter:`trace="projects/${project}/traces/${traceId}"`,orderBy:'timestamp desc',pageSize:30});
const spans=(trace.data.spans || []).map(s=>({name:s.name,span_id:s.spanId,parent_span_id:s.parentSpanId,start:s.startTime,end:s.endTime,labels:s.labels}));
const receipt={timestamp:new Date().toISOString(),trace_id:traceId,trace_http_status:trace.status,span_count:spans.length,spans,logging_http_status:logs.status,log_entries:(logs.data.entries || []).map(e=>({timestamp:e.timestamp,severity:e.severity,event:e.jsonPayload?.event,request_id:e.jsonPayload?.request_id,duration_ms:e.jsonPayload?.duration_ms,tool_names:e.jsonPayload?.tool_names,status:e.jsonPayload?.status,trace:e.trace})),...(trace.status!==200?{trace_error:trace.data.error?.message}:{}),...(logs.status!==200?{logging_error:logs.data.error?.message}:{})};
if(process.env.RECEIPT_PATH)writeFileSync(process.env.RECEIPT_PATH,JSON.stringify(receipt,null,2)+'\n');
console.log(JSON.stringify(receipt,null,2));
