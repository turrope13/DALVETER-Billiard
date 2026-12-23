# DALVETER Billiard — CYCLE 005 verified

Source commit c61f8610c1d41b0bd2333a456aa38030b03f900b, tree 376401f5a53394449740c09e2f4458d452dd374d, base 603e72f9aa75e8d5c05f217074ef92054204021b, branch petro/stage-005-cycle-005. Fresh checkout 153/153 hashes matched. Main unchanged.

Integrated features:
- R3 fair geometric pocket and side-lip correction, no coefficient retuning: directed corner opening preserves 65,421 genuine C4 corner pots on 124,584 legal traces; 24,108 side pots crossing actual aperture preserved on 63,684 side traces. Removed 3,500 C4 captures through adjacent rail (488 remained in R2) and 300 out-of-geometry scores. No phantom/escape beyond finite pocket envelope/stopped outside in sampled trajectories; 366 legitimate paths briefly passed the bare felt boundary into finite mouth. Independent multi-ball 130 seeded break/scatter cases: no nonfinite state, duplicate pot or stopping beyond boundary. Short high-speed grazing chord remains limitation, not universal CCD.
- Local dedicated AI safety Worker for nine-ball fallback-only settled tables. Exact post-difficulty plan applied once; 350ms best-effort watchdog, cancellable on match lifecycle. Actual raw packaged R3 worker 13/20 legal validated replay, 20 equivalent outcomes vs R2; ordinary R2 client 12/20 each 1x/4x with two watchdog timeouts, weak hardware unverified. No external API and no claim guaranteed legal fallback.
- Strict profile file ≤16KiB, version/18 fields, indirect legacy opt-in, preview and explicit confirm; local export (including unsaved valid memory). Actual P0 stale-tab write overwrite, external deletion and read denial RED corrected; conflict latch and no writes on detected external change. No atomic cross-tab CAS or active-match backup; future clock gets localized warning without rewriting history.

281 local and hosted automatic checks PASS, 0 FAIL: 218 game, 26 UI, 9 PWA source, 5 dist, 12 QA, 6 handoff, 5 independently maintained persistence. TypeScript / Vite PASS. Hosted CI exact source: https://github.com/turrope13/DALVETER-Billiard/actions/runs/51421304655/job/158890349713. Same manifest 729373c8f8859b2f041a385c7ac82635697db8084ea8970369ba1e9aff4143b0, 13 resources.

44/44 exact real Chromium checkpoints PASS: 16 core, 7 font/failure, 21 profile. 13/13 actual precached asset hashes including worker; HTTP 20→20 after shutdown; 0 external requests/unexpected errors. Five viewports, real trusted offline shot/cancel and replay lock, real profile download/reload, two tabs (stale setting cannot replace new import), 320px root text scale 200% plus actual visual zoom 2×, storage denial, quota, future clock. Earlier two-tab pointer QA timeout recorded; changed only automation to trusted keyboard focus on same native controls and bounded timeout, assertions unchanged. Receipts:
- Core 6d04ef034c95f06714cf6be424835850f1f05e794db3a52e2577f6af4b686d8e
- Font 0ef8607a7741368b140b4619141cda950884baee174117abd234cf09dba5b64d
- Profile 2c69184300469b520e69a8e831d946212cb5402e4e7c1bded69b520c9ce684e7

Six native GPT-6.2 Astra Ultra across cycle; 24 logical roles, not simultaneous. No paid resources, new runtime packages, external Work/Codex. Context Mode local pinned 2.2.24; proof C4 actual log 26,253→2,875 bytes; not token savings.

C6 isolated camera and active WebGL recovery separately verified; cross-integration pending. New club called-pocket AI fairness and swept-corner research separate; not C5 features. No APK, physical Android, hardware FPS, full WPA rules or release.

Private checkpoint locally assembled SHA-256 `8de70765cc9254b1de1aed0d8461ac84f3aa550faac7423a84671bcc49c8f131`, 4,254,275 bytes. Drive verification reported separately.
