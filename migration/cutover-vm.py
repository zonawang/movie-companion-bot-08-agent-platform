"""Reviewable production host/data cutover. Default is READ-ONLY.

sudo python3 cutover-vm.py                 # dry run, aggregate data only
sudo python3 cutover-vm.py --apply         # After isolated verification and user notification
sudo python3 cutover-vm.py --rollback /opt/movie-agent-platform/backups/.../receipt.json
"""
import argparse, pathlib, sqlite3, subprocess, json, os, shutil, time, re, shlex, hashlib, urllib.request, pwd

ROOT=pathlib.Path('/opt/movie-agent-platform')
OLD_ENV=pathlib.Path('/etc/movie-bot/environment')
NEW_ENV=pathlib.Path('/etc/movie-agent-platform/environment')
CADDY=pathlib.Path('/etc/caddy/Caddyfile')
OLD_SERVICE='movie-bot.service';NEW_SERVICE='movie-agent-platform.service'
OLD_HOST='movie-bot-03.136-67-154-252.sslip.io'

def settings(path):
    result={}
    for line in path.read_text().splitlines():
        if not line.strip() or line.lstrip().startswith('#') or '=' not in line:continue
        key,value=line.split('=',1);parts=shlex.split(value,comments=False)
        result[key.strip()]=' '.join(parts) if parts else ''
    return result
def ctl(action,*services):subprocess.run(['systemctl',action,*services],check=True,stdout=subprocess.DEVNULL)
def snapshot(source,target):
    with sqlite3.connect('file:'+str(source)+'?mode=ro',uri=True) as src, sqlite3.connect(target) as dst:src.backup(dst)
    os.chmod(target,0o600)
def summary(path):
    if not path.exists():return {'exists':False}
    with sqlite3.connect('file:'+str(path)+'?mode=ro',uri=True) as db:
        tables={r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        counts={name:db.execute('SELECT count(*) FROM '+name).fetchone()[0] for name in ['tickets','drafts','jobs'] if name in tables}
        pending=db.execute("SELECT count(*) FROM jobs WHERE status IN ('pending','processing')").fetchone()[0] if 'jobs' in tables else 0
        integrity=db.execute('PRAGMA integrity_check').fetchone()[0]
        ticket_digest=hashlib.sha256()
        if 'tickets' in tables:
            for row in db.execute('SELECT id,actor,payload,created FROM tickets ORDER BY id'):
                ticket_digest.update(json.dumps(row,ensure_ascii=False,separators=(',',':')).encode()+b'\n')
    return {'exists':True,'bytes':path.stat().st_size,'counts':counts,'pending_jobs':pending,'integrity':integrity,'ticket_rows_sha256':ticket_digest.hexdigest()}
def health():
    last=None
    for _ in range(20):
        try:
            with urllib.request.urlopen('http://127.0.0.1:3003/health',timeout=2) as response:
                if response.status==200:return
        except Exception as error:last=type(error).__name__
        time.sleep(0.5)
    raise RuntimeError('New gateway health failed: '+str(last))
def change_original_host(content,port):
    pattern=re.compile(r'(?ms)^'+re.escape(OLD_HOST)+r'\s*\{.*?^\}')
    blocks=pattern.findall(content)
    if len(blocks)!=1:raise RuntimeError('Original Caddy host block must occur exactly once')
    block,n=re.subn(r'reverse_proxy\s+127\.0\.0\.1:(3002|3003)',f'reverse_proxy 127.0.0.1:{port}',blocks[0])
    if n!=1:raise RuntimeError('Expected original gateway upstream exactly once')
    if port==3003:
        block=re.sub(r'https://github\.com/zonawang/movie-companion-bot-0[1-7][^/\s]*/blob/main/docs/(privacy|terms)\.md',r'https://github.com/zonawang/movie-companion-bot-08-agent-platform/blob/main/docs/\1.md',block)
        block=block.replace('X-Movie-Bot-Version "07"','X-Movie-Bot-Version "08"').replace('Movie Companion Bot 07 Ticket Photo','Movie Companion Bot 08 Agent Platform')
    return pattern.sub(lambda _:block,content,count=1)
def validate_caddy():
    checked=subprocess.run(['caddy','validate','--config',str(CADDY)],stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    if checked.returncode:raise RuntimeError('Caddy validation failed')
def restore(receipt):
    data=json.loads(pathlib.Path(receipt).read_text())
    if summary(pathlib.Path(data['target_database'])).get('integrity')!='ok':raise RuntimeError('Refusing rollback: target integrity failed')
    try:
        ctl('stop',OLD_SERVICE,NEW_SERVICE)
        # Preserve writes accepted by the new app after cutover rather than rolling data backwards.
        original=pathlib.Path(data['source_database']);target=pathlib.Path(data['target_database'])
        snapshot(target,pathlib.Path(data['backup_directory'])/'postcutover-before-rollback.sqlite')
        snapshot(target,original);os.chown(original,data['source_uid'],data['source_gid'])
        shutil.copy2(data['environment_backup'],NEW_ENV)
        snapshot(pathlib.Path(data['isolated_database_backup']),target)
        owner=pwd.getpwnam('movieagent');os.chown(target,owner.pw_uid,owner.pw_gid)
        shutil.copy2(data['caddy_backup'],CADDY);validate_caddy()
        (ROOT/'production-active.json').unlink(missing_ok=True)
        ctl('enable',OLD_SERVICE)
        ctl('start',OLD_SERVICE,NEW_SERVICE);ctl('reload','caddy')
        print(json.dumps({'rollback':'complete','production_webhook_changed':False,'latest_ticket_writes_preserved':True,'source_summary':summary(original)},indent=2))
    except Exception:
        ctl('start',OLD_SERVICE,NEW_SERVICE);raise

args=argparse.ArgumentParser();args.add_argument('--apply',action='store_true');args.add_argument('--rollback');options=args.parse_args()
if options.rollback:restore(options.rollback);raise SystemExit(0)
old=settings(OLD_ENV);new=settings(NEW_ENV)
source=pathlib.Path(old.get('SQLITE_PATH','./data/movie-bot.sqlite'))
if not source.is_absolute():source=(pathlib.Path('/opt/movie-bot/app')/source).resolve()
target=pathlib.Path(new['SQLITE_PATH'])
if source.resolve()==target.resolve() or (source.exists() and target.exists() and os.path.samefile(source,target)):raise RuntimeError('Isolated source and target must be different files')
review={'mode':'apply' if options.apply else 'dry-run','source_database':str(source),'target_database':str(target),'source_summary':summary(source),'target_summary':summary(target),'liff_id_present':bool(old.get('LIFF_ID')),'login_channel_present':bool(old.get('LINE_LOGIN_CHANNEL_ID')),'production_host':OLD_HOST,'new_upstream':'127.0.0.1:3003','line_webhook_or_liff_url_changed':False,'required_gate':'Isolated checks passed and user notified; this script does not contact LINE Developers'}
print(json.dumps(review,indent=2))
if not options.apply:raise SystemExit(0)
if review['source_summary'].get('integrity')!='ok':raise RuntimeError('Source integrity failed')
backup=ROOT/'backups'/('cutover-'+time.strftime('%Y%m%d-%H%M%S'));backup.mkdir(parents=True,mode=0o700)
os.chmod(backup,0o700)
env_backup=backup/'gateway-environment';caddy_backup=backup/'Caddyfile'
shutil.copy2(NEW_ENV,env_backup);os.chmod(env_backup,0o600);shutil.copy2(CADDY,caddy_backup)
source_stat=source.stat()
receipt={'backup_directory':str(backup),'source_database':str(source),'target_database':str(target),'source_uid':source_stat.st_uid,'source_gid':source_stat.st_gid,'environment_backup':str(env_backup),'caddy_backup':str(caddy_backup),'isolated_database_backup':str(backup/'isolated-before-cutover.sqlite'),'status':'prepared'}
receipt_path=backup/'receipt.json';receipt_path.write_text(json.dumps(receipt,indent=2));os.chmod(receipt_path,0o600)
switched=False
try:
    ctl('stop',OLD_SERVICE,NEW_SERVICE)
    if summary(source)['pending_jobs']:raise RuntimeError('Source has pending/processing jobs; abort and retry after they drain')
    snapshot(source,backup/'production-before-cutover.sqlite')
    snapshot(target,backup/'isolated-before-cutover.sqlite')
    snapshot(source,target)
    if summary(source)['ticket_rows_sha256']!=summary(target)['ticket_rows_sha256']:raise RuntimeError('Ticket content hash mismatch')
    owner=pwd.getpwnam('movieagent');os.chown(target,owner.pw_uid,owner.pw_gid)
    allowed={'MOVIE_DATA_MODE','TMDB_READ_ACCESS_TOKEN','GOOGLE_MAPS_API_KEY','LINE_CHANNEL_SECRET','LINE_CHANNEL_ACCESS_TOKEN','LIFF_ID','LINE_LOGIN_CHANNEL_ID','LIFF_APP_TYPE'}
    merged={**new,**{key:value for key,value in old.items() if key in allowed},'PUBLIC_BASE_URL':'https://'+OLD_HOST,'PORT':'3003','SQLITE_PATH':str(target),'AGENT_MIGRATION_MODE':'full'}
    # systemd EnvironmentFile supports double quotes; escape secret bytes without printing them.
    NEW_ENV.write_text(''.join(key+'="'+value.replace('\\','\\\\').replace('"','\\"')+'"\n' for key,value in merged.items()));os.chmod(NEW_ENV,0o600)
    ctl('start',NEW_SERVICE);health()
    CADDY.write_text(change_original_host(CADDY.read_text(),3003));validate_caddy();ctl('reload','caddy');switched=True
    receipt.update({'status':'cutover-complete','source_snapshot_sha256':hashlib.sha256((backup/'production-before-cutover.sqlite').read_bytes()).hexdigest(),'migrated_summary':summary(target)})
    (ROOT/'production-active.json').write_text(json.dumps({'receipt':str(receipt_path),'timestamp':time.time()},indent=2));os.chmod(ROOT/'production-active.json',0o600)
    receipt_path.write_text(json.dumps(receipt,indent=2));os.chmod(receipt_path,0o600)
    print(json.dumps({'cutover':'complete','receipt':str(receipt_path),'production_host':OLD_HOST,'original_service':'stopped and retained','line_webhook_changed':False,'migrated_summary':summary(target)},indent=2))
except Exception:
    if switched:restore(receipt_path)
    else:
        shutil.copy2(env_backup,NEW_ENV);shutil.copy2(caddy_backup,CADDY)
        if (backup/'isolated-before-cutover.sqlite').exists():
            snapshot(backup/'isolated-before-cutover.sqlite',target);owner=pwd.getpwnam('movieagent');os.chown(target,owner.pw_uid,owner.pw_gid)
        ctl('start',OLD_SERVICE,NEW_SERVICE);ctl('reload','caddy')
    raise
