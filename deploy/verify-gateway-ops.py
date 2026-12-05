"""Read back production operations; refresh only the configured SQLite backup."""
from pathlib import Path
import subprocess,json,datetime,urllib.request,hashlib
root=Path('/opt/movie-agent-platform')
receipt={'timestamp':datetime.datetime.now(datetime.timezone.utc).isoformat(),'services':{}}
for unit in ('movie-bot.service','movie-agent-platform.service','caddy.service','movie-bot-backup.timer','movie-agent-platform-backup.timer'):
 receipt['services'][unit]={field:subprocess.run(['systemctl',field,unit],capture_output=True,text=True).stdout.strip() for field in ('is-active','is-enabled')}
request=urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/instance/attributes/startup-script',headers={'Metadata-Flavor':'Google'})
with urllib.request.urlopen(request,timeout=10) as response:startup=response.read()
receipt['startup_script_sha256']=hashlib.sha256(startup).hexdigest()
receipt['production_marker_present']=(root/'production-active.json').exists()
subprocess.run(['systemctl','start','movie-agent-platform-backup.service'],check=True)
receipt['backup']=json.loads((root/'data/backup-latest.json').read_text())
receipt['vm_reboot_performed']=False
receipt['startup_script_run_separately']=True
print(json.dumps(receipt,indent=2))
