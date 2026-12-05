import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {runtimeQueryUrl} from './remote-agent.mjs';
const resource=process.env.AGENT_RUNTIME_RESOURCE,account=process.env.DEPLOY_ACCOUNT,project=process.env.DEPLOY_PROJECT;
const base=runtimeQueryUrl(resource).replace(/:query$/,'');
if(!account || project!=='free-9000')throw new Error('Explicit account/project required');
const token=execFileSync('gcloud',['auth','print-access-token',`--account=${account}`,`--project=${project}`],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const headers={Authorization:`Bearer ${token}`,'Content-Type':'application/json'};
async function post(method,body){const response=await fetch(base+':'+method,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});const result=await response.json();if(!response.ok)throw new Error(`IAM ${method} HTTP${response.status}: ${JSON.stringify(result.error||{})}`);return result;}
const policy=await post('getIamPolicy',{}),role='projects/free-9000/roles/movieAgentRuntimeInvoker',member='serviceAccount:movie-bot-03@free-9000.iam.gserviceaccount.com';
if(process.argv.includes('--grant')) {
  policy.bindings ||= [];let binding=policy.bindings.find(b=>b.role===role && !b.condition);
  if(!binding){binding={role,members:[]};policy.bindings.push(binding);}
  if(!binding.members.includes(member))binding.members.push(member);
  await post('setIamPolicy',{policy});
}else if(process.argv.includes('--revoke')) {
  policy.bindings=(policy.bindings||[]).map(b=>b.role===role&&!b.condition?{...b,members:b.members.filter(m=>m!==member)}:b).filter(b=>b.members.length);
  await post('setIamPolicy',{policy});
}
const final=await post('getIamPolicy',{});
const receipt={timestamp:new Date().toISOString(),resource,scope:'single-runtime',role,member,binding_present:(final.bindings||[]).some(b=>b.role===role&&b.members.includes(member)),etag:final.etag};
if(process.env.IAM_RECEIPT_PATH)writeFileSync(process.env.IAM_RECEIPT_PATH,JSON.stringify(receipt,null,2));
console.log(JSON.stringify(receipt,null,2));
