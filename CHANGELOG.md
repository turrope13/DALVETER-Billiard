# Changelog — cycle 001

- Verified source checksum, 260 files and 67 existing game tests.
- Isolated Context Mode 2.2.24 MCP index/search; local FTS5 fallback tested.
- Added seven targeted regressions, candidate game tests 74/74. Corrected lateral impulse and ball spotting; hint text uses virtual points.
- Standalone local Vite shell removes platform integration; integrated candidate 75/75 PASS, TypeScript PASS, Vite build PASS; external CI and browser pending.

## Cycle 002
- Corrected canvas input cancellation, stale pointers and secondary pointer ownership; power-pull transition isolated and tested.
- Replays permitted only at human aim; stale AI callbacks guarded. Keyboard Space cannot be fired by pointer release, rearm by auto-repeat after cancelled charge, borrow prior pointer power, or fire outside an eligible phase.
- Validate finite cue coordinates, find deterministic legal placement, validate scratch, called-pocket respot and AI fallback. No charge for unavailable hint.
- Added content-hashed precache worker and policy tests, no mid-game forced update, no arbitrary runtime cache.
- Candidate local checks: 113 game + 5 PWA policy tests, typecheck and build PASS. Browser recovered: baseline actual Chromium SwiftShader smoke (not device FPS); final candidate runtime result to be recorded separately.
