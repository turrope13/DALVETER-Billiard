# CYCLE 022 — scoped UI and physics QA

Base: `7329caddf980c51c1ecd955e0e2a584883383f0d` (C21). Candidate branch only; no main merge.

## Verified locally
- Typecheck and production Vite build, 15/15 built files identical to native browser-tested R2. Offline manifest version `00f07db0da14cc2167e9611033b07844759aef630323fd30b3005aab07478235`, manifest SHA-256 `fe2dc1a21af7e1de3fdbbc04adbacd87252265d588eb592ebd0681b9feaf50df`, SW SHA-256 `bf0b4c4ed8ce9d63fe23a12cb92a7503e6d6f9e5b238860e0220a89f6c90ca7d`.
- 529 game + 90 other = **619 passed, 0 failed, 0 skipped** (9 PWA source, 5 dist, 45 UI, 5 cross-tab, 8 Context, 6 handoff, 12 QA); separately 28 simulated callback matches, 656 strikes. Build chunk-size warning retained.
- Narrow 320x568 font100/200, 568x320 and 844x390 normal four native Chromium/SwiftShader cases, 36 checks, no page/GL/external errors; real camera/Info touch and unchanged phase/260 points. Baseline 320/200 Eye glyph protruded 35px and Info right edge 353 > 320. R1 was rejected for reduced table space; R2 fixes geometry and improves minimum projected ball from 3.013 to 3.142 pixels. This is STILL below 6px gate, full large-font table legibility **not accepted**; actual fog attenuation at camera distance near 10m, not camera far-plane clipping. Future task: measured HUD compaction without reducing text or weakening controls. No camera physics/solver changes here.
- Three new neutral physics property tests from 32 deterministic trajectories and 24 post-sleep ticks each. Independent separate research 160 trajectories/60,329 fixed steps, all settled, no observed neutral energy or pot-ledger violations; seven exact replay hashes; 3,840 quiet ticks without wake or ledger mutation. Mutants on isolated copies failed (friction sign, duplicate pot). No spin energy claim.

## Separate Android evidence
C16 exact app and instrumentation Debug APK passed hosted compile, Lint, package checks (run 51511946116), repeated locally; installation on physical phone and runtime NOT_RUN. Hosted capability-only run 51514890437 confirmed absent emulator/image and KVM device not openable; no retries, privilege changes or image installations. No full dependency graph trust. C16 cannot be relabelled C22.

## Remaining
C21 wide browser tests in progress; C22 wide browser and hosted CI pending. Aim guide near-gap/tangent RED confirmed separately; no aimCast changes in this candidate. Native SAF host-only research stays isolated.
