# Cycle 025 R4 — integration regression correction

C25 `f3096e697d23b13e33cafc8a864d8715d42f85c7` passed [hosted CI](https://github.com/turrope13/DALVETER-Billiard/actions/runs/51655521001) 642/642. Independent combined browser: core/offline18/18, SpinPad24/24, actual context loss/resume2/2; power rail6/8. Two landscape 200% cases failed real overlap: native SpinPad inline baseline leaves 11px line-box tail, rail intersects target by 3px. This failure is retained, not counted as pass.

R4 changes precisely one CSS declaration (`.club-footer-spin > .club-spin-pad { display: block; }`). Native 568×320 and 844×390 at 200%: 14/14 each, measured gap -3→+8px and 80×80 spin target unchanged; normal 568×320 and 320×568 14/14 and 11/11. **53/53 scoped gates** (including genuine touchcancel and release-to-motion), no page/GL/external issues. Independent root repeated 642/642 automated gates, typecheck/build PASS, 28 matches/656 shots. Manifest SHA `abd878d42d2dbfe33f77374bfb12bfd08665afc0d070335fd0e35bf36c23e47f`, SW SHA `0cae1131f467c11e70373515dbb419a615ac396ace73edea63cff45f97cc7556`.

Full R4 browser regression and hosted CI pending at this checkpoint. No full 200% playability, Android APK/device, hardware FPS, or commercial-release claim. User-requested Night Lodge Blender concept was rendered separately from production, and visual improvement is the next development direction.
