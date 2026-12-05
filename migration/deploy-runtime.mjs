import { execFileSync } from 'node:child_process';
import { mkdtempSync, copyFileSync, cpSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {createHash} from 'node:crypto';

// Default is a reviewable build only. Cloud mutation requires the explicit --apply flag.
const project = process.env.DEPLOY_PROJECT;
const account = process.env.DEPLOY_ACCOUNT;
const updateResource=process.env.DEPLOY_RESOURCE;
const region = process.env.DEPLOY_REGION || 'us-central1';
if (!/^[a-z][a-z0-9-]{4,61}[a-z0-9]$/.test(project || '')) throw new Error('Set DEPLOY_PROJECT explicitly');
if (process.argv.includes('--apply') && !account) throw new Error('Set DEPLOY_ACCOUNT explicitly for --apply');
if (!/^[a-z]+-[a-z]+[0-9]$/.test(region)) throw new Error('Invalid DEPLOY_REGION');
if(updateResource && !new RegExp(`^projects/(?:${project}|[0-9]+)/locations/${region}/reasoningEngines/[0-9]+$`).test(updateResource))throw new Error('Invalid DEPLOY_RESOURCE');
const repo = resolve(fileURLToPath(new URL('..', import.meta.url)));
const stage = mkdtempSync(join(tmpdir(), 'movie-runtime-'));
for (const path of ['src', 'migration']) cpSync(join(repo, path), join(stage, path), { recursive: true, filter: src => !src.endsWith('.env') });
for (const path of ['package.json', 'package-lock.json']) copyFileSync(join(repo, path), join(stage, path));
copyFileSync(join(repo, 'Dockerfile.agent-runtime'), join(stage, 'Dockerfile'));
const archive = join(tmpdir(), `movie-runtime-${Date.now()}.tar.gz`);
execFileSync('tar', ['-czf', archive, '-C', stage, 'Dockerfile', 'package.json', 'package-lock.json', 'src', 'migration']);
const source = readFileSync(archive);
const sourceSha=createHash('sha256').update(source).digest('hex');
if (source.length > 8 * 1024 * 1024) throw new Error('Source package exceeds official 8MB limit');
const methodInput = { type: 'object', properties: { user_id: { type: 'string' }, message: { type: 'string' }, request_id: { type: 'string' } }, required: ['user_id', 'message', 'request_id'] };
const envs = { MOVIE_GCP_PROJECT: project, MOVIE_GCP_REGION: region, MOVIE_MODEL_LOCATION:process.env.DEPLOY_MODEL_LOCATION||'global', GOOGLE_GENAI_USE_ENTERPRISE: 'true', MOVIE_DATA_MODE: 'demo', GEMINI_MODEL: process.env.DEPLOY_MODEL || 'gemini-3.8-flash' };
envs.ADK_CAPTURE_MESSAGE_CONTENT_IN_SPANS = 'false';
if (process.env.DEPLOY_ENABLE_TRACING === 'true') {
  if (!updateResource) throw new Error('Tracing requires DEPLOY_RESOURCE to bind telemetry to an existing runtime');
  envs.MOVIE_ENABLE_TRACING = 'true';
  envs.MOVIE_RUNTIME_RESOURCE = updateResource;
}
if (process.env.DEPLOY_RELEASE) envs.MOVIE_RELEASE = process.env.DEPLOY_RELEASE;
if(process.env.DEPLOY_DIAGNOSTICS==='true')envs.MOVIE_DIAGNOSTICS='true';
if(process.env.DEPLOY_BRIDGE_URL){envs.MOVIE_BRIDGE_URL=process.env.DEPLOY_BRIDGE_URL;envs.MOVIE_RUNTIME_RESOURCE=updateResource;}
const payload = { displayName: 'movie-companion-bot-08-agent-platform', description: 'Bot 08 Node.js ADK BYOC runtime; managed sessions for eligible text, ephemeral private turns, authenticated tools at persistent GCE gateway.',
  spec: { sourceCodeSpec: { inlineSource: { sourceArchive: source.toString('base64') }, imageSpec: {} },
    classMethods: [{ name: 'query', api_mode: '', parameters: methodInput }, { name: 'stream_query', api_mode: 'stream', parameters: methodInput }],
    deploymentSpec: { minInstances: 0, maxInstances: 1, containerConcurrency: 8, resourceLimits: { cpu: '1', memory: '2Gi' }, env: Object.entries(envs).map(([name, value]) => ({ name, value })) },
  } };
if(process.env.DEPLOY_BRIDGE_URL)payload.spec.classMethods.push({name:'full_query',api_mode:'',parameters:{type:'object',properties:{user_id:{type:'string'},message:{type:'string'},request_id:{type:'string'},invocation_context:{type:'string'},session_id:{type:['string','null']},data_mode:{type:'string'},image:{type:'object'},location:{type:'object'}},required:['user_id','message','request_id','invocation_context','data_mode']}});
if(process.env.DEPLOY_BRIDGE_URL)payload.spec.classMethods.push({name:'delete_session',api_mode:'',parameters:{type:'object',properties:{user_id:{type:'string'},request_id:{type:'string'},invocation_context:{type:'string'},session_id:{type:'string'}},required:['user_id','request_id','invocation_context','session_id']}});
if (process.env.DEPLOY_RUNTIME_SERVICE_ACCOUNT) payload.spec.serviceAccount = process.env.DEPLOY_RUNTIME_SERVICE_ACCOUNT;
const output = resolve(process.env.DEPLOY_OUTPUT || join(repo, 'build'));
mkdirSync(output, { recursive: true });
writeFileSync(join(output, 'create-runtime.json'), JSON.stringify(payload, null, 2), { mode: 0o600 });
writeFileSync(join(output, 'deployment-review.json'), JSON.stringify({ project, region, source_bytes: source.length,source_sha256:sourceSha,source_archive:archive, min_instances: 0, max_instances: 1, model: envs.GEMINI_MODEL,model_location:envs.MOVIE_MODEL_LOCATION, data_mode: envs.MOVIE_DATA_MODE,diagnostics:envs.MOVIE_DIAGNOSTICS==='true',source_files: ['Dockerfile', 'package.json', 'package-lock.json', 'src', 'migration'], required_apis: ['aiplatform.googleapis.com', 'cloudresourcemanager.googleapis.com'], create_endpoint: `https://${region}-aiplatform.googleapis.com/v1/projects/${project}/locations/${region}/reasoningEngines`, apply: process.argv.includes('--apply') }, null, 2));
console.log(`Review files: ${output}; source ${source.length} bytes. No API enabled or IAM changed by this script.`);
if (process.argv.includes('--apply')) {
  const token = execFileSync('gcloud', ['auth', 'print-access-token', `--account=${account}`, `--project=${project}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const endpoint=updateResource?`https://${region}-aiplatform.googleapis.com/v1/${updateResource}?updateMask=displayName,description,spec.sourceCodeSpec,spec.classMethods,spec.deploymentSpec`:`https://${region}-aiplatform.googleapis.com/v1/projects/${project}/locations/${region}/reasoningEngines`;
  const response = await fetch(endpoint, { method: updateResource?'PATCH':'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(60000) });
  const result = await response.json();
  if (!response.ok) throw new Error(`Deployment HTTP ${response.status}: ${JSON.stringify(result.error || {}).slice(0,1000)}`);
  writeFileSync(join(output, 'deployment-operation.json'), JSON.stringify(result, null, 2));
  writeFileSync(join(output, 'deployment-receipt.json'),JSON.stringify({timestamp:new Date().toISOString(),source_sha256:sourceSha,source_bytes:source.length,operation:result.name,resource:updateResource||result.name?.split('/operations/')[0],project,region,model:envs.GEMINI_MODEL,model_location:envs.MOVIE_MODEL_LOCATION,diagnostics:envs.MOVIE_DIAGNOSTICS==='true'},null,2));
  console.log(JSON.stringify({ operation: result.name, done: result.done || false }));
}
