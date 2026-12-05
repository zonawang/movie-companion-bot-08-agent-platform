import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const project = process.env.DEPLOY_PROJECT;
const account = process.env.DEPLOY_ACCOUNT;
if (!project || !account) throw new Error('Set DEPLOY_PROJECT and DEPLOY_ACCOUNT explicitly');
const script = `
import pathlib,json,subprocess,urllib.request
result={}
for unit in ('movie-bot','movie-agent-platform'):
 result[unit]={'active':subprocess.run(['systemctl','is-active',unit],capture_output=True,text=True).stdout.strip(),'working_directory':subprocess.run(['systemctl','show',unit,'--property=WorkingDirectory','--value'],capture_output=True,text=True).stdout.strip()}
for name,path in [('legacy','/etc/movie-bot/environment'),('platform','/etc/movie-agent-platform/environment')]:
 p=pathlib.Path(path)
 if p.exists():
  env=dict(line.split('=',1) for line in p.read_text().splitlines() if '=' in line and not line.startswith('#'))
  result[name+'_config']={k:env.get(k) for k in ['PUBLIC_BASE_URL','PORT','SQLITE_PATH','AGENT_MIGRATION_MODE','AGENT_RUNTIME_RESOURCE','AGENT_BRIDGE_URL','LIFF_ID','LINE_LOGIN_CHANNEL_ID']}
  result[name+'_credential_presence']={k:bool(env.get(k)) for k in ['LINE_CHANNEL_SECRET','LINE_CHANNEL_ACCESS_TOKEN','GOOGLE_MAPS_API_KEY','TMDB_READ_ACCESS_TOKEN','AGENT_ACTOR_HMAC_SECRET','AGENT_BRIDGE_CONTEXT_SECRET']}
  if name=='platform' and env.get('LINE_CHANNEL_ACCESS_TOKEN'):
   try:
    req=urllib.request.Request('https://api.line.me/v2/bot/channel/webhook/endpoint',headers={'Authorization':'Bearer '+env['LINE_CHANNEL_ACCESS_TOKEN']})
    result['line_webhook']=json.load(urllib.request.urlopen(req,timeout=15))
   except Exception as e:result['line_webhook_error']=type(e).__name__
p=pathlib.Path('/etc/caddy/Caddyfile')
if p.exists():result['caddy_routes']=[line.strip() for line in p.read_text().splitlines() if 'reverse_proxy' in line or ('.sslip.io' in line and '{' in line)]
print(json.dumps(result,ensure_ascii=False))
`;
// Only a fixed read-only script is sent; credentials never leave the VM.
const encoded = Buffer.from(script).toString('base64');
const command = `sudo python3 -c "import base64;exec(base64.b64decode('${encoded}'))"`;
const raw = execFileSync('gcloud', ['compute', 'ssh', process.env.DEPLOY_VM || 'movie-bot-03',
  '--zone=' + (process.env.DEPLOY_ZONE || 'us-west1-b'), '--project=' + project,
  '--account=' + account, '--tunnel-through-iap', '--command=' + command],
{ encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], timeout: 90000 });
const receipt = { timestamp: new Date().toISOString(), project, ...JSON.parse(raw) };
if (process.env.RECEIPT_PATH) {
  mkdirSync(dirname(process.env.RECEIPT_PATH), { recursive: true });
  writeFileSync(process.env.RECEIPT_PATH, JSON.stringify(receipt, null, 2) + '\n');
}
console.log(JSON.stringify(receipt, null, 2));
