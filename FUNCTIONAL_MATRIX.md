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
