"""Read-only approval checker. Never generate TOFU locks or bless fetched bytes."""
import hashlib
import pathlib
import re
import sys
import xml.etree.ElementTree as ET

BASE = '9416436bc809145a51114dc908f863a1a9e16d20876f7adac242c2f9e0c15b74'
VERIFY = 'gradle/verification-metadata.xml'
LOCK = 'app/gradle.lockfile'
N = '{https://schema.gradle.org/dependency-verification}'


def sha(b):
    return hashlib.sha256(b).hexdigest()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read_regular(root, name):
    f = root / name
    p = root
    for part in pathlib.PurePosixPath(name).parts:
        p = p / part
        require(not p.is_symlink(), 'symlink refused: ' + name)
    require(f.is_file() and f.stat().st_size <= 16 * 1024 * 1024, 'missing/oversized reviewed input: ' + name)
    return f.read_bytes()


def inspect_xml(data):
    require(b'<!DOCTYPE' not in data and b'<!ENTITY' not in data, 'DTD/entity refused')
    root = ET.fromstring(data)
    require(root.tag == N+'verification-metadata', 'metadata schema mismatch')
    configs = root.findall(N+'configuration')
    require(len(configs) == 1, 'metadata must have one configuration')
    conf = configs[0]
    known = {N+'verify-metadata', N+'verify-signatures'}
    require(all(x.tag in known and not x.attrib and len(x)==0 for x in conf), 'verification bypass or unreviewed configuration')
    require(len(conf.findall(N+'verify-metadata'))==1 and conf.findtext(N+'verify-metadata')=='true', 'metadata verification must be true')
    require(len(conf.findall(N+'verify-signatures'))<=1 and conf.findtext(N+'verify-signatures') in (None,'false'), 'only independently-reviewed explicit SHA256 policy supported')
    cs = root.findall(N+'components')
    require(len(cs)==1 and len(root)==2 and len(cs[0])>0, 'missing artifact verification list')
    seen=set()
    for c in cs[0]:
        require(c.tag==N+'component' and set(c.attrib)=={'group','name','version'} and all(c.attrib.values()) and len(c)>0, 'unrecognized component')
        require(not (c.get('group')=='androidx.profileinstaller' and c.get('name')=='profileinstaller'), 'profile installer returned')
        for a in c:
            key=tuple(c.get(x) for x in ('group','name','version'))+(a.get('name'),)
            require(a.tag==N+'artifact' and set(a.attrib)=={'name'} and a.get('name') and key not in seen and len(a)==1, 'ambiguous artifact verification')
            seen.add(key)
            h=a[0]
            require(h.tag==N+'sha256' and set(h.attrib)<= {'value','origin','reason'} and re.fullmatch('[a-f0-9]{64}',h.get('value','')) and len(h)==0, 'single exact SHA256 required')
    return len(seen)


def inspect_lock(data):
    seen=set()
    configs=set()
    for line in data.decode().splitlines():
        if line.startswith('#') or not line.strip():continue
        pos=line.split('=')
        require(len(pos)==2,'invalid lockline')
        key, values=pos
        require(key not in seen,'duplicate lock coordinate')
        seen.add(key)
        require(not key.startswith('androidx.profileinstaller:profileinstaller:'),'profile installer returned')
        if key!='empty':
            parts=key.split(':')
            require(len(parts)==3 and all(parts) and not re.search(r'[+\[\](),*]|SNAPSHOT|latest\.',parts[-1],re.I),'nonfixed lock coordinate')
            require(bool(values),'missing configuration membership')
        configs.update(x for x in values.split(',') if x)
    require(seen-{'empty'} and {'debugCompileClasspath','debugRuntimeClasspath','debugAndroidTestCompileClasspath','debugAndroidTestRuntimeClasspath'}<=configs,'target/test classpaths not locked')
    return len(seen-{'empty'})


def validate(shell,approved):
    """approved is coordinator-supplied digest of independently approved reviewed-deps.sha256.
    Passing this checker means only bytes/shape checked, not proof of human audit.
    """
    require(re.fullmatch('[a-f0-9]{64}',approved),'external review pin required')
    require(not shell.is_symlink(),'symlink shell root')
    require(sha(read_regular(shell,'SOURCE_SHA256SUMS'))==BASE,'wrong isolated runtime source inventory')
    android=shell/'android'
    receipt=read_regular(android,'reviewed-deps.sha256')
    require(sha(receipt)==approved,'review receipt not separately pinned')
    pairs={}
    for line in receipt.decode().splitlines():
        m=re.fullmatch(r'([a-f0-9]{64})  (\S+)',line)
        require(m and m[2] not in pairs,'invalid review receipt')
        pairs[m[2]]=m[1]
    require(set(pairs)=={VERIFY,LOCK},'unexpected dependency review set')
    meta,lock=(read_regular(android,p) for p in (VERIFY,LOCK))
    require(sha(meta)==pairs[VERIFY] and sha(lock)==pairs[LOCK],'reviewed dependency bytes changed')
    return inspect_xml(meta),inspect_lock(lock)


if __name__=='__main__':
    if len(sys.argv)!=3:raise SystemExit('Usage: review_deps_gate.py SHELL INDEPENDENTLY_APPROVED_RECEIPT_SHA256')
    print('REVIEWED_DEP_BYTES_AND_POLICY_SHAPE_PASS artifacts=%d modules=%d (not provenance certification)' % validate(pathlib.Path(sys.argv[1]),sys.argv[2]))
