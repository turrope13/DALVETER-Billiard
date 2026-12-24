# DALVETER Billiard C24 — integrated local candidate

Owner resumed Billiard only on 2026-12-24 at 22:14 Moscow time. Base exact C23 `01ae4580b881e67e6456161d6a553ce0e6a751d2`, tree `7c414daff49dcf08bd312e90fb68916387514c8b`; archive `3340bf20486fb5156146712364d294d54cdba12e` contains audit only. Owner main unchanged.

## Integrated changes
- Physics: remove the conservative swept-contact fallback only for truly motionless, non-participant spectators on playable solid rails, excluding jaw/off-table/moving balls. Four rail regressions and concurrent pocket/bounce guard; independent 10,368 stationary cases and 288 excluded cases passed, not complete CCD.
- Persistence: skip byte-identical no-op autosave after ownership check; use current Zustand snapshot after cue reselection. Independent native diagnostics passed. Real concurrent mutating localStorage writes and noncanonical legacy no-op race remain; no CAS or schema migration claimed.
- Club rules: preserve computed foul on terminal early-eight loss. Independent 51,632 combinations changed only correct foul flag where needed, winner and policy unchanged. No WPA profile claim or physical haptics claim.
- Renderer: skip redundant WebGL context checks for clean layout, and split pinned Three.js core/WebGL ESM lazy chunks. Largest JS chunk 632,548 → 360,337 bytes in combined build; full cold payload does not necessarily decrease. Added renderer import graph/size tests. Standalone performance candidate real Chromium 24 idle frames 96→48 checks; combined browser pending.

## Exact local combined checks
545 game + 9 PWA source + 45 UI + 5 cross-tab + 12 browser tooling + 6 handoff + 8 context + 7 built asset/renderer = **637 passed, 0 failed, 0 skipped**. Typecheck and production Vite build PASS. 28 completed deterministic simulated matches, 656 hits; not human or device performance acceptance. Offline asset generation `af4eac5f6cdac916a3fbcd8aa80a4374aaabfa5b98e4ba87822f1904c4156930`, 15 assets. Context Mode v2.2.24 isolated index/search 115335 input bytes → 2653 reply bytes, not token billing. npm ci --offline could not obtain one package in this cloud cache; reused previously installed exact-lock dependency tree from C23 (98 versions checked, 37 optional absent). Hosted fresh npm ci and home Windows full baseline not yet accepted.

## Baseline and next gates
C23 fresh actual Chromium 156 software renderer: 18/18 core/modal/offline and 8/8 C22→C23 upgrade; no new HTTP requests after server shutdown, 410 points intact. This is separate from C24. C24 combined browser and hosted CI pending. Android native source overlay and Windows SDK provenance separate; no current APK/device claim. Preserve original source ZIP and private backup. No external model requests, paid resources, production signature, or release.
