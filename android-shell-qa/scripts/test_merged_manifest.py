"""Host tests for the same decoded-manifest policy used by real APK inspection."""
import contextlib
import io
import unittest
import xml.etree.ElementTree as ET

from verify_merged_manifest import check

A = '{http://schemas.android.com/apk/res/android}'
PKG = 'ru.dalveter.billiard.qa'
PERM = f'{PKG}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'
FIXTURE = f"""<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="{PKG}">
<permission android:name="{PERM}" android:protectionLevel="0x2"/>
<uses-permission android:name="{PERM}"/>
<application android:debuggable="true" android:allowBackup="false" android:fullBackupContent="false"
 android:usesCleartextTraffic="false" android:enableOnBackInvokedCallback="true">
 <activity android:name="{PKG}.MainActivity" android:exported="true">
  <intent-filter><action android:name="android.intent.action.MAIN"/>
   <category android:name="android.intent.category.LAUNCHER"/></intent-filter>
 </activity>
</application></manifest>"""


def add(parent, tag, **attrs):
    return ET.SubElement(parent, tag, {A + k: v for k, v in attrs.items()})


class MergedManifest(unittest.TestCase):
    def setUp(self):
        self.root = ET.fromstring(FIXTURE)
        self.app = self.root.find('application')
        self.output = io.StringIO()

    def run_policy(self):
        with contextlib.redirect_stdout(self.output):
            check(self.root)

    def rejected(self):
        with self.assertRaises((ValueError, AssertionError)):
            self.run_policy()

    def test_exact_reviewed_pair_and_single_launcher(self):
        self.run_policy()

    def test_no_internet_or_other_permissions(self):
        for tag, name in [('uses-permission', 'android.permission.INTERNET'),
                          ('uses-permission-sdk-23', 'android.permission.ACCESS_FINE_LOCATION'),
                          ('permission', 'another.permission'), ('permission-tree', 'another.tree'),
                          ('permission-group', 'another.group')]:
            with self.subTest(tag=tag):
                node = add(self.root, tag, name=name)
                self.rejected()
                self.root.remove(node)

    def test_signature_pair_no_new_attributes_names_or_children(self):
        for tag, attr, val in [('permission', 'protectionLevel', '0x1'),
                               ('permission', 'protectionLevel', '0x12'),
                               ('permission', 'name', PKG + '.OTHER'),
                               ('uses-permission', 'name', PKG + '.OTHER'),
                               ('permission', 'permissionGroup', 'other.group'),
                               ('uses-permission', 'maxSdkVersion', '32')]:
            with self.subTest(tag=tag, attr=attr, val=val):
                node = self.root.find(tag)
                prev = dict(node.attrib)
                node.set(A + attr, val)
                self.rejected()
                node.attrib = prev
        for tag in ('permission', 'uses-permission'):
            node = self.root.find(tag)
            child = add(node, 'meta-data', name='x', value='y')
            self.rejected()
            node.remove(child)

    def test_neither_missing_nor_duplicate_half_of_pair(self):
        for tag in ('permission', 'uses-permission'):
            with self.subTest(tag=tag):
                node = self.root.find(tag)
                self.root.remove(node)
                self.rejected()
                self.root.extend([node, node])
                self.rejected()
                self.root.remove(node)

    def test_required_application_flags(self):
        for field in ('allowBackup', 'fullBackupContent', 'usesCleartextTraffic',
                      'enableOnBackInvokedCallback', 'debuggable'):
            key = A + field
            with self.subTest(field=field):
                old = self.app.get(key)
                self.app.set(key, 'true' if old == 'false' else 'false')
                self.rejected()
                self.app.set(key, old)

    def test_only_reviewed_launcher(self):
        for tag in ('service', 'activity-alias', 'activity', 'receiver', 'provider'):
            with self.subTest(tag=tag):
                node = add(self.app, tag, name='extra.component', exported='false')
                self.rejected()
                self.app.remove(node)
        self.app.find('activity/intent-filter/action').set(A+'name', 'another.action')
        self.rejected()

    def test_unreviewed_provider_metadata_printed_and_rejected(self):
        provider = add(self.app, 'provider', name='androidx.startup.InitializationProvider',
                       exported='false', authorities=PKG + '.androidx-startup')
        add(provider, 'meta-data', name='review.this.Initializer', value='androidx.startup')
        self.rejected()
        self.assertIn('review.this.Initializer', self.output.getvalue())
        self.assertIn('androidx.startup', self.output.getvalue())

    def test_old_profile_receiver_still_rejected(self):
        add(self.app, 'receiver', name='androidx.profileinstaller.ProfileInstallReceiver',
            exported='true', permission='android.permission.DUMP')
        self.rejected()


if __name__ == '__main__':
    unittest.main(verbosity=2)
