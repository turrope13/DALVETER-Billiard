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

    def file_link(self, alias, target):
        try:
            alias.symlink_to(target)
        except OSError as exc:
            if os.name == "nt" and getattr(exc,"winerror",None) == 1314:
                self.skipTest("file symlink privilege unavailable (not a passing protection test)")
            raise

    def directory_link(self, alias, target):
        if os.name == "nt":
            import _winapi
            _winapi.CreateJunction(str(target),str(alias))
            self.assertTrue(alias.is_junction())
        else:
            alias.symlink_to(target,target_is_directory=True)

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

    def test_secret_and_invalid_utf8_skipped(self):
        (self.root / "src/game/secret.ts").write_text("Authorization: synthetic")
        (self.root / "src/game/binary.ts").write_bytes(b"\xff")
        (self.root / "src/game/safe.ts").write_text("impulse")
        result = index(self.root, self.db)
        self.assertEqual(result["files"], 1)
        self.assertEqual(len(search(self.db, "impulse")), 1)

    def test_file_symlink_source_skipped(self):
        target = self.root / "private.txt"
        target.write_text("private impulse")
        self.file_link(self.root/"src/game/link.ts",target)
        (self.root/"src/game/safe.ts").write_text("impulse")
        result = index(self.root,self.db)
        self.assertEqual(result["files"],1)
        self.assertEqual([r["path"] for r in search(self.db,"impulse")],["src/game/safe.ts"])

    def test_refuses_existing_db(self):
        self.db.write_text("not an index")
        with self.assertRaises(FileExistsError):
            index(self.root, self.db)
        self.assertEqual(self.db.read_text(), "not an index")
    def test_refuses_symlinked_db(self):
        (self.root/"src/game/safe.ts").write_text("impulse")
        index(self.root,self.db)
        link = self.root / "alias.sqlite"
        self.file_link(link,self.db)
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
        self.directory_link(self.root/"src/game",target)
        (self.root / "src/components/safe.tsx").write_text("public impulse")
        result = index(self.root, self.db)
        self.assertEqual(result["files"], 1)
        self.assertEqual([x["path"] for x in search(self.db, "impulse")], ["src/components/safe.tsx"])

    def test_refuses_symlinked_output_and_search_parent(self):
        target = self.root / "private"
        target.mkdir()
        alias = self.root / "alias"
        self.directory_link(alias,target)
        with self.assertRaises(OSError):
            index(self.root, alias / "new.sqlite")
        self.assertFalse((target / "new.sqlite").exists())
        index(self.root, target / "source.sqlite")
        with self.assertRaises(ValueError):
            search(alias / "source.sqlite", "impulse")

    def test_atomic_destination_race_cannot_overwrite(self):
        (self.root / "src/game/physics.ts").write_text("impulse")
        if os.name == "nt":
            import context_windows
            original = context_windows._rename_no_replace
            def race(handle,parent,name):
                with self.db.open("xb") as stream:
                    stream.write(b"synthetic victim data")
                return original(handle,parent,name)
            with patch("context_windows._rename_no_replace",side_effect=race):
                with self.assertRaises(FileExistsError):
                    index(self.root,self.db)
            self.assertEqual(self.db.read_bytes(),b"synthetic victim data")
            self.assertEqual(list(self.root.glob(".context-*")),[])
            return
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
        self.assertTrue(SENSITIVE.search(b'{"token":"synthetic-only-123456"}'))
        self.assertTrue(SENSITIVE.search(b"gho_synthetic-example"))
        package = self.root / "pkg"
        package.mkdir()
        (package / "SHA256SUMS").write_text("synthetic checksum")
        with self.assertRaises(ValueError):
            verified_package_copy(package, self.root / "snapshot")
        self.assertFalse((self.root / "snapshot").exists())

    def test_compact_rejects_file_symlink(self):
        from compact_log import pinned_read
        target=self.root/"raw.log";target.write_text("synthetic")
        p=self.root/"alias.log"
        self.file_link(p,target)
        with self.assertRaises(OSError):
            pinned_read(p,1024)

    def test_windows_path_grammar(self):
        from context_windows import path_parts,check_name
        self.assertEqual(path_parts(r"C:\Data\source.sqlite"),("C:\\",["Data","source.sqlite"]))
        for p in (r"\\server\share\a",r"\\?\C:\Data",r"C:relative",r"\rooted",r"C:\Data\..\outside"):
            with self.subTest(p=p),self.assertRaises(ValueError):
                path_parts(p)
        for name in (".","..","secret.ts:alternate","a.","b ","CON.txt","LPT².log","C:dev","a\\b"):
            with self.subTest(name=name),self.assertRaises(ValueError):
                check_name(name)

    @unittest.skipUnless(os.name=="nt","requires real Windows")
    def test_windows_rejects_hardlinked_sources_and_db(self):
        target=self.root/"private.txt";target.write_text("private impulse")
        os.link(target,self.root/"src/game/link.ts")
        (self.root/"src/game/safe.ts").write_text("impulse")
        self.assertEqual(index(self.root,self.db)["files"],1)
        os.link(self.db,self.root/"alias.sqlite")
        with self.assertRaises(ValueError):
            search(self.root/"alias.sqlite","impulse")
        with self.assertRaises(ValueError):
            search(self.db,"impulse")

    @unittest.skipUnless(os.name=="nt","requires real Windows")
    def test_windows_pinned_directory_refuses_redirect_during_open(self):
        import context_windows as w
        folder=self.root/"src/game"
        (folder/"safe.ts").write_text("public sample")
        private=self.root/"private";private.mkdir()
        (private/"safe.ts").write_text("private sample")
        with w.directory(folder) as handle:
            # A held ancestor cannot be swapped out via ordinary rename.
            moved=self.root/"moved"
            with self.assertRaises(OSError):
                folder.rename(moved)
            fd=w._open("safe.ts",handle)
            try:
                self.assertEqual(w._info(fd,False),len("public sample"))
            finally:
                w.close_handle(fd)
        self.assertFalse(moved.exists())

    @unittest.skipUnless(os.name=="nt","requires real Windows")
    def test_windows_rejects_linked_root_and_ads_and_compact_run(self):
        import context_windows as w
        from compact_log import run
        alias=self.root/"alias"
        self.directory_link(alias,self.root/"src")
        with self.assertRaises(OSError):
            index(alias,self.db)
        self.assertFalse(self.db.exists())
        with self.assertRaises(ValueError):
            w.pinned_read(self.root/"src/game/normal.ts:alternate",1024)
        with self.assertRaises(ValueError):
            run(self.root/"raw.log","impulse",self.root/"pkg")

    @unittest.skipUnless(os.name=="nt","requires real Windows")
    def test_windows_native_same_parent_rename_not_cwd(self):
        # The native NULL-root basename operation is same-parent, not a CWD
        # relative Win32 path. A synthetic victim in a different CWD survives.
        other=self.root/"wrong-cwd";other.mkdir()
        victim=other/self.db.name;victim.write_bytes(b"synthetic cwd victim")
        (self.root/"src/game/safe.ts").write_text("impulse")
        previous=Path.cwd()
        try:
            os.chdir(other)
            self.assertEqual(index(self.root,self.db)["files"],1)
        finally:
            os.chdir(previous)
        self.assertEqual(victim.read_bytes(),b"synthetic cwd victim")
        self.assertEqual([r["path"] for r in search(self.db,"impulse")],["src/game/safe.ts"])
        self.assertEqual(list(self.root.glob(".context-*")),[])

    @unittest.skipUnless(os.name=="nt","requires real Windows")
    def test_windows_destination_junction_race_refuses_replacement(self):
        import context_windows as w
        private=self.root/"private";private.mkdir()
        marker=private/"marker";marker.write_text("synthetic untouched")
        (self.root/"src/game/safe.ts").write_text("impulse")
        original=w._rename_no_replace
        raced=[]
        def race(handle,parent,name):
            self.directory_link(self.db,private)
            raced.append(True)
            return original(handle,parent,name)
        with patch("context_windows._rename_no_replace",side_effect=race):
            with self.assertRaises(OSError):
                index(self.root,self.db)
        self.assertEqual(raced,[True])
        self.assertTrue(self.db.is_junction())
        self.assertEqual(marker.read_text(),"synthetic untouched")
        self.assertEqual(sorted(p.name for p in private.iterdir()),["marker"])
        self.assertEqual(list(self.root.glob(".context-*")),[])

class NativeRenameMarshallingTests(unittest.TestCase):
    """Portable boundary tests: not a claim that Windows syscalls ran."""
    def test_native_rename_buffer_layout_basename_and_unicode(self):
        import ctypes as C
        import context_windows as w
        width=C.sizeof(C.c_void_p)
        self.assertEqual(w.RENAME_INFO.RootDirectory.offset,width)
        self.assertEqual(w.RENAME_INFO.FileNameLength.offset,width*2)
        self.assertEqual(w.RENAME_INFO.FileName.offset,width*2+4)
        self.assertEqual(C.sizeof(w.IO_STATUS_BLOCK),width*2)
        for name in ("source.sqlite","бильярд-🎱.sqlite"):
            with self.subTest(name=name):
                data=name.encode("utf-16-le")
                buf=w._same_parent_rename_buffer(name)
                header=w.RENAME_INFO.from_buffer(buf)
                self.assertEqual(header.Flags,0)
                self.assertIsNone(header.RootDirectory)
                self.assertEqual(header.FileNameLength,len(data))
                offset=w.RENAME_INFO.FileName.offset
                self.assertEqual(buf.raw[offset:offset+len(data)],data)
                self.assertGreaterEqual(len(buf),C.sizeof(w.RENAME_INFO)+len(data))
                self.assertTrue(all(b==0 for b in buf.raw[offset+len(data):]))

    def test_native_rename_rejects_path_before_handle_calls(self):
        import context_windows as w
        with patch.object(w,"_info") as info, patch.object(w,"nt_set_info",create=True) as native:
            for name in ("../victim","..",r"C:\victim",r"\\host\share","a/b","a:stream","CON","x."):
                with self.subTest(name=name),self.assertRaises(ValueError):
                    w._rename_no_replace(123,456,name)
            info.assert_not_called();native.assert_not_called()

    def test_native_rename_dispatch_and_collision_no_fallback(self):
        import ctypes as C
        import context_windows as w
        seen=[]
        def call_native(handle,io,buf,byte_count,class_id):
            self.assertEqual(handle,123)
            self.assertEqual(class_id,10)
            self.assertEqual(byte_count,len(buf))
            header=w.RENAME_INFO.from_buffer(buf)
            self.assertEqual((header.Flags,header.RootDirectory),(0,None))
            offset=w.RENAME_INFO.FileName.offset
            self.assertEqual(buf.raw[offset:offset+header.FileNameLength].decode("utf-16-le"),"target.sqlite")
            seen.append(True)
            return 0 if len(seen)==1 else C.c_int32(0xC0000035).value
        def winerror(code):
            self.assertEqual(code,183)
            return FileExistsError("synthetic collision")
        with patch.object(w,"_info") as info, patch.object(w,"nt_set_info",side_effect=call_native,create=True) as native, \
             patch.object(w,"nt_error",return_value=183,create=True) as nt_error, \
             patch.object(w.C,"WinError",side_effect=winerror,create=True), \
             patch.object(w,"set_info",create=True) as win32, patch("os.rename") as rename, patch("os.replace") as replace:
            w._rename_no_replace(123,456,"target.sqlite")
            with self.assertRaises(FileExistsError):
                w._rename_no_replace(123,456,"target.sqlite")
            self.assertEqual(native.call_count,2);self.assertEqual(seen,[True,True])
            nt_error.assert_called_once_with(C.c_int32(0xC0000035).value)
            self.assertEqual(info.call_args_list,[
                unittest.mock.call(456,True),unittest.mock.call(123,False),
                unittest.mock.call(456,True),unittest.mock.call(123,False)])
            win32.assert_not_called();rename.assert_not_called();replace.assert_not_called()

if __name__ == "__main__":
    unittest.main()
