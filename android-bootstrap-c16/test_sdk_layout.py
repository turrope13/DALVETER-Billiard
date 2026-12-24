"""Synthetic gate tests and exact pin mapping: no SDK executable is invoked."""
import hashlib
import pathlib
import subprocess
import tempfile
import unittest

HERE=pathlib.Path(__file__).resolve().parent
SCRIPT=(HERE/'run_bootstrap.sh').read_text()
# Isolate actual source fragment; fake filesystem only, no Git/JDK/SDK/network.
LAYOUT='stage SDK_LAYOUT\n'+SCRIPT.split('stage SDK_LAYOUT\n',1)[1].split('stage SDK_SELECTED_BYTES',1)[0]
FAILURE=SCRIPT.split('set -e\nif (( rc != 0 )); then',1)[1].split('# The only variable public data:',1)[0]
ALLOWED=('SOURCE_INVENTORY','C16_IDENTITY','TOOLCHAIN_ENV','SDK_LAYOUT','SDK_SELECTED_BYTES','ANALYZER_PATH','RUNNER_PREFLIGHT')


class SdkLayout(unittest.TestCase):
 def make(self,p,name,rev):
  root=p/'cmdline-tools'/name
  (root/'bin').mkdir(parents=True)
  f=root/'bin/apkanalyzer';f.write_text('#!/bin/sh\nexit 99\n');f.chmod(0o755)
  (root/'source.properties').write_text('Pkg.Revision='+rev+'\n')
  return root
 def run_layout(self,p):
  code='set -euo pipefail; sdk="$1"; stage(){ :; };\n'+LAYOUT
  return subprocess.run(['bash','-c',code,'fixture',str(p)],capture_output=True,text=True,timeout=10)
 def test_expected_layout_only(self):
  with tempfile.TemporaryDirectory() as d:
   p=pathlib.Path(d);self.make(p,'latest','12.0')
   self.assertEqual(self.run_layout(p).returncode,0)
 def test_numeric_directory_or_wrong_revision_or_symlink_rejected(self):
  with tempfile.TemporaryDirectory() as d:
   p=pathlib.Path(d);n=self.make(p,'12.0','12.0')
   self.assertNotEqual(self.run_layout(p).returncode,0)
   (p/'cmdline-tools/latest').symlink_to(n,target_is_directory=True)
   self.assertNotEqual(self.run_layout(p).returncode,0)
   (p/'cmdline-tools/latest').unlink()
   a=self.make(p,'latest','13.0')
   self.assertNotEqual(self.run_layout(p).returncode,0)
   (a/'source.properties').write_text('Pkg.Revision=12.0\n')
   (a/'bin/apkanalyzer').rename(a/'bin/elsewhere')
   self.assertNotEqual(self.run_layout(p).returncode,0)
 def test_all_73_byte_pins_exactly_preserved_with_location_only(self):
  new=(HERE.parent/'android-bootstrap-c13'/'SDK_SELECTED_SHA256SUMS').read_bytes()
  self.assertEqual(len(new.splitlines()),73)
  self.assertEqual(new.count(b'  cmdline-tools/latest/'),66)
  self.assertNotIn(b'  cmdline-tools/12.0/',new)
  original=new.replace(b'  cmdline-tools/latest/',b'  cmdline-tools/12.0/')
  self.assertEqual(hashlib.sha256(original).hexdigest(),'6f21e14ea974f0798494708f7ee4eebf01bc145e8ac0bdb6271067f95bf67eda')
 def test_fixed_substage_allowlist_and_unknown_refused(self):
  code='set -e; work="$1"; rc=1;\nif (( rc != 0 )); then'+FAILURE
  with tempfile.TemporaryDirectory() as d:
   p=pathlib.Path(d)
   for label in (*ALLOWED,'PRIVATE_TEXT_SENTINEL','/secret/path'):
    (p/'stage').write_text(label+'\n')
    r=subprocess.run(['bash','-c',code,'fixture',str(p)],capture_output=True,text=True,timeout=10)
    self.assertEqual(r.returncode,1)
    expected=label if label in ALLOWED else 'UNKNOWN'
    self.assertEqual(r.stdout.strip(),f'BOOTSTRAP_BLOCKED_OR_FAILED stage={expected} exit=1')
    self.assertEqual(r.stderr,'')

if __name__=='__main__':unittest.main(verbosity=2)
