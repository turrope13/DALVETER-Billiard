#!/usr/bin/env python3
"""Offline, bounded FTS5 search over explicitly allowed DALVETER source."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import stat
import secrets
from contextlib import contextmanager, closing

MARKER = "dalveter-billiard-context-v1"
MAX_FILE = 512 * 1024
MAX_FILES = 512
MAX_QUERY = 160
MAX_SNIPPET = 1200
# This conservatively screens obvious credentials, not private-data/DLP certification.
SENSITIVE = re.compile(rb"-----BEGIN [^\r\n]*PRIVATE KEY|\bAuthorization\s*:|\bSet-Cookie\s*:|\b(?:gh[pousr]_|github_pat_|AKIA[A-Z0-9]{16}|sk-[A-Za-z0-9]{12})|\b(?:Bearer)\s+[A-Za-z0-9._-]{12,}|[\"']?\b(?:api[_-]?key|password|token|secret)[\"']?\s*[:=]\s*[\"'][A-Za-z0-9._-]{8,}", re.I)

@contextmanager
def directory_fd(path):
    """Linux no-follow path traversal, including every parent component."""
    if os.name == "nt":
        raise OSError("POSIX directory handles are unavailable on Windows")
    path = path.absolute()
    if ".." in path.parts:
        raise ValueError("parent traversal is not supported; use a resolved path")
    fd = os.open("/", os.O_RDONLY | os.O_DIRECTORY)
    try:
        for component in path.parts[1:]:
            next_fd = os.open(component, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
            os.close(fd)
            fd = next_fd
        yield fd
    finally:
        os.close(fd)

def source_paths(root):
    paths = []
    for relative, suffix in (("src/game", ".ts"), ("src/components", ".tsx")):
        folder = root / relative
        try:
            with directory_fd(folder) as fd:
                names = sorted(os.listdir(fd))
        except OSError:
            # No enumeration of symlinked, missing or inaccessible parents.
            continue
        paths.extend(folder / name for name in names if name.endswith(suffix) and not name.startswith("."))
    paths.extend([root / "src/styles.css", root / "src/main.tsx"])
    if len(paths) > MAX_FILES:
        raise ValueError("source allowlist exceeds the bounded file count")
    return paths

def read_source(root, path):
    try:
        # Refuse symlinked parents even if they point inside the allowlisted root.
        with directory_fd(path.parent) as parent:
            with os.fdopen(os.open(path.name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK,
                                   dir_fd=parent), "rb") as f:
                info = os.fstat(f.fileno())
                if not stat.S_ISREG(info.st_mode) or info.st_size > MAX_FILE:
                    return None
                raw = f.read(MAX_FILE + 1)
    except OSError:
        return None
    if len(raw) > MAX_FILE or b"\0" in raw or SENSITIVE.search(raw):
        return None
    try:
        return raw, raw.decode("utf-8").splitlines()
    except UnicodeError:
        return None

def index(root, db):
    if os.name == "nt":
        from context_windows import index as windows_index
        return windows_index(root, db)
    root, db = root.absolute(), db.absolute()
    with directory_fd(root):
        pass
    count = total = skipped = 0
    digest = hashlib.sha256()
    # Build in a private directory addressed by directory fd, then atomically
    # hard-link into the requested output name (never re-open or overwrite it).
    with directory_fd(db.parent) as parent:
        if os.path.lexists(f"/proc/self/fd/{parent}/{db.name}"):
            raise FileExistsError(db.name)
        name = ".context-" + secrets.token_hex(16)
        os.mkdir(name, 0o700, dir_fd=parent)
        work = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=parent)
        try:
            path = f"/proc/self/fd/{work}/index.sqlite"
            with closing(sqlite3.connect(path)) as c:
                c.execute("CREATE TABLE metadata (marker TEXT NOT NULL, snapshot TEXT NOT NULL)")
                c.execute("CREATE VIRTUAL TABLE chunks USING fts5(path UNINDEXED,line UNINDEXED,content)")
                for source in source_paths(root):
                    data = read_source(root, source)
                    if data is None:
                        skipped += 1
                        continue
                    raw, lines = data
                    relative = source.relative_to(root).as_posix()
                    digest.update(relative.encode() + b"\0" + hashlib.sha256(raw).digest())
                    count += 1
                    total += len(raw)
                    for n in range(0, len(lines), 30):
                        c.execute("INSERT INTO chunks VALUES(?,?,?)",
                                  (relative, n + 1, "\n".join(lines[n:n + 30])))
                c.execute("INSERT INTO metadata VALUES(?,?)", (MARKER, digest.hexdigest()))
                c.commit()
                check = c.execute("PRAGMA quick_check").fetchone()[0]
                if check != "ok":
                    raise ValueError("index integrity check failed")
                chunks = c.execute("SELECT COUNT(*) FROM chunks").fetchone()[0]
            os.chmod("index.sqlite", 0o600, dir_fd=work, follow_symlinks=False)
            os.link("index.sqlite", db.name, src_dir_fd=work, dst_dir_fd=parent,
                    follow_symlinks=False)
            return {"files": count, "bytes": total, "skipped": skipped,
                    "chunks": chunks, "snapshot_sha256": digest.hexdigest(), "integrity": check}
        finally:
            # Remove only files created within the newly allocated private dir.
            for f in ("index.sqlite", "index.sqlite-journal", "index.sqlite-wal", "index.sqlite-shm"):
                try:
                    os.unlink(f, dir_fd=work)
                except FileNotFoundError:
                    pass
            os.close(work)
            os.rmdir(name, dir_fd=parent)

def search(db, query, limit=5):
    if not isinstance(query, str) or not query.strip() or len(query) > MAX_QUERY:
        raise ValueError("query must be nonempty and <=160 characters")
    if os.name == "nt":
        from context_windows import search as windows_search
        return windows_search(db, query, limit)
    try:
        with directory_fd(db.absolute().parent) as parent:
            fd = os.open(db.name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent)
            try:
                if not stat.S_ISREG(os.fstat(fd).st_mode):
                    raise ValueError("expected an existing regular index")
                # Read pinned inode of the immutable freshly published index.
                uri = f"file:/proc/self/fd/{fd}?mode=ro&immutable=1"
                with closing(sqlite3.connect(uri, uri=True)) as c:
                    row = c.execute("SELECT marker,snapshot FROM metadata").fetchone()
                    if not row or row[0] != MARKER:
                        raise ValueError("not a DALVETER source index")
                    snapshot = row[1]
                    c.execute("PRAGMA query_only=ON")
                    rows = c.execute("""SELECT path,line,snippet(chunks,2,'[',']',' … ',24)
                        FROM chunks WHERE chunks MATCH ? ORDER BY rank LIMIT ?""",
                        (query, max(1, min(20, int(limit)))))
                    return [{"path": path,"line": line,"snippet": excerpt[:MAX_SNIPPET],
                             "truncated": len(excerpt)>MAX_SNIPPET,"snapshot_sha256": snapshot}
                            for path,line,excerpt in rows]
            finally:
                os.close(fd)
    except OSError as exc:
        raise ValueError("expected an existing regular index and no symlink parents") from exc

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["index", "search"])
    parser.add_argument("--root", type=Path)
    parser.add_argument("--db", required=True, type=Path)
    parser.add_argument("--query")
    parser.add_argument("--limit", type=int, default=5)
    args = parser.parse_args()
    try:
        if args.mode == "index":
            if args.root is None:
                parser.error("index requires --root")
            print(json.dumps(index(args.root, args.db), ensure_ascii=False))
        else:
            for row in search(args.db, args.query, args.limit):
                print(json.dumps(row, ensure_ascii=False))
    except (ValueError, sqlite3.Error, OSError) as exc:
        # Avoid echoing raw query/source; callers should supply sanitized input.
        parser.exit(1, f"Index operation failed: {type(exc).__name__}\n")

if __name__ == "__main__":
    main()
