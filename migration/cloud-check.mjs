import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { runtimeQueryUrl } from './remote-agent.mjs';
const resource=process.env.AGENT_RUNTIME_RESOURCE,account=process.env.DEPLOY_ACCOUNT,project=process.env.DEPLOY_PROJECT;
const url=runtimeQueryUrl(resource);
if(!account || !project)throw new Error('DEPLOY_ACCOUNT and DEPLOY_PROJECT required');
const token=execFileSync('gcloud',['auth','print-access-token',`--account=${account}`,`--project=${project}`],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const headers={Authorization:`Bearer ${token}`,'Content-Type':'application/json'};
const operation=process.env.DEPLOY_OPERATION;
let endpoint=url.replace(/:query$/,'');
if(operation){if(!operation.startsWith(resource+'/operations/'))throw new Error('Operation/resource mismatch');endpoint=url.slice(0,url.indexOf('/v1/'))+'/v1/'+operation;}
const query=process.argv.includes('--query');
const response=await fetch(query?url:endpoint,{method:query?'POST':'GET',headers,...(query?{body:JSON.stringify({class_method:'query',input:{user_id:'u_'+'a'.repeat(64),message:process.env.QUERY_MESSAGE || '請用工具搜尋月台上的貓，並明確標示資料模式。',request_id:'cloud-smoke-'+Date.now()}})}:{}),signal:AbortSignal.timeout(55000)});
const data=await response.json();
const receipt={timestamp:new Date().toISOString(),http_status:response.status,resource,account,query,...(query?{result:data}:{done:data.done || false,name:data.name,error:data.error,resource_status:data.state,display_name:data.displayName,response_resource:data.response?.name,service_account:data.spec?.serviceAccount,effective_identity:data.spec?.effectiveIdentity,identity_type:data.spec?.identityType,deployment_spec:data.spec?{min_instances:data.spec.deploymentSpec?.minInstances,max_instances:data.spec.deploymentSpec?.maxInstances,resource_limits:data.spec.deploymentSpec?.resourceLimits}:undefined})};
if(process.env.RECEIPT_PATH)writeFileSync(process.env.RECEIPT_PATH,JSON.stringify(receipt,null,2));
console.log(JSON.stringify(receipt,null,2));
