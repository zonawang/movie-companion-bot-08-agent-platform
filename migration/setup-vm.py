"""Install only the isolated movie-agent-platform sidecar; no production webhook change.
Run as root on movie-bot-03 after uploading gateway archive to /tmp/movie-agent-platform.tar.gz.
"""
import os, pathlib, subprocess, tarfile, secrets, shutil, time, re, json, hashlib

ROOT=pathlib.Path('/opt/movie-agent-platform')
HOST='movie-agent-platform.136-67-154-252.sslip.io'
RESOURCE='projects/87090621268/locations/us-central1/reasoningEngines/2991418470823886848'
archive=pathlib.Path('/tmp/movie-agent-platform.tar.gz')
digest=hashlib.sha256(archive.read_bytes()).hexdigest()
release=ROOT/'releases'/digest[:16]
subprocess.run(['id','movieagent'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode or None
if subprocess.run(['id','movieagent'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode:
    subprocess.run(['useradd','--system','--home-dir',str(ROOT),'--shell','/usr/sbin/nologin','movieagent'],check=True)
release.mkdir(parents=True,exist_ok=True)
with tarfile.open(archive) as source:
    for member in source.getmembers():
        if member.name.startswith('/') or '..' in pathlib.PurePosixPath(member.name).parts or member.issym() or member.islnk(): raise RuntimeError('unsafe archive')
    source.extractall(release)
for name in ['data','npm-cache']:(ROOT/name).mkdir(exist_ok=True)
# Keep root-only backups and configuration outside the application user's ownership.
for path in (release,ROOT/'data',ROOT/'npm-cache'):
    subprocess.run(['chown','-R','movieagent:movieagent',str(path)],check=True)
subprocess.run(['runuser','-u','movieagent','--','npm','ci','--omit=dev','--ignore-scripts','--no-audit','--no-fund','--cache',str(ROOT/'npm-cache')],cwd=release,check=True,stdout=subprocess.DEVNULL)
env_dir=pathlib.Path('/etc/movie-agent-platform');env_dir.mkdir(mode=0o700,exist_ok=True)
env_path=env_dir/'environment'
if not env_path.exists():
    # Copy only authorized integration keys; never print any credential or mutate the old file.
    allowed={'LINE_CHANNEL_SECRET','LINE_CHANNEL_ACCESS_TOKEN','TMDB_READ_ACCESS_TOKEN','GOOGLE_MAPS_API_KEY'}
    selected=[]
    for line in pathlib.Path('/etc/movie-bot/environment').read_text().splitlines():
        key=line.split('=',1)[0].strip()
        if key in allowed:selected.append(line)
    if not any(line.startswith('LINE_CHANNEL_SECRET=') for line in selected):raise RuntimeError('source LINE credentials absent')
    selected += ['MOVIE_DATA_MODE=tmdb','PORT=3003','GEMINI_MODEL=gemini-2.5-flash','PUBLIC_BASE_URL=https://'+HOST,'SQLITE_PATH='+str(ROOT/'data/movie-bot.sqlite'),'AGENT_MIGRATION_MODE=full','AGENT_RUNTIME_RESOURCE='+RESOURCE,'AGENT_BRIDGE_URL=https://'+HOST+'/internal/agent-tools','AGENT_ACTOR_HMAC_SECRET='+secrets.token_urlsafe(48),'AGENT_BRIDGE_CONTEXT_SECRET='+secrets.token_urlsafe(48)]
    env_path.write_text('\n'.join(selected)+'\n');os.chmod(env_path,0o600)
current=ROOT/'current'
old_target=os.readlink(current) if current.is_symlink() else None
if current.is_symlink():current.unlink()
current.symlink_to(release)
unit='''[Unit]
Description=Isolated movie Agent Platform gateway
After=network-online.target
Wants=network-online.target
[Service]
User=movieagent
Group=movieagent
WorkingDirectory=/opt/movie-agent-platform/current
EnvironmentFile=/etc/movie-agent-platform/environment
ExecStart=/usr/local/bin/node --max-old-space-size=256 src/server.mjs
Restart=on-failure
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/opt/movie-agent-platform/data
MemoryMax=384M
[Install]
WantedBy=multi-user.target
'''
pathlib.Path('/etc/systemd/system/movie-agent-platform.service').write_text(unit)
subprocess.run(['systemctl','daemon-reload'],check=True)
subprocess.run(['systemctl','enable','--now','movie-agent-platform.service'],check=True,stdout=subprocess.DEVNULL)
subprocess.run(['systemctl','restart','movie-agent-platform.service'],check=True)
caddy=pathlib.Path('/etc/caddy/Caddyfile');content=caddy.read_text()
backup=pathlib.Path('/etc/caddy/Caddyfile.before-movie-agent-'+str(int(time.time())))
shutil.copy2(caddy,backup)
marker='# BEGIN isolated movie Agent Platform gateway'
content=re.sub(r'\n?# BEGIN isolated movie Agent Platform gateway[\s\S]*?# END isolated movie Agent Platform gateway\n?','\n',content)
content += '\n'+marker+'\n'+HOST+' {\n  reverse_proxy 127.0.0.1:3003\n}\n# END isolated movie Agent Platform gateway\n'
caddy.write_text(content)
check=subprocess.run(['caddy','validate','--config',str(caddy)],stdout=subprocess.PIPE,stderr=subprocess.PIPE)
if check.returncode:
    shutil.copy2(backup,caddy);raise RuntimeError('Caddy config validation failed; restored previous file')
subprocess.run(['systemctl','reload','caddy'],check=True)
receipt={'gateway_host':HOST,'service':'movie-agent-platform.service','port':3003,'source_sha256':digest,'release':str(release),'previous_release':old_target,'caddy_backup':str(backup),'database':'independent persistent SQLite','production_webhook_changed':False,'liff_configured':False}
(ROOT/'deployment-receipt.json').write_text(json.dumps(receipt,indent=2))
print(json.dumps(receipt,indent=2))
