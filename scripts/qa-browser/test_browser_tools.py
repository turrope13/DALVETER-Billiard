import hashlib
import json
import lzma
from pathlib import Path
import tempfile
import unittest

from recover_browser import verify_blob, verify_package_records, verify_runtime
from smoke_browser import verify_dist


def digest(b):
    return hashlib.sha256(b).hexdigest()


class ArtifactTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)

    def test_pinned_blob_checks_size_and_digest(self):
        p = self.root / "sample"
        p.write_bytes(b"test")
        spec = {"bytes": 4, "sha256": digest(b"test")}
        verify_blob(p, spec)
        p.write_bytes(b"fake")
        with self.assertRaises(ValueError):
            verify_blob(p, spec)
        p.write_bytes(b"x")
        with self.assertRaises(ValueError):
            verify_blob(p, spec)

    def test_package_records_must_match_signed_metadata(self):
        records = [
            {"package": "browser", "version": "1.0", "architecture": "amd64",
             "bytes": 4, "sha256": digest(b"test"), "path": "pool/b/browser.deb"}
        ]
        index = self.root / "Packages.xz"
        index.write_bytes(lzma.compress(
            f"Package: browser\nVersion: 1.0\nArchitecture: amd64\nSize: 4\n"
            f"SHA256: {digest(b'test')}\nFilename: pool/b/browser.deb\n\n".encode()
        ))
        verify_package_records(index, records)
        with self.assertRaises(ValueError):
            verify_package_records(index, [{**records[0], "version": "2.0"}])

    def test_runtime_rejects_extra_unpinned_executable(self):
        p = self.root / "browser"
        p.write_bytes(b"test")
        runtime = {"browser": {"sha256": digest(b"test"), "bytes": 4}}
        verify_runtime(self.root, runtime)
        (self.root / "extra.so").write_bytes(b"unknown")
        with self.assertRaises(ValueError):
            verify_runtime(self.root, runtime)

    def make_dist(self):
        assets = [("index.html", b"<html>test</html>", "text/html"),
                  ("assets/index.js", b"console.log(1)", "text/javascript"),
                  ("assets/style.css", b"main{}", "text/css")]
        entries = []
        for name, blob, mime in assets:
            p = self.root / name
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(blob)
            entries.append({"path": name, "bytes": len(blob), "sha256": digest(blob), "types": [mime]})
        manifest = {"version": "a" * 64, "assets": entries}
        sw = b"// synthetic worker"
        (self.root / "sw.js").write_bytes(sw)
        return manifest, digest(sw)

    def write_manifest(self, manifest):
        p = self.root / "offline-assets.json"
        blob = json.dumps(manifest).encode()
        p.write_bytes(blob)
        return digest(blob)

    def test_dist_allowlist_and_integrity(self):
        m, sw = self.make_dist()
        mh = self.write_manifest(m)
        (self.root / "secret.txt").write_text("private synthetic fixture")
        files = verify_dist(self.root, m["version"], mh, sw)
        self.assertIn("/", files)
        self.assertIn("/assets/index.js", files)
        self.assertNotIn("/secret.txt", files)
        (self.root / "assets/index.js").write_bytes(b"changed")
        with self.assertRaises(ValueError):
            verify_dist(self.root, m["version"], mh, sw)

    def test_dist_rejects_path_traversal_and_symlink(self):
        m, sw = self.make_dist()
        m["assets"].append({"path":"../escape.js", "bytes":1, "sha256":digest(b"x"), "types":["text/javascript"]})
        mh = self.write_manifest(m)
        with self.assertRaises(ValueError):
            verify_dist(self.root, m["version"], mh, sw)
        m["assets"].pop()
        (self.root / "assets/index.js").unlink()
        (self.root / "assets/index.js").symlink_to(self.root / "index.html")
        mh = self.write_manifest(m)
        with self.assertRaises(ValueError):
            verify_dist(self.root, m["version"], mh, sw)

    def test_dist_accepts_standard_install_manifest_mime(self):
        m, sw = self.make_dist()
        blob = b'{"name":"synthetic game"}'
        (self.root / "manifest.webmanifest").write_bytes(blob)
        m["assets"].append({"path":"manifest.webmanifest","bytes":len(blob),
                            "sha256":digest(blob),"types":["application/manifest+json"]})
        mh = self.write_manifest(m)
        files = verify_dist(self.root, m["version"], mh, sw)
        self.assertEqual(files["/manifest.webmanifest"],
                         (blob,"application/manifest+json"))

    def test_dist_rejects_unknown_manifest_mime(self):
        m, sw = self.make_dist()
        blob=b"synthetic"
        (self.root / "manifest.webmanifest").write_bytes(blob)
        m["assets"].append({"path":"manifest.webmanifest","bytes":len(blob),
                            "sha256":digest(blob),"types":["application/octet-stream"]})
        mh=self.write_manifest(m)
        with self.assertRaises(ValueError):
            verify_dist(self.root,m["version"],mh,sw)

    def test_dist_accepts_woff2_fallback_mime_and_license_text(self):
        manifest, sw = self.make_dist()
        for name, blob, types in [
            ("assets/synthetic.woff2",b"synthetic WOFF2 fixture",["font/woff2","application/font-woff2"]),
            ("licenses/OFL.txt",b"synthetic license fixture",["text/plain"])
        ]:
            p=self.root/name
            p.parent.mkdir(parents=True,exist_ok=True)
            p.write_bytes(blob)
            manifest["assets"].append({"path":name,"bytes":len(blob),"sha256":digest(blob),"types":types})
        mh=self.write_manifest(manifest)
        files=verify_dist(self.root,manifest["version"],mh,sw)
        self.assertEqual(files["/assets/synthetic.woff2"][1],"font/woff2")
        self.assertEqual(files["/licenses/OFL.txt"][1],"text/plain")

    def test_dist_rejects_wrong_pinned_worker_and_manifest(self):
        m, sw = self.make_dist()
        mh = self.write_manifest(m)
        with self.assertRaises(ValueError):
            verify_dist(self.root, m["version"], "0"*64, sw)
        with self.assertRaises(ValueError):
            verify_dist(self.root, m["version"], mh, "0"*64)


class CompactHudThresholdTests(unittest.TestCase):
    def test_thresholds_apply_only_to_compact_viewports(self):
        from smoke_browser import compact_hud_limit
        self.assertEqual(compact_hud_limit(320,568),120)
        self.assertEqual(compact_hud_limit(390,844),120)
        self.assertEqual(compact_hud_limit(568,320),56)
        self.assertEqual(compact_hud_limit(844,390),56)
        self.assertIsNone(compact_hud_limit(1280,720))
        self.assertIsNone(compact_hud_limit(844,500))


class PipsGeometryTests(unittest.TestCase):
    def test_intersection_detects_real_overlap_but_not_edge_contact(self):
        from smoke_browser import rects_overlap
        power={"x":230,"y":80,"right":294,"bottom":270}
        self.assertFalse(rects_overlap(power,{"x":5,"y":65,"right":230,"bottom":105}))
        self.assertTrue(rects_overlap(power,{"x":5,"y":65,"right":231,"bottom":105}))
        self.assertFalse(rects_overlap(power,{"x":240,"y":20,"right":280,"bottom":80}))
        self.assertTrue(rects_overlap(power,{"x":240,"y":90,"right":280,"bottom":105}))


class DisabledWebGLDiagnosticTests(unittest.TestCase):
    def test_only_exact_intentional_disable_diagnostics_are_expected(self):
        from font_webgl_smoke import expected_disabled_webgl_error
        reason="THREE.WebGLRenderer: A WebGL context could not be created. Reason:  disabled by enterprise policy or commandline switch"
        error="THREE.WebGLRenderer: THREE.WebGLRenderer: Error creating WebGL context."
        self.assertTrue(expected_disabled_webgl_error(reason,True))
        self.assertTrue(expected_disabled_webgl_error(error,True))
        self.assertFalse(expected_disabled_webgl_error(reason,False))
        self.assertFalse(expected_disabled_webgl_error(error,False))
        self.assertFalse(expected_disabled_webgl_error("THREE.WebGLRenderer: A WebGL context could not be created. Reason: GPU crashed",True))
        self.assertFalse(expected_disabled_webgl_error("Uncaught TypeError: unexpected renderer issue",True))


if __name__ == "__main__":
    unittest.main()
