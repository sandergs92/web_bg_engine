# Progress

## Current

Task 1.5b passed review and was committed as `5c6b1b0`. Task 1.6a passed review and was committed as `e75be41`. Task 1.6b passed review and was committed as `b866501`. Task 1.7a passed review and was committed as `3840538`. Task 1.7b (redacted state views) is in progress, followed by event redaction. Current verified baseline: **72 tests**, typecheck, and lint pass.

## Completed

- **1.1 `fa255f5`:** tooling, JSON contracts, deterministic PRNG.
- **1.2 `430f27e`:** validated layout and per-seat initialization.
- **1.3 `cd2ee26`:** nested zones, movement, roles, adjacency, and events.
- **1.4 `03696ec`:** attribute defaults/transitions and safe-integer enforcement.
- **1.5a `e7f6400`:** move event envelopes and rollback helpers.
- **1.5b `5c6b1b0`:** public apply with rollback and sanitized rejections.
- **1.6a `e75be41`:** seeded stack shuffling and public dispatch.
- **1.6b `b866501`:** deterministic move/game replay and stream verification.
- **1.7a `3840538`:** pending-decision legal-option filtering.
- No build step is fully complete. Step 1 integration and steps 2–7 are not started; legal options/views are in progress.

## Blocked

None.

## Known issues

- Nonblocking: public apply has no mocked envelope-metadata failure test; successful transfer and secret-ID redaction coverage were added and reviewed.
- `npm install` reports three development-toolchain audit vulnerabilities; no automatic fix applied.
- The latest `AGENTS.md` process edit is uncommitted user work and must not be included in implementation commits.
