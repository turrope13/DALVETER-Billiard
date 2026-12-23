# Architecture

Original `src/game/` simulation/rules/AI/store/view; four React UI components in `src/components/`, Three.js renderer and original CSS. Standalone entry mounts TableCanvas and ClubChrome, Vite builds static bundle. No server, auth/DB, Grok runtime or P2P in baseline. Maintain physics/rules separately from orchestration/rendering; staged improvements preserve tested local game.

C6+ core boundaries: deterministic game physics/rules remain separate from Three.js and the fixed-step runtime. Dedicated bounded nine-ball safety worker consumes cloned snapshot and returns generation-correlated exact plan; stale requests canceled on match/GL loss. Context recovery preserves current match and accepted gameplay state; uncommitted inputs canceled. C7 native modal handles short viewport Info/tools and explicit constraint, while simulation lifecycle remains separate. Current durable profile v1 remains localStorage with observed-conflict fail-closed and import epoch, no automatic IndexedDB migration. FTS5/Context tooling is optional local developer-only and not bundled into Vite runtime. PWA precache verifies manifest bytes and waits for old clients.

## CYCLE 008 candidate
- Renderer exposure, scene environment intensity and original materials are visual only. Ball appearance pure palette/quaternion module is separate from physics coordinates and spin.
- PMREM lifetime and context ownership unchanged; no additional assets or runtime dependency.
- Onboarding only changes menu presentation/entry order based on existing completed-match totals; does not alter fees or saved data.
- Separate view timing, hidden-page lifecycle, quality settings and profile schema V2 require further independent acceptance.

## CYCLE 009 candidate
- Render frame clock now never moves backwards. dt stays within [0,0.05]; initial stale RAF timestamp cannot age visual effect, shot accumulator or replay backwards. No change to physical timestep, trajectory, rules or curve.
- Rules help is a named DOM section and text-only internal scrolling region; persistent return control restores menu focus, graphics pause suspends focus route. It does not intercept game input or mutate score/profile.
- Further AI fallback risk validation, rules profile and progression display are separate research/implementation lanes.

## CYCLE 010 candidate
- Narrow open-table sole-eight outcome in pure rules reducer; normal assigned-group logic and physics unchanged. Independent real callback fixtures use synthetic states and no user data.
- Derived profile achievements are read-only pure computation; no durable schema, badge awards, virtual currency or writes. Native menu dialog lifecycle is separate from active match and closes on graphics loss. Use existing V1 codec/store unchanged.
- Rules-only masthead wraps intrinsically on large root font; no changes to gameplay camera occlusion or other screens.
- Further guarded eight-ball AI worker protocol and native WebView wrapper are isolated experiments requiring actual runtime/device acceptance.

## CYCLE 011 candidate
- Shared pure called-pot credit/respots used by actual eight Club view reducer and strict worker evaluation. Worker returns a decision; exact original and alternative shot/call kept privately in one-generation client.
- Opt-in preparation is wired only for sharp assigned closed fallback with no move/ball in hand. Existing nine protocol/evaluator untouched, existing view lifecycle fences apply to resolve/glide/stroke, native loss invalidates pending/accepted job and replan only after explicit resume. Bounded simulation runs in worker, not UI thread; original when uncertain. Deterministic fixtures preserve established match results.
- HoldNudge native keyboard/semantic detail0 click routes to existing nudge, pointer acts on down/repeat without duplicate click. No new input power/score logic.
