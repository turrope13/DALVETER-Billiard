"""Independent host gate: immutable staging and source/manifest audit, no APK fabrication."""
import json,shutil,tempfile,unittest,sys,xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile
sys.dont_write_bytecode=True
from stage_native_assets import ROOT,verify_web_sources,verify_dist,generated_outputs,stage,verify_stage,existing_verifier,verify_native_js
from verify_apk_assets import verify as verify_archive
WEB=ROOT/'web-work';ANDROID=ROOT/'android'
A='{http://schemas.android.com/apk/res/android}'
class ShellPreflight(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  cls.pin=verify_web_sources(WEB);cls.native=verify_dist(WEB,cls.pin);cls.expected,cls.report=generated_outputs(cls.native,cls.pin)
 def copy_web(self,fn):
  with tempfile.TemporaryDirectory() as d:
   root=Path(d)/'web';shutil.copytree(WEB,root,ignore=shutil.ignore_patterns('node_modules','dist-pwa'))
   fn(root)
 def invalid(self,fn,source=False):
  def check(w):
   fn(w)
   with self.assertRaises((ValueError,FileNotFoundError)):
    if source:verify_web_sources(w)
    else:verify_dist(w,verify_web_sources(w))
  self.copy_web(check)
 def test_exact_native_flavor(self):
  self.assertEqual(len(self.native),13);self.assertEqual(sum(len(b) for b,_ in self.native.values()),1194815);self.assertNotIn('sw.js',self.native);self.assertNotIn('offline-assets.json',self.native)
  self.assertNotIn('assets/billiard/sw.js',self.expected);self.assertNotIn('assets/billiard/offline-assets.json',self.expected)
 def test_native_download_instructions_and_pwa_bridge_are_rejected(self):
  js=[b for n,(b,m) in self.native.items() if m=='text/javascript'];verify_native_js(js)
  for marker in ('Скачать профиль','В меню скачайте профиль сессии','Текущий профиль можно скачать','serviceWorker.register','dalveter-billiard-saved-profile.json'):
   with self.assertRaises(ValueError):verify_native_js([*js,marker.encode('utf-8')])
  with self.assertRaises(ValueError):verify_native_js([b'not actual native js'])
 def test_unchanged_pwa_reference(self):
  p=self.pin['pwa_reference'];files=existing_verifier(WEB)(WEB/'dist-pwa',p['version'],p['manifest_sha256'],p['sw_sha256'])
  self.assertEqual(len(files)-1,15)
 def test_mutated_src(self):self.invalid(lambda w:(w/'src/main.tsx').write_bytes(b'changed'),True)
 def test_extra_env(self):self.invalid(lambda w:(w/'.env.android').write_bytes(b'VITE_TEST=1'),True)
 def test_extra_source(self):self.invalid(lambda w:(w/'src/malicious.ts').write_bytes(b'x'),True)
 def test_extra_source_directory(self):self.invalid(lambda w:(w/'src/extra').mkdir(),True)
 def test_missing_worker(self):self.invalid(lambda w:next((w/'dist-android/assets').glob('ai-safety.worker-*.js')).unlink())
 def test_mutated_dist(self):self.invalid(lambda w:(w/'dist-android/index.html').write_bytes(b'changed'))
 def test_extra_dist(self):self.invalid(lambda w:(w/'dist-android/other.js').write_bytes(b'other'))
 def test_extra_dist_directory(self):self.invalid(lambda w:(w/'dist-android/extra').mkdir())
 def test_symlink_dist(self):
  def fn(w):p=w/'dist-android/index.html';p.unlink();p.symlink_to(WEB/'dist-android/index.html')
  self.invalid(fn)
 def test_pwa_rejected_as_native(self):
  def fn(w):shutil.rmtree(w/'dist-android');shutil.copytree(WEB/'dist-pwa',w/'dist-android')
  self.invalid(fn)
 def test_stage_deterministic_exact_repeat(self):
  with tempfile.TemporaryDirectory() as d:
   a,b=Path(d)/'a',Path(d)/'b';stage(a,self.expected);stage(b,self.expected);stage(a,self.expected)
   for name,blob in self.expected.items():self.assertEqual((a/name).read_bytes(),(b/name).read_bytes());self.assertEqual((a/name).read_bytes(),blob)
 def test_existing_stage_mutation_blocks(self):
  with tempfile.TemporaryDirectory() as d:
   a=Path(d)/'a';stage(a,self.expected);p=a/'assets/billiard/index.html';p.write_bytes(b'changed')
   with self.assertRaises(ValueError):stage(a,self.expected)
   self.assertEqual(p.read_bytes(),b'changed')
 def test_gradle_precreated_empty_dir_never_healed(self):
  with tempfile.TemporaryDirectory() as d:
   old=Path(d)/'app/build/generated/verifiedWeb';old.mkdir(parents=True)
   with self.assertRaisesRegex(ValueError,'missing=15 extra=0'):
    stage(old,self.expected)
   with self.assertRaisesRegex(ValueError,'missing=15 extra=0'):
    verify_stage(old,self.expected)
   self.assertEqual(list(old.iterdir()),[])
 def test_external_stage_ignores_gradle_output_lifecycle(self):
  with tempfile.TemporaryDirectory() as d:
   root=Path(d);old=root/'android/app/build/generated/verifiedWeb';old.mkdir(parents=True)
   pre=root/'.verified-native-web';stage(pre,self.expected);verify_stage(pre,self.expected)
   self.assertEqual(list(old.iterdir()),[])
   shutil.rmtree(root/'android/app/build');verify_stage(pre,self.expected)
   self.assertEqual((pre/'receipt.json').read_bytes(),self.expected['receipt.json'])
 def test_verify_only_missing_does_not_create(self):
  with tempfile.TemporaryDirectory() as d:
   pre=Path(d)/'.verified-native-web'
   with self.assertRaisesRegex(ValueError,'missing or not a regular directory'):verify_stage(pre,self.expected)
   self.assertFalse(pre.exists())
 def test_verify_only_missing_file_does_not_repair(self):
  with tempfile.TemporaryDirectory() as d:
   pre=Path(d)/'.verified-native-web';stage(pre,self.expected);target=pre/'receipt.json';target.unlink()
   with self.assertRaisesRegex(ValueError,r"missing=1 extra=0.*known_missing=\['receipt.json'\]"):verify_stage(pre,self.expected)
   self.assertFalse(target.exists())
 def test_verify_only_extra_and_mutation_do_not_repair(self):
  with tempfile.TemporaryDirectory() as d:
   pre=Path(d)/'.verified-native-web';stage(pre,self.expected)
   target=pre/'assets/billiard/index.html';target.write_bytes(b'changed');extra=pre/'unexpected';extra.write_bytes(b'other')
   with self.assertRaisesRegex(ValueError,'missing=0 extra=1.*changed=1.*known_changed=') as exc:verify_stage(pre,self.expected)
   self.assertNotIn('unexpected',str(exc.exception));self.assertEqual(target.read_bytes(),b'changed');self.assertEqual(extra.read_bytes(),b'other')
 def test_gradle_verifier_only_consumes_external_input(self):
  s=(ANDROID/'app/build.gradle').read_text();self.assertIn("new File(candidate, '.verified-native-web')",s);self.assertIn('inputs.dir staged',s);self.assertIn("'--verify-only'",s);self.assertIn("tasks.register('verifyPreparedWeb', Exec)",s);self.assertNotIn('outputs.dir',s);self.assertNotIn("layout.buildDirectory.dir('generated/verifiedWeb')",s)
 def test_source_manifest_no_permissions_no_providers(self):
  root=ET.parse(ANDROID/'app/src/main/AndroidManifest.xml').getroot();self.assertEqual(root.findall('uses-permission'),[]);app=root.find('application');self.assertEqual(app.get(A+'usesCleartextTraffic'),'false');self.assertEqual(app.get(A+'allowBackup'),'false');self.assertEqual(len(app.findall('activity')),1);self.assertEqual(app.find('activity').get(A+'exported'),'true');self.assertEqual(app.findall('provider')+app.findall('service')+app.findall('receiver'),[])
 def test_single_lifecycle_aware_back_callback(self):
  s=(ANDROID/'app/src/main/java/ru/dalveter/billiard/qa/MainActivity.java').read_text()
  self.assertIn('extends ComponentActivity',s)
  self.assertEqual(s.count('getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true)'),1)
  self.assertIn('@Override public void handleOnBackPressed() { confirmExit(); }',s)
  self.assertNotIn('public void onBackPressed()',s);self.assertNotIn('class Back33',s);self.assertNotIn('backUnregister',s)
  self.assertIn('if (destroyed || isFinishing() || backDialog != null && backDialog.isShowing()) return;',s)
  self.assertIn('.setMessage("Незавершённая партия не сохраняется.")',s)
  self.assertIn('.setNegativeButton("Остаться", (d, which) -> {})',s)
  self.assertIn('.setPositiveButton("Закрыть", (d, which) -> finish()).create()',s)
  self.assertIn('if (backDialog != null) backDialog.dismiss();',s)
  app=ET.parse(ANDROID/'app/src/main/AndroidManifest.xml').getroot().find('application')
  self.assertEqual(app.get(A+'enableOnBackInvokedCallback'),'true')
 def test_back_dependency_exact_narrow_optional_exclusion(self):
  s=(ANDROID/'app/build.gradle').read_text()
  self.assertIn("implementation('androidx.activity:activity:1.11.0')",s);self.assertIn("implementation('androidx.webkit:webkit:1.18.0')",s)
  self.assertEqual(s.count("exclude group: 'androidx.profileinstaller', module: 'profileinstaller'"),2)
  self.assertEqual(s.count('exclude group:'),2)
  for marker in ('minSdk 24','compileSdk 36','targetSdk 36','lint { abortOnError true }'):
   self.assertIn(marker,s)
  self.assertNotIn('disable ',s);self.assertNotIn('resolutionStrategy',s)
 def test_real_inspector_uses_decoded_packaged_manifest_before_asset_acceptance(self):
  s=(ROOT/'scripts/inspect_debug_apk.sh').read_text()
  read=s.index('"$analyzer" manifest print "$apk" > "$manifest"')
  policy=s.index('python3 -B "$here/scripts/verify_merged_manifest.py" "$manifest"')
  verify_assets=s.index('python3 -B "$here/scripts/verify_apk_assets.py"')
  self.assertLess(read,policy);self.assertLess(policy,verify_assets)
 def test_source_no_js_or_file_bridge(self):
  s=(ANDROID/'app/src/main/java/ru/dalveter/billiard/qa/MainActivity.java').read_text();self.assertNotIn('addJavascriptInterface(',s);self.assertNotIn('evaluateJavascript(',s);self.assertNotIn('addWebMessageListener(',s);self.assertNotIn('startActivity(',s);self.assertIn('setAllowFileAccess(false)',s);self.assertIn('setAllowContentAccess(false)',s);self.assertIn('setHttpAllowed(false)',s);self.assertIn('loader.shouldInterceptRequest(uri)',s);self.assertIn('w.loadUrl(LocalRoute.ENTRY)',s)
 def archive_case(self,extra=None,mutate=None):
  with tempfile.TemporaryDirectory() as d:
   path=Path(d)/'small-host-archive-fixture.zip';rec=Path(d)/'receipt.json';rec.write_bytes(self.expected['receipt.json'])
   with ZipFile(path,'w') as z:
    for name,b in self.expected.items():
     if name.startswith('assets/'):z.writestr(name,b'bad' if name==mutate else b)
    if extra:z.writestr(extra,b'unexpected')
   return verify_archive(path,rec)
 def test_archive_payload_only(self):self.assertEqual(self.archive_case()['verified_entries'],13)
 def test_archive_rejects_sw_extra(self):
  with self.assertRaises(ValueError):self.archive_case(extra='assets/billiard/sw.js')
 def test_archive_rejects_mutated_asset(self):
  with self.assertRaises(ValueError):self.archive_case(mutate='assets/billiard/index.html')
if __name__=='__main__':unittest.main(verbosity=2)
