import tempfile
import unittest
import os
from unittest.mock import patch
from pathlib import Path
from context_index import index, search

class IndexTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        (self.root / "src/game").mkdir(parents=True)
        (self.root / "src/components").mkdir()
        self.db = self.root / "source.sqlite"

    def test_allowlist_and_snapshot(self):
        (self.root / "src/game/physics.ts").write_text("export const rail = 'impulse';")
        (self.root / ".env").write_text("impulse private")
        (self.root / "src/game/log.txt").write_text("impulse private")
        result = index(self.root, self.db)
        self.assertEqual(result["files"], 1)
        self.assertEqual(result["integrity"], "ok")
        rows = search(self.db, "impulse")
        self.assertEqual([r["path"] for r in rows], ["src/game/physics.ts"])
        self.assertEqual(rows[0]["snapshot_sha256"], result["snapshot_sha256"])

    def test_secret_symlink_and_invalid_utf8_skipped(self):
        (self.root / "private.txt").write_text("private impulse")
        (self.root / "src/game/link.ts").symlink_to(self.root / "private.txt")
        (self.root / "src/game/secret.ts").write_text("Authorization: synthetic")
        (self.root / "src/game/binary.ts").write_bytes(b"\xff")
        (self.root / "src/game/safe.ts").write_text("impulse")
        result = index(self.root, self.db)
        self.assertEqual(result["files"], 1)
        self.assertEqual(len(search(self.db, "impulse")), 1)

    def test_refuses_existing_db_and_symlink(self):
        self.db.write_text("not an index")
        with self.assertRaises(FileExistsError):
            index(self.root, self.db)
        self.assertEqual(self.db.read_text(), "not an index")
        link = self.root / "alias.sqlite"
        link.symlink_to(self.db)
        with self.assertRaises(ValueError):
            search(link, "impulse")

    def test_bound_and_read_only(self):
        (self.root / "src/game/physics.ts").write_text("\n".join(["impulse " + "x"*2000] * 100))
        index(self.root, self.db)
        original = self.db.read_bytes()
        rows = search(self.db, "impulse", 10000)
        self.assertTrue(rows)
        self.assertLessEqual(len(rows), 20)
        self.assertTrue(all(len(r["snippet"]) <= 1200 for r in rows))
        self.assertEqual(self.db.read_bytes(), original)
        with self.assertRaises(ValueError):
            search(self.db, "x"*161)

    def test_refuses_symlinked_source_parent_inside_root(self):
        target = self.root / "private"
        target.mkdir()
        (target / "notes.ts").write_text("private impulse")
        (self.root / "src/game").rmdir()
        (self.root / "src/game").symlink_to(target, target_is_directory=True)
        (self.root / "src/components/safe.tsx").write_text("public impulse")
        result = index(self.root, self.db)
        self.assertEqual(result["files"], 1)
        self.assertEqual([x["path"] for x in search(self.db, "impulse")], ["src/components/safe.tsx"])

    def test_refuses_symlinked_output_and_search_parent(self):
        target = self.root / "private"
        target.mkdir()
        alias = self.root / "alias"
        alias.symlink_to(target, target_is_directory=True)
        with self.assertRaises(OSError):
            index(self.root, alias / "new.sqlite")
        self.assertFalse((target / "new.sqlite").exists())
        index(self.root, target / "source.sqlite")
        with self.assertRaises(ValueError):
            search(alias / "source.sqlite", "impulse")

    def test_atomic_destination_race_cannot_overwrite(self):
        (self.root / "src/game/physics.ts").write_text("impulse")
        original_link = os.link
        def competing_writer(src, dst, *, src_dir_fd, dst_dir_fd, follow_symlinks):
            fd = os.open(dst, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600, dir_fd=dst_dir_fd)
            with os.fdopen(fd, "wb") as stream:
                stream.write(b"synthetic victim data")
            return original_link(src,dst,src_dir_fd=src_dir_fd,dst_dir_fd=dst_dir_fd,follow_symlinks=follow_symlinks)
        with patch("context_index.os.link", side_effect=competing_writer):
            with self.assertRaises(FileExistsError):
                index(self.root, self.db)
        self.assertEqual(self.db.read_bytes(), b"synthetic victim data")
        self.assertEqual(list(self.root.glob(".context-*")), [])

    def test_compact_package_and_sensitive_controls(self):
        from compact_log import pinned_read, verified_package_copy
        from context_index import SENSITIVE
        (self.root / "raw.log").write_text("synthetic")
        p = self.root / "alias.log"
        p.symlink_to(self.root / "raw.log")
        with self.assertRaises(OSError):
            pinned_read(p, 1024)
        self.assertTrue(SENSITIVE.search(b'{"token":"synthetic-only-123456"}'))
        self.assertTrue(SENSITIVE.search(b"gho_synthetic-example"))
        package = self.root / "pkg"
        package.mkdir()
        (package / "SHA256SUMS").write_text("synthetic checksum")
        with self.assertRaises(ValueError):
            verified_package_copy(package, self.root / "snapshot")
        self.assertFalse((self.root / "snapshot").exists())

if __name__ == "__main__":
    unittest.main()
