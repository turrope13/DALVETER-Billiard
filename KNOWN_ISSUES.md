# Known issues — STAGE 001

- Fixed in integrated standalone candidate, 75/75 game unit tests: first-hit lateral spin transfer depended on ball ordering and failed lateral momentum conservation; spotting 8/9 could overlap a live cue ball; hint label used `$`. TypeScript and production build passed. Browser verification pending.
- P1: `view.ts` pointercancel treated as pointerup, PowerPull has no pointer ownership; old gesture after new game and keyboard focus can dispatch unintended shot. Browser reproduction pending.
- P1: `view.ts` replay may interrupt AI phase and not resume opponent turn. Browser reproduction pending.
- P1: called-pocket respot and scratch cue placement still contain unchecked fallback paths. Separate targeted regression required.
- P1: initial WebGL initialization failures silently leave menu without a working game. Existing archive screenshot has an empty canvas background despite smoke `hasCanvas`. New screenshots and actual rendering needed.
- P1: separate WPA rule profile required; do not silently change existing club rules. 8-ball break, first contact, called pocket, 9-ball rack/push-out/3 fouls differ from WPA 2026.
- P2: no service worker/offline reload proof and no active match restart restoration. Local profile only; APK not tested.
- No license assigned to exported project; owner authorizes source publication, not blanket open-source relicensing. Do not copy external assets or Grok exports; retain dependency notices before shipping bundles.

## Cycle 002 follow-up
- Input cancellation, mixed keyboard/pointer, stale replay and cue placement have new deterministic local regressions and fixes in candidate; browser touch confirmation pending. Do not equate handler fixture with real dispatch.
- Still open: real max-power grazing tunneling from legal position, profile data validation/storage exceptions, false-foul banner in nine-ball, mobile low-contrast HUD and cropped table, persistent replay chronology, WebGL error recovery, install manifest/icons and physical Android. Baseline actual software-GL captures confirm rendered table, but camera and accessibility need improvement.

## Cycle 003 follow-up
- Local regressions confirm storage failure guards, timed replay, first missed grazing contact and foul notice. Real mobile input and updated layout require current browser pass.
- Open: camera fit, actual Android/PWA OS install, full WPA rule profile, AI safety, font adoption, calibrated rolling/angular states. Conservative collision correction is NOT full CCD; unmodeled rail/cluster events remain.
- Guarded storage preserves memory on denied writes, but no guarantee of durable persistence; profile export/import not implemented.

### CYCLE004 follow-ups
- Active WebGL context loss can leave game frame loop progressing; startup retry is separate. Need state-safe pause/recovery.
- Actual camera framing and ball size on small viewports remain acceptance gates: compact HUD is not proof of full tabletop visibility.
- High-speed near-mouth side and corner escape incorrectly counts a pot. Independent RED fixture and conservative patch candidate exist, not integrated in C004.
- Bounded AI safety search and worker protocol candidate tested in isolation; not shipped pending integration browser/cancellation checks.
- Strict profile codec and write-before-memory preview/confirm candidate tested by agent, not wired to UI yet. No public import claim.

### CYCLE005 follow-ups
- Same-tab/observed cross-tab data protection now covers ordinary persistence; simultaneous localStorage writers still lack atomic CAS. Explicit user export/import is local profile, not active match backup.
- Corner short grazing chord crossing entirely within a fixed timestep remains a collision limitation.
- AI 350ms watchdog is best effort; fallback on weak devices can be less competitive. Full mode matches and optional call-pocket fairness need additional tests.
- Camera and active WebGL restoration are isolated C6 candidates; not shipped here. Full Android/RuStore acceptance not run.

### CYCLE006 follow-ups
- Extremely short reflow viewports 422×195 and 390×422 may not expose usable table/control geometry. Explicit constrained layout and accessible HUD redesign candidate pending.
- Physical phone FPS, Android/PWA install, full native device acceptance remain unverified. Context restore on software WebGL is not device GPU proof.
- Full official WPA discipline implementation remains separate; optional club called-pocket policy differs from WPA.
- Concurrent ball/rail/pocket events intentionally fall back to existing R3; no full exact time-of-impact solver. Host CPU cost of swept check was ~9% on one lab benchmark, not phone FPS.

### CYCLE007
- 422×195 and similarly too-small logical viewports deliberately show a constraint modal, rather than misleading cropped/hidden play. Current fired shot/AI continues; resize returns same match. This is not a game pause or universal 200%-zoom acceptance.
- Browser software rendering only; native phone OS font zoom, orientation controls, hardware FPS, Android APK and release are still unverified.
- IndexedDB atomic profile head prototype is separate; no schema migration here. Legacy old SW tabs can write localStorage even when modern Web Locks held, so new design must not dual-write or auto-reimport.
- Analytic free-ball slide/roll/spin and quality-adaptive presets are research candidates, not shipped. No speculative pool coefficients.

### CYCLE 008 follow-ups
- Early-game transient pale pocket rings observed in some C7 and C8 Chromium frames. Exact callback extraction confirms a negative frame delta can resurrect zero-life pocket highlights; an instrumented observation-only Chromium build (not untouched production bytes) at 1280×720 traced a natural first-frame dt of about −0.61 s activating all six rings without a pot; fix is a separate C9 candidate, not included here. No claim that every screenshot is steady-state.
- Four felt contrast samples are image-pixel estimates, not formal WCAG conformance, color-deficiency or two-digit small-ball readability proof.
- Hidden-page callbacks can progress an uncommitted AI turn; proposed combined visibility/native-context lifecycle model 8/8 in isolation, not integrated.
- Profile V2 design: no migration in C8, 38 future acceptance cases not run. Pinned old-worker compatibility, durable transactions, explicit downgrade/rollback and no dual writes all remain gates.

### CYCLE 009 scope and remaining limitations
- C9 monotonic frame timestamp handles the proven negative delta defect; independent native instrumented C8/C9 and frame-only positive-pot GL recovery pass. Combined exact browser acceptance separately.
- Rules guidance short screen cannot promise every display size; fixture matrix and explicit limits reported separately. Physical Android font, screen cutout and OS access remain unverified.
- Sharp AI retarget candidate improves many previously wrong first contacts but independent new 5k seeded positions found two new terminal early-black losses (call disabled) and additional scratches. HOLD, not integrated. Bounded worker-only paired validation before consideration; origin-plan on uncertain/timeout. No CPU/phone claim.
- Open table after all colored balls cleared by fouls has an advertised rule inconsistency, separate C10 narrow correction candidate. No strict WPA mode claimed.
- Native Android local WebView packaging requires verified origin isolation, module worker, profile export/import, upgrade and no permission/network leaks; research only.

### CYCLE 010
- Sole-eight both-groups-empty correction is a narrow existing Club edge, not WPA competition implementation; separate explicit sport profile remains unimplemented.
- Profile progress derives from recorded local V1 fields; impossible streaks unavailable, no durable achievement timestamps or awards. Imported historical state not independently verified as real play.
- Rules masthead/heading visual large text targeted fix; actual OS font, cutout/accessibility and full app at 200% remain unverified.
- Sharp AI alternate worker strict validator now separately isolated; shared actual view adapter and browser cancellation/timeout need independent acceptance. Do not integrate raw geometric alternative, known two premature-eight losses.
- Android wrapper build/SAF restricted channel in isolated research; current host has no complete SDK or KVM, no APK/device evidence.

### CYCLE 011
- Strict eight guard avoids known harmful alternatives; previous original fallback remains on timeout/reject and is not guaranteed optimal/legal. Worker deadline on actual slow device, request population frequency and actual native live guard acceptance need separate proof.
- Rules Club and read-only progression from C10 unchanged; no official sport profile, physical accessibility or Android device proof.
- Native Android isolated diagnostic assembleDebug task completed but Lint [GestureBackNavigation] rejects legacy Back path. No final verified APK, asset/signature inspection, installation, update, SAF or runtime. Correct Back lifecycle via supported AndroidX dispatcher under independent review, keep permissions/components gate.
- Runtime graphics quality diagnostic and background lifecycle proposal are separate research; not user settings here.


## CYCLE 012 follow-ups
- Prior real compact quality-select clipping and dev idle remount divergence captured as RED; C12 R3 contains fixes with independent source acceptance. Final production browser gate pending. Separate existing 320px root 200% Training text and Back/Menu glyph/target failures remain.
- Native caps dropping after context recovery intentionally fail closed; actual device performance/thermal/caps not established.
- Android shell separate C9-source diagnostic real Debug build/Lint/strict manifest gate PASS at CI 51442485392; APK not retained; exact provenance/offline build, emulator, actual system document picker and release acceptance not verified.
- Isolated native SAF and common duplicate-key parser candidates are not in this web build.

## CYCLE 013 follow-ups
- Duplicate JSON keys corrected for shared web V1 import and legacy; native Android SAF remains isolated/unaccepted. C13 does not eliminate non-atomic localStorage compare/write race. A separate observer/export candidate will be independently tested before integration.
- Existing 200% Training/Menu control clipping, repeated guide GL allocation, Sharp Nine wrong-first risk all independently reproduced; isolated candidates require further gates.

## CYCLE 014 follow-ups
- Training/Menu high text clipping corrected in scoped actual UI test; wider 200% controls/very small sizes still require independent tests.
- Fixed steady guide attribute allocations and uploads in Chromium. Other render loops and physical GPU/thermal/performance/complete teardown after context loss remain unverified.
- C15 observed storage conflict and explicit durable/memory export candidate separate. Nine Sharp guard R2 still awaiting independent and native tests; Android CI candidate separate.

## CYCLE 015 follow-ups
- Actual staged 12/12 two-document localStorage races demonstrate both writes can be acknowledged but only one durable winner remains. Observing later trusted storage events stops subsequent writes and preserves open-tab memory export; recovery UI offers separately read-only current and durable copies where present. Delayed/missed events may still permit lost updates; not CAS, no automatic recovery of closed-tab lost memory. Future storage migration needs explicit carefully tested mixed-version strategy.
- Actual Android compile-only attempt failed pre-Gradle SOURCE_TOOLCHAIN gate, exact reason not yet distinguished. No install or runtime claim.

## CYCLE 016 follow-ups
- Guard is deliberately nonexhaustive and only validates suspicious Nine Sharp direct original. It cannot guarantee all legal shots, and exhausted/malformed/timeout falls back to original. Local bundled verified Worker is authority for physical verdict; deterministic ordinal check is not independent simulation of a compromised Worker.
- Actual previous C15 native context restore then React unmount emitted INVALID_OPERATION deleting stale owned geometry (no-loss control none). Separate ownership-safe candidate; no confirmed leak or gameplay/recovery failure.
- Actual Android compile-only app/test APK and Lint success, no artifacts retained, no dependency graph trust, no offline/emulator/device.

## CYCLE 017 follow-ups
- Existing hotseat/result visual overlays leave underlying controls reachable structurally in SSR, real keyboard repro and safe phase-modal fix pending. Attract/result camera continually orbits even when reduced-motion preference on; separate evidence/test planned.
- Native AX browser tree is not physical TalkBack or full 200% accessibility certification.

## CYCLE 018 follow-ups
- Fixed scoped observed stale owned-geometry deletion after restoration teardown. Cannot infer a full memory-leak fix or other resource ownership/phone FPS; browser QA-only explicit remount fixture, no hook shipped.
- Hotseat/result accessible focus and reduced-motion behavior remain open. Local Android dependency trust, SDK license, offline/device remain separate.

## CYCLE 019 follow-ups
- Phase decision focus structural and prior native Hotseat defect confirmed. Candidate actual native Hotseat15/15 GREEN; separately verify terminal result focus/keyboard/touch/refund/restart sentinel; terminal SSR is not a real-match result.

## CYCLE 020 follow-ups
- Manual checkpoint vault is optional device-local IDB, not external backup, automatic sync or migration. Clearing site data or device loss can remove vault; export JSON. Existing non-atomic legacy profile race remains, observed conflict only. IDB transaction isolation applies only to vault participants.
- Full browser/PWA migration matrix, real Android WebView/SAF and durability after physical power loss remain unverified.

## CYCLE 021 follow-ups
- Reduced-motion backdrop and live preference candidate verified host and exact actual native camera/preference/context restore5/5. Not a complete accessibility/motion or physical-device certification.
