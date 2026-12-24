"""Synthetic local policy tests only; force first private child to fail before
any Git/SDK/network, no actual Android or hosted runner simulation."""
import os
import hashlib
import re
import pathlib
import subprocess
import tempfile
import unittest

HERE=pathlib.Path(__file__).resolve().parent
SCRIPT=HERE/'run_bootstrap.sh'

class CompileOnly(unittest.TestCase):
 def test_graph_projection_unreachable(self):
  code=SCRIPT.read_text()
  for forbidden in ('emit_public_dependency_receipt.py','public_inputs_gate.py','PUBLIC_PROJECTION',
                    'BEGIN_APPROVED_PUBLIC_TOFU_PROJECTION','metadata_sha256=%s','lock_sha256=%s',
                    'exec 3>&1','>&3'):
   self.assertNotIn(forbidden,code)
  self.assertIn('3>&-',code)
  self.assertIn('dependency_graph=NOT_EMITTED dependency_trust=NOT_APPROVED',code)
  self.assertIn(':app:assembleDebugAndroidTest',code)
  self.assertIn('cmdline-tools/latest/bin/apkanalyzer',code)
  self.assertLess(code.index('sha256sum -c "$legacy/SDK_SELECTED_SHA256SUMS"'),code.index('scripts/runner_preflight.sh'))
  blob=(HERE.parent/'android-bootstrap-c13'/'SDK_SELECTED_SHA256SUMS').read_bytes()
  self.assertEqual(hashlib.sha256(blob).hexdigest(),'e63a8bcb8299b00bea4c889ddb33189f45e8aae31c7dccbb4f5468a0e41d0622')
  paths=[]
  for line in blob.decode().splitlines():
   m=re.fullmatch(r'([a-f0-9]{64})  ((?:platforms/android-36|build-tools/35\.0\.0|cmdline-tools/latest)/[A-Za-z0-9._/-]+)',line)
   self.assertIsNotNone(m);self.assertNotIn('..',pathlib.PurePosixPath(m[2]).parts);paths.append(m[2])
  self.assertEqual(len(paths),73);self.assertEqual(len(set(paths)),73)
 def test_public_package_receipt_grammar_rejects_bad_fields(self):
  code=SCRIPT.read_text().split('# The only variable public data:',1)[1]
  # Exercise the actual final parent receipt code, not a duplicate validator.
  tail='set -euo pipefail; work="$1"\n# The only variable public data:'+code
  good=['a'*64,'12','b'*64,'34','c'*64]
  with tempfile.TemporaryDirectory() as name:
   p=pathlib.Path(name);receipt=p/'package-receipt'
   for values in (good, ['private-path',*good[1:]], good+['EXTRA_SENTINEL'], ['a'*64,'001',*good[2:]], good[:4]):
    receipt.write_text('\n'.join(values)+'\n')
    result=subprocess.run(['bash','-c',tail,'fixture',str(p)],capture_output=True,text=True,timeout=10)
    if values==good:
     self.assertEqual(result.returncode,0)
     self.assertIn('BOOTSTRAP_COMPILE_ONLY_PASS',result.stdout)
    else:
     self.assertEqual(result.returncode,1)
     self.assertEqual(result.stdout.strip(),'BOOTSTRAP_BLOCKED_RECEIPT')
     self.assertEqual(result.stderr,'')
   receipt.unlink();outside=p/'elsewhere';outside.write_text('\n'.join(good)+'\n');receipt.symlink_to(outside)
   result=subprocess.run(['bash','-c',tail,'fixture',str(p)],capture_output=True,text=True,timeout=10)
   self.assertEqual(result.stdout.strip(),'BOOTSTRAP_BLOCKED_RECEIPT')
 def test_unauthorized_local_stops_before_children(self):
  env=dict(os.environ);env.pop('GITHUB_ACTIONS',None)
  result=subprocess.run(['bash',str(SCRIPT),'x','y'],env=env,capture_output=True,text=True,timeout=10)
  self.assertEqual(result.returncode,1)
  self.assertEqual(result.stdout.strip(),'BOOTSTRAP_BLOCKED_UNAUTHORIZED')
  self.assertEqual(result.stderr,'')
 def test_earliest_spawn_has_no_inherited_fd3(self):
  with tempfile.TemporaryDirectory() as name:
   p=pathlib.Path(name);tool=p/'bin';tool.mkdir();realpath=tool/'realpath'
   realpath.write_text("#!/bin/sh\nprintf 'EARLIEST_FD3_SENTINEL\\n' >&3\nprintf 'EARLIEST_STDERR_SENTINEL\\n' >&2\nexit 41\n")
   realpath.chmod(0o755)
   env=dict(os.environ,PATH=str(tool)+os.pathsep+os.environ.get('PATH','/usr/bin:/bin'),
     GITHUB_ACTIONS='true',DALVETER_PUBLIC_STANDARD_RUNNER_CONFIRMED='1',
     GITHUB_REPOSITORY='turrope13/DALVETER-Billiard',GITHUB_REF='refs/heads/petro/android-current-c16-compile-only')
   result=subprocess.run(['bash','-c','exec 3>&1; exec bash "$@"','fixture',str(SCRIPT),'candidate','c9'],
                          env=env,capture_output=True,text=True,timeout=10)
   self.assertEqual(result.returncode,1)
   self.assertEqual(result.stdout.strip(),'BOOTSTRAP_BLOCKED_MISSING_INPUT')
   self.assertEqual(result.stderr,'')
 def test_private_child_stdout_stderr_and_fd3_closed_on_failure(self):
  with tempfile.TemporaryDirectory() as name:
   p=pathlib.Path(name);candidate=p/'candidate';gate=candidate/'android-bootstrap-c16'
   gate.mkdir(parents=True);(candidate/'android-bootstrap-c13').mkdir();(candidate/'android-shell-qa').mkdir();(p/'exact-c9').mkdir();(p/'runner-temp').mkdir()
   # Actual run script calls this first, specifically before Git/SDK/network.
   # The synthetic executable exits 43 regardless; never attempt real build.
   tool=p/'bin';tool.mkdir();sha=tool/'sha256sum'
   sha.write_text("""#!/bin/sh
printf 'PRIVATE_STDOUT_SENTINEL\\n'
printf 'PRIVATE_STDERR_SENTINEL\\n' >&2
if (printf 'FD3_PRIVATE_SENTINEL\\n' >&3); then
  printf 'FD3_UNEXPECTEDLY_OPEN\\n'
else
  printf 'FD3_CLOSED_CONFIRMED\\n'
fi
exit 43
""")
   sha.chmod(0o755)
   env=dict(os.environ,PATH=str(tool)+os.pathsep+os.environ.get('PATH','/usr/bin:/bin'),
     GITHUB_ACTIONS='true',DALVETER_PUBLIC_STANDARD_RUNNER_CONFIRMED='1',
     GITHUB_REPOSITORY='turrope13/DALVETER-Billiard',GITHUB_REF='refs/heads/petro/android-current-c16-compile-only',
     RUNNER_TEMP=str(p/'runner-temp'))
   # Deliberately pass an inherited FD3 pointing at public stdout.
   result=subprocess.run(['bash','-c','exec 3>&1; exec bash "$@"','fixture',str(SCRIPT),str(candidate),str(p/'exact-c9')],
                          env=env,capture_output=True,text=True,timeout=10)
   self.assertEqual(result.returncode,43)
   self.assertEqual(result.stdout.strip(),'BOOTSTRAP_BLOCKED_OR_FAILED stage=CONTROL_SOURCE exit=43')
   self.assertEqual(result.stderr,'')
   private=list((p/'runner-temp').glob('*/private-bootstrap.log'))
   self.assertEqual(len(private),1);log=private[0].read_text()
   for value in ('PRIVATE_STDOUT_SENTINEL','PRIVATE_STDERR_SENTINEL','FD3_CLOSED_CONFIRMED'):
    self.assertIn(value,log)
   self.assertNotIn('FD3_UNEXPECTEDLY_OPEN',log)
   self.assertEqual(private[0].stat().st_mode & 0o777,0o600)
   self.assertEqual(private[0].parent.stat().st_mode & 0o777,0o700)

if __name__=='__main__':unittest.main(verbosity=2)
