#!/usr/bin/env python3
"""Verify pinned native-flavor C16 dist, stage verified non-SW assets and Java routes.
No browser/network/Gradle install. This proves bytes and source pins, not Android execution.
"""
from pathlib import Path, PurePosixPath
from hashlib import sha256
from importlib.util import spec_from_file_location, module_from_spec
import argparse, json, os, re, sys, tempfile
sys.dont_write_bytecode=True
ROOT=Path(__file__).resolve().parent.parent
QA={'smoke_browser.py':'144f314ec25637cfdf266374fc086942493ce89372cd6c383fbfee9d598d244a','recover_browser.py':'a52305c80f733a9524b6d94dd7113c79f81683ba36ce9efa8c2a62be232dbc98'}
MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.txt':'text/plain','.webmanifest':'application/manifest+json'}
SHA=re.compile(r'[0-9a-f]{64}')
PATH=re.compile(r'[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)*')
def digest(blob):return sha256(blob).hexdigest()
def read(path):
    p=Path(path)
    if p.is_symlink() or not p.is_file():raise ValueError('Nonregular input: '+p.name)
    return p.read_bytes()
def safe_name(name):
    return bool(PATH.fullmatch(name) and all(x not in ('.','..') for x in PurePosixPath(name).parts))
def tree(root):
    root=Path(root)
    if root.is_symlink() or not root.is_dir():raise ValueError('Missing or symlinked directory: '+root.name)
    files=set();dirs=set()
    def walk(at):
        for entry in os.scandir(at):
            name=Path(entry.path).relative_to(root).as_posix()
            if not safe_name(name) or entry.is_symlink():raise ValueError('Unsafe tree path: '+name)
            if entry.is_dir(follow_symlinks=False):dirs.add(name);walk(entry.path)
            elif entry.is_file(follow_symlinks=False):files.add(name)
            else:raise ValueError('Nonregular tree entry: '+name)
    walk(root);return files,dirs

def verify_web_sources(web):
    web=Path(web)
    if web.is_symlink() or not web.is_dir():raise ValueError('Invalid source directory')
    pin=json.loads(read(ROOT/'native-dist-pin.json'))
    if digest(read(ROOT/'native-web-mode.patch'))!=pin['overlay_sha256']:raise ValueError('Overlay pin mismatch')
    source=read(ROOT/'web-source.sha256')
    if digest(source)!=pin['source_tree_pin_sha256']:raise ValueError('Source inventory pin mismatch')
    want={}
    for line in source.decode('ascii').splitlines():
        sha,name=line.split('  ',1)
        if not SHA.fullmatch(sha) or not safe_name(name) or name in want:raise ValueError('Invalid source pin')
        want[name]=sha
    actual=set()
    for name in ('src','public','scripts'):
        names,dirs=tree(web/name);actual.update(name+'/'+n for n in names)
        expected_dirs={parent.as_posix() for f in names for parent in PurePosixPath(f).parents if parent.as_posix()!='.'}
        if dirs!=expected_dirs:raise ValueError('Unexpected source directory: '+name)
    top={n for n in want if '/' not in n};actual.update(top)
    # Reject extra .env/config/source top-level aliases. node_modules is the
    # separately reviewed dependency install, not user assets served by APK.
    allowed=top|{'src','public','scripts','node_modules','dist-android','dist-pwa'}
    if set(x.name for x in web.iterdir())-allowed or actual!=set(want):raise ValueError('Source tree inventory mismatch')
    for name,sha in want.items():
        if digest(read(web/name))!=sha:raise ValueError('Source digest mismatch: '+name)
    return pin

def existing_verifier(web):
    root=Path(web)/'scripts/qa-browser'
    for name,sha in QA.items():
        if digest(read(root/name))!=sha:raise ValueError('Existing verifier source mismatch')
    def load(name):
        spec=spec_from_file_location(name,root/(name+'.py'));m=module_from_spec(spec);spec.loader.exec_module(m);return m
    previous=sys.modules.get('recover_browser')
    try:
        sys.modules['recover_browser']=load('recover_browser')
        return load('smoke_browser').verify_dist
    finally:
        if previous is None:sys.modules.pop('recover_browser',None)
        else:sys.modules['recover_browser']=previous

def verify_dist(web, pin):
    root=Path(web)/'dist-android'
    files=existing_verifier(web)(root,pin['version'],pin['manifest_sha256'],pin['sw_sha256'])
    all_files={name[1:]:item for name,item in files.items() if name!='/'}
    names,dirs=tree(root)
    parents={p.as_posix() for name in all_files for p in PurePosixPath(name).parents if p.as_posix()!='.'}
    if names!=set(all_files) or dirs!=parents:raise ValueError('Unexpected dist files or directories')
    # Manifest and SW are build evidence only, explicitly unserved and not packaged.
    native={name:item for name,item in all_files.items() if name not in ('offline-assets.json','sw.js')}
    if len(native)!=pin['native_asset_count'] or sum(len(a[0]) for a in native.values())!=pin['native_asset_bytes']:raise ValueError('Native asset size/count mismatch')
    for name,(_,mime) in native.items():
        if not safe_name(name) or MIME.get(PurePosixPath(name).suffix)!=mime:raise ValueError('Asset MIME/path mismatch: '+name)
    worker=[n for n in native if re.fullmatch(r'assets/ai-safety\.worker-[A-Za-z0-9_-]+\.js',n)]
    if len(worker)!=1 or worker[0]!=pin['ai_worker_path'] or digest(native[worker[0]][0])!=pin['ai_worker_sha256']:raise ValueError('Expected exact dedicated C16 worker')
    js=[b for n,(b,m) in native.items() if m=='text/javascript']
    if not any(PurePosixPath(worker[0]).name.encode() in b and b'new Worker(' in b and re.search(rb'type:[`"\']module[`"\']',b) for b in js):raise ValueError('Module Worker reference missing')
    verify_native_js(js)
    return native

def verify_native_js(js):
    # C16 contains two separate storage warning surfaces: progress panel and
    # global status. Neither may advise a download the native shell denies.
    forbidden=('serviceWorker.register','createObjectURL(new Blob','Скачать профиль',
               'Скачать сохранённую копию','Выбрать файл','Файл профиля',
               'Скачайте профиль до закрытия страницы','В меню скачайте профиль сессии',
               'Текущий профиль можно скачать','можно скачать копию этой сессии',
               'dalveter-billiard-profile.json','dalveter-billiard-saved-profile.json')
    if any(t.encode('utf-8') in b for b in js for t in forbidden):raise ValueError('PWA-only action or misleading recovery instruction leaked into native build')
    required=('Перенос профиля пока недоступен в тестовой версии Android.',
              'Перенос профиля пока недоступен: не закрывайте игру',
              'Перенос профиля пока недоступен: данные этой сессии не сохранятся.')
    if any(not any(t.encode('utf-8') in b for b in js) for t in required):raise ValueError('Missing explicit native profile availability note')

def generated_outputs(native,pin):
    routes=[];java=[];out={}
    for name,(blob,mime) in sorted(native.items()):
        dest='assets/billiard/'+name;out[dest]=blob
        routes.append({'apk_entry':dest,'url':'https://appassets.androidplatform.net/billiard/'+name,'mime':mime,'bytes':len(blob),'sha256':digest(blob)})
        java.append('        m.put('+json.dumps(name)+', '+json.dumps(mime)+');')
    code='''// Generated from independently pinned native dist; do not edit.
package ru.dalveter.billiard.qa;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
final class VerifiedAssets {
    private VerifiedAssets() {}
    static final String VERSION = "'''+pin['version']+'''";
    static final Map<String, String> MIME;
    static {
        Map<String, String> m = new LinkedHashMap<>();
'''+ '\n'.join(java)+'''
        MIME = Collections.unmodifiableMap(m);
    }
}
'''
    out['java/ru/dalveter/billiard/qa/VerifiedAssets.java']=code.encode('ascii')
    report={'status':'PASS_HOST_NATIVE_FLAVOR_BYTES_ONLY','runtime':pin['runtime'],'version':pin['version'],
            'source_git':pin['source_git'],'manifest_sha256':pin['manifest_sha256'],'sw_sha256_unserved':pin['sw_sha256'],
            'native_asset_count':len(native),'native_asset_bytes':sum(len(b) for b,_ in native.values()),'generated_java_sha256':digest(code.encode('ascii')),
            'entries':routes,'android_build':'NOT RUN','native_runtime':'NOT RUN','profile_transfer':'NOT IMPLEMENTED'}
    out['receipt.json']=(json.dumps(report,indent=2,ensure_ascii=False)+'\n').encode()
    return out,report

def verify_stage(at,expected):
    """Verify input only; never mkdir, delete, copy, or repair staged files."""
    at=Path(at)
    if not at.exists() or at.is_symlink() or not at.is_dir():
        raise ValueError('Immutable stage missing or not a regular directory; pre-stage verified bytes outside Gradle build output')
    names,dirs=tree(at)
    parents={p.as_posix() for name in expected for p in PurePosixPath(name).parents if p.as_posix()!='.'}
    wanted=set(expected)
    missing=sorted(wanted-names)
    extra=names-wanted
    missing_dirs=parents-dirs
    extra_dirs=dirs-parents
    changed=sorted(name for name in names&wanted if read(at/name)!=expected[name])
    if missing or extra or missing_dirs or extra_dirs or changed:
        # Log known public expected asset names and only counts for arbitrary
        # unexpected names; no contents, absolute paths, or untrusted strings.
        raise ValueError(f'Immutable stage differs: missing={len(missing)} extra={len(extra)} '
                         f'missing_dirs={len(missing_dirs)} extra_dirs={len(extra_dirs)} changed={len(changed)}; '
                         f'known_missing={missing[:5]} known_changed={changed[:5]}; '
                         'not repaired; retain evidence and pre-stage a fresh isolated output')

def stage(out,expected):
    out=Path(out)
    if out.exists() or out.is_symlink():verify_stage(out,expected);return
    out.parent.mkdir(parents=True,exist_ok=True)
    # The caller owns a private build directory; do not overwrite or delete
    # existing output. A failed verify cannot authorize stale artifact reuse.
    with tempfile.TemporaryDirectory(prefix='.verified-web-',dir=out.parent) as temp:
        ready=Path(temp)/'ready';ready.mkdir()
        for name,blob in expected.items():
            p=ready/name;p.parent.mkdir(parents=True,exist_ok=True)
            with p.open('xb') as f:f.write(blob)
        verify_stage(ready,expected)
        if out.exists() or out.is_symlink():raise FileExistsError('Build output appeared during staging')
        ready.rename(out)
    verify_stage(out,expected)

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--web',type=Path,required=True);p.add_argument('--out',type=Path,required=True);p.add_argument('--verify-only',action='store_true',help='Require a complete pre-staged immutable tree; write nothing');a=p.parse_args()
    pin=verify_web_sources(a.web);native=verify_dist(a.web,pin);expected,report=generated_outputs(native,pin)
    if a.verify_only:verify_stage(a.out,expected)
    else:stage(a.out,expected)
    print(json.dumps(report,ensure_ascii=False,indent=2))
if __name__=='__main__':main()
