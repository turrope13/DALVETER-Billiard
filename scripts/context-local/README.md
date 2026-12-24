# Local Context LAB (not runtime dependencies)
This is a manual, opt-in developer tool, not a feature of the game or automatic
agent/context integration. The default local fallback is stdlib Python/SQLite
FTS5. On Linux the existing descriptor-based implementation is unchanged.
Create a fresh private index in an approved existing scratch path outside the
source checkout:
```sh
python3 scripts/context-local/context_index.py index --root . --db /path/to/new-source.sqlite
python3 scripts/context-local/context_index.py search --db /path/to/new-source.sqlite --query 'approachesCorner OR safetyClient' --limit 3
python3 -m unittest discover -s scripts/context-local -p test_context_index.py
```
Only direct src/game/*.ts, src/components/*.tsx, src/styles.css and
src/main.tsx are indexed. Sources are bounded to 512 files, 512 KiB per file;
queries are at most 160 characters, at most 20 results and 1,200 characters per
snippet. Recognizable credential forms, binary and invalid UTF-8 input are
excluded. This is a conservative pattern screen, not DLP; index only explicitly
approved source, never a private tree, raw logs, secrets or user data. Results
include relative path, line and snapshot hash. Search is read-only and existing
index files are never replaced. No network or automatic agent dispatch.
Generated SQLite databases are private temporary state: keep them outside Git,
sharing folders, automated uploads and application assets.

## Optional native Windows FTS5
Use only an explicitly approved local direct fixed NTFS drive-letter checkout
and an existing private local scratch directory outside that checkout. Tested
with Windows Python 3.14.11, SQLite 3.50.4 (FTS5 and serialize/deserialize);
no extra packages were needed in the tested environment. This tool does not
request elevation or change system settings. A runner's existing privileges are
separate; do not elevate or relax permissions to bypass a failure.

PowerShell example (replace both paths; choose a NEW database filename):
```powershell
$source = 'C:\approved\public-billiard-checkout'
$privateScratch = 'C:\approved\private-scratch'
$db = Join-Path $privateScratch 'new-source.sqlite'
python -B scripts/context-local/context_index.py index --root "$source" --db "$db"
python -B scripts/context-local/context_index.py search --db "$db" --query 'approachesCorner OR safetyClient' --limit 3
python -B -m unittest discover -s scripts/context-local -p test_context_index.py -v
```
The Windows backend uses retained native directory/file handles and rejects
reparse points (including junctions/symlinks), hardlinked files, traversal,
alternate data streams, device/reserved names, UNC/SUBST paths and unsupported
volumes. It builds SQLite in memory, bounds total source to 16 MiB and the
serialized index to 64 MiB, creates a protected local file DACL for the caller's
user SID, and publishes by same-directory no-replace handle rename. Search uses
bounded pinned file bytes rather than reopening the database by pathname in
SQLite. Unsupported native checks or occupied target names fail closed; do not
relax security or switch to unguarded path-based reads to make a run pass.

Scope of evidence: the exact backend/test files passed all 20 tests on the
tested Windows NTFS runner; a practical index/query run on a verified public
Billiard checkout matched a Linux reference snapshot and query digests and
checked actual private index DACLs. This is scoped local functionality, not a
general Windows filesystem, malicious-driver, concurrent reparse mutation,
power-loss or security certification. On Linux the 15 portable/POSIX tests run
and the 5 Windows-only tests are explicitly skipped, not counted as passes.
On another Windows machine a file symlink test can skip if the OS refuses the
privilege (WinError 1314); do not change privileges to force success. Recheck
exact versions and source after changes before claiming parity.

## Optional Context Mode subprocess (Linux only)

Independent optional isolated Context Mode 2.2.24, license Elastic-2.0. Requires Linux Node >=24.15, Python, bubblewrap/libseccomp and already authorized npm access. Copy package.json+lock to a separate private scratch directory, then run `npm ci --ignore-scripts --no-audit --no-fund` there. No global installation, no Gateway or native Dot registration. After validating pinned package provenance, use:
```sh
python3 scripts/context-local/compact_log.py REDACTED.log "pass fail tests" --package ABSOLUTE_PATH_TO_PINNED_CONTEXT_MODE
```
Only a pre-redacted bounded text log (never raw secrets or a whole project tree). Helper checks server hash, isolates filesystem/stdin with no sockets and a time limit; does not bypass platform restrictions. This subprocess is intentionally unavailable on Windows: use manual local FTS5 there, not a less-isolated substitute. If environment cannot run isolation, use local handoff and FTS5. Results measure wire bytes, not token billing. Snippets are not authoritative test counters. No binaries/dependencies/cache included in this repository.
