"""Apply the frontend integration to a clean sibling checkout; no remote writes."""
from pathlib import Path
import shutil
import subprocess
import sys

target = Path(sys.argv[1] if len(sys.argv)>1 else '../NightFall_Frontend').resolve()
if not (target / 'src/features/ledger/useLedger.ts').is_file():
    raise SystemExit('Expected the NightFall_Frontend checkout')
status = subprocess.run(['git','-C',str(target),'status','--porcelain'],capture_output=True,text=True,check=True)
if status.stdout.strip():
    raise SystemExit('Frontend working tree is not clean; commit or stash your changes first.')
overlay = Path(__file__).resolve().parent/'frontend-overlay'
for source in overlay.rglob('*'):
    if source.is_file():
        dest=target/source.relative_to(overlay)
        dest.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(source,dest)
print('Frontend integration applied. Review git diff; run npm ci and npm run build.')
