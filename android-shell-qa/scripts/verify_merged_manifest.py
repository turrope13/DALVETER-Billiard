"""Validate apkanalyzer's decoded, packaged Android QA manifest (not source XML)."""
import sys
import xml.etree.ElementTree as ET

A = '{http://schemas.android.com/apk/res/android}'
PACKAGE = 'ru.dalveter.billiard.qa'
SIGNATURE = PACKAGE + '.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'
COMPONENTS = {'activity', 'activity-alias', 'service', 'receiver', 'provider'}


def require(ok, message):
    if not ok:
        raise ValueError('Merged-manifest gate: ' + message)


def leaf(node, tag, attrs):
    return node.tag == tag and node.attrib == attrs and len(node) == 0


def check(root):
    apps = root.findall('application')
    require(root.tag == 'manifest' and root.get('package') == PACKAGE and len(apps) == 1,
            'unexpected application identity/count')
    app = apps[0]
    permissions = [p for p in root if p.tag.startswith(('permission', 'uses-permission'))]
    components = [p for p in app if p.tag in COMPONENTS]
    # Emit actual attributes AND subtree (including startup initializer metadata)
    # before deciding. Never auto-approve a new provider on matching class alone.
    for p in permissions + components:
        print('packaged manifest node:', ET.tostring(p, encoding='unicode').strip(), flush=True)
    require(len(permissions) == 2 and
            any(leaf(p, 'permission', {A+'name': SIGNATURE, A+'protectionLevel': '0x2'})
                for p in permissions) and
            any(leaf(p, 'uses-permission', {A+'name': SIGNATURE}) for p in permissions),
            'expected only exact own signature declaration + use, without modifiers')
    for key, value in {'debuggable': 'true', 'allowBackup': 'false', 'fullBackupContent': 'false',
                       'usesCleartextTraffic': 'false', 'enableOnBackInvokedCallback': 'true'}.items():
        require(app.get(A+key) == value, 'unexpected application field ' + key)
    require(len(components) == 1 and components[0].tag == 'activity' and
            components[0].get(A+'name') == PACKAGE + '.MainActivity' and
            components[0].get(A+'exported') == 'true', 'expected only exported MainActivity')
    filters = components[0].findall('intent-filter')
    require(len(filters) == 1 and len(filters[0]) == 2 and
            any(leaf(p, 'action', {A+'name': 'android.intent.action.MAIN'}) for p in filters[0]) and
            any(leaf(p, 'category', {A+'name': 'android.intent.category.LAUNCHER'}) for p in filters[0]),
            'expected only MAIN/LAUNCHER intent filter')


if __name__ == '__main__':
    check(ET.parse(sys.argv[1]).getroot())
    print('PACKAGED_MANIFEST_GATE_PASS')
