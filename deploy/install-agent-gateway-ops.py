"""Install backup operations for the existing isolated Bot 08 gateway only."""
from pathlib import Path
import subprocess, json

root=Path('/opt/movie-agent-platform')
if not (root/'current/src/server.mjs').exists():raise RuntimeError('Deploy isolated gateway first')
backup_script='''from pathlib import Path
import sqlite3,datetime,os,json,hashlib
root=Path('/opt/movie-agent-platform/data')
source=root/'movie-bot.sqlite'
destination=root/'backups';destination.mkdir(exist_ok=True,mode=0o700)
path=destination/(datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')+'.sqlite')
with sqlite3.connect('file:'+str(source)+'?mode=ro',uri=True) as src,sqlite3.connect(path) as dst:
 src.backup(dst)
 integrity=dst.execute('PRAGMA integrity_check').fetchone()[0]
 count=dst.execute('SELECT count(*) FROM tickets').fetchone()[0]
os.chmod(path,0o600)
if integrity!='ok':raise RuntimeError('Backup integrity check failed')
receipt={'timestamp':datetime.datetime.now(datetime.timezone.utc).isoformat(),'integrity':integrity,'tickets':count,'backup':str(path),'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'retention_copies':7,'same_disk':True}
(root/'backup-latest.json').write_text(json.dumps(receipt,indent=2));os.chmod(root/'backup-latest.json',0o600)
for old in sorted(destination.glob('*.sqlite'),reverse=True)[7:]:old.unlink()
'''
(root/'backup.py').write_text(backup_script)
Path('/etc/systemd/system/movie-agent-platform-backup.service').write_text('''[Unit]
Description=Back up Bot 08 persistent gateway SQLite
[Service]
Type=oneshot
User=movieagent
Group=movieagent
UMask=0077
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/opt/movie-agent-platform/data
ExecStart=/usr/bin/python3 /opt/movie-agent-platform/backup.py
''')
Path('/etc/systemd/system/movie-agent-platform-backup.timer').write_text('''[Unit]
Description=Daily Bot 08 SQLite backup
[Timer]
OnCalendar=daily
Persistent=true
[Install]
WantedBy=timers.target
''')
subprocess.run(['systemctl','daemon-reload'],check=True)
subprocess.run(['systemctl','enable','--now','movie-agent-platform-backup.timer'],check=True)
subprocess.run(['systemctl','start','movie-agent-platform-backup.service'],check=True)
print((root/'data/backup-latest.json').read_text())
