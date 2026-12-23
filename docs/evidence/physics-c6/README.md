# Cycle 6 independent extended physics audit (read-only project sources)

**Recommendation:** integrate only the exact existing swept prototype `45e6c9be491a235acce905f1f36dd06c8942eaf8be25ddba0f3a43fb33bef12b` against frozen R3 `7d34c6f38e66c99bdda54decc711a18fa4f8615f92b8d5651aaaffcee4206829`, after coordinator review and integrated regression. `c6-reviewable.patch` is a compact patch with the physics changes and two focused test files. The added `pocket-swept-contact-history.test.ts` is an additional eight mirrored fixtures (R3 0/8, C6 8/8); exact source full game with both focused test files **195/195**, TypeScript exit 0. No shared C5/C6 source edits or push. Earlier candidate 187/187 and 188,268 original + 20,000 independent grazing-grid checks retain their original scope, not combined with new tests.

## Active-rack comparison

Fixed 240 Hz, deterministic seeded legal layouts, same initial state fed to both solvers. Compare all ball fields and shot tracking bit-for-bit until the first deviation. Once a legitimate new pot changes the table, no claim of subsequent bit-identical behavior is made; games are advanced to rest and the next sequential shot starts from the common R3 state. This isolates attribution rather than pretending those diverged games should remain equal.

| Workload | Shots | Identical all ticks | Compared ticks | R3 pots through first divergence | New independently verified corner entries |
|---|---:|---:|---:|---:|---:|
| Seeded full rack, eight consecutive shots | 1,024 | 1,024 | 396,291 | 247 | 0 |
| Seeded dispersed table, eight consecutive shots | 1,024 | 1,024 | 414,364 | 265 | 0 |
| Full rack with direct grazing cue | 1,200 | 875 | 296,298 | 362 | 325 |
| Full rack with moving object and nearby moving cue | 1,200 | 1,164 | 420,117 | 734 | 36 |

Totals: 4,448 shots, 1,527,070 compared ticks, 4,087 identical shots, 361 first divergences all independently valid full chords with other balls bit-identical at first deviation. No prior solid crossing, exterior pair displacement, unexpected variation, or timeout among those 361 newly recovered events. The targeted collision subgroup is a separately seeded rerun (`rack-collision-targeted.json`); the initial generator accidentally rejected the target for overlap with itself, hence its zero entries in `rack-audit.json`. The fixture admission was corrected before the 1,200-case rerun. The earlier three subgroups' generation was unchanged.

## Prior-pair displacement audit

500,000 deterministic near-corner pair attempts (active positions, not necessarily cue-in-hand placements) provided 246,250 legal nonoverlapping active states. 5,456,519 compared steps, 93,763 fixtures with actual first-hit contact, 268 first deviations recovering one new pot. 56 of those had a preceding pair contact. Two had earlier exterior collision correction. Their actual R3 advance/correction path segments crossed the applicable rail in its open jaw:

- case 9445 (long-rail crossing): raw travel ended just inside rail, correction crossed at x=1.0288546354490784 m > jaw boundary 1.02 m;
- case 352136 (short-rail crossing): raw movement crossed at z=.46171575639006607 m > jaw boundary .46 m, followed by a contact correction.

The added mirrored focused regressions verify these actual discrete path crossing coordinates, earlier contact tracking, and later swept pot. A separate dense perturbation around both fixtures (607,662 admitted starts, 10,757 restored entries) found zero previous solid-crossing cases. This is evidence against accidental **new** scores from prior exterior displacement; not a global proof of post-contact geometry or full continuous physics. Existing R3 defects and scenarios too coupled for a safe isolation proof remain explicitly deferred.

## CPU measurement and scan budget

Eight AB/BA paired process CPU samples, 76,800 steps/sample, 38,168 awake steps, 4 pots, fixed deterministic 16-ball rack shots. Both engines match outcomes. R3 median 619.656 ms CPU versus C6 666.993 ms, paired median +9.12% (roughly 0.6 microseconds/step on this host; CPU accounting includes JIT/GC). Host variability prevents a tight overhead bound. The ordinary C6 step adds one linear candidate scan; the pair/rail scan is only activated after a complete corner chord has been identified, not for general movement. The alternative `physics-hotpath.ts` proves equivalent short-circuit semantics using a one-radius distance bound plus stationary skip, and matched pair-search counts, but direct old-C6 vs optional-hotpath paired median CPU difference was only −0.12% on a noisy host. **Do not integrate this optional substitution** merely on the strength of timing noise, and do not claim a mobile FPS improvement.

Reproduction: from this directory, pass frozen R3 then C6 physics paths to `node rack-audit.mjs`, with trailing `collisionTargetedRack` for the separately seeded collision subgroup; `node collision-lip-audit.mjs`; `node perturb-collision-lip.mjs`; `node cpu-bench.mjs`. `verified-project/` contains the exact existing C6 project with only the new pair-history test added. `evidence/` contains receipts; no source-control or hosted/device acceptance asserted.
