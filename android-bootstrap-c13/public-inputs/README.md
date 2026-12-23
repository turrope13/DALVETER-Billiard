# Independent public graph emission inputs

Intentionally no guessed or auto-approved allowlists in this candidate.
Coordinator must independently review exact official published dependency
identities/artifacts and expected Gradle configuration names, add:

- PUBLIC_ARTIFACTS.txt: one group:module:version plus one space and exact public artifact filename per line.
- PUBLIC_CONFIGS.txt: one independently reviewed exact configuration name per line.
- PUBLIC_INPUTS.sha256: exactly two ordinary sha256sum entries for PUBLIC_ARTIFACTS.txt and PUBLIC_CONFIGS.txt.

Commit them only after independent source/provenance review. These are allowed
public **identifiers**, not trust approval for the resolved bytes. Missing,
symlinked, mutated or unknown values fail closed before any graph is emitted.
Never populate the lists from the untrusted metadata being sanitized, never
use wildcards, arbitrary text, paths, credentials or private coordinates.
A future projection job must stop before emission when inputs are missing.

**Compile-only revision:** the active workflow intentionally does not use this
directory or emit a graph, even if these inputs exist. These are instructions
for a future separately approved projection. Before enabling it, pin reviewed
immutable inputs outside the TOFU build's mutable outputs and reverify the same
exact bytes both before resolution and immediately before emission. A symlinked
root is refused. No graph or graph digests leave the compile-only job.
