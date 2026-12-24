#!/usr/bin/python3
"""One fixed, read-only host capability probe; no AVD/app/SDK installation.
Runner image package metadata only, not a byte-provenance or runtime gate.
"""
from pathlib import Path
import errno,fcntl,ipaddress,json,os,re,signal,stat,subprocess,sys,tempfile,xml.etree.ElementTree as ET
BRANCH='refs/heads/petro/android-capability-only'
REPO='turrope13/DALVETER-Billiard'
SDK=Path('/usr/local/lib/android/sdk')
APIS=(35,36)
TAGS=('default','google_apis','google_apis_playstore')
ABI='x86_64'
KVM_GET_API_VERSION=0xAE00  # Linux UAPI _IO(KVMIO,0x00); query only.
META_LIMIT=262144
class Blocked(ValueError): pass

def need(ok):
    if not ok:raise Blocked('fixed capability gate refused')

def close_nonstdio():
    # Actual open descriptors, not soft RLIMIT_NOFILE. No inherited public or
    # forwarding socket survives into subprocesses, even if opened above it.
    for name in os.listdir('/proc/self/fd'):
        fd=int(name)
        if fd<3:continue
        try:os.close(fd)
        except OSError as e:
            if e.errno!=errno.EBADF:raise
    for name in os.listdir('/proc/self/fd'):
        fd=int(name)
        if fd<3:continue
        try:os.fstat(fd)
        except OSError as e:
            if e.errno!=errno.EBADF:raise
        else:raise Blocked('descriptor closure failed')

def regular(path):
    p=Path(path);return p.is_absolute() and p.is_file() and not p.is_symlink() and p.resolve()==p

def directory(path):
    p=Path(path);return p.is_absolute() and p.is_dir() and not p.is_symlink() and p.resolve()==p

def safe_bytes(path,limit=META_LIMIT):
    need(regular(path) and 0<Path(path).stat().st_size<=limit);return Path(path).read_bytes()

def unique_json(blob):
    def obj(pairs):
        d={}
        for k,v in pairs:need(k not in d);d[k]=v
        return d
    return json.loads(blob,object_pairs_hook=obj,parse_constant=lambda _:(_ for _ in ()).throw(Blocked()))

def admit(env,event):
    need(env.get('GITHUB_ACTIONS')=='true' and env.get('GITHUB_EVENT_NAME')=='push' and env.get('GITHUB_REPOSITORY')==REPO and env.get('GITHUB_REF')==BRANCH and env.get('RUNNER_OS')=='Linux' and env.get('RUNNER_ARCH')=='X64' and env.get('ImageOS')=='ubuntu24' and env.get('DALVETER_PUBLIC_STANDARD_RUNNER_CONFIRMED')=='1' and type(event) is dict)
    need(re.fullmatch(r'[a-f0-9]{40}',env.get('GITHUB_SHA','')) and event.get('ref')==BRANCH and event.get('after')==env['GITHUB_SHA'])
    repo=event.get('repository');need(isinstance(repo,dict) and repo.get('full_name')==REPO and repo.get('private') is False)
    need(os.getuid()>0 and os.getuid()==os.geteuid())

def version(v):
    # Metadata numeric revisions only; do not emit source.properties strings,
    # paths, package names, arbitrary prerelease suffixes or raw output.
    if not isinstance(v,str) or not re.fullmatch(r'(?:0|[1-9][0-9]{0,2})(?:\.(?:0|[1-9][0-9]{0,2})){0,2}',v):raise Blocked('invalid numeric revision')
    return v

def normalized(v):
    parts=[int(x) for x in version(v).split('.')]
    while len(parts)>1 and parts[-1]==0:parts.pop()
    return tuple(parts)

def runner_version(v):
    return v if isinstance(v,str) and re.fullmatch(r'20[0-9]{6}\.[0-9]{1,3}\.[0-9]{1,3}',v) else None

def props(path):
    out={}
    for line in safe_bytes(path).decode('utf-8','strict').splitlines():
        if not line or line.lstrip().startswith('#'):continue
        if '=' not in line:raise Blocked('invalid property')
        k,v=line.split('=',1);k=k.strip();need(k and k not in out);out[k]=v.strip()
    return out

def xml_local(tag): return tag.rsplit('}',1)[-1]

def package_revision(path,package_id):
    import xml.etree.ElementTree as ET
    blob=safe_bytes(path);need(b'<!DOCTYPE' not in blob.upper() and b'<!ENTITY' not in blob.upper())
    root=ET.fromstring(blob); candidates=[x for x in root.iter() if xml_local(x.tag)=='localPackage'];need(len(candidates)==1 and candidates[0].get('path')==package_id)
    rev=[x for x in candidates[0] if xml_local(x.tag)=='revision'];need(len(rev)==1)
    fields={}
    for x in rev[0]:
        name=xml_local(x.tag);need(name in ('major','minor','micro') and name not in fields and len(x)==0 and not x.attrib);fields[name]=version((x.text or '').strip());need('.' not in fields[name])
    need('major' in fields and ('micro' not in fields or 'minor' in fields));return '.'.join(fields[k] for k in ('major','minor','micro') if k in fields)

def pkg_identity(root,id,expected=None):
    p=props(root/'source.properties');v=version(p.get('Pkg.Revision'));need(normalized(v)==normalized(package_revision(root/'package.xml',id)))
    if expected:need(all(p.get(k)==val for k,val in expected.items()))
    return v

def inspect_kvm(path='/dev/kvm'):
    out={'character_device':False,'rw_open':False,'api12':False};fd=None
    try:
        a=os.lstat(path);out['character_device']=stat.S_ISCHR(a.st_mode)
        if not out['character_device']:return out
        fd=os.open(path,os.O_RDWR|os.O_NOFOLLOW|os.O_CLOEXEC)
        actual=os.fstat(fd);need(stat.S_ISCHR(actual.st_mode) and (a.st_dev,a.st_ino,a.st_rdev)==(actual.st_dev,actual.st_ino,actual.st_rdev))
        out['rw_open']=True;out['api12']=fcntl.ioctl(fd,KVM_GET_API_VERSION)==12
    except (OSError,ValueError):pass
    finally:
        if fd is not None:os.close(fd)
    return out

def inspect_emulator(root):
    d=root/'emulator';exe=d/'emulator';result={'status':'ABSENT','version':None,'executable':False}
    if not d.exists() and not d.is_symlink():return result
    result['status']='INCOMPLETE_OR_UNREVIEWED'
    try:
        need(directory(d));result['executable']=regular(exe) and os.access(exe,os.X_OK)
        v=pkg_identity(d,'emulator');need(result['executable']);result.update(status='RUNNER_METADATA_MATCH',version=v)
    except (OSError,ValueError,ET.ParseError,UnicodeError):pass
    return result

def inspect_image(root,api,tag):
    result={'api':api,'tag':tag,'abi':ABI,'status':'ABSENT','revision':None,'core_files_present':False}
    d=root/'system-images'/f'android-{api}'/tag/ABI
    if not d.exists() and not d.is_symlink():return result
    result['status']='INCOMPLETE_OR_UNREVIEWED'
    try:
        need(directory(d));result['core_files_present']=all(regular(d/n) and (d/n).stat().st_size>0 for n in ('system.img','ramdisk.img','vendor.img','userdata.img')) and any(regular(d/n) and (d/n).stat().st_size>0 for n in ('kernel-ranchu','kernel-ranchu-64'))
        v=pkg_identity(d,f'system-images;android-{api};{tag};{ABI}',{'AndroidVersion.ApiLevel':str(api),'SystemImage.TagId':tag,'SystemImage.Abi':ABI})
        result.update(status='RUNNER_METADATA_MATCH',revision=v)
    except (OSError,ValueError,ET.ParseError,UnicodeError):pass
    return result

def other_target_count(root):
    count=0
    for api in APIS:
        d=root/'system-images'/f'android-{api}'
        if not directory(d):continue
        for tag in d.iterdir():
            if tag.name in TAGS:continue
            # Don't traverse symlinks or emit uncontrolled names. Count only
            # actual directory-shaped x86_64 candidates at fixed API roots.
            if directory(tag) and directory(tag/ABI):count+=1
            if count>=100:return 99,True
    return count,False

def clean_env(home):
    return {'PATH':'/usr/bin:/bin:/usr/sbin:/sbin','HOME':str(home),'TMPDIR':str(home/'tmp'),'ANDROID_USER_HOME':str(home/'android'),'ANDROID_EMULATOR_HOME':str(home/'emulator'),'ANDROID_AVD_HOME':str(home/'avd'),'ANDROID_HOME':str(SDK),'ANDROID_SDK_ROOT':str(SDK),'DALVETER_CAPABILITY_NAMESPACE_CHILD':'1','LC_ALL':'C','TZ':'UTC','PYTHONDONTWRITEBYTECODE':'1'}

def route_proof(links,routes4,routes6):
    need(isinstance(links,list) and len(links)==1 and isinstance(links[0],dict) and links[0].get('ifname')=='lo' and isinstance(links[0].get('flags'),list) and 'LOOPBACK' in links[0]['flags'])
    # Fresh unshare normally leaves lo down. This gate intentionally requires
    # no routes at all, even local/default routes, to avoid permissive parsing.
    need(routes4==[] and routes6==[])

def accel_output(raw):
    need(isinstance(raw,bytes) and len(raw)<=4096)
    s=raw.decode('ascii','strict').replace('\r\n','\n');need(all(ch=='\n' or 32<=ord(ch)<=126 for ch in s))
    rows=[l for l in s.split('\n') if l!=''];return rows in (['accel:','0','KVM (version 12) is installed and usable.'],['accel:','0','KVM (version 12) is installed and usable.','accel'])

def namespace_child(args):
    # Private child output only, consumed and validated by parent. Cannot
    # execute accel check unless actual namespace is distinct and route proof
    # passes under same unprivileged effective UID. No root mapping to UID 0.
    result={'isolated':False,'kvm_inside_api12':False,'accel':'NOT_RUN_NETNS'}
    try:
        need(os.environ.get('DALVETER_CAPABILITY_NAMESPACE_CHILD')=='1' and len(args)==2 and re.fullmatch(r'[1-9][0-9]{0,12}',args[0]) and re.fullmatch(r'[1-9][0-9]{0,20}',args[1]))
        uid=int(args[0]);outer=int(args[1]);need(os.getuid()==os.geteuid()==uid and uid>0 and os.stat('/proc/self/ns/net').st_ino!=outer)
        close_nonstdio()
        def ip_query(cmd):
            p=subprocess.run(['/usr/sbin/ip',*cmd],stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=os.environ,timeout=5,close_fds=True)
            need(p.returncode==0 and not p.stderr and len(p.stdout)<=16384);return unique_json(p.stdout)
        route_proof(ip_query(['-j','link','show']),ip_query(['-4','-j','route','show','table','all']),ip_query(['-6','-j','route','show','table','all']))
        result.update(isolated=True,accel='NOT_RUN_KVM_INSIDE')
        k=inspect_kvm();result['kvm_inside_api12']=all(k.values());need(result['kvm_inside_api12'])
        result['accel']='NOT_RUN_NO_EMULATOR';need(inspect_emulator(SDK)['status']=='RUNNER_METADATA_MATCH')
        result['accel']='FAIL'
        # Single documented capability query, not an emulator boot/AVD. Raw
        # stdout/stderr contain only local diagnostics and never leave child.
        try:
            p=subprocess.run([str(SDK/'emulator/emulator'),'-accel-check'],stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=os.environ,timeout=20,close_fds=True)
            if p.returncode==0 and not p.stderr and accel_output(p.stdout):result['accel']='PASS'
        except (OSError,ValueError,subprocess.TimeoutExpired):pass
    except Exception:pass
    print(json.dumps(result,sort_keys=True));return 0

def inner_valid(r):
    if not isinstance(r,dict) or set(r)!={'isolated','kvm_inside_api12','accel'} or type(r['isolated']) is not bool or type(r['kvm_inside_api12']) is not bool:return False
    if not r['isolated']:return not r['kvm_inside_api12'] and r['accel']=='NOT_RUN_NETNS'
    if not r['kvm_inside_api12']:return r['accel']=='NOT_RUN_KVM_INSIDE'
    return r['accel'] in ('PASS','FAIL','NOT_RUN_NO_EMULATOR')

def inspect_accel(temp):
    fallback={'isolated':False,'kvm_inside_api12':False,'accel':'NOT_RUN_NETNS'}
    try:
        with tempfile.TemporaryDirectory(prefix='billiard-capability-',dir=temp) as h:
            home=Path(h)
            for k in ('tmp','android','emulator','avd'):(home/k).mkdir(mode=0o700)
            args=['/usr/bin/unshare','--user','--map-current-user','--net','/usr/bin/python3','-I','-B',str(Path(__file__).resolve()),'--namespace-child',str(os.getuid()),str(os.stat('/proc/self/ns/net').st_ino)]
            # Parent's own process group permits killing namespace/helper and
            # any descendant on timeout. No sudo, mount or persistent namespace.
            with subprocess.Popen(args,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=clean_env(home),cwd=home,close_fds=True,start_new_session=True) as p:
                try:raw,err=p.communicate(timeout=40)
                except subprocess.TimeoutExpired:
                    os.killpg(p.pid,signal.SIGKILL);p.communicate();return fallback
            if p.returncode!=0 or err or len(raw)>1024:return fallback
            r=unique_json(raw);return r if inner_valid(r) else fallback
    except Exception:return fallback

def main():
    os.umask(0o077)
    try:
        close_nonstdio()
        if len(sys.argv)>1 and sys.argv[1]=='--namespace-child':return namespace_child(sys.argv[2:])
        need(len(sys.argv)==1)
        event=unique_json(safe_bytes(Path(os.environ['GITHUB_EVENT_PATH']),2*1024*1024));admit(os.environ,event)
        temp=Path(os.environ['RUNNER_TEMP']);need(directory(temp))
        result={'schema':'BILLIARD_KVM_CAPABILITY_V1','image_version':runner_version(os.environ.get('ImageVersion')),'kvm':inspect_kvm(),'sdk_root':'ABSENT_OR_UNREVIEWED','emulator':{'status':'NOT_INSPECTED','version':None,'executable':None},'images':[{'api':api,'tag':tag,'abi':ABI,'status':'NOT_INSPECTED','revision':None,'core_files_present':None} for api in APIS for tag in TAGS],'matched_target_image_metadata_count':None,'matched_target_image_core_files_count':None,'other_target_x86_64_dirs_count':None,'other_count_capped':None,'network_namespace_isolated':False,'kvm_inside_api12':False,'accel':'NOT_RUN_SDK_ROOT','provenance':'RUNNER_METADATA_ONLY_NOT_ARCHIVE_VERIFIED','sdk_install':'NOT_RUN','license_changes':'NOT_RUN','avd_boot':'NOT_RUN','adb':'NOT_RUN','app':'NOT_RUN','apk':'NOT_RUN','runtime':'NOT_RUN','dependency_trust':'NOT_APPROVED'}
        roots=[os.environ[k] for k in ('ANDROID_HOME','ANDROID_SDK_ROOT') if os.environ.get(k)]
        if roots and all(x==str(SDK) for x in roots) and directory(SDK):
            result['sdk_root']='STANDARD_RUNNER_LOCATION';result['accel']='NOT_RUN_NO_EMULATOR_METADATA';result['emulator']=inspect_emulator(SDK);result['images']=[inspect_image(SDK,api,tag) for api in APIS for tag in TAGS];result['matched_target_image_metadata_count']=sum(x['status']=='RUNNER_METADATA_MATCH' for x in result['images']);result['matched_target_image_core_files_count']=sum(x['status']=='RUNNER_METADATA_MATCH' and x['core_files_present'] for x in result['images']);result['other_target_x86_64_dirs_count'],result['other_count_capped']=other_target_count(SDK)
        if result['emulator']['status']=='RUNNER_METADATA_MATCH':
            result['accel']='NOT_RUN_KVM_OUTSIDE'
            if all(result['kvm'].values()):
                inner=inspect_accel(temp);result['network_namespace_isolated']=inner['isolated'];result['kvm_inside_api12']=inner['kvm_inside_api12'];result['accel']=inner['accel']
        # Fields exclusively fixed labels/bools/counts/validated numeric
        # versions; no file paths, XML content, argv/env or raw tool output.
        print(json.dumps(result,sort_keys=True,separators=(',',':')));return 0
    except Exception:
        print('CAPABILITY_PROBE_BLOCKED');return 1
if __name__=='__main__':sys.exit(main())
