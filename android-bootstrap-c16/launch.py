#!/usr/bin/python3
"""Fixed compile controller launcher; Linux public standard runner only.
Close all inherited nonstdio descriptors before Bash starts (including any
above a reduced soft RLIMIT_NOFILE), retain only exact runner/tool variables.
No SDK, network, download or build from this launcher itself.
"""
import errno,os,sys
from pathlib import Path

KEYS=('PATH','GITHUB_ACTIONS','GITHUB_REPOSITORY','GITHUB_REF','GITHUB_SHA',
      'GITHUB_EVENT_PATH','RUNNER_TEMP','RUNNER_OS','RUNNER_ARCH','ImageOS','ImageVersion',
      'JAVA_HOME_17_X64','ANDROID_SDK_ROOT','ANDROID_HOME','DALVETER_PUBLIC_STANDARD_RUNNER_CONFIRMED')

def close_nonstdio():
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
        else:raise RuntimeError('descriptor closure failed')

def main():
    try:
        close_nonstdio()
        if sys.argv[1:]!=['candidate','exact-c16']:raise ValueError()
        env={k:os.environ[k] for k in KEYS if k in os.environ}
        if not (env.get('GITHUB_ACTIONS')=='true' and env.get('GITHUB_REPOSITORY')=='turrope13/DALVETER-Billiard' and env.get('GITHUB_REF')=='refs/heads/petro/android-current-c16-compile-only' and env.get('DALVETER_PUBLIC_STANDARD_RUNNER_CONFIRMED')=='1'):raise ValueError()
        script=Path(__file__).resolve().with_name('run_bootstrap.sh')
        os.execve('/bin/bash',['/bin/bash',str(script),'candidate','exact-c16'],env)
    except Exception:
        print('BOOTSTRAP_BLOCKED_LAUNCHER');return 1
if __name__=='__main__':sys.exit(main())
