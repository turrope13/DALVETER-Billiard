import unittest
import xml.etree.ElementTree as ET
from verify_test_manifest import check, A, TARGET
FIX=f'<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="{TARGET}.runtime"><uses-sdk android:minSdkVersion="24" android:targetSdkVersion="36"/><application android:debuggable="true" android:allowBackup="false" android:fullBackupContent="false" android:usesCleartextTraffic="false"><uses-library android:name="android.test.runner"/></application><instrumentation android:name="{TARGET}.runtime.QaRuntimeInstrumentation" android:targetPackage="{TARGET}" android:functionalTest="false" android:handleProfiling="false" android:label="Tests for {TARGET}"/></manifest>'

class TestPackagedManifest(unittest.TestCase):
 def test_expected(self):
  t=ET.fromstring(FIX);check(t)
  app=t.find('application')
  app.set(A+'testOnly','true');app.set(A+'hasCode','true')
  t.find('instrumentation').set(A+'label','Tests for '+TARGET)
  t.find('instrumentation').set(A+'functionalTest','false')
  t.find('instrumentation').set(A+'handleProfiling','false')
  check(t)
 def test_permission_queries_and_extra_component_rejected(self):
  for tag in ('uses-permission','permission','permission-group','queries','uses-feature'):
   t=ET.fromstring(FIX);ET.SubElement(t,tag,{A+'name':'another'})
   with self.assertRaises(ValueError):check(t)
  for tag in ('activity','activity-alias','service','receiver','provider','meta-data','profileable'):
   t=ET.fromstring(FIX);ET.SubElement(t.find('application'),tag,{A+'name':'another',A+'exported':'false'})
   with self.assertRaises(ValueError):check(t)
 def test_wrong_runner_or_target_rejected(self):
  for attr in ('name','targetPackage'):
   t=ET.fromstring(FIX);t.find('instrumentation').set(A+attr,'another')
   with self.assertRaises(ValueError):check(t)
 def test_target_processes_and_arbitrary_attributes_rejected(self):
  for node,attr,value in [('instrumentation','targetProcesses','*'),('instrumentation','functionalTest','true'),
       ('instrumentation','handleProfiling','true'),('instrumentation','label','unknown'),('application','name','UnknownApp'),
       ('application','process',':other'),('application','appComponentFactory','UnknownFactory'),
       ('uses-sdk','maxSdkVersion','35')]:
   with self.subTest(node=node,attr=attr):
    t=ET.fromstring(FIX);t.find(node).set(A+attr,value)
    with self.assertRaises(ValueError):check(t)
  t=ET.fromstring(FIX);t.set('unexpected','arbitrary')
  with self.assertRaises(ValueError):check(t)
 def test_backup_cleartext_missing_or_true_rejected(self):
  for key in ('allowBackup','fullBackupContent','usesCleartextTraffic'):
   for val in (None,'true'):
    t=ET.fromstring(FIX);app=t.find('application')
    if val is None:del app.attrib[A+key]
    else:app.set(A+key,val)
    with self.assertRaises(ValueError):check(t)
 def test_sdk_and_library_exact(self):
  t=ET.fromstring(FIX);t.find('uses-sdk').set(A+'targetSdkVersion','35')
  with self.assertRaises(ValueError):check(t)
  t=ET.fromstring(FIX);ET.SubElement(t.find('application'),'uses-library',{A+'name':'unreviewed'})
  with self.assertRaises(ValueError):check(t)
  t=ET.fromstring(FIX);t.find('application').remove(t.find('.//uses-library'))
  with self.assertRaises(ValueError):check(t)
  t=ET.fromstring(FIX);t.find('.//uses-library').set(A+'required','false')
  with self.assertRaises(ValueError):check(t)
  for attr in ('label','handleProfiling','functionalTest'):
   t=ET.fromstring(FIX);del t.find('instrumentation').attrib[A+attr]
   with self.assertRaises(ValueError):check(t)
 def test_no_nested_instrumentation_or_extra_root(self):
  t=ET.fromstring(FIX);ET.SubElement(t.find('instrumentation'),'meta-data',{A+'name':'extra'})
  with self.assertRaises(ValueError):check(t)
  t=ET.fromstring(FIX);t.append(ET.fromstring(ET.tostring(t.find('application'))))
  with self.assertRaises(ValueError):check(t)

if __name__=='__main__':unittest.main(verbosity=2)
