# Cycle 025 — combined candidate (local verification)

Base: C24 `465d5bec0f7cdaf039c2b1281081c3f226bd5a9e` (hosted CI 51652331098 passed 637/637). This report records a candidate, not full acceptance.

## Changes
- Original Blender trim generated reproducibly: 25 decorative objects batched into 3 mesh batches, 2868→2436 triangles. Independent exact candidate browser: High main+shadow draw commands 104→77; 8/8 matrix + 2/2 context loss restores, 18/18 core/offline. Software renderer only. Home Blender 4.5.17 produced two identical 88,480-byte exports (SHA256 b50e496f53619e89032ae3aaa631a24d732577664d5377d9cd38806c1dc80e75); cloud Blender 4.3.2 produces different bytes, independently structurally validated. No hardware FPS claim.
- Restored power track and made Info dialog readable at large text; exact R3 67/67 browser checks across five viewports/scales. Touch cancellation remains safe. Full 200% table area/readability and physical device acceptance remain HOLD, including existing status text overlap at landscape 200%.
- Native SpinPad button with keyboard arrows/reset, visible focus, live value descriptions and preserved pointer semantics; 24/24 isolated browser checks across four orientations/scales, 3 focused SSR tests. Real screen readers not tested.

## Combined local gates
547 game + 48 UI + 9 PWA source + 7 PWA dist/bundle + 5 cross-tab + 12 browser tooling + 6 handoff + 8 context-local = **642 passed, 0 failed, 0 skipped**. Typecheck/build PASS. 28 completed deterministic simulated matches, 656 shots. Combined offline manifest version `2379574cc5fdb6e8ceb9ef0b9cb6271324a22a3f7bd473b2a0a36991ee72fc4a`, SHA256 `602156a19a5023bc7259d141455fa3a23405549b9a72be92ece8a968ae78132b`; SW SHA256 `e698544afd391adcf94da61c21620814502b1aa5459a0894a15cdb0f2584f569`, 15 assets. Combined native browser, repeat build and hosted CI pending at this checkpoint.

No new APK, release, main changes, external Work/Codex tasks or paid resources. Android provenance independently verified 110/556 entries; full graph/variant is not approved.
