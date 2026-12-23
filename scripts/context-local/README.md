# Local Context LAB (not runtime dependencies)
Default fallback is stdlib Python/SQLite FTS5. Create a fresh private index in an approved scratch path:
```sh
python3 scripts/context-local/context_index.py index --root . --db /path/to/new-source.sqlite
python3 scripts/context-local/context_index.py search --db /path/to/new-source.sqlite --query 'approachesCorner OR safetyClient' --limit 3
python3 -m unittest discover -s scripts/context-local -p test_context_index.py
```
Only direct src/game/*.ts, src/components/*.tsx, styles.css, main.tsx are indexed; rejects symlinks/out-of-root, bounds files/chunks, excludes obvious secret forms. This is a conservative pattern screen, not DLP; never index unapproved or private source. Search opens read-only, bounds count/snippets; path/line/snapshot hash included. Refuses replacing existing indexes. No network or automatic agent dispatch. Generated SQLite database is private temporary state and must not enter Git.
 
Optional isolated Context Mode 2.2.24, license Elastic-2.0. Requires Linux Node >=24.15, Python, bubblewrap/libseccomp and already authorized npm access. Copy package.json+lock to a separate private scratch directory, then run `npm ci --ignore-scripts --no-audit --no-fund` there. No global installation, no Gateway or native Dot registration. After validating pinned package provenance, use:
```sh
python3 scripts/context-local/compact_log.py REDACTED.log "pass fail tests" --package ABSOLUTE_PATH_TO_PINNED_CONTEXT_MODE
```
Only a pre-redacted bounded text log (never raw secrets or a whole project tree). Helper checks server hash, isolates filesystem/stdin with no sockets and a time limit; does not bypass platform restrictions. If environment cannot run isolation, use local handoff and FTS5. Results measure wire bytes, not token billing. Snippets are not authoritative test counters. No binaries/dependencies/cache included in this repository.
