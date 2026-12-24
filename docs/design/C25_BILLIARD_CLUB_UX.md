# C25 — DALVETER Club, familiar pool controls and original premium look

Owner direction, 24 Dec 2026 22:26 Moscow: "Есть игра 8 ball pool, вот сделай максимально похожей с сохранением нашей ауры". Use functional interaction benchmarks and genre conventions, not copied expression. Exact verified game base C24 `465d5bec0f7cdaf039c2b1281081c3f226bd5a9e`, 637/637 hosted and local, 28 simulated matches, 18/18 fresh Chromium core + 2/2 WebGL restore. No native device certification.

## Design direction
- Keep the existing Three.js game and custom ball solver. Do not copy Miniclip UI, logo, illustrations, textures, sounds, code, reward schemes, or other protected assets. No real-money wager, paid loot boxes, currency withdrawal or forced online sign-in.
- Familiar pool interaction: large playable tabletop; direct cue aiming; a clear fine-aim control and power pull; independently adjustable spin; visible whose turn and which balls remain; unobscured target and cue, readable original HUD.
- Retain signature DALVETER dark club atmosphere, green cloth, dark warm wood and gold accents. Create own Blender 3D geometry with compatible scale/material/LOD. No imported Miniclip assets. Preserve existing controls, rules, virtual points, offline mode, contrast and ability to play with either hand.
- Phase 1: fix proven mobile control/rail layout, compare safe control arrangements; independently validate actual browser on 320/390 portrait, landscape, constrained and 200% font, pointer capture/cancel, keyboard aim, zero extra accidental strikes. Avoid unneeded new systems.
- Phase 2: integrate original, verified Blender trim candidate; measure actual draw calls, triangle budget, lazy chunks, PWA cache, desktop/mobile visual regression, WebGL recovery, quality choices. No fake FPS claim.
- Phase 3: improve feel of aim, smooth cue motion and spin only with deterministic physics/regression tests; virtual career, fair offline rival and local multiplayer improvements later.
- Android shell, dependency trust, profile atomicity and Windows context-index remain P0 parallel tasks. All code in isolated branches, no main merge or release.

## Primary UX research (features only)
- https://support.miniclip.com/hc/en-us/articles/35451942766865-Basic-Controls-Improving-your-skills-8-Ball-Pool
- https://support.miniclip.com/hc/en-us/articles/6630561650833--Settings-Guideline
- https://support.miniclip.com/hc/en-us/articles/35451960569361-Advanced-Plays-Spins-8-Ball-Pool

## Acceptance
Compare actual screenshots at matched logical viewports and orientation; playable table unobstructed, no lost action, no accidental strike, no new PWA/network dependency, existing test matrix passes, no hardware claim without target hardware. Measure build size, render operations and native browser separately.
