#!/usr/bin/env python3
"""Post-build zip-entry verification only. Does not certify Android manifest/signature/runtime."""
from pathlib import Path
from hashlib import sha256
from zipfile import ZipFile
import argparse,json

def verify(apk,receipt):
    report=json.loads(Path(receipt).read_text())
    if report.get('status')!='PASS_HOST_NATIVE_FLAVOR_BYTES_ONLY':raise ValueError('Unrecognized stage receipt')
    pin=json.loads((Path(__file__).resolve().parent.parent/'native-dist-pin.json').read_text())
    if report.get('version')!=pin['version'] or report.get('manifest_sha256')!=pin['manifest_sha256'] or report.get('native_asset_bytes')!=pin['native_asset_bytes']:raise ValueError('Stage receipt pin mismatch')
    entries=report['entries'];wanted={e['apk_entry']:e for e in entries}
    if len(wanted)!=len(entries) or len(wanted)!=pin['native_asset_count'] or sum(e['bytes'] for e in entries)!=pin['native_asset_bytes']:raise ValueError('Unexpected receipt entries')
    with ZipFile(apk) as z:
        names=z.namelist(); actual=[name for name in names if name.startswith('assets/billiard/') and not name.endswith('/')]
        if len(set(names))!=len(names) or set(actual)!=set(wanted) or len(actual)!=len(wanted):raise ValueError('Unexpected or duplicate archive entries')
        for name,e in wanted.items():
            info=z.getinfo(name)
            if info.file_size!=e['bytes'] or sha256(z.read(info)).hexdigest()!=e['sha256']:raise ValueError('Asset bytes mismatch: '+name)
    return {'status':'PASS_BUNDLED_ASSET_BYTES_ONLY','verified_entries':len(wanted),'verified_bytes':sum(e['bytes'] for e in entries),'native_runtime':'NOT RUN (separate acceptance required)'}
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--apk',type=Path,required=True);p.add_argument('--receipt',type=Path,required=True);a=p.parse_args();print(json.dumps(verify(a.apk,a.receipt),indent=2))
