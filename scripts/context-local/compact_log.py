#!/usr/bin/env python3
"""Compact one already-sanitized plain-text test log locally, never a project tree."""
import argparse, ctypes as C, errno, hashlib, json, os, re, shutil, signal, stat, subprocess as sp, tempfile, sys
from pathlib import Path
from contextlib import contextmanager
from context_index import directory_fd, SENSITIVE
PACKAGED_SHA256='8624f097110d1ef566e19b02e30a6861e9f3b5faff432e5fa8e29225b903f807'
SUMS_SHA256='04b0abad31ff8b2b176c29e64640a75faceab0957a552c63650c8112afc6bda2'

def pinned_read(path, maximum):
    if os.name == "nt":
        from context_windows import pinned_read as windows_read
        return windows_read(path, maximum)
    with directory_fd(path.parent) as parent:
        with os.fdopen(os.open(path.name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=parent),'rb') as f:
            st=os.fstat(f.fileno())
            if not stat.S_ISREG(st.st_mode) or st.st_size>maximum:raise ValueError('not a bounded regular file')
            raw=f.read(maximum+1)
    if len(raw)>maximum:raise ValueError('oversized file')
    return raw

def verified_package_copy(pkg, target):
    sums=pinned_read(pkg/'SHA256SUMS',16384)
    if hashlib.sha256(sums).hexdigest()!=SUMS_SHA256:raise ValueError('package checksum manifest mismatch')
    target.mkdir(mode=0o700)
    total=0;names=set()
    for row in sums.decode('utf-8').splitlines():
        checksum,name=row.split('  ',1);relative=Path(name)
        if relative.is_absolute() or '..' in relative.parts or name in names or not re.fullmatch(r'[0-9a-f]{64}',checksum):raise ValueError('invalid package path')
        raw=pinned_read(pkg/relative,4*1024*1024);total+=len(raw);names.add(name)
        if total>10*1024*1024 or hashlib.sha256(raw).hexdigest()!=checksum:raise ValueError('package artifact mismatch')
        output=target/relative;output.parent.mkdir(parents=True,exist_ok=True);output.write_bytes(raw)
    if len(names)!=40 or hashlib.sha256((target/'server.mjs').read_bytes()).hexdigest()!=PACKAGED_SHA256:raise ValueError('package version mismatch')
    (target/'SHA256SUMS').write_bytes(sums)
@contextmanager
def no_sockets():
    # Allow normal stdio and file I/O, but no socket creation, connects, or io_uring.
    sec=C.CDLL('libseccomp.so.2')
    sec.seccomp_init.argtypes=[C.c_uint32]; sec.seccomp_init.restype=C.c_void_p
    sec.seccomp_syscall_resolve_name.argtypes=[C.c_char_p]
    sec.seccomp_rule_add.argtypes=[C.c_void_p,C.c_uint32,C.c_int,C.c_uint]
    sec.seccomp_export_bpf.argtypes=[C.c_void_p,C.c_int]; sec.seccomp_release.argtypes=[C.c_void_p]
    ctx=sec.seccomp_init(0x7fff0000)
    if not ctx: raise RuntimeError('seccomp unavailable')
    fd=os.memfd_create('context-mode-no-network')
    try:
        for name in ['socket','socketpair','connect','io_uring_setup','ptrace','process_vm_readv','process_vm_writev','pidfd_getfd']:
            n=sec.seccomp_syscall_resolve_name(name.encode())
            if n>=0 and sec.seccomp_rule_add(ctx,0x50000|errno.EPERM,n,0)!=0:raise RuntimeError('seccomp rule failed')
        if sec.seccomp_export_bpf(ctx,fd)!=0:raise RuntimeError('seccomp export failed')
        os.lseek(fd,0,0); yield fd
    finally:
        sec.seccomp_release(ctx);os.close(fd)
def run(log,query,pkg):
    if sys.platform != "linux":
        raise ValueError("isolated Context Mode subprocess requires Linux; use local SQLite FTS5 instead")
    # Caller must pre-redact. Obvious secrets/credential filenames are rejected as a backstop, not a guarantee.
    if log.suffix.lower() not in {'.txt','.log'} or len(query)>120 or not query.strip():raise ValueError('expect a pre-redacted .txt/.log file and short nonempty query')
    raw=pinned_read(log,2*1024*1024)
    if not raw or b'\0' in raw:raise ValueError('empty or binary input')
    raw.decode('utf-8')
    if SENSITIVE.search(raw) or SENSITIVE.search(query.encode('utf-8')):raise ValueError('possible sensitive content: redact before indexing')
    node=shutil.which('node'); bw=shutil.which('bwrap')
    if not node or not bw:raise ValueError('requires Node >=24.15, bubblewrap and libseccomp on Linux')
    ver=sp.check_output([node,'--version']).decode().strip()
    if tuple(map(int,ver.lstrip('v').split('.'))) < (24,15,0): raise ValueError('requires Node >=24.15')
    with tempfile.TemporaryDirectory(prefix='cm-billiard-') as tmp,no_sockets() as fd:
        work=Path(tmp);(work/'home').mkdir();(work/'project').mkdir();(work/'project'/'qa.log').write_bytes(raw)
        verified_package_copy(pkg,work/'pkg')
        cmd=[bw,'--die-with-parent','--new-session','--clearenv','--unshare-pid','--proc','/proc','--dev','/dev','--tmpfs','/tmp','--ro-bind','/lib','/lib','--ro-bind','/lib64','/lib64','--ro-bind',node,'/bin/node','--ro-bind',str(work/'pkg'),'/pkg','--ro-bind',str(work/'project'),'/project','--bind',str(work/'home'),'/home/test','--setenv','HOME','/home/test','--setenv','PATH','/bin','--setenv','LANG','C.UTF-8','--chdir','/project','--seccomp',str(fd),'/bin/node','/pkg/server.mjs','--agent','codex']
        p=sp.Popen(cmd,stdin=sp.PIPE,stdout=sp.PIPE,stderr=sp.DEVNULL,pass_fds=[fd],env={'PATH':'/usr/bin:/bin'})
        wire,used=[],{}
        def rpc(method,params,id=None):
            m=dict(jsonrpc='2.0',method=method,params=params)
            if id is not None:m['id']=id
            p.stdin.write(json.dumps(m,separators=(',',':')).encode()+b'\n');p.stdin.flush()
            if id is None:return
            while True:
                line=p.stdout.readline(32769)
                if not line or len(line)>32768:raise ValueError('missing or oversized server reply')
                wire.append(len(line));j=json.loads(line)
                if j.get('id')==id:break
            res=j.get('result',{})
            if 'error' in j or res.get('isError'):raise ValueError('MCP request failed: '+method)
            used[params.get('name',method)]=len(line)
            return res
        def expire(*a):raise TimeoutError('timed out')
        prev=signal.signal(signal.SIGALRM,expire);signal.alarm(40)
        try:
            init=rpc('initialize',{'protocolVersion':'2025-11-25','capabilities':{},'clientInfo':{'name':'qa-local','version':'1'}},1)
            if init.get('serverInfo',{}).get('version')!='2.2.24':raise ValueError('unexpected MCP server version')
            rpc('notifications/initialized',{})
            rpc('tools/call',{'name':'ctx_index','arguments':{'path':'/project/qa.log'}},2)
            sr=rpc('tools/call',{'name':'ctx_search','arguments':{'queries':[query]}},3)
            snippet=' '.join(k.get('text','') for k in sr.get('content',[])).strip()
            p.stdin.close();exit_code=p.wait(timeout=5)
            if exit_code not in (0,143):raise ValueError('unexpected server exit')
        finally:
            signal.alarm(0);signal.signal(signal.SIGALRM,prev)
            if p.poll() is None:p.kill();p.wait()
        n=used['ctx_index']+used['ctx_search']
        return dict(version='2.2.24',raw_bytes=len(raw),raw_sha256=hashlib.sha256(raw).hexdigest(),index_search_wire_bytes=n,total_reply_wire_bytes=sum(wire),saved_bytes_data_replies=len(raw)-n,snippet=snippet[:1800],snippet_truncated=len(snippet)>1800)
if __name__=='__main__':
    a=argparse.ArgumentParser(description=__doc__);a.add_argument('log',type=Path);a.add_argument('query');a.add_argument('--package',type=Path,default=Path(__file__).resolve().parent/'pkg/node_modules/context-mode');ns=a.parse_args();print(json.dumps(run(ns.log,ns.query,ns.package.absolute()),ensure_ascii=False))
