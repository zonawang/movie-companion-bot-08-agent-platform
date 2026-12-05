import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const project=process.env.DEPLOY_PROJECT,account=process.env.DEPLOY_ACCOUNT;
if(!project || !account)throw new Error('Explicit account and project required');
const token=execFileSync('gcloud',['auth','print-access-token',`--account=${account}`,`--project=${project}`],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const headers={Authorization:`Bearer ${token}`,'Content-Type':'application/json'};
const base=`https://observability.googleapis.com/v1/projects/${project}/locations`;
const listed=await fetch(`${base}/-/buckets`,{headers,signal:AbortSignal.timeout(20000)});
const inventory=await listed.json();
const receipt={timestamp:new Date().toISOString(),list_http_status:listed.status,inventory};
if(process.argv.includes('--create')){
  if(!listed.ok)throw new Error(`Cannot inspect existing buckets: HTTP ${listed.status}`);
  if(!inventory.buckets?.some(b=>b.name.endsWith('/buckets/_Trace'))){
    const location=process.env.TRACE_STORAGE_LOCATION || 'us';
    if(!/^[a-z0-9-]+$/.test(location))throw new Error('Invalid trace storage location');
    const created=await fetch(`${base}/${location}/buckets?bucketId=_Trace`,{method:'POST',headers,body:JSON.stringify({name:`projects/${project}/locations/${location}/buckets/_Trace`,displayName:'Movie Bot 08 trace storage',description:'Content-filtered ADK spans; 30-day platform retention.',retentionDays:30}),signal:AbortSignal.timeout(30000)});
    receipt.create_http_status=created.status;receipt.operation=await created.json();
  }else receipt.already_exists=true;
}
if(process.env.RECEIPT_PATH)writeFileSync(process.env.RECEIPT_PATH,JSON.stringify(receipt,null,2)+'\n');
console.log(JSON.stringify(receipt,null,2));
