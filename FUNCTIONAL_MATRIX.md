# Functional acceptance matrix — C4 candidate

Exact previous verified source: 14405a195cb459ad3faea1a619e4e3c8a88c5559. Latest local build manifest 27f4f4c97780a830f16005cb523ac0adb54a67a3e3e79a33e649ff670e2863b8. This is not a release certificate.

| Area | Evidence | Status |
| --- | --- | --- |
| Standalone shell | exact C3 hosted CI PASS, 101/101 source hashes; C4 local typecheck/build | PASS local, hosted C4 pending |
| Physics | 147 full game tests PASS; rail spin 180-degree symmetry and partial grazing CCD | PARTIAL physical realism; pocket jaw and continuous rotational model not integrated |
| Eight-ball / nine-ball | source and rule/handler regression; actual browser nine startup & strike | PARTIAL; full WPA compliance and complete matches unverified |
| Practice / daily / hotseat | source, unit/rule/handler fixtures; compact score SSR | PARTIAL; full actual end-to-end matches required |
| AI | direct baseline opponent and replay guards; nine-ball worker prototype separate | PARTIAL; new worker not integrated |
| Touch / keyboard | actual C3 browser 16/16, final C4 r3 16/16 | PASS exact C4 browser; physical device unverified |
| Visual UI | compact HUD; local SSR 26/26; verified 5-size r2 geometry | PARTIAL; table framing and high font zoom pending |
| Fonts | pinned OFL WOFF2 hashes, local font helper and final C4 real offline browser glyphs | PASS exact C4 browser |
| Save / restore | C3 fail-closed persistence, game storage regressions | PARTIAL; C5 portable profile codec+atomic import not integrated |
| Offline / PWA | exact C3 8/8 actual cached assets and offline reload; final C4 12/12 real cached asset hashes and offline restart | PASS exact C4 browser; physical install unverified |
| Active WebGL context loss | independent injected failure shows continuing frame loop | FAIL; startup retry is separate and tested |
| Multiplayer | removed nonessential platform server/P2P coupling from standalone | NOT RUN; no released multiplayer |
| Performance | software Chromium and deterministic host tests | NOT RUN physical mobile CPU/GPU/FPS |
| Android APK / RuStore | no APK or native launch in C4 | NOT RUN; no release |

Tests are scoped to exact source or asset manifest; no sum across independent prototypes. See C003/C004 receipts and known issues.

## CYCLE005 candidate delta (base 603e72f9...)
- Physics R3 218 combined game tests, broad deterministic pocket grid and independent multi-ball checks: PASS specific geometry, not complete CCD.
- Local Web Worker 9-ball safety, bounded fallback and exact strike: PASS isolated worker/replay and combined tests; final exact C5 browser core 16/16, font 7/7, profile 21/21.
- Local profile export/import & stale ordinary writes: PASS combined tests and independent 5/5; final exact profile browser 21/21 PASS including two live tabs, no active-match backup or atomic CAS claim.
- C6 camera and active WebGL loss are not part of C5 source. No native device/FPS.

## CYCLE006 candidate delta (base c61f8610...)
- Stable whole-table/eye camera and native context loss recovery, separate previous exact Chromium evidence; current pre-small-layout integrated source 298 game tests + other automation, final exact browser acceptance in progress.
- Swept corner entry and matched club called-pocket logic. Five deterministic full mode matches use real physics and production callbacks with virtual clock/render seams, not full actual browser gameplay.
- Profile UI and direct token epoch guarded on graphics loss. Isolated native loss scenarios validated; current exact end-to-end rerun pending.
- Extreme short 200% reflow layout HOLD, high font zoom and real Android devices remain unverified. No release.

Final pre-tiny C6: 338 game and 71 other automation checks =409; deterministic full production-callback matches 28/28 separately. Exact Chromium 68 checkpoints PASS (core16,font7,profile transfer21,profile context8,native active recovery5,called-pocket11). Normal viewports passed; extreme 200%-reflow table layout remains HOLD, distinct C7 patch now being validated. Physical Android/FPS and real full browser match outcomes remain unverified.

Native C5→C6 update: 8/8 PASS including waiting until old tabs all close, profile/410 coins retained, scope-only cache cleanup, new version offline reload. Exact browser total 76. Tiny HUD remains separate C7.

## CYCLE007 candidate
Short landscape/portrait Info is a native modal; standard viewport play remains full fit. At very short logical width/height, explicit constrained guidance prevents new shots and preserves match on resize. Exact R6 targeted 4 playable +1 constrained cases PASS; final combined core/profile/context/GL/called-pocket runs underway. Do not equate 422×195 constraint with playable layout or synthetic DPR2 with physical Android accessibility.

Final exact C7 81 Chromium checkpoints PASS, 4 targeted playable +1 constraint case separately. Native PWA C6→C7 upgrade8/8, profile and context29/29, GL8/8. Core18/18 includes six playable matrix sizes and explicit constrained layout. No physical phone/APK/system accessibility or hardware FPS claim.

## CYCLE 008 candidate
- Graphics: exact Chromium samples show stronger felt/guide/cue contrast for all four existing cloth variants and correct seven solid/stripe hue pairs. Larger decal at rack; independent numeric and geometry checks pass. Not a complete accessibility/color-deficiency audit.
- Onboarding: actual first-run practice button 154×48 with no-entry-fee instruction; synthetic returning profile wins=1 retains existing order, no new fee or persistent field.
- 340 game, 71 other automation, typecheck/Vite all PASS; 28 deterministic callback matches completed. Exact browser core, graphics recovery and transfer regression in progress; no APK or native-device FPS.

Independent exact C8 browser core18, font7, profile21+8, active graphics5, called pocket11, native PWA upgrade8 =78 checkpoints PASS, 0 unexpected errors or observed external requests. Additional worker/short-modal GL probes not counted until receipt.

## CYCLE 009 candidate
- Timing: isolated C9 negative startup RAF instrumented trace 2 cold contexts raw backdated, clamped effectively zero; no spurious flashes. Actual positive pot and native GL recovery independently passed on frame-only build; exact combined recheck separately. All existing physics match outcomes in host harness unchanged.
- Rules/tutorial: exact C8 trapped 320×568,568×320,422×195; isolated candidate root text, scrolling and persistent return tested, exact C9 full combined matrix pending.
- No AI sharp retarget, scoring/rule/profile schema change. 416 local automated checks PASS; all 28 deterministic callback matches complete. Physical Android and APK still NOT RUN.

## CYCLE 010 candidate
- Club sole-eight correction: independent 123136 reducer grid only2 intended differences, exact real handler32 GREEN after16 of32 on C8; actual chained last colored scratch→seat handoff→eight on fixture state. No complete competitive sport rules claim.
- Progress: 13 cosmetic achievements and recorded outcomes, no fake history/points award. Exact helper 18 tests plus independent 3 tests, 22425 streak states/large counters; isolated native10/10, pre-masthead combined max counters/text200 2/2. Final combined browser separately.
- Rules large text: C9 actual three visual failures; C10 isolated 9/9 visual predicates, 78/78 text fragments, five normal sizes PASS. Exact combined matrix underway.
- 473/473 exact local automated checks and 28/28 callback matches/656 shots; TypeScript/Vite PASS. No physical device or APK acceptance.

## CYCLE 011 candidate
- Sharp assigned eight-ball fallback: strict actual worker simulation and generation-bound choice; 103 known changed rows94 accept/9 reject including both premature-loss adverse alternatives; independent 154 focused runtime/worker/rules tests plus separate controls not aggregated. Native actual Worker protocol on final verified bytes3/3 (synthetic direct input); actual in-game dispatch diagnosis and complete final browser separate.
- Called-pot equivalence: independent 2240 old/new comparisons exact incl 343 scratches/343 black and 4506 respots. Existing 28 complete deterministic callback matches unchanged.
- Keyboard aim: actual two baseline keyboard clicks lists did not move guide, isolated exact C11 keyboard Enter/Space matches touch render and restores inverse at 320×568 and 568×320; mouse hold stops, no charge/strike or virtual score change. No physical AT claim.
- 497 local automation PASS, build/typecheck. Native Android separate compile diagnostic got to APK task but Lint blocks inspection; no acceptably delivered APK/device.

## CYCLE 012 candidate
- Graphics quality between matches: initial actual native five tiers, same-canvas resize/recovery PASS; explicit developer idle remount RED then scoped GREEN. Final combined artifact exact fresh browser pending; no device FPS.
- Hint price/keyboard: explicit 20 virtual points and trusted Enter once; exact earlier combined no stroke/duplicate charge. Compact final quality visibility pending.
- Local exact 516/516 automatic checks, 28/28 complete deterministic callback matches and 656 real physics shots. No real money, no release.

## CYCLE 013 candidate
- Shared V1 profile import stricter duplicate decoded key validation before existing preview/confirm, 23/23 actual browser including new envelope/legacy duplicate and valid escaped/whitespace controls. No schema or auto-write changes; Android native SAF unverified.
- 530/530 local automatic tests, TypeScript/Vite. Exact context recovery8 PASS; wider browser and CI acceptance pending.

## CYCLE 014 candidate
- Actual old 320/200 Training/Menu clipped; isolated R1 real hit/glyph 9/9, final normal layout/core18 and targeted font 9/9 each PASS.
- Actual final native Standard/Low stationary 24 frames each; prior exact C12 24 buffer creates and 24 uploads each →0, draw medians unchanged. Dynamic aim, ghost, context loss and resumed shot12/12; no hardware FPS or leak claim.
- Exact 532/532 automation and 28/28 callback matches, 656 physical strikes; TS/Vite. Wider browser and CI pending.

## CYCLE 015 candidate
- Trusted external storage conflict blocks later writes/stale import token, current memory and saved copies distinct. Saved explicit click reads once and no write; memory/render reads zero, invalid duplicate/missing/denied saved no download. Actual focused Chromium 12/12 incl six real JSON downloads and 320px/200% hit; staged same-initial 12/12 demonstrated residual non-atomic race. Not CAS.
- Exact local 557/557 automatic, 28/28 callback matches/656 strikes, TypeScript/Vite. Wider browser/device/CI pending.

## CYCLE 016 candidate
- Nine Sharp measured guarded direct correction: fresh 20k synthetic boards, 402 confirmed wrong-first,399 corrected to bounded safe non-pot,3 original fallback,2 legal scoring controls preserved; old Club/Soft and prior replies unchanged. No complete competitive device or runtime guarantee.
- Exact local 579/579 automatic, 28/28 callback matches/656 physical strikes, TS/Vite; Exact C16 native QA-only7/7 PASS; wider browser and hosted CI pending.

## CYCLE 017 candidate
- Actual browser menu AX named difficulty group, selected button, stable four switch names/checked states; trusted keyboard/touch, virtual entry disabled at79, profile unchanged/reload. 11/11 scoped, affected exact profile23 and called-pocket11 PASS.
- Exact local 586/586 automatic, 28/28 callback matches/656 physics strikes, TypeScript/Vite. Wider browser and hosted CI pending.

## CYCLE 018 candidate
- Browser native exact teardown after 0/1/2 context loss restores: 3/3 QA sequences, zero stale deletion/GL errors, preserved profile and live game, real remount/shot and trail. Default build byte-identical 15/15, no fixture hook shipped.
- Exact 587/587 automation, 28/28 callback matches/656 physics strikes, TS/Vite. Wider browser and hosted CI pending.

## CYCLE 019 candidate
- Actual prior Hotseat foul/pass Tab and Enter activated visually covered Menu, abandoned match; proposed named native decision dialog/inert and explicit focus. Host exact 591/591 and independent SSR/hook controls, actual current native Hotseat15/15 R2 GREEN. No terminal actual-match claim.

## CYCLE 020 candidate
- Explicit optional local vault create/confirm/list/download/restore via existing import only; actual full-app Chromium7/7, root 320px font200, real two copies and four downloads. API unavailable leaves ordinary transfer. Separate native research8/8 proved IDB transaction race/rollback/32 cap, not production test count/CAS.
- Exact 609/609 canonical automation, TypeScript/Vite, 28/28 callback matches and656 physics strikes. Wider browser and CI pending.

## CYCLE 021 candidate
- Static reduced backdrop, immediate shake suppression, live MediaQueryList, next stroke preference latch. Host RED5/7→7/7, normal equal 24,000+12,288 comparisons, real physics/AI inputs unchanged. Exact native browser5/5 GREEN.
- Exact local 616/616 automatic, TypeScript/Vite, 28 matches/656 strikes, hosted pending.
