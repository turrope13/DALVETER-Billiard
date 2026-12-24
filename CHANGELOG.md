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
- Candidate local checks: 113 game + 5 PWA policy tests, typecheck and build PASS. Browser recovered; final candidate 16/16 real browser checkpoints PASS on Chromium SwiftShader, including five layout sizes and offline reload. Not device FPS.

## Cycle 003
- Safe v1 persistence decoding and failure handling; explicit storage warning.
- Deterministic physical-tick replay sampling and terminal endpoint before adjudication.
- Conservative correction for a missed first interior ball collision; no claim of general continuous collision detection.
- Explicit foul status, accessible handoff notice, opaque HUD, pinned menu and responsive controls.
- Original PWA icons and relocatable Web App Manifest, hashed precache of 8 assets; browser recovery and smoke scripts with signed package pins.
- Candidate local game 132/132, UI host 15/15, PWA source 9/9 and dist 5/5, TypeScript and build PASS. Browser and final independent gates pending.

## CYCLE 004 (candidate)
- Corrected opposite-rail spin kick sign; 180-degree symmetry and head-on controls.
- Local licensed variable fonts, bounded procedural font selection and explicit WebGL startup retry.
- Compact gameplay HUD with expandable score/detail, mode-correct ball pips, selected camera semantics, reduced short-landscape spin pad.
- Bounded local handoff cards and independent browser test tools; no new runtime packages.

## CYCLE 005 (candidate)
- Corrects phantom pot behavior at pocket jaws and side lip crossings while maintaining bounded legal corner travel. New trajectory-grid tests and actual geometry controls.
- Nine-ball rival safety search in local Web Worker, exact plan angle/power, fallback and lifecycle cancellation.
- Local profile export/import with strict versioned schema, preview/explicit confirmation and write-before-memory replacement; stale/deleted/unreadable records fail closed. No upload.

## CYCLE 006 (candidate)
- Stable camera framing based on actual HUD occluders; correct live layout on resize and cancellation of stale placement/charge.
- Native graphics-context pause and explicit resume of the same match; cancels uncommitted actions, retains committed shots and scores, guards worker and profile lifecycle.
- Swept short grazing corner entry recovery with conservative concurrent-event guards; no universal TOI claim.
- Equal club called-pocket rules for AI/player, deliberate short order tap versus long aim gesture, exact plan applied; full deterministic callback match fixtures.

## CYCLE 007 (candidate)
- Short portrait/landscape HUD: one compact footer row, accessible native Info/tools drawer, preserves readable full-table view and 44px primary controls.
- Extreme logical viewport constrained guidance, sticky Menu, no new input through modal, no false claim of pausing existing shot/AI; resize recovers same match.
- Explicit cancellation of held nudge, spin and power pointer captures, native dialog focus recovery after stale pointer, prior RED independently exercised.
- Context, storage-concurrency, analytic free-ball and quality research remain separate development labs, not runtime changes.

## CYCLE 008 candidate
- Original cloth, lighting, pockets, shaft and aiming guide adjusted for greater visible separation. All four existing felt colors independently sampled in exact Chromium.
- Correct solid/stripe color pairing for all seven numbered colors; larger number markings and unit rack-decal orientation. Ball dimensions, rules, engine and profile unchanged; test harness now uses actual Three quaternion API for visual rack reset.
- New zero-win/zero-loss profile sees training first with an explicit no-entry-fee explanation. Existing profiles with completed matches retain competitive-first menu.
- Local cycle 008 411/411 automated, compile/build pass, 28/28 deterministic callback matches and 656 real physics shots. Exact browser regression runs separately. No claimed physical performance, Android acceptance or production release.

Independent exact C8 browser core18, font7, profile21+8, active graphics5, called pocket11, native PWA upgrade8 =78 checkpoints PASS, 0 unexpected errors or observed external requests. Additional worker/short-modal GL probes not counted until receipt.

## CYCLE 009 candidate
- Correct first-frame and post-resume RAF timestamps: effective dt nonnegative, clock monotonic, existing 50ms cap. Five actual extracted frame consumer tests, independent four RED/GREEN controls, instrumented natural negative timestamps no longer resurrect all-six pocket highlights.
- Rules screen previously trapped touch users on three tested short logical sizes. Group all eleven existing instructions without changing rule text; panel uses remaining viewport height and scroll region, persistent 44px return, named sections, keyboard focus/Escape and return focus. Native text pan/pinch remains enabled (no custom gesture).
- 345 game +71 other automatic checks =416 PASS, typecheck/build PASS, 28 completed deterministic callback matches, 656 physical shots. Exact combined browser validation in progress.
- Sharp AI retargeting NOT integrated: independent adverse early loss in two call-disabled fixtures. Rule reducer and cosmetic progress candidates remain separate; no storage or rules change here.

## CYCLE 010 candidate
- Club Eight: after all colored balls have been cleared through fouls while the table remains open, allow a legal non-break pot of the sole remaining eight to win. Preserve bad-call/scratch/early-eight and assigned-group outcomes. Independent 123,136 reducer states changed only two intended cases; 32 actual-handler tests and chained last-color scratch then seat handoff proof.
- Read-only local profile progress: 13 derived cosmetic milestones, honest recorded matches/wins/streak/daily/cue/felt, exact BigInt totals, impossible streaks unavailable, no award/coin/storage mutation. Modal closes on graphics pause, explicit close and focus return.
- Rules 200% root text masthead: intrinsic brand and points wrap without collision, heading words not split, persistent 44px return; five isolated ordinary sizes geometry unchanged and native font200 visual predicates 9/9/line fragments78/78.
- Exact combined local 473/473 automation, typecheck/build pass, 28 callback matches/656 physics shots. Combined native browser acceptance underway. No strict WPA rule profile, hardware FPS, native Android or signed release.
- Separate Android SAF/WebView packaging and guarded AI worker labs not part of C10 runtime.

## CYCLE 011 candidate
- Strict worker-side comparison for sharp Club eight-ball, assigned closed fallback only. Both shaped original and alternative share the same random draws; worker receives cloned board and two saved exact shot/call pairs, returns decision only. Strictly checks both raw/called actual simulated outcomes, 600 ticks/trial and 1200 total, original on uncertain/timeout/reject and no stale strike. Other difficulties, open table, ball in hand, nine path preserve prior preparation. No claim original fallback is always legal.
- Shared called-pot credit/respot helper used by live view and worker; same old order/geometry. Independent 2240 comparisons (including scratches and eight pots) identical.
- Keyboard native aim-left/right buttons now handle semantic detail0 click, while touch/mouse pointer down/hold behavior unchanged. Exact C10 RED2 and isolated C11 GREEN2 at320/568, real rendered guide comparison; no duplicate movement or shot.
- Exact combined local 497/497 automatic, typecheck/build PASS, 28 callback matches/656 physics shots. Independent actual worker-conditioned host tests passed; native strict guard diagnosis and final exact browser acceptance in progress. No full authentic new match outcome claim.
- Android separate diagnostic stage fix reached Java compile and assembleDebug, but Lint GestureBackNavigation failure blocks acceptance; no inspected APK or device.

## CYCLE 012 candidate
- Session-only menu graphics quality selection (standard/low/medium/high/auto). Explicit user selection applies between matches, and native lost-context recovery disposes stale Three shadow target; genuine dev idle remount preserves selected tier with new-context limits or explicitly falls back to Standard.
- Hint button shows the virtual-point price before activation, reachable by keyboard. Compact quality labels and wrapped accessible help replace clipped native option text.
- Local exact R3: 516/516 automation, 28/28 callback matches/656 physical strikes, build/typecheck. Independent source review passed; exact browser acceptance and hosted CI pending. Actual device/FPS not verified.

## CYCLE 013 candidate
- Reject duplicate decoded JSON object keys in V1 and legacy profile imports, including escaped/nested keys. The bounded iterative scan runs after standard grammar parsing; whitespace, valid escapes, distinct scope, and existing schema/confirmation/export behavior preserved. Replacing pending preview on invalid attempt does not mutate profile.
- Exact combined 530/530 automatic, TypeScript/Vite PASS, actual Chromium profile transfer 23/23. Independent 2000 JSON scenarios passed. Exact context recovery8 also PASS. Wider browser/CI acceptance pending.

## CYCLE 014 candidate
- At 320dp / synthetic 200% text, preserve menu Training label and playing Menu hit area: adapt grid to intrinsic text, cap non-text arrow/spin sizes, retain minimum target. No action, currency or renderer changes in UI patch.
- Reuse fixed Three guide position/line-distance buffers; avoid redundant per-frame attribute replacement/transfer when bytes unchanged. Initial draw range and cumulative Float32 math preserved, ghost/pocket unaffected.
- Exact combined 532/532 automated, TypeScript/Vite, 28 callback matches/656 strikes. Exact native core/modal18, guide/dynamic/context12, two quality tier steady 48 frames show redundant upload 24→0 per tier, no observed errors/network. Exact final 320/100 and 200% two 9/9 native rows PASS; CI pending. No device FPS or leak claim.

## CYCLE 015 candidate
- Observe trusted other-document localStorage events and stop subsequent writes when conflict is observed, including ABA and removal; keeps current in-memory branch exportable. No write reversal, auto-merge or reload, and no claim atomic CAS.
- Explicit current-session JSON export and separately named saved-profile JSON export through one bounded read on click, strict shared V1 validation. Missing/denied/invalid saved data yields no file; no invented defaults. Honest conflict/failed-write messages and stale success wording.
- Exact combined 557/557 automatic, TypeScript/Vite, 28 callback matches/656 strikes. Exact actual 12/12 focused browser including two-document staged races, six downloads and 320/200 targets. Wider browser and CI pending.

## CYCLE 016 candidate
- In Club Nine Sharp mode, validate exact already-shaped risky direct plan on Worker; if original has wrong first contact, optionally use validated bounded non-pot safety plan. Legal first contacts preserved; timeout, error or uncertainty retains original without reshaping. No other difficulty/rules or physics changes.
- Dedicated verified-direct request/response, frozen snapshot, scoped counters and exact deterministic safety candidate ordinal validation. Malformed/stale reply cannot alter original; no added RNG or UI-thread physics. Independent paired and lifecycle checks.
- Exact combined 579/579 automated, TypeScript/Vite, 28 callback matches/656 strikes. 20k new synthetic positions: 399/402 confirmed wrong-first corrected, 3 unchanged, both legal scoring originals preserved. Exact C16 QA-only actual Worker seven native scenarios PASS; hosted CI and wider browser pending.

## CYCLE 017 candidate
- Named opponent difficulty group, and native difficulty button pressed state; exactly one reflects the existing difficulty. Four ordinary setting buttons expose stable accessible switch name and checked state (called pocket, virtual entry fee, camera shake, vibration). Existing styles, handlers, state, disabled condition, virtual price and game logic unchanged.
- Updated affected browser QA selectors/assertions, new menu semantics native fixture. Exact 586/586 automation, TypeScript/Vite, 28 matches/656 strikes. Exact menu native 11/11, affected called-pocket11 and profile23 PASS, no physical TalkBack claim.

## CYCLE 018 candidate
- Release only table-owned ball/guide/trail/felt BufferGeometry through public Three dispose while the native context is genuinely lost, before restored generation allocates buffers. Normal cleanup uses same explicit ownership list. Preserve CPU state and game/pause/generation; shared Sprite geometry and other renderer-managed resources not traversed.
- Actual previous native 0/1/2 restores RED stale deletion0/17/34 with INVALID_OPERATION on restored unmount; scoped GREEN0/0/0. Exact C18 actual QA-only native3/3 sequences no stale deletion or errors, 48 diagnostic assertions and nine real shots/trails including freshly remounted canvases. No full cache/leak/physical GPU proof.
- Exact local 587/587 automatic, TS/Vite, 28 callback matches/656 strikes. Hosted and broader browser pending.

## CYCLE 019 candidate
- Hotseat pass and terminal result use named native phase decisions; inert HUD/footer blocks covered keyboard actions, explicit focus returns safely, Escape does not silently abandon, modal closes on graphics pause and constrained modal remains exclusive. No game/coin/rule/store or renderer changes.
- Actual previous Hotseat pass after trusted first foul, Tab focused covered Menu and Enter abandoned match, 260 virtual points unchanged. Host RED0/4→4/4, independent SSR21 and hook4. Exact 591/591 automation, TS/Vite, 28 matches/656 strikes. Exact native Hotseat15/15 GREEN R2 and hosted CI pending, terminal real match/focus browser separately.

## CYCLE 020 candidate
- Optional explicitly opened device-local checkpoint vault in existing profile transfer panel. Select one validated memory or saved copy, separate confirmation before append, list/read and real portable JSON download. Append-only IDB transactions, 32 slots, no silent pruning or automatic migration/write on startup. Existing profile restore preview/confirmation is sole active profile write path; conflicted session remains blocked. API denial/unavailable keeps ordinary JSON transfer.
- Exact local canonical suite 609/609 (519 game+90 other), independent separate 8 duplicate legacy UI executions not counted; TypeScript/Vite, 28 matches/656 strikes. Exact native full-app7/7 at 320/200, 2 IDB copies and four actual downloads, conflict denied restore then existing confirm after reload writes once. Not old-storage CAS, durable backup or actual device claim. Wider browser and hosted CI pending.

## CYCLE 021 candidate
- Respect live system reduced-motion preference: one MediaQueryList, read current matches per frame; static composed attract/result camera without automatic orbit, eased drift or residual shake. Next stroke captures preference to avoid mid-swing rewind; actual physical strike unchanged. Normal orbit/camera path bit-equivalent to old across independent host differential.
- Exact local 616/616 automation, TS/Vite, 28 matches/656 strikes; 24,000 normal camera comparisons exact plus 12,288 independent exact normal/raycast comparisons. Exact actual native motion5/5 GREEN and hosted CI pending.

## CYCLE 022 candidate
- Wrap compact portrait camera/Info controls and cap only whitespace/padding, preserving scaled text and earlier short layouts. Native scoped 4/4 (36 assertions), real touch and point/phase unchanged; separate 320px/200% table legibility remains open (min ball 3.142px vs 6px gate).
- Add three deterministic neutral fixed-step property tests covering 32 legal synthetic strokes and post-sleep stability. Independent 160-shot research and isolated friction/ledger mutant failures; no physics solver change.
- C22 exact local 619/619 automatic, typecheck/build, 28 deterministic matches/656 strikes. Hosted CI and wider current browser checks pending. Android debug C16 is older; no device acceptance.

## CYCLE 023 candidate
- Correct aim guide for legal submillimetre approach, inward exact contact and noncontact tangent; stable geometric entry root, no collision solver, AI, rules or rail/pocket changes. Six genuine controls/regressions.
- C23 local 625/625 (535 game +90), TypeScript/Vite, 28 deterministic matches/656 strikes. Independent actual host guide proof and 30k ordinary ray checks; hosted and native C23 pending. Geometric simultaneous-hit tie and pocket/rail approximation remain separate.
