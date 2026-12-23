"""Conservative packaged test APK manifest allowlist; no arbitrary attrs/nodes.
Unknown AGP/dependency contributions stop compile-only package acceptance and
must be reviewed against actual decoded XML separately; never echo raw XML.
"""
import sys
import xml.etree.ElementTree as ET

A='{http://schemas.android.com/apk/res/android}'
TARGET='ru.dalveter.billiard.qa'


def require(ok):
    if not ok: raise ValueError('test manifest requires independent review')


def attrs(node, allowed, required=()):
    require(set(required)<=node.attrib.keys() and set(node.attrib)<=allowed.keys())
    require(all(v in allowed[k] for k,v in node.attrib.items()))
    require(not (node.text or '').strip())


def leaf(node, tag, allowed, required=()):
    require(node.tag==tag and len(node)==0)
    attrs(node,allowed,required)


def check(t):
    require(t.tag=='manifest')
    # Optional standard packaged version/SDK attributes only; unknown values
    # are not inferred from arbitrary manifest text.
    root_attrs={'package':{TARGET+'.runtime'},A+'versionCode':{'1','0x1'},
                A+'versionName':{'1.0','0.1.0-android-shell-qa'},
                A+'compileSdkVersion':{'36','0x24'},
                A+'compileSdkVersionCodename':{'16','Baklava'},
                'platformBuildVersionCode':{'36','0x24'},'platformBuildVersionName':{'16','Baklava'}}
    attrs(t,root_attrs,('package',))
    require(len(t)==3 and sorted(x.tag for x in t)==['application','instrumentation','uses-sdk'])
    sdk=t.find('uses-sdk')
    leaf(sdk,'uses-sdk',{A+'minSdkVersion':{'24','0x18'},A+'targetSdkVersion':{'36','0x24'}},
         (A+'minSdkVersion',A+'targetSdkVersion'))
    ins=t.find('instrumentation')
    leaf(ins,'instrumentation',{A+'name':{TARGET+'.runtime.QaRuntimeInstrumentation'},
          A+'targetPackage':{TARGET},A+'functionalTest':{'false'},A+'handleProfiling':{'false'},
          A+'label':{'Tests for '+TARGET}},(A+'name',A+'targetPackage',A+'functionalTest',A+'handleProfiling',A+'label'))
    app=t.find('application')
    # Explicit test source overlay must survive merging. Disable backup and
    # cleartext even if an SDK default would otherwise permit them.
    required_app={A+'debuggable':{'true'},A+'allowBackup':{'false'},A+'fullBackupContent':{'false'},A+'usesCleartextTraffic':{'false'}}
    attrs(app,{**required_app,A+'testOnly':{'true'},A+'hasCode':{'true'},A+'extractNativeLibs':{'false'}},required_app)
    # Exact AGP 8.13.2 builder template includes this one platform runner
    # library with no additional attributes. Actual APK remains unobserved.
    require(len(app)==1)
    leaf(app[0],'uses-library',{A+'name':{'android.test.runner'}},(A+'name',))
    require(all(not (node.tail or '').strip() for node in t.iter()))


if __name__=='__main__':
    try:
        check(ET.parse(sys.argv[1]).getroot())
    except Exception:
        raise SystemExit('TEST_APK_MANIFEST_BLOCKED')
    print('TEST_APK_MANIFEST_PASS')
