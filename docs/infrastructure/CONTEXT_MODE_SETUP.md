# Context Mode — STAGE 001 / 2026-12-23

Verified on Node 24.24.0, npm 11.21.3, Linux x86_64. Official release [2.2.24](https://github.com/mksglu/context-mode/releases/tag/v2.2.24), declared Node >=24.15.0, [Elastic 2.0](https://github.com/mksglu/context-mode/blob/v2.2.24/LICENSE). Free isolated local use; no Gateway.

One exact package installed with `npm install --prefix "$lab/pkg" --ignore-scripts --no-audit --no-fund --save-exact context-mode@2.2.24`. An isolated stdio process was verified with the original harness: 9 tools discovered, `ctx_index`, `ctx_search`, `ctx_stats` succeeded and SQLite quick_check was `ok`. Synthetic source 221,984 bytes, index and search replies 1,105 bytes (99.502% smaller); discovery + stats included 12,573 bytes. This is measured output bytes, NOT token/usage savings or live Dot agent integration. No agent hooks or managed configuration were edited. `ctx_resume` is advertised but not exercised.

The local FTS5 fallback indexes the allowlisted game and UI files only (49 files, 160,264 bytes, 189 chunks) and returns bounded snippets. It does not index hidden files, credentials, Grok exports or raw logs. Tested search for collision/impulse produced 278 bytes. The smoke harness and sanitized receipt are retained under lab/context-mode locally. Do not copy installed package or its database into the public application repo; verify license and access before publishing.

Real project test log: 4,185 raw bytes; exact query `pass fail duration` returned correct PASS 67 / FAIL 0 / SKIP 0 and runtime 783.282783 ms. Index/search replies 371 bytes (91.13% smaller); all replies 1,116 bytes. This confirms usable compression on actual test output, not token billing or automatic tool routing.
