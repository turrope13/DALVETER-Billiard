# DALVETER Billiard — local fonts candidate, Cycle 004

This document records the local font candidate and its Cycle 004 integration. No native/system font settings were altered.

## License and binary evidence

The Google Fonts repository is pinned to commit
`ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9`.
See [FONT_PROVENANCE.json](FONT_PROVENANCE.json) for exact filenames,
upstream source links/commits, SHA-256 values, sizes, versions, variable axes,
modification history, and offline verification. Preserve both original
`public/licenses/*-OFL.txt` files in source and the served distribution.
Manrope and Cormorant Garamond are modified only by glyph subsetting and format
conversion to WOFF2, under the original SIL OFL 1.1. No fonts are fetched from remote services at runtime.

- Manrope 4.505 variable normal, weights 200–800: 40,404 bytes, 457 cmap entries.
- Cormorant Garamond 4.001 variable normal, weights 300–700: 134,384 bytes,
  699 cmap entries.
- Both have all 66 Russian alphabet characters and all 169 required UI
  characters; current Cycle 003 source non-ASCII characters were also verified,
  no glyph missing. The optional check mark is absent; use another approved
  local glyph or an original vector if needed. No italic face shipped.

## Integration, never automatically patch the existing game

The integrated source changes import local CSS, use bounded startup and pass explicit procedural font strings. Font assets, licenses, CSS, `table-fonts.ts` and its test are included with provenance and a reproducible offline utility.

- Import `./styles/fonts.css` in the stylesheet before normal rules. Keep the
  existing named CSS family stacks and variable weight declarations.
- Concurrently import the view and wait for `chooseTableFonts(document.fonts)`.
  This does not block the rest of the UI or wait for global font readiness.
  Retain cancellation and independently existing render error handling.
- Let `startTable` receive the font choice, defaulting to explicit fallback
  stacks for any old caller. Only plaque/ball text textures use the choice.
  Missing, rejected, or late faces select both system stacks for that session;
  late resolution does not redraw textures during play.
- The existing offline asset generator supports `.woff2` and `.txt`; assert
  hashed Vite font outputs and both license texts appear in the generated
  precache manifest. Serve with `font/woff2` MIME; verify no font CDN request.

## Verification so far

Six Node tests on the helper pass (including the reproduced mixed rejection /
synchronous throw bug before its fix). Focused TypeScript strict check passed.
The font binary verifier checks exact known SHA-256, license metadata, axis
ranges, and cmap coverage from fresh WOFF2 decode:

```sh
/usr/bin/python3 scripts/local-fonts.py --root .
```

This optional development utility uses FontTools 4.57.0 and Brotli 1.1.0; it
does not run in the ordinary build or fetch the network. To regenerate, obtain
only the exact pinned original TTF and license files from the provenance URLs
and place them in a separate input directory named `manrope.ttf`,
`manrope.OFL.txt`, `cormorant-garamond.ttf`,
`cormorant-garamond.OFL.txt`. Run with `--input-dir DIR` and `--root`
pointing to the intended candidate. It rejects any bytes that do not match
the pinned originals, and checks both generated font/notice sets before
writing. Original TTF files and conversion environments are not included
in the application.

App-level build, real Cyrillic screenshots at 320px and 200% zoom, actual
plaque/ball texture readiness, fallback marker, and true offline reload still
require an integrated candidate and browser validation. Do not equate asset
inspection or helper tests with Android/PWA acceptance.

## Integrated verification

Cycle 004 incorporates the above source changes, not a wholesale replacement. Local production asset build and six helper tests passed. An independent real Chromium test on the font-only candidate verified procedural plaque and ball-number canvas fonts, bounded system fallback (injected unresolved font loader), and retry after injected WebGL startup failure. These results belong to the exact font-only candidate manifest 509b90abd337608f853f220c98a872b2b5a84ea0914e49c03e6bdf22f7821cc4, not subsequent modified game builds. Real Android remains unverified.
