# Short logical viewport HUD / C7 candidate — verification ledger
Status: R6 isolated candidate; host/build GREEN; actual final Chromium 4 playable viewport cases + 1 intentional constrained guidance case GREEN. Native focus/capture tests passed. Merge only after independent review. Frozen C6 pre-tiny checkpoint remains untouched.

## Exact scope and source
Base: cycle006-root source club-ui.tsx SHA-256 d4b6a67712938d3e083e44a6d734aaf0b1acb873f7d71837c3ab9698c2dabcb0, styles.css b05568679626c64fc6e4b7d59b60a96dd45b6bcde64ee135ac4bb81c18ab425b. Only these two files changed. View b577fc44555e6bc77f8eaaa5829ccbd88e0d4e7d176e07b7cdbc08e4c790eefe and store 7cd372857119eb8f042dc62b8c160e41462391bd0d3ab26474d59b53216f81af remained byte-identical.
R6 patch `short-hud-r6.patch`, SHA-256 9f6e4931f560111c8efead81ad64188004756069b3dbc29bd458a204de75c3c5; git apply --check against current C6 base PASS. Exact local production dist `338be210710917a4c3571a9153eca798adee33c16c08266172ef21f36a2b8f66`; manifest/worker hashes in short-hud-r6-dist-pins.txt. Typecheck, game 298, UI 26, PWA 9, dist 5, build all PASS.

## Design
- 390×422 short logical portrait: primary HUD reduced to one compact row, single-row footer, visible 44+ CSS px camera/Info/menu/nudge/spin/power targets. During ball-in-hand the mode is already forced overhead, so irrelevant camera preference and disabled power no longer consume essential placement/foul space in this short portrait. Known assigned group/lowest-ball rule is prioritized over generic aiming help after placement; full original text remains available in Info. All other layouts keep existing camera preference and gameplay controls.
- Short landscape and short portrait Info now opens a real native modal view. Full instruction, group, potted-ball details and all secondary tools displayed, scrollable if needed. Returning closes it and restores focus to Info. No duplicate/pinned invisible copy of tools; native modal confines touch, key propagation blocked specifically for game shortcuts, active PowerPull canceled. If GL native context is lost, Info modal is dismissed so existing graphics recovery UI remains reachable.
- Extreme logical viewport uses explicit constrained guidance (height <=279 CSS px, width <=280 CSS px, certain extremely short portrait). This is not a playable-table acceptance at 422×195: user can enlarge area/reduce zoom/rotate or return via Menu. Native modal intentionally covers game, prevents new input, and keeps same match unless user chooses Menu. **It does not pause the game engine; an already committed shot/AI turn continues.** In-flight gesture/capture cancellation is not equivalent to stopping physics.
- R6 releases owned camera-related UI captures and stops Nudge interval on resize/layout/disabling; explicit modal gates on Nudge/Spin/Power guard stale events. Native focus maintenance on pointer completion/focus-in prevents an old captured touch release from leaving keyboard focus outside the modal.

## Evidence history — exact distinctions
Prior camera without HUD patch (0f351b6f): 390×422 DPR2 3.997 CSS px, extreme 422×195 DPR2 closed 0.800 px with 43px obstructed power and effectively blank fogged table; 568×320 expanded 5.992 px. See QUALITY_REPORT.md.
- R1 local build c87a7997: actual ordinary four playable scenarios and extreme explicit guidance PASS; short portrait real hotseat hand/foul visible, post-foul min ball 5.969 narrowly below 6px criterion (test then measured, did not require threshold there). Adjusted footer by 2 CSS px without shrinking any control.
- R4 build 38dbaf5f: exact actual portrait closed 6.210 CSS px and post-foul 6.004 >=6; drawer focus/Escape, active charge cancellation, real hotseat foul all PASS. Actual extreme native modal PASS: same runtime on resize, no new aim/shot from trusted input, fresh power shot and then constrained viewport advanced shotTime 0.0167→0.4332s, still shot. This is measured continuation, not a pause.
- R5 build e1b218a1: explicit held-Nudge/Power/Spin modal guards. Actual 390×422 portrait PASS and ordinary landscape tests; extra extreme held-Nudge scenario correctly RED: eye orientation remained stationary while held Nudge under modal, but stale pre-modal touch release left document.activeElement outside modal. R6 targets this observed edge by releasing owned captures and maintaining modal focus after stale native pointer completion. Preserve RED receipt (short-hud-r5-extreme/results.json).
- R6: exact new SHA independently rerun and all listed final cases PASS. Preserves prior failure receipts as negative controls.

## Acceptance and integration notes
Reproducible short_hud_smoke.py, camera_quality.py under reconciliation folder; exact pinned dist, trusted local Chromium/SwiftShader, no app code injection or external services. DPR2 with halved logical viewport is a **browser zoom-equivalent layout**, not native Android/font-scale/pinch/physical-device proof. Pass classifications separate playable 6px/44px layout and intentional constrained guidance.
C6 prior layout_matrix assumed pips always expand on same surface. For short modal Info, update that obsolete assertion to real modal open, tools/details/targets, focus/keyboard, close and restore camera; retain existing checks on 320×568 and 390×844 normal-height layouts. Do not call extreme guidance full gameplay. Physical Android, unusually large accessibility fonts, detailed storage conflict text and untested viewports remain separate acceptance.

## R6 final actual Chromium acceptance — same exact dist

| CSS viewport / DPR | Mode | min conservative ball CSS px | outcome |
|---|---|---:|---|
| 390×422 / 2 | normal play + explicit Info drawer | 6.210 | PASS |
| 568×320 / 1 | normal play + explicit Info drawer | 7.300 | PASS |
| 844×390 / 1 | normal play + explicit Info drawer | 9.796 | PASS |
| 640×360 / 2 | normal play + explicit Info drawer | 8.730 | PASS |
| 422×195 / 2 | intentional constrained guidance | not playable | PASS guidance only |

Portrait additional actual hand: 6.150px; real hotseat post-foul hand: 6.004px; full playable rails/pockets clear and all visible primary targets ≥44px. Real legal placement, weak committed shot, handoff foul and visible full follow-up instruction; live charge canceled on Info opening, held Space never charged in drawer, Escape restored Info focus.

Extreme: actual 65×44 CSS Menu inside/hit; previous held Nudge stops under modal, stale touch release activeElement is DIALOG inside; held keyboard and trusted modal drag cannot alter eye orientation/charge/fire. Escape leaves required guidance visible. Resize back same runtime and 6.210px usable table. Already committed shot advanced from phase shot to aim under constraint (not engine pause); earlier R4 run measured positive shotTime advancement directly.

Landscape: all three four-primary-control/other primary control checks, Info tools/pips, modal keyboard isolation, Escape/focus and camera fit on return PASS; 568×320 additionally real WebGL context loss while drawer open, drawer dismissed, same runtime/canvas + explicit resume + GL error 0. No page errors or observed unexpected external requests.

- `short-hud-r6-extreme/results.json` SHA-256 `7b2a3626c049af94aa178a7d26da0ea01878c4f394be97915e0b14f14ff34163`
- `short-hud-r6-portrait/results.json` SHA-256 `55f620510e6ecafba8f4fb5459027d48f5cd6783536c4ba5807f976e0d2eaac1`
- `short-hud-r6-landscape/results.json` SHA-256 `a4c5b8af123f9cbc91512a84c1221c92fd1e0a8aaa46b55210a982c26c19d77f`
