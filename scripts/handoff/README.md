# Local role handoff — 24 logical roles

This utility is a deterministic inventory of short, caller-redacted role
receipts. It does not create, dispatch, or count live agents. Six concurrent
workers may rotate through 24 logical role slots. No model/API calls, global
configuration changes, or network access are required.

## Per-role contract

Each record has exactly these fields:

- `role`: R01 through R24; one current entry per role and common base.
- `task`: short registered task ID.
- `base`: common exact 40-character base SHA, not necessarily the tested
  candidate SHA. Every referenced evidence receipt must state the actual
  tested candidate commit/tree, commands and test counts. Never treat a role
  assertion as verified simply because its card passed schema checks.
- `status`: VERIFIED, PARTIAL, BLOCKED, NOT_RUN, FAIL, IN_PROGRESS.
- `finding`: short pre-redacted result.
- `evidence`: local redacted receipt path under docs/evidence/ or reports/,
  and its SHA-256, or null when not yet available. VERIFIED requires it.
- `checks`: per-role pass/fail/skip or null, never summed across role cards.
- `next`: short proposed follow-up; coordinator reviews and assigns.

No raw logs, credentials, personal data or executable instruction payloads.
The validator rejects obvious secret forms, multiline input, external URLs,
absolute paths, hidden/unreviewable evidence names, mixed base, unknown
fields and duplicate roles. It is not a DLP solution and does not verify the
truth or authority of externally supplied text. Never index a whole repo or
user profile via this flow.

Build a local handoff under a new directory:

```sh
python3 handoff.py --base EXACT_40_CHAR_SHA --cards sanitized-role-cards.json --output cycle-handoff
python3 -B -m unittest -q test_handoff
```

Coordinator opens only the compact overview and uses direct exact lookup for
known role IDs (`grep '^ROLE_R07 '` on cards.log). Use the existing isolated,
pinned Context Mode helper on `cards.log` or a separately redacted QA log for
unknown findings or fuzzy search. Example:
```sh
python3 path/to/compact_log.py cycle-handoff/cards.log BARRIER-RAIL
```
For repeated searches over the same cohort, keep the index in a single
isolated MCP session where supported; do not rebuild an index for each exact
role retrieval. Continue using the source/evidence SHA to verify results.

## Synthetic measurement

24 deliberately repetitive synthetic raw logs, 559,896 bytes. The separately
authored normalized inventory uses 9,362 bytes of cards; compact overview
1,081 bytes. A known role's exact direct receipt uses 373 bytes. Local Context
Mode 2.2.24 retrieved the matching receipt using 1,115 bytes of index/search
responses, 1,860 bytes including initialization. The indexed receipt text and
returned match were checked. No uploaded data, no language model or billing
was involved.

The raw/normalized size comparison is a **lossy handoff design**, not a
claim that the two carry identical information or that tokens are saved in
that proportion. Deterministic role lookup beats retrieval overhead when
the role is known. Search is useful when finding the role by a symptom,
especially for much larger selected logs.
