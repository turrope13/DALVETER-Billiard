"""Static source/CI scope + synthetic host prelude and packaged XML/ZIP checks.
No actual CI, SDK, Gradle, network or device is invoked by these tests.
"""
import hashlib,json,os,pathlib,re,resource,subprocess,sys,tempfile,unittest,zipfile,warnings
HERE=pathlib.Path(__file__).resolve().parent
ROOT=HERE.parent
SCRIPT=HERE/'run_bootstrap.sh'; LEGACY=ROOT/'android-bootstrap-c13'
BRANCH='petro/android-current-c16-compile-only'
WEB='39bb95c33d394ddff0a65fd8ccd5d40f6e3d6a71'
SHELL_PIN='cce5eadafe1098dd169b867d0afec89e46ecca1337dd048580fb0c7c6136d7bd'

def sha(f): return hashlib.sha256(f.read_bytes()).hexdigest()
class Binding(unittest.TestCase):
 def test_exact_current_port_and_unchanged_reviewed_c13(self):
  shell=ROOT/'android-shell-qa';inventory=shell/'SOURCE_SHA256SUMS'
  self.assertEqual(sha(inventory),SHELL_PIN);self.assertEqual(len(inventory.read_text().splitlines()),35)
  for line in inventory.read_text().splitlines():
   digest,name=line.split('  ',1); self.assertEqual(sha(shell/name),digest)
  pin=json.loads((shell/'native-dist-pin.json').read_text())
  self.assertEqual(pin['source_git'],WEB);self.assertEqual(pin['pwa_reference']['version'],'53b229973a8a02e9c56b8c167194e99533fab6aeeb2f91327d36b5b590354096')
  self.assertEqual(pin['version'],'f308fe02ea165bb4cc4e63a5ff816ad07c0d6a6f1cd69e27266aa93944e3c637');self.assertEqual(pin['native_asset_bytes'],1194815)
  self.assertEqual(sha(LEGACY/'CONTROL_SHA256SUMS'),'f5150ef55b1abdc093bd120bc894b305b77a509c03cb22768877cb17116bc5d5')
  for line in (LEGACY/'CONTROL_SHA256SUMS').read_text().splitlines():
   digest,name=line.split('  ',1);self.assertEqual(sha(LEGACY/name),digest)
 def test_one_standard_c16_compile_job_and_other_workflows_excluded(self):
  wf=(ROOT/'.github/workflows/android-bootstrap-c16.yml').read_text();active='\n'.join(l for l in wf.splitlines() if not l.lstrip().startswith('#'))
  self.assertIn(f'branches: [{BRANCH}]',active);self.assertIn(f"github.ref == 'refs/heads/{BRANCH}'",active)
  self.assertIn("github.repository == 'turrope13/DALVETER-Billiard' && github.event.repository.private == false",active)
  self.assertEqual(active.count('runs-on:'),1);self.assertIn('runs-on: ubuntu-24.04',active);self.assertIn('timeout-minutes: 18',active);self.assertIn('contents: read',active);self.assertEqual(active.count('persist-credentials: false'),2);self.assertIn('package-manager-cache: false',active)
  self.assertIn('ref: ${{ github.sha }}',active);self.assertIn('ref: '+WEB,active);self.assertIn('path: exact-c16',active)
  self.assertIn('/usr/bin/python3 -I -B candidate/android-bootstrap-c16/launch.py candidate exact-c16',active)
  for token in ('workflow_dispatch','pull_request','schedule:','upload-artifact','actions/cache','secrets.','self-hosted','deploy','write:','setup-gradle','workflow_call'):
   self.assertNotIn(token,active)
  normal=(ROOT/'.github/workflows/ci.yml').read_text();self.assertIn(f'branches-ignore: [petro/android-runtime-bootstrap-c13, {BRANCH}]',normal);self.assertIn(f"github.head_ref != 'petro/android-runtime-bootstrap-c13' && github.head_ref != '{BRANCH}'",normal)
  self.assertIn('branches: [petro/android-runtime-bootstrap-c13]',(ROOT/'.github/workflows/android-bootstrap-c13.yml').read_text())
  self.assertIn('branches: [petro/android-shell-qa-c10]',(ROOT/'.github/workflows/android-diagnostic.yml').read_text())
  self.assertEqual(set(x.name for x in (ROOT/'.github/workflows').glob('*.yml')),{'ci.yml','android-diagnostic.yml','android-bootstrap-c13.yml','android-bootstrap-c16.yml'})
 def test_exact_application_and_privacy_gates(self):
  s=SCRIPT.read_text();self.assertIn(SHELL_PIN,s);self.assertIn(WEB,s);self.assertIn('stage C16_IDENTITY',s);self.assertNotIn('C9_IDENTITY',s);self.assertNotIn('4dac3d7e499655ab66a963b2f2e8fc50af32a95a',s)
  self.assertIn('"$legacy/verify_test_manifest.py"',s);self.assertIn('0a017a0e146558bc5bdb2351f6be0152b54f9b3cce4e166950f42da2d7623fe5',s)
  self.assertEqual(s.count('--write-locks --write-verification-metadata sha256'),1)
  self.assertEqual(s.count('-Pandroid.builder.sdkDownload=false'),2)
  self.assertLess(s.index('node scripts/check_c16_worker_fixture.mjs'),s.index('stage TOFU_COMPILE'))
  self.assertIn('debugRuntimeClasspath debugAndroidTestRuntimeClasspath',s);self.assertIn('TEST_APK_ASSET_BLOCKED',s)
  self.assertNotIn('git -C "$candidate" status',s)
  for forbidden in ('emit_public_dependency_receipt.py','public_inputs_gate.py','PUBLIC_PROJECTION','reviewed-deps.sha256 >','upload-artifact','connectedDebugAndroidTest','adb install','sdkmanager','--dependency-verification off','--dependency-verification lenient','GITHUB_TOKEN','secrets.'):
   self.assertNotIn(forbidden,s)
  self.assertIn('dependency_graph=NOT_EMITTED dependency_trust=NOT_APPROVED offline_replay=NOT_RUN install=NOT_RUN instrumentation_runtime=NOT_RUN physical_device=NOT_RUN',s)
 def test_packaged_test_probe_exact_bytes_and_no_extras_policy(self):
  inline=SCRIPT.read_text().split('<<\'PYCODE\'\n',1)[1].split('\nPYCODE\n',1)[0]
  fixture=ROOT/'android-shell-qa/android/app/src/androidTest/assets/runtime-probe.js'
  with tempfile.TemporaryDirectory() as d:
   p=pathlib.Path(d)/'synthetic-test.zip'
   for variant in ('good','changed','duplicate','native'):
    with warnings.catch_warnings():
     warnings.simplefilter('ignore');
     with zipfile.ZipFile(p,'w') as z:
      z.writestr('assets/runtime-probe.js',fixture.read_bytes() if variant!='changed' else b'not exact')
      if variant=='duplicate':z.writestr('assets/runtime-probe.js',fixture.read_bytes())
      if variant=='native':z.writestr('lib/invalid/x.so',b'not an ELF')
    result=subprocess.run([sys.executable,'-I','-B','-c',inline,str(p),str(fixture)],capture_output=True,timeout=10)
    self.assertEqual(result.returncode==0,variant=='good')
 def test_launcher_refuses_old_branch(self):
  env=dict(os.environ,GITHUB_ACTIONS='true',GITHUB_REPOSITORY='turrope13/DALVETER-Billiard',GITHUB_REF='refs/heads/petro/android-runtime-bootstrap-c13',DALVETER_PUBLIC_STANDARD_RUNNER_CONFIRMED='1')
  r=subprocess.run([sys.executable,'-I','-B',str(HERE/'launch.py'),'candidate','exact-c16'],env=env,capture_output=True,text=True,timeout=10)
  self.assertEqual(r.returncode,1);self.assertEqual(r.stdout,'BOOTSTRAP_BLOCKED_LAUNCHER\n');self.assertEqual(r.stderr,'')
 def test_launcher_removes_bash_startup_and_arbitrary_env(self):
  with tempfile.TemporaryDirectory() as d:
   p=pathlib.Path(d);binary=p/'realpath';binary.write_text("#!/bin/bash\nif [[ -n ${UNTRUSTED_SENTINEL:-} ]]; then echo ENV_SENTINEL; fi\nexit 41\n");binary.chmod(0o700)
   startup=p/'startup';startup.write_text("printf 'BASH_STARTUP_SENTINEL\\n'; exit 39\n")
   env=dict(os.environ,PATH=str(p)+os.pathsep+'/usr/bin:/bin',GITHUB_ACTIONS='true',GITHUB_REPOSITORY='turrope13/DALVETER-Billiard',GITHUB_REF='refs/heads/'+BRANCH,DALVETER_PUBLIC_STANDARD_RUNNER_CONFIRMED='1',BASH_ENV=str(startup),UNTRUSTED_SENTINEL='x')
   result=subprocess.run([sys.executable,'-I','-B',str(HERE/'launch.py'),'candidate','exact-c16'],env=env,cwd=d,capture_output=True,text=True,timeout=10)
   self.assertEqual(result.returncode,1);self.assertEqual(result.stdout,'BOOTSTRAP_BLOCKED_MISSING_INPUT\n');self.assertEqual(result.stderr,'')
 def test_launcher_drops_high_fd_above_reduced_limit_before_shell_child(self):
  # Entirely synthetic realpath sentinel; exits before candidate/Git/SDK.
  with tempfile.TemporaryDirectory() as d:
   p=pathlib.Path(d);binary=p/'realpath';binary.write_text("#!/bin/bash\nif (printf 'HIGH_FD_PUBLIC_SENTINEL\\n' >&64) 2>/dev/null; then exit 57; fi\nif (printf 'FD3_PUBLIC_SENTINEL\\n' >&3) 2>/dev/null; then exit 58; fi\nexit 41\n");binary.chmod(0o700)
   env=dict(os.environ,PATH=str(p)+os.pathsep+'/usr/bin:/bin',GITHUB_ACTIONS='true',GITHUB_REPOSITORY='turrope13/DALVETER-Billiard',GITHUB_REF='refs/heads/'+BRANCH,DALVETER_PUBLIC_STANDARD_RUNNER_CONFIRMED='1')
   program='import os,resource,sys; _,hard=resource.getrlimit(resource.RLIMIT_NOFILE);resource.setrlimit(resource.RLIMIT_NOFILE,(32,hard));os.execv(sys.executable,[sys.executable,"-I","-B",sys.argv[1],"candidate","exact-c16"])'
   result=subprocess.run(['bash','-c','exec 3>&1 64>&1; exec "$@"','fixture',sys.executable,'-I','-B','-c',program,str(HERE/'launch.py')],env=env,cwd=d,capture_output=True,text=True,timeout=10)
   self.assertEqual(result.returncode,1);self.assertEqual(result.stdout,'BOOTSTRAP_BLOCKED_MISSING_INPUT\n');self.assertEqual(result.stderr,'')
if __name__=='__main__':unittest.main(verbosity=2)
