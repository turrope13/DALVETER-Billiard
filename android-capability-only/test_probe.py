"""Synthetic host fixtures only: no real KVM, emulator, namespace, network or CI."""
from pathlib import Path
import json,os,stat,subprocess,sys,tempfile,types,unittest
from unittest.mock import patch,call
import probe as p
HERE=Path(__file__).resolve().parent
ROOT=HERE.parent

def package(root,id,rev,extras=''):
    root.mkdir(parents=True,exist_ok=True)
    (root/'source.properties').write_text('Pkg.Revision='+rev+'\n'+extras)
    fields=''.join(f'<{tag}>{v}</{tag}>' for tag,v in zip(('major','minor','micro'),rev.split('.')))
    (root/'package.xml').write_text(f'<repository><localPackage path="{id}"><revision>{fields}</revision></localPackage></repository>')

class Kvm(unittest.TestCase):
 def test_actual_rdwronly_api_query_mocked(self):
  fake=types.SimpleNamespace(st_mode=stat.S_IFCHR|0o660,st_dev=1,st_ino=2,st_rdev=3)
  with patch.object(p.os,'lstat',return_value=fake),patch.object(p.os,'open',return_value=9) as op,patch.object(p.os,'fstat',return_value=fake),patch.object(p.os,'close') as cl,patch.object(p.fcntl,'ioctl',return_value=12) as iq:
   self.assertEqual(p.inspect_kvm(),{'character_device':True,'rw_open':True,'api12':True});op.assert_called_once_with('/dev/kvm',os.O_RDWR|os.O_NOFOLLOW|os.O_CLOEXEC);iq.assert_called_once_with(9,0xAE00);cl.assert_called_once_with(9)
 def test_absence_nonchar_access_denied_and_bad_api(self):
  with patch.object(p.os,'lstat',side_effect=FileNotFoundError): self.assertEqual(p.inspect_kvm(),{'character_device':False,'rw_open':False,'api12':False})
  fake=types.SimpleNamespace(st_mode=stat.S_IFREG|0o600)
  with patch.object(p.os,'lstat',return_value=fake),patch.object(p.os,'open') as op:self.assertFalse(p.inspect_kvm()['character_device']);op.assert_not_called()
  fake=types.SimpleNamespace(st_mode=stat.S_IFCHR|0o600,st_dev=1,st_ino=2,st_rdev=3)
  with patch.object(p.os,'lstat',return_value=fake),patch.object(p.os,'open',side_effect=PermissionError):self.assertEqual(p.inspect_kvm(),{'character_device':True,'rw_open':False,'api12':False})
  with patch.object(p.os,'lstat',return_value=fake),patch.object(p.os,'open',return_value=9),patch.object(p.os,'fstat',return_value=fake),patch.object(p.os,'close'),patch.object(p.fcntl,'ioctl',return_value=11):self.assertEqual(p.inspect_kvm(),{'character_device':True,'rw_open':True,'api12':False})
 def test_changed_device_rejected_before_ioctl(self):
  a=types.SimpleNamespace(st_mode=stat.S_IFCHR|0o660,st_dev=1,st_ino=2,st_rdev=3);b=types.SimpleNamespace(st_mode=stat.S_IFCHR|0o660,st_dev=1,st_ino=4,st_rdev=3)
  with patch.object(p.os,'lstat',return_value=a),patch.object(p.os,'open',return_value=9),patch.object(p.os,'fstat',return_value=b),patch.object(p.os,'close'),patch.object(p.fcntl,'ioctl') as iq:self.assertFalse(p.inspect_kvm()['rw_open']);iq.assert_not_called()

class Metadata(unittest.TestCase):
 def test_exact_emulator_identity(self):
  with tempfile.TemporaryDirectory() as d:
   r=Path(d);self.assertEqual(p.inspect_emulator(r)['status'],'ABSENT');package(r/'emulator','emulator','36.4.10');exe=r/'emulator/emulator';exe.write_text('SYNTHETIC NEVER EXECUTED');exe.chmod(0o700)
   self.assertEqual(p.inspect_emulator(r),{'status':'RUNNER_METADATA_MATCH','version':'36.4.10','executable':True})
   (r/'emulator/package.xml').write_text('<repository><localPackage path="other"><revision><major>36</major><minor>4</minor><micro>10</micro></revision></localPackage></repository>')
   self.assertEqual(p.inspect_emulator(r)['status'],'INCOMPLETE_OR_UNREVIEWED')
 def test_symlink_and_injection_rejected(self):
  with tempfile.TemporaryDirectory() as d:
   r=Path(d);package(r/'emulator','emulator','36.4.10');exe=r/'emulator/emulator';exe.symlink_to('/bin/true');self.assertEqual(p.inspect_emulator(r)['status'],'INCOMPLETE_OR_UNREVIEWED')
   exe.unlink();exe.write_text('SYNTHETIC NEVER EXECUTED');exe.chmod(0o700)
   for v in ('36.4.10\nPkg.Revision=36.4.11','36.4.10 TOKEN=sentinel','36.04.10','36.4.10rc1','9999.1'):
    (r/'emulator/source.properties').write_text('Pkg.Revision='+v+'\n');self.assertIsNone(p.inspect_emulator(r)['version'])
   (r/'emulator/source.properties').write_text('Pkg.Revision=36.4.10\n');(r/'emulator/package.xml').write_text('<!DOCTYPE x [<!ENTITY x "TOKEN">]><repository/>');self.assertIsNone(p.inspect_emulator(r)['version'])
 def test_fixed_target_image_identity_revisions_and_required_files(self):
  with tempfile.TemporaryDirectory() as d:
   r=Path(d);q=r/'system-images/android-35/default/x86_64';self.assertEqual(p.inspect_image(r,35,'default')['status'],'ABSENT')
   package(q,'system-images;android-35;default;x86_64','2','AndroidVersion.ApiLevel=35\nSystemImage.TagId=default\nSystemImage.Abi=x86_64\n')
   p0=p.inspect_image(r,35,'default');self.assertEqual(p0['status'],'RUNNER_METADATA_MATCH');self.assertEqual(p0['revision'],'2');self.assertFalse(p0['core_files_present'])
   for name in ('system.img','ramdisk.img','vendor.img','userdata.img','kernel-ranchu'): (q/name).write_text('SYNTHETIC IMAGE FILE; NEVER USED')
   self.assertTrue(p.inspect_image(r,35,'default')['core_files_present']);self.assertEqual(p.inspect_image(r,36,'default')['status'],'ABSENT')
   (q/'source.properties').write_text('Pkg.Revision=2\nAndroidVersion.ApiLevel=35\nSystemImage.TagId=default\nSystemImage.Abi=arm64-v8a\n');self.assertEqual(p.inspect_image(r,35,'default')['status'],'INCOMPLETE_OR_UNREVIEWED')
 def test_other_image_names_never_emitted(self):
  with tempfile.TemporaryDirectory() as d:
   r=Path(d);(r/'system-images/android-35/UNKNOWN_SENTINEL/x86_64').mkdir(parents=True);(r/'system-images/android-36/google_apis/x86_64').mkdir(parents=True);(r/'system-images/android-35/other/arm64-v8a').mkdir(parents=True)
   self.assertEqual(p.other_target_count(r),(1,False))
 def test_numeric_version_bounds(self):
  for v in ('1','12.0','36.4.10'):self.assertEqual(p.version(v),v)
  for v in ('',None,'01','1.2.3.4','-1','1e9','36.4.10 rc1','SECRET','1000'):
   with self.assertRaises(p.Blocked):p.version(v)
  self.assertEqual(p.runner_version('20261129.29.1'),'20261129.29.1');self.assertIsNone(p.runner_version('SECRET'))

class Isolation(unittest.TestCase):
 def test_route_proof_only_loopback_empty_tables(self):
  good=[{'ifname':'lo','flags':['LOOPBACK']}];p.route_proof(good,[],[])
  for bad in ([],[{'ifname':'lo','flags':[]}],good+[{'ifname':'eth0','flags':['UP']}]):
   with self.assertRaises(p.Blocked):p.route_proof(bad,[],[])
  for bad in ([{'dst':'default','dev':'eth0'}],[{'dst':'127.0.0.0/8','dev':'lo'}],None,{}):
   with self.assertRaises(p.Blocked):p.route_proof(good,bad,[])
 def test_accel_output_exact_numeric_zero_and_known_kvm_line(self):
  ok=b'accel:\n0\nKVM (version 12) is installed and usable.\naccel\n';self.assertTrue(p.accel_output(ok));self.assertTrue(p.accel_output(ok.replace(b'\n',b'\r\n')))
  for bad in (ok.replace(b'\n0\n',b'\n1\n'),ok.replace(b'KVM',b'TCG'),ok+b'PRIVATE_SENTINEL\n',ok.replace(b'0\n',b'0\x0b')):
   try:self.assertFalse(p.accel_output(bad))
   except p.Blocked:pass
 def test_child_result_validator_no_uncontrolled_strings(self):
  good={'isolated':True,'kvm_inside_api12':True,'accel':'PASS'};self.assertTrue(p.inner_valid(good))
  for v in ({**good,'isolated':False},{**good,'accel':'SENTINEL'},{**good,'extra':'SENTINEL'},{**good,'isolated':1},{**good,'kvm_inside_api12':False}):self.assertFalse(p.inner_valid(v))
  self.assertTrue(p.inner_valid({'isolated':False,'kvm_inside_api12':False,'accel':'NOT_RUN_NETNS'}));self.assertTrue(p.inner_valid({'isolated':True,'kvm_inside_api12':False,'accel':'NOT_RUN_KVM_INSIDE'}))
 def test_helper_without_scope_skips_all_tools(self):
  with patch.dict(os.environ,{},clear=True),patch.object(p.subprocess,'run') as command,patch('builtins.print') as output:
   self.assertEqual(p.namespace_child(['1','2']),0);command.assert_not_called();self.assertEqual(json.loads(output.call_args.args[0]),{'isolated':False,'kvm_inside_api12':False,'accel':'NOT_RUN_NETNS'})
 def test_namespace_success_runs_only_exact_accel_check_after_local_proof(self):
  # All commands mocked; this does not create an actual netns or execute SDK.
  good_links=b'[{"ifname":"lo","flags":["LOOPBACK"]}]';good_accel=b'accel:\n0\nKVM (version 12) is installed and usable.\naccel\n'
  for mode in ('good','outer_net','bad_routes','kvm_denied'):
   events=[]
   def run(args,**kw):
    events.append(args)
    if args==['/usr/sbin/ip','-j','link','show']:out=good_links
    elif args==['/usr/sbin/ip','-4','-j','route','show','table','all']:out=b'[]' if mode!='bad_routes' else b'[{"dst":"default"}]'
    elif args==['/usr/sbin/ip','-6','-j','route','show','table','all']:out=b'[]'
    elif args==[str(p.SDK/'emulator/emulator'),'-accel-check']:out=good_accel
    else:raise AssertionError('unexpected command')
    return types.SimpleNamespace(returncode=0,stdout=out,stderr=b'')
   with patch.dict(os.environ,{'DALVETER_CAPABILITY_NAMESPACE_CHILD':'1'},clear=True),patch.object(p.os,'getuid',return_value=1000),patch.object(p.os,'geteuid',return_value=1000),patch.object(p.os,'stat',return_value=types.SimpleNamespace(st_ino=50 if mode=='outer_net' else 51)),patch.object(p,'close_nonstdio'),patch.object(p.subprocess,'run',side_effect=run),patch.object(p,'inspect_kvm',return_value={'character_device':True,'rw_open':True,'api12':mode!='kvm_denied'}),patch.object(p,'inspect_emulator',return_value={'status':'RUNNER_METADATA_MATCH'}),patch('builtins.print') as output:
    self.assertEqual(p.namespace_child(['1000','50']),0);result=json.loads(output.call_args.args[0]);self.assertEqual(result['accel'],'PASS' if mode=='good' else ('NOT_RUN_KVM_INSIDE' if mode=='kvm_denied' else 'NOT_RUN_NETNS'))
    self.assertEqual(any(a[-1]=='-accel-check' for a in events),mode=='good')
 def test_actual_fd_closure_above_reduced_limit(self):
  program="import resource,sys,os;sys.path.insert(0,sys.argv[1]);import probe; _,h=resource.getrlimit(resource.RLIMIT_NOFILE);resource.setrlimit(resource.RLIMIT_NOFILE,(32,h));probe.close_nonstdio();\nfor fd in (3,64):\n try: os.write(fd,b'PUBLIC_SENTINEL'); raise AssertionError('open fd')\n except OSError: pass\nprint('CLOSED')"
  r=subprocess.run(['bash','-c','exec 3>&1 64>&1; exec "$@"','fixture',sys.executable,'-I','-B','-c',program,str(HERE)],capture_output=True,text=True,timeout=10);self.assertEqual(r.returncode,0);self.assertEqual(r.stdout,'CLOSED\n');self.assertEqual(r.stderr,'')
 def test_namespace_denied_outer_fallback_without_emulator(self):
  with tempfile.TemporaryDirectory() as d,patch.object(p.os,'getuid',return_value=1000),patch.object(p.subprocess,'Popen',side_effect=PermissionError) as proc:
   self.assertEqual(p.inspect_accel(Path(d)),{'isolated':False,'kvm_inside_api12':False,'accel':'NOT_RUN_NETNS'});self.assertEqual(proc.call_count,1)
   argv=proc.call_args.args[0];self.assertEqual(argv[:4],['/usr/bin/unshare','--user','--map-current-user','--net']);self.assertEqual(argv[4:7],['/usr/bin/python3','-I','-B']);self.assertNotIn('sudo',argv)
 def test_admission_exact_actual_public_push_scope(self):
  env={'GITHUB_ACTIONS':'true','GITHUB_EVENT_NAME':'push','GITHUB_REPOSITORY':p.REPO,'GITHUB_REF':p.BRANCH,'GITHUB_SHA':'a'*40,'RUNNER_OS':'Linux','RUNNER_ARCH':'X64','ImageOS':'ubuntu24','DALVETER_PUBLIC_STANDARD_RUNNER_CONFIRMED':'1'}; event={'ref':p.BRANCH,'after':'a'*40,'repository':{'full_name':p.REPO,'private':False}}
  with patch.object(p.os,'getuid',return_value=1000),patch.object(p.os,'geteuid',return_value=1000):
   p.admit(env,event)
   for key,bad in [('GITHUB_REF','refs/heads/main'),('GITHUB_EVENT_NAME','pull_request'),('GITHUB_SHA','b'*40),('RUNNER_ARCH','ARM64')]:
    with self.assertRaises(p.Blocked):p.admit({**env,key:bad},event)
   with self.assertRaises(p.Blocked):p.admit(env,{**event,'repository':{'full_name':p.REPO,'private':True}})
 def test_default_cli_unauthorized_does_not_inspect(self):
  r=subprocess.run([sys.executable,'-I','-B',str(HERE/'probe.py')],env={'PATH':'/usr/bin:/bin'},capture_output=True,text=True,timeout=10);self.assertEqual(r.returncode,1);self.assertEqual(r.stdout,'CAPABILITY_PROBE_BLOCKED\n');self.assertEqual(r.stderr,'')

class Workflow(unittest.TestCase):
 def test_branch_exact_one_readonly_job_only_checkout(self):
  wf=(ROOT/'.github/workflows/android-capability-only.yml').read_text();active='\n'.join(l for l in wf.splitlines() if not l.lstrip().startswith('#'))
  self.assertIn('branches: [petro/android-capability-only]',active);self.assertIn("github.repository == 'turrope13/DALVETER-Billiard' && github.event.repository.private == false",active);self.assertIn("github.ref == 'refs/heads/petro/android-capability-only'",active)
  self.assertEqual(active.count('runs-on:'),1);self.assertIn('runs-on: ubuntu-24.04',active);self.assertIn('contents: read',active);self.assertEqual(active.count('uses:'),1);self.assertIn('actions/checkout@08c6903cd8c0fde910a37f88322edcfb5dd907a8',active);self.assertIn('persist-credentials: false',active);self.assertIn('sparse-checkout:',active)
  for forbidden in ('workflow_dispatch','pull_request','schedule:','setup-node','setup-gradle','upload-artifact','actions/cache','secrets.','sdkmanager','adb ','sudo','curl','wget','Gradle','self-hosted'):
   self.assertNotIn(forbidden,active)
  normal=(ROOT/'.github/workflows/ci.yml').read_text();self.assertIn('petro/android-capability-only]',normal);self.assertIn("github.head_ref != 'petro/android-capability-only'",normal)
if __name__=='__main__':unittest.main(verbosity=2)
