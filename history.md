# Attempt and review history

Subagents do not read this file. Updated `AGENTS.md` does not count timeouts/crashes as attempts.

## Step 1

### 1.1 — DONE `fa255f5`

- Initial review blocked `PlayerView` for exposing project/layout data and requiring an unavailable event log; integer scaling was also biased.
- Resolution added an explicit state-only view DTO, external event-redaction contract, rejection sampling, and boundary tests. Independent tests/typecheck/lint and re-review passed.

### 1.2 — DONE `430f27e`

- A worker timeout is not counted as an attempt under current rules.
- Review blocked missing component-state validation and malformed derived-adjacency acceptance.
- Resolution added kind-specific reference checks and regressions. Independent checks and re-review passed.

### 1.3 — DONE `cd2ee26`

- A worker timeout is not counted as an attempt under current rules.
- Final review found no issues; independent tests/typecheck/lint passed.

### 1.4 — DONE `03696ec`

- Existing implementation was committed separately in `c520d50` before the latest process update.
- Earlier review: source `1e16`, target `1`, amount `3` debited 4 but credited 3. An actual-debit/credit guard was added.
- Final earlier review: `from=1e16`, `to=3`, `amount=1e16` produced `nextFromValue=0` and `nextToValue=10000000000000004`; both computed debit and credit rounded to `1e16`, masking a target increase of `10000000000000001`. Verdict: BLOCK at `attributes.ts` rounding guards.
- User then narrowed the requirement: all numeric attribute balances, set values, transfer amounts, and before/after results must satisfy `Number.isSafeInteger`; rejection rolls back at public apply.
- Resolution worker changed numeric validation and transfer amount/results to safe integers, replaced obsolete floating-point fixtures, and added the exact `1e16`/`3`/`1e16` rejection regression plus unsafe before/after and fractional coverage.
- Resolution worker and orchestrator independently observed 47 tests passing, typecheck, lint, and diff-check.
- Fresh reviewer verified initialization/set/transfer safe-integer enforcement and the exact regression; no issues or known-issue notes. Merge verdict: OK. Committed as `03696ec` (103 insertions, 37 deletions).

### 1.5a — DONE `e7f6400`

- Worker added accepted/rejected move envelopes in 261 lines. Orchestrator independently observed 52 tests, typecheck, lint, and diff-check passing.
- Reviewer verified sequence/cause math, restrictive visibility, rollback, and input purity; no issues or known-issue notes. Merge verdict: OK.

### 1.5b — in progress

- Initial worker/orchestrator checks passed: 57 tests, typecheck, lint, diff-check; 203 changed lines.
- Review BLOCK (P0): `apply` forwards raw resolver messages into `move.rejected.payload.reason`. A secret component ID such as `do-not-log` appears in `Unknown component "do-not-log"`; cross-seat hand errors can expose hidden zone/seat IDs. Required fix: sanitize/normalize public reasons while retaining safe categories such as insufficient/safe integer, with secret-ID regressions.
- Nonblocking notes: no successful public attribute.transfer test and no public envelope-metadata failure test.
- Resolution mapped all public failures to fixed safe categories, added secret component/hand regressions and successful transfer coverage. Independent checks passed with 59 tests; cumulative diff 265 lines. Re-review verdict OK. Committed as `5c6b1b0`. Remaining nonblocking note: no mocked public envelope-failure test.

### 1.6a — DONE `e75be41`

- Worker added concrete stack shuffle in 245 lines. Orchestrator independently observed 64 tests, typecheck, lint, and diff-check passing.
- Reviewer verified stored-generator use, membership/purity, position reindexing, event visibility/payload references, and sequence counts. No issues. Merge verdict: OK.

### 1.6b — DONE `b866501`

- Worker added replay in 241 lines. Orchestrator independently observed 69 tests, typecheck, lint, and diff-check passing.
- Reviewer verified direct/replay equivalence, initialization sequencing, key-order-independent comparison, error redaction, and purity. No issues or notes. Merge verdict: OK.

### 1.7a — DONE `3840538`

- Worker added pending-option legal moves in 193 lines. Orchestrator independently observed 72 tests, typecheck, lint, and diff-check passing.
- Reviewer verified original-state independence, seat/actor filtering, acceptance detection, and clone purity. No issues or notes. Merge verdict: OK.

### 1.7b — in progress

- Initial worker/orchestrator checks passed: 76 tests, typecheck, lint, diff-check; 228 added lines.
- Review BLOCK (P1): `viewFor` selects components only by `component.zoneId`. If hidden-card.zoneId is changed to visible `public` while hidden-card remains listed only in hidden.zone.componentIds, hidden-card and hidden-secret are returned. Required fix: require exactly one consistent membership, visible to the player; conservatively omit ambiguous/hidden memberships and add this regression.
- Membership fix passed 77 tests independently, but re-review BLOCK (P1): cloning public-card with a different attribute value leaves two component records with the same ID; both pass the single public membership and both attribute sets are returned. Required fix: omit IDs with multiple component records and add a regression. Duplicate zone identities will be handled conservatively in the same small fix.
- Final identity fix omitted duplicate component/zone IDs and added regressions. Orchestrator observed 78 tests, typecheck, lint, diff-check; cumulative diff 291 lines. Final reviewer found no issues. Merge verdict OK; committed as `fac7fef`.

### 1.7c — in progress

- Initial worker/orchestrator checks passed: 86 tests, typecheck, lint, diff-check; task diff 230 lines.
- Review BLOCK (P1): top-level payload whitelists clone nested values wholesale. Public component.moved cell `{row:0,column:0,secret:"hidden"}` retains secret; object-valued attribute.changed.value needs an explicit policy. Required fix: recursively project approved nested schemas or conservatively omit unapproved nested content, with regressions.
- Approved conservative policy: exact holder/cell fields, string-only orders, primitive other public values; object-valued public attribute changes omitted in step 1, while sole-owner/full replay retain them. Nonblocking note: add multi-level cause-chain coverage if compact.
- Resolution added strict nested schemas, fresh public event/cause records, object-value omission, and nested/multi-level regressions. Orchestrator observed 89 tests, typecheck, lint, diff-check; task diff 299 lines. Re-review found no issues. Merge verdict OK; committed as `6f494e2`.

### 1.8 — DONE `3753388`; BUILD STEP 1 COMPLETE

- Worker added a 247-line two-seat integration suite. Orchestrator independently observed 93 tests across 11 files, typecheck, lint, and diff-check passing.
- Reviewer verified authoritative direct/replay equality, per-seat views/streams, hidden-history redaction, legal options, and purity. No issues. Merge verdict OK and explicitly marked build step 1 complete/ready for step 2.
- Read-only editor scout identified tooling gaps and missing board/card/token/die visual schema. Additive schema decision recorded in `context.md`; step 2 tasks planned under the 300-line limit.

## Step 2

### 2.1a — DONE `568393e`

- Worker added React/Vite editor tooling and mode shell in 158 lines including lockfile. Orchestrator independently ran 93 engine tests, root typecheck/lint, editor production build, and diff-check successfully.
- Reviewer found no issues. Merge verdict OK. Nonblocking note: task 2.1b must widen app tsconfig to include `test/`.

### 2.1b — DONE `24f49bf`

- Worker added shell styling/tests and test-inclusive tsconfig in 79 lines. Orchestrator independently observed 93 engine + 2 editor tests, root typecheck/lint, editor build, and diff-check passing.
- Reviewer verified styling, real mode toggle, server/pure tests, accessibility, and composite/Vite configuration. No issues or notes. Merge verdict OK.

### 2.2a — DONE `3ba98d7`

- Worker added additive visual JSON contracts in 192 lines. Orchestrator independently observed 95 engine + 2 editor tests, typecheck, and lint passing.
- Reviewer verified exact union shapes, optional backward compatibility, stable IDs/mm/JSON, all region kinds, and Unicode round-trip. No issues or notes. Merge verdict OK.

### 2.2b — in progress

- Initial worker/orchestrator checks passed: 99 engine + 2 editor tests, typecheck, lint; diff 265 lines.
- Review BLOCK (P1): `CardFace.fields` is required JsonObject, but `validateFace` returned early for undefined and a test deleted fields expecting success. Required fix: require an own fields property and object/plain-JSON validation; missing/undefined must fail, empty `{}` remains valid, and only optional appearance/cardLayouts receive legacy omission coverage.
- Resolution required an own fields object and added missing/undefined regressions while retaining empty `{}` and legacy optional coverage. Orchestrator observed 99 engine + 2 editor tests, typecheck, lint, diff-check; final diff 263 lines. Re-review found no issues. Merge verdict OK; committed as `4fc87ce`.

### 2.3 — DONE `203e58f`

- Worker added the default project/seats factory and engine-first scripts in 285 lines. Orchestrator independently observed 99 engine + 5 editor tests, root typecheck/lint, editor build, and diff-check passing.
- Reviewer verified detachment, visuals, zones/placements, initialization, Unicode, and fresh-checkout scripts. No blocking issues. Merge verdict OK. Nonblocking note: default board/card-back filenames have no bundled assets and remain replaceable strings.

### 2.4a — DONE `1f99e75`

- Worker added project metadata edits/form in 244 lines. Orchestrator independently observed 99 engine + 9 editor tests, root typecheck/lint, editor build, and diff-check passing.
- Reviewer verified immutable updates, exact text, validation, controlled fields, and server rendering. No issues. Merge verdict OK. Nonblocking note: browser interaction is not jsdom-tested.

### 2.4b — in progress

- Initial worker/orchestrator checks passed: 99 engine + 16 editor tests, typecheck/lint/build; diff 281 lines.
- Review BLOCK (P1): board-host validation compares `ZoneHost.componentId` directly with a definition ID, but the engine resolves that as a layout component INSTANCE ID and then checks its definitionId. Distinct IDs such as instance `board` / definition `board-def` can bypass rejection and make initialization fail. Required fix: resolve board hosts through each layout's component instances and compare the resolved instance.definitionId; add a distinct-ID regression while staying under 300 lines.
- Resolution resolved hosts through same-layout instances and adapted the regression to distinct IDs with a positive control. Orchestrator observed 99 engine + 16 editor tests, typecheck/lint/build; final diff 293 lines. Re-review found no issues. Merge verdict OK; committed as `53a2fc3`. Browser interactions remain SSR-only (nonblocking).

### 2.4c-1 — DONE `625e3e9`

- Worker added component state list/model/form in 253 lines. Orchestrator independently observed 99 engine + 22 editor tests, root typecheck/lint, editor build, and diff-check passing.
- Reviewer verified deterministic IDs, unique records, deep cloning, every instance.state reference, unreferenced edits, and readOnly-ID form behavior. No issues. Merge verdict OK.

### 2.4c-2 — in progress

- Initial worker/orchestrator checks passed: 99 engine + 29 editor tests, typecheck/lint/build; diff 262 lines.
- Review BLOCK (P1): `validateCardReferences` skips field regions when fieldAttributeId is null, although visual validation requires a nonempty binding. With front.fields={} and rank region binding null, updater succeeds but initializeGame rejects. Required fix: skip only non-field regions; reject null/empty/missing field bindings and add this regression.
- Resolution rejected null/empty/missing bindings and added the exact regression with valid controls. Orchestrator observed 99 engine + 29 editor tests, typecheck/lint/build; final diff 270 lines. Re-review found no issues. Merge verdict OK; committed as `196773e`.

### 2.4c-3 — DONE `e0984d5`

- Worker added the attribute form in 294 lines. Orchestrator independently observed 99 engine + 36 editor tests, root typecheck/lint, editor build, and diff-check passing.
- Reviewer verified pure defaults/parsing, readOnly IDs, model-backed edits, on-blur defaults, explicit type resets, and alerts. No issues. Merge verdict OK. Browser interactions remain SSR/pure-tested only (nonblocking).

### 2.5a — DONE `5168549`

- Worker added shared appearance model in 205 lines. Orchestrator independently observed 99 engine + 43 editor tests, root typecheck/lint, editor build, and diff-check passing.
- Reviewer verified shared validation, kind/target checks, detached updates, exact text, invalid dice/token inputs, and deterministic face IDs. No issues. Merge verdict OK.

### 2.5b-1 — DONE `6f72881`

- Worker added board/token form in 259 lines. Orchestrator independently observed 99 engine + 52 editor tests, root typecheck/lint, editor build, and diff-check passing.
- Reviewer verified point parsing, target alerts, model-backed edits, and SSR. Merge verdict OK. Nonblocking note: token shape-transition branches lack direct interaction tests under the no-jsdom approach.

### 2.5b-2 — in progress

- Initial worker/orchestrator checks passed: 99 engine + 57 editor tests, typecheck/lint/build; diff 286 lines.
- Review BLOCK (P1a): side-count input uses uncontrolled defaultValue without key/remount, so Add/Remove can leave stale mounted text and a later blur can submit the old count. Required fix: synchronized draft or key/remount on committed count.
- Review BLOCK (P1b): face value type=number can expose invalid input as empty value with validity.badInput; parseNullableNumber maps blank to null, silently accepting malformed input. Required fix: check badInput or preserve malformed text with text input and validate it.
- Resolution added key={appearance.sideCount}, current data-side-count, and decimal text face values, with SSR regressions. Orchestrator observed 99 engine + 57 editor tests, typecheck/lint/build; final diff 294 lines. Re-review found both issues resolved. Merge verdict OK; committed as `c7ea2e8`. Real-browser mounted interactions remain a nonblocking test gap.

### 2.5c — DONE `4208ddd`

- Worker added card face/layout models in 211 lines. Orchestrator independently observed 99 engine + 63 editor tests, root typecheck/lint, editor build, and diff-check passing.
- Reviewer verified shared reference validation, immutable IDs, detached updates, typed fields, deterministic region IDs, and every-linked-card checks. No issues. Merge verdict OK.

### 2.5d — in progress

- Initial worker/orchestrator checks passed: 99 engine + 68 editor tests, typecheck/lint/build; diff 248 lines.
- Review BLOCK (P1a): present blank/malformed number or JSON input maps through defaultForAttributeType, silently producing 0/null; number badInput is ignored and missing bad input can be ignored too. Required fix: check badInput/preserve text, keep missing blank and present string empty, reject other present blanks rather than substituting defaults.
- Review BLOCK (P1b): Clear fields does not remount number/string/JSON uncontrolled controls (only boolean has a presence key), so dirty old values can remain and be re-added on blur. Required fix: key/remount all field controls on presence changes or synchronize drafts.
- Presence/blank fixes passed 99 engine + 69 editor tests independently, but re-review BLOCK (P1): missing numeric field containing only spaces bypasses exact-empty missing handling and Number("   ") becomes valid 0. Required fix: reject trimmed-blank numeric input before parsing while preserving exact-empty missing behavior, with regression.
- Resolution rejected nonempty whitespace-only numeric input in the shared parser while retaining exact-empty 0, with direct regression/control. Final reviewer verified all three prior findings resolved and found no issues. Merge verdict OK; committed as `a53e2ec` (268 lines across card-face and shared attribute helper/tests).

### 2.5e — in progress

- Initial worker/orchestrator checks passed: 99 engine + 75 editor tests, typecheck/lint/build; diff 228 lines.
- Review BLOCK (P1): geometry inputs convert each input event to number and render non-finite values as blank. Intermediate `-` becomes NaN/blank and `3.` becomes 3, so valid fractional/negative mm entry can be changed while typing. Required fix: retain raw geometry text in local draft and parse/validate on Apply, or equivalent uncontrolled/blur pattern; add fractional/negative interaction coverage. Layout-name editing was explicitly judged nonblocking/out of contract.
- Resolution changed geometry to keyed defaultValue/onBlur inputs and exported numberInputValue with fractional/negative/trailing-dot/blank/malformed coverage. Orchestrator observed 99 engine + 76 editor tests, typecheck/lint/build; final diff 242 lines. Re-review found no issues. Merge verdict OK; committed as `21a4777`. Mounted typing/Apply/Reset remains a nonblocking test gap.

### 2.6a — in progress

- Initial worker/orchestrator checks passed: 99 engine + 83 editor tests, typecheck/lint/build; diff 265 lines.
- Review BLOCK (P1): engine `validateAdjacency` treats every kind other than `zone` as derived. A link with kind omitted/`bogus` and a valid derivedValueId can pass initialization, so updateZoneDefinition returns invalid data. Required fix: explicitly accept only `zone` and `derived` in engine validation, preserve kind-specific reference checks, and add engine plus updateZoneDefinition regressions.
- Explicit-kind fix passed independently, but re-review BLOCK (P1): validation iterates only layout.zones, so an unused zone definition with bogus kind and valid source/target/derived ID bypasses initialization. Required fix: validate adjacency kinds/references across every project.zoneDefinitions entry independent of layout membership, with unused-definition regression. Nonblocking note: also cover omitted kind explicitly.
- Global kind prepass passed independently, but third review BLOCK (P1): unused definitions still bypass source/target checks because that loop also iterates only layout.zones. Required fix: apply existing reference checks to every definition while retaining layout-scoped instance-ID handling, with unused-source/target regressions. Updated AGENTS direct resolution: orchestrator changed the reference loop to project.zoneDefinitions and added engine/editor source/target regressions; final verification/review pending.
- Direct resolution passed 99 engine + 83 editor tests, typecheck, lint, editor build, and diff-check. Final reviewer verified all three adjacency findings resolved with active-layout instance scoping preserved and no issues. Merge verdict OK; committed as `f66b79f`.

### 2.6b — in progress

- Initial worker/orchestrator checks passed: 99 engine + 88 editor tests, typecheck/lint/build; diff 298 lines.
- Review BLOCK (P1): polygon parse errors leave draft.shape unchanged and textarea uncontrolled/keyed by unchanged shape. Apply validates/applies previous valid shape, clears error, and calls onChange while invalid text remains; Reset also fails to remount unchanged JSON. Required fix: track raw polygon text/parse failure, block Apply until valid, and reset/remount raw text on Reset. Nonblocking note: shape note should state actual default 10×10 rectangle/three-point triangle from context.
- Resolution added controlled raw polygonText and validatePolygonText, blocked invalid Apply, cleared raw state on valid blur/Reset/resync/shape change, and updated the exact default note. Orchestrator observed 99 engine + 89 editor tests, typecheck/lint/build; final diff 290 lines after compaction. Re-review found no issues. Merge verdict OK; committed as `413849c`. Mounted Apply/Reset remains a nonblocking test gap.

### 2.8a — in progress

- Initial worker/orchestrator checks passed: 99 engine + 112 editor tests, typecheck/lint/build; diff 296 lines.
- Review BLOCK (P1a): tableScale validates inputs but not the computed quotient; positive finite extremes can overflow to Infinity or underflow to 0. Required fix: check computed scale is positive finite and add boundary tests.
- Review BLOCK (P1b): componentFrameInner validates only the requested component; arrangement uses other members without zoneId/membership checks and zoneDepth trusts host.zoneId. Wrong-zone board can make zoneDepth return 1 instead of reporting inconsistency. Required fix: share member/reverse-membership validation across arrangement and depth, with missing/duplicate/wrong-zone tests.
- Review BLOCK (P1c): grid offsets use ComponentInstance.position while stack/row/flow use zone.componentIds, mixing ordering sources and ignoring authored position mismatches. Approved presentation-only resolution: zone.componentIds is the sole ordering source for every arrangement, including grid offsets; ComponentInstance.position is not used for drawing and mismatches are not normalized into game state. Nonblocking notes: track/hand, multi-level nesting, and differing grid footprints need coverage if compact.
- Resolution added computed-scale guards, shared forward/reverse membership validation in frame/depth paths, and same-cell array-index grid offsets with no drawing use of ComponentInstance.position. Orchestrator observed 99 engine + 113 editor tests, typecheck/lint/build; final diff 269 lines after compaction. Re-review found all findings resolved. Merge verdict OK; committed as `daf5874`. Track/hand, multi-level nesting, and differing grid footprints remain nonblocking coverage gaps.

### 2.8b — DONE `b5d53bd`

- Worker added canvas drawing/component in 196 lines. Orchestrator independently observed 99 engine + 117 editor tests, root typecheck/lint, editor build, and diff-check passing.
- Reviewer verified null handling, scaled table, depth-sorted paths, visibility styles, component order/labels, accessible fallback, and input purity. Merge verdict OK. Nonblocking coverage notes: no mounted null-getContext test, no recorded fillStyle assertions, and limited polygon/public-style draw-call assertions.

### 2.7a — DONE `f31f79a`

- Worker added selected-layout model in 234 lines. Orchestrator independently observed 99 engine + 95 editor tests, root typecheck/lint, editor build, and diff-check passing.
- Reviewer verified deterministic IDs, immutable target/data shape, detached replacement, selected-only engine validation, atomic add/remove, and invalid-placement coverage. No issues. Merge verdict OK.

### 2.7b-1 — in progress

- Initial worker/orchestrator checks passed: 99 engine + 101 editor tests, typecheck/lint/build; diff 275 lines.
- Review BLOCK (P1a): `moving` is false when patch.zoneId equals current.zoneId, so same-zone patches skip destination requireOne and membership repair. Duplicate target memberships reject instead of normalize, and an empty duplicate current zone can remain ambiguous. Required fix: treat every present zoneId patch as a zone operation and add same-zone coverage.
- Review BLOCK (P1b): assertConsistentMembership never checks zone-ID uniqueness. Cloning an empty stack zone then moving card to pool can return two stack records, violating inconsistent/ambiguous record rejection and engine duplicate layout zone ID rules. Required fix: global zone-ID uniqueness validation before target exemption, with regression.
- Resolution routed every defined zoneId patch through moveComponentInLayout and added global zone-ID uniqueness at membership validation start. Tests cover same-zone normalization, missing targets, and duplicated non-target zones. Orchestrator observed 99 engine + 101 editor tests, typecheck/lint/build; final diff 287 lines. Re-review found no issues. Merge verdict OK; committed as `2a27474`.

### 2.7b-2 — in progress

- Initial worker/orchestrator checks passed: 99 engine + 106 editor tests, typecheck/lint/build; diff 253 lines.
- Review BLOCK (P1): jsonErrors is a plain object indexed directly by arbitrary component ID. ID `__proto__` resolves Object.prototype and `toString` an inherited function when no error exists, so SSR can attempt to render those values. Required fix: own-property lookup such as Object.hasOwn and SSR regression.
- Nonblocking P2: after malformed attribute JSON is blurred and that component is removed, its error remains in jsonErrors and continues blocking Apply until Reset. Required fix: clear the removed component's error after successful removal.
- Resolution added Object.hasOwn-based componentJsonError and successful-remove cleanup, with own/inherited prototype tests and SSR coverage. Orchestrator observed 99 engine + 107 editor tests, typecheck/lint/build; final diff 278 lines. Re-review found both issues resolved. Merge verdict OK; committed as `402aa31`. Nonblocking note: remove → Apply recovery lacks an interaction-level test.

### 2.9a — in progress

- Initial worker/orchestrator checks passed: 99 engine + 121 editor tests, typecheck/lint/build; diff 222 lines.
- Review BLOCK (P1): createPlaySession stores original seed while engine normalizes `-0` to `0`. replayPlaySession JSON-clones and returns normalized metadata, so create(-0) followed by replay is not equal under Vitest equality. Required fix: store initialized.state.generator.seed (or equivalent) and add a `-0` regression.
- Resolution stored initialized.state.generator.seed and added normalized metadata/exact replay/input-purity regression. Orchestrator observed 99 engine + 122 editor tests, typecheck/lint/build; final diff 232 lines. Re-review found no issues. Merge verdict OK; committed as `ddf89c7`.

### 2.9b — in progress

- Initial worker/orchestrator checks passed: 99 engine + 126 editor tests, typecheck/lint/build; diff 253 lines.
- Review BLOCK (P1): Game log renders every event as a sibling in one `<ol>` and merely prints parentSequence, while design_doc.md:218 requires entries nest under their cause. Normal resolution events have parent links, so flat rendering is observable. Required fix: render a parent/child nested list using parentSequence, preserving sequence order and redaction, with parent/child SSR test. Nonblocking notes: Apply/template advancement, Reset, and full-log toggling lack interaction tests.
- Resolution added ordered nestEvents with missing/cyclic ancestry guards and recursive EventItems nested lists, plus tree/SSR tests. Orchestrator observed 99 engine + 128 editor tests, typecheck/lint/build; final diff 298 lines. Re-review found no issues. Merge verdict OK; committed as `556fbd3`. Mounted Apply/template/Reset/full-log interactions and cyclic-parent handling remain nonblocking coverage gaps.

### 2.10a — DONE `9a20881`

- Worker added initialSession/onSessionChange support in 75 scoped lines. Orchestrator independently observed 99 engine + 130 editor tests, root typecheck/lint, editor build, and diff-check passing.
- Reviewer verified cloned resume state, next move metadata, mount-reset skipping, reset-without-initialSession, notifications, and exact replay. No issues. Merge verdict OK. Nonblocking note: mounted notification and parent-update loop prevention are not browser-tested.

### 2.10b — DONE `04c7cf4`

- Worker added EditorWorkspace/App wiring in 177 lines. Orchestrator independently observed 99 engine + 133 editor tests, root typecheck/lint, editor build, and diff-check passing.
- Reviewer verified shared state, all Design editors/canvas, Play session props, edit invalidation, mode-switch preservation, App exports, and SSR modes. No issues. Merge verdict OK. Nonblocking note: mounted resume/invalidation interactions are not tested.

### 2.10c — DONE `44a82a3`; BUILD STEP 2 COMPLETE

- Worker added a 113-line public-API integration test. Orchestrator independently observed 99 engine + 134 editor tests (233 total), root typecheck/lint, editor production build, and diff-check passing.
- Reviewer verified Unicode metadata edits, accepted/rejected moves, initialSession resume/next move metadata, nested log SSR, workspace Design/Play rendering, and exact detached authoritative replay. No issues. Merge verdict OK and explicitly marked build step 2 complete/ready for step 3.
- Step 3 scout identified opaque expression/scoring contracts, turn-memory and sequence-reference hazards, and projection/replay constraints. Unattended decisions are recorded in `rule_contract.md`: additive JSON schemas, primitive step-3 runtime boundary, single move-attempt counting, post-envelope sequence-record creation, prompt continuations, and visibility policies.

## Step 3 contract revision — user pause

- Task 3.1a was interrupted at the user’s request before revised implementation. Its superseded `types.ts`, formula fixture migrations, and new `rules-types.test.ts` were reverted; no revised implementation has started and no worker is active. This pause is not counted as a failed attempt.
- User provided six decisions: (1) all component/zone/seat effect targets use Expressions, with source/event/component/seat context and filtering; (2) core actions and prompts generate finite options from array expressions; (3) `replaceEvent` cancels or replaces in `when`; (4) full authoritative history stays outside GameState and GameState holds only current-turn events; (5) step 3 adds Design rule editors and Play derived-value/legal-move displays; (6) `context.md` contains current facts only and rationale moves to `decisions.md`, which subagents do not read.
- `rule_contract.md` was rewritten for those decisions, `context.md` was rewritten to current facts only, rationale was moved to `decisions.md`, and `plan.md` now includes dynamic targets, generated options, replacement, external history, and Design/Play editor tasks through step 3 integration.

## Step 2b interface milestone — user pause

- A second step 3 type-contract worker was interrupted after the user added `design_doc.md` **User interface**. It had made no file edits, so no step 3 partial implementation exists or needed stashing.
- The user requires a step 2b milestone before step 3: full-screen app shell/panels first, canvas pan/zoom and Design select/drag/drop/zone geometry second, seat-view Play click/drag moves and readable nested logs third, then a Playwright Design-edit/Play-move browser test with screenshots personally inspected before acceptance.
- Drop-model supervisor decisions: same-zone moves reject in designDnd.ts without changing engine initialization. The exact firstEmptyGridCell(layout, zoneId, excludeComponentId?) signature is retained with no footprint geometry/API change. Layout-only width is max(1, max occupied column + 1), including excluded cells for stability. Empty zone→(0,0); {(0,0)}→(1,0); {(0,0),(0,1),(1,0)}→(1,1). Exclusion frees a cell without shrinking width. An earlier optional columnCount/footprint suggestion was explicitly superseded.

### 2b.3a-1 — DONE `53cb69c`

- Worker added the pure drop model in 279 lines after supervisor clarification of same-zone behavior and the exact grid-helper signature/traversal. Orchestrator independently observed 99 engine + 155 editor tests, root typecheck/lint, editor build, and diff-check passing.
- Reviewer verified exact signature, layout-only width including exclusions, required cell examples, detached creation/moves, per-seat defaults, same-zone rejection, invalid targets, and initialization. No issues or notes. Merge verdict OK.
- `plan.md` now sequences step 2b tasks and pauses step 3 until screenshot acceptance. `context.md` records current UI requirements, `progress.md` records the paused step, and `decisions.md` records the new user requirement plus reset/manual-move/toggle semantics.

### 2b.1a — in progress

- Initial worker/orchestrator checks passed: 99 engine + 135 editor tests, typecheck/lint/build; diff 260 lines.
- Review BLOCK (P1): fixed `12rem`/`20rem` Design tracks and `20rem` Play sidebar can exceed the central canvas at 800px/600px, contradicting the requirement that the canvas be the largest area. Required fix: responsive/proportional tracks or a narrow-viewport media query so the centre remains largest; this is shell CSS, not later pan/zoom work.
- Resolution added dominant proportional centre tracks and a 48rem canvas-first single-column layout with capped internal panel scrolling, plus a static CSS regression. Orchestrator observed 99 engine + 136 editor tests, typecheck/lint/build; cumulative diff 295 lines. Re-review found no issues. Merge verdict OK; committed as `51fd238`. Computed browser layout remains deferred to step 2b.6 screenshots (nonblocking).

### 2b.1b — in progress

- Initial worker/orchestrator checks passed: 99 engine + 140 editor tests, typecheck/lint/build; diff 136 lines.
- Review BLOCK (P1a): undoEditorSnapshot clones only the restored snapshot; history.slice retains original entries/nested project references, so mutating undone.history[0].project mutates input history. Required fix: structuredClone remaining history too and add nested mutation/reference assertions.
- Review BLOCK (P1b): canUndo includes Design history in Play mode. After a Design edit, switching to Play with zero moves leaves Undo enabled and falls through to undoEditorSnapshot, changing project/layout instead of Play undo behavior. Required fix: mode-specific canUndo and an explicit Play early return when no moves exist, with regression coverage.
- Resolution deep-cloned remaining history and added canUndoWorkspace plus an explicit Play no-session/zero-move return. Tests cover nested mutations/references and mode availability. Orchestrator observed 99 engine + 141 editor tests, typecheck/lint/build; total diff 156 lines. Re-review found no issues. Merge verdict OK; committed as `a11f8d2`. Mounted Undo/Reset interactions remain a nonblocking coverage gap.

### 2b.3a-2a — in progress

- Initial worker/orchestrator checks passed: 99 engine + 160 editor tests, typecheck/lint/build; diff 195 lines.
- Review BLOCK (P1): ghost drawing sets globalAlpha=0.5 then hard-codes 1, so an initial alpha such as 0.25 is not restored and canvas state leaks. Required fix: save previous alpha and restore it in finally (or canvas save/restore), with a test starting from non-1 alpha. Nonblocking note: mounted drag/pointer handlers lack direct event tests.
- Resolution captured previousAlpha and restored it in finally, with default-1 and 0.25 regressions. Orchestrator observed 99 engine + 161 editor tests, typecheck/lint/build; total diff 206 lines. Re-review found no issues. Merge verdict OK; committed as `daaf8cc`. Mounted handlers and explicit error-path alpha restoration remain nonblocking coverage gaps.

### 2b.3a-2b — in progress

- Initial worker/orchestrator checks passed: 99 engine + 165 editor tests, typecheck/lint/build; diff 207 lines.
- Review BLOCK (P1): layoutZoneId maps hand::s2 to template hand, then createDroppedInstance/moveDroppedComponent defaults to seats[0], so drops land in hand::s1. Moves between hand copies can also be rejected as already in zone because both targets become hand. Required fix: preserve concrete target seatId through commit/model paths, use it for per-seat ownership and concrete same-zone comparison, and add create/move hand::s2 regressions with input immutability.
- Target-seat fix passed independently, but re-review BLOCK (P1a): unknown targetSeatId is not validated in either model function; shared targets ignore it and direct per-seat calls can return an unknown owner. Required fix: validate every supplied targetSeatId against seats in both functions and add rejection tests. Re-review BLOCK (P1b): per-seat moves with omitted targetSeatId overwrite an existing owner with firstSeat. Required fallback: targetSeatId ?? component.owner ?? firstSeat(seats), with an existing-owner regression.
- Resolution added validateTargetSeat at both model entries and changed per-seat owner fallback to validatedTargetSeatId ?? component.owner ?? firstSeat(seats). Tests cover unknown shared/per-seat targets and hand(s2)→pool→hand omitted target finishing in hand::s2. Orchestrator observed 99 engine + 167 editor tests, typecheck/lint/build; total diff 288 lines. Final reviewer found all findings resolved. Merge verdict OK; committed as `9695377`.

### 2b.3b-2a — in progress

- Initial worker/orchestrator checks passed: 99 engine + 177 editor tests, typecheck/lint/build; diff 175 lines.
- Review BLOCK (P1a): hosted-zone resize subtracts only viewport offsets, but board/component-hosted zones are positioned relative to the host component frame. Default board-pool handle conversion produces table-local rather than host-local coordinates. Required fix: convert through the host frame before dividing by tableScale and add a hosted-zone regression.
- Review BLOCK (P1b): nonpositive resize dimensions throw uncaught in pointer move, contrary to errors appearing beside the control. Required fix: catch geometry errors, call onDropError, and invalidate/cleanup the draft, with focused interaction coverage.
- Review BLOCK (P1c): zoneDraftState structuredClone(state) clones every other definition shape instead of only the selected path. Required fix: shallow copies along the selected definition path and clone only draft.shape, preserving untouched references. Nonblocking note: tests do not cover pointer priority, pointer-up commit/error, or cancel cleanup.
- Resolution added zonePointInHostSpace and computeZoneDraft with error callback/undefined cleanup, and changed zoneDraftState to shallow path copies with only selected shape cloned. Tests cover host-local coordinates, invalid-resize error/undefined draft, and untouched reference identity. Orchestrator observed 99 engine + 179 editor tests, typecheck/lint/build; final diff 248 lines. Re-review found no issues. Merge verdict OK; committed as `6ef8520`. Mounted mode-priority/commit/cancel interactions remain a nonblocking coverage gap.

### 2b.3b-2b — in progress

- Initial worker/orchestrator checks passed: 99 engine + 182 editor tests, typecheck/lint/build; diff 96 lines.
- Review BLOCK (P1): EditorWorkspace stores definition IDs and passes them as selectedZoneId, but TableCanvas looks up/compares zone instance IDs in state.zones. Default per-seat hand expands to hand::s1/hand::s2, so selection/handle drawing fails. Canvas callback emits an instance ID while workspace passes it directly to definition-based commitZoneGeometry. Required fix: resolve instance IDs to definition IDs at the workspace boundary and add per-seat/custom-layout integration coverage. Nonblocking note: tests do not directly verify workspace error clearing and project/history/session preservation on failure.
- Mapping fix passed independently, but re-review BLOCK (P1): selectCanvasZone discards callback instance ID and selectedCanvasZoneId always chooses first seat. Overlapping hand::s2 hit testing leaves handles on hand::s1 and dragging pans instead of zone-move because TableCanvas requires hit.zoneId===selectedZoneId. Required fix: preserve clicked concrete instance ID for selectedZoneId separately from definition ID used for properties/commits, with mounted per-seat interaction coverage.
- Override and transition fixes passed independently, but final review BLOCK (P1): handleZoneGeometryChange calls changeProject, which immediately clears the clicked override, so committing hand::s2 geometry reselects hand::s1 on the next render. Required fix: preserve or reapply the concrete override across geometry commits, or narrow changeProject clearing, with callback/commit sequence coverage. Undo/Reset/layout cleanup remains required.
- Resolution captured canvasZoneOverride at handler entry and reapplied it after successful changeProject, preserving failure behavior and transition clearing. Source regression proves capture→commit→reapply and undo/reset clearing. Orchestrator observed 99 engine + 186 editor tests, typecheck/lint/build; total diff 241 lines. Final reviewer found all findings resolved. Merge verdict OK; committed as `8738211`. Mounted interactions remain deferred to step 2b.6.

### 2b.4a-1 — in progress

- Initial worker/orchestrator checks passed: 99 engine + 190 editor tests, typecheck/lint/build; diff 235 lines.
- Review BLOCK (P1): firstEmptyGameCell reads authoritative state.components and manualLegalMoves passes full state, while existing cells use view.components. A component omitted by viewFor for hidden or ambiguous membership still affects width and occupancy, leaking hidden cells through payload.cell. Example: visible occupant (0,0) plus omitted occupant (1,0) offers (2,0) instead of view-only (1,0). Required fix: use a view-filtered occupant set/projection for the provider’s first-empty calculation while retaining the authoritative helper for standalone use, with a hidden-occupant seat-view regression. Nonblocking note: tests hide whole zones/sources but not omitted occupants within an otherwise visible grid.
- Resolution extracted firstEmptyCellFromMembers and kept exported firstEmptyGameCell authoritative, while manualLegalMoves uses view.components for existing and first-empty cells. Regression proves authoritative (2,0) versus visible (0,0)/(1,0), excludes (2,0) and hidden-token, and checks purity. Orchestrator observed 99 engine + 191 editor tests, typecheck/lint/build; total diff 279 lines. Re-review found no issues. Merge verdict OK; committed as `eff5e06`.

### 2b.3b-1 — DONE `12d546c`

- Worker added pure zone snapping/geometry in 271 lines. Orchestrator independently observed 99 engine + 174 editor tests, root typecheck/lint, editor build, and diff-check passing.
- Reviewer verified finite/positive validation, explicit and derived grid sizing with 1 mm fallback, snapped-delta moves, rectangle/polygon resize bounds/count checks, and inclusive handle hits. No issues or notes. Merge verdict OK.

### 2b.2a — DONE `736c44f`

- Worker added viewport zoom/offset transforms, cursor-centered zoomViewport, pointInPolygon, and reverse-order hitTest in 160 lines. Orchestrator independently observed 99 engine + 146 editor tests, root typecheck/lint, editor build, and diff-check passing.
- Reviewer verified positive-finite scale/offset validation, single public-boundary translation, cursor world preservation, polygon boundaries, hit priority, and existing membership/cycle behavior. No issues. Merge verdict OK. Nonblocking integration note: TableCanvas table outline still needs the viewport offset in 2b.2b.

### 2b.2b — DONE `59229a4`

- Worker added ResizeObserver sizing, transform-based wheel zoom, pointer-capture pan/selection, finite canvasPoint/panViewport helpers, outline offsets, and minimal wrapper CSS in 239 lines. Orchestrator independently observed 99 engine + 150 editor tests, root typecheck/lint, editor build, and diff-check passing.
- Reviewer verified resize fallback/cleanup, shared currentViewport, pointer threshold/cancel behavior, selection callbacks, outline offsets, SSR, and pure helpers. No issues. Merge verdict OK. Mounted ResizeObserver/pointer behavior remains a nonblocking coverage gap for Playwright.

### 2b.4a-2 — in progress

- Initial worker/orchestrator checks passed: 99 engine + 195 editor tests, typecheck/lint/build; diff 171 lines.
- Review BLOCK (P1): `resizeMode` computes directly from isResizeHandle without checking hitTestVisible or zone visibility. A hidden selectedZoneId with onZoneGeometryChange can enter zone-resize at the hidden handle and commit geometry, although drawing suppresses the handle. Required fix: gate resizeMode on the selected zone being present in viewFor(state, player).zones when seat projection is active, preserving full/default behavior, and add a hidden-selected-zone pointer regression.
- Resolution added isVisibleResizeHandle requiring hitTestVisible zoneId===selectedZoneId AND isResizeHandle, and wired pointer-down resizeMode through it. Tests prove hidden hand::s2 rejection in seat view, full-view acceptance, missing handler/selection rejection, and visible stack acceptance. Orchestrator observed 99 engine + 196 editor tests, typecheck/lint/build; total diff 206 lines. Re-review found no issues. Merge verdict OK; committed as `1a8fddb`. Nonblocking notes: fullLog-off and mounted pointer-event coverage remain incomplete.

### 2b.4b — in progress

- Initial worker/orchestrator checks passed: 99 engine + 199 editor tests, typecheck/lint/build; diff 221 lines.
- Review BLOCK (P1): `manualMoves` is computed only for selectedComponentId, while the drag callback supplies the dragged component’s ID. applyManualZoneMove searches that selected-only list, and TableCanvas starts dragging without changing selection. After selecting component A, dragging legal component B produces “No legal move matches…” instead of applying B’s move. Required fix: match drags against moves for the dragged component or the unfiltered visible-only list, retaining the selected-component list for highlights. Nonblocking note: mounted click/drag coverage remains deferred.
- Resolution added movesForComponent, preserving selectedMoves only for the selected ID and computing manualLegalMoves for any different dragged ID before manualMoveForZone. Tests prove selected-reference identity, dragged-only moves, target matching, missing IDs, and purity. Orchestrator observed 99 engine + 200 editor tests, typecheck/lint/build; total diff 260 lines. Re-review found no issues. Merge verdict OK; committed as `fdfa52d`. Mounted click/drag coverage remains deferred to step 2b.6.

### 2b.5 — DONE `6b93573`

- Worker added eventSentence mappings, expandable details for every event, and a collapsed debug-drawer in 181 lines. Orchestrator independently observed 99 engine + 202 editor tests, root typecheck/lint, editor build, and diff-check passing.
- Reviewer verified all sentence mappings/fallbacks, raw JSON only inside expandable details, nested cause order/keys, collapsed manual JSON controls with errors beside them, and minimal responsive-safe CSS. No issues or notes. Merge verdict OK.
- Seat-projection test clarification: attribute rendering remains unchanged; distinct component ID/state drives redaction assertions. Hidden-count versus full-identity checks belong in mocked drawTable tests, while PlayMode SSR proves only canvas presence and independent toggles because SSR does not run draw effects.
- Browser-flow supervisor decision: default board overlaps stack center, so project.ts/TableCanvas.tsx/tableGeometry.ts remain unchanged. The Playwright test now clicks an empty bottom-right grid-zone point (about 710,490), outside board (20..620,20..420) but inside grid (440..740,220..520), and asserts `moved token from board-pool to grid`. This changes only test-browser/editor.spec.ts and preserves real hit testing and assertions.

### 2b.6a — DONE `77dc3ce`

- Worker installed Playwright/Chromium and added config, scripts, and a sequential real-canvas browser test in 103 source/config lines plus lockfile updates. The test edits project metadata, clicks token and a non-overlapped bottom-right grid point, verifies the readable move log and no document scrolling, and saves both screenshots. Worker and orchestrator independently observed one browser test passing, 301 unit tests, typecheck, lint, editor build, and diff-check.
- Final reviewer verified config/scripts, output ignore rules, actual canvas click flow, non-overlapped grid target, retained artifacts, and no geometry changes. No issues. Merge verdict OK.

### 2b.6b — screenshot acceptance `77dc3ce`; STEP 2B COMPLETE

- Orchestrator personally read `apps/editor/screenshots/design-edit.png` and `play-move.png` with the read tool. Accepted the dominant central canvas, working Design/Play controls, independent See everything/full-log toggles, collapsed debug drawer, readable cause-nested move log, and no document scrolling. Nonblocking notes: small canvas labels and default zone overlaps.
- Step 3 is reopened with revised task 3.1a-1 ready to resume; no step 3 implementation has started.

### 3.1a-1 — DONE `1744577`

- Worker added revised dynamic Expression/EffectHolder, CoreActionMove/GeneratedMoves, and derived/core-action contracts in 183 lines, with literal-null formula migrations and registered sources. Orchestrator independently observed 101 engine + 202 editor tests, root typecheck/lint, editor build, and diff-check passing.
- Reviewer verified every expression/operator/query/filter, recursive holders, dynamic payloads, generated moves, Unicode round-trips, omitted optional generatedMoves, and no eventHistory/turnOnly or out-of-scope records. No issues or notes. Merge verdict OK.

### 3.1a-2 — DONE `88e49ff`

- Worker added recursive EffectNode, triggers, modifier templates/scopes/durations, phase/scoring/config records, continuations, current-turn-only optional GameState fields, and legacy-optional PlayerView fields in exactly 299 changed lines. No eventHistory/turnOnly or runtime behavior.
- Initial reviewer BLOCK: tests covered only turn/end phase kinds and ended status. Same worker compacted fixtures to cover all six phase kinds and both playing/ended statuses without growing the diff. Orchestrator independently observed 103 engine + 202 editor tests (305 total), typecheck, lint, editor build, and diff-check passing. Re-review found prior BLOCK resolved, no issues or notes. Merge verdict OK.

### 3.1b — DONE `8ea967c`

- Worker added pure recursive Expression/EffectNode validation, literal reference namespaces, registered sources, unique IDs, generated-source checks, modifier durations, and initializeGame hook in 299 lines with 37 focused tests. Orchestrator observed 342 total tests, typecheck, lint, editor build, and diff-check passing.
- First broad reviewer timed out without verdict or edits. Orchestrator diff inspection then found replaceEvent incorrectly allowed with no trigger and through standing-rule references. Same worker separated valid replacement fixtures, restricted replacement to direct when triggers, rejected standing-rule references, and added regressions in 298 lines with 39 focused tests. Numeric evaluation and undefined core-action resolver replacement semantics remained out of scope.
- Narrow re-review verified the block fixed, recursive validation/references/durations, atomic initializeGame hook, and no phase structural scope creep. No issues. Merge verdict OK.

### 3.1c — DONE `1c201c1`

- Worker added phase root/parent/next/end/scoring/budget/cap validation, default-100 automaticIterationCap helper, and initialization defaults in 137 lines with 17 focused tests. Existing rules-schema fixture gained a valid end child/next reference. Orchestrator independently observed 159 engine + 202 editor tests (361 total), typecheck, lint, editor build, and diff-check passing.
- Reviewer verified parent-only cycle detection, allowed round next-cycles, root/null pointer, cloned sole game.initialized turn event, legacy defaults, cap override, and atomic failures. No issues. Nonblocking: explicit actionBudget 0/max-safe and max-safe cap boundary tests are absent although predicates accept them. Merge verdict OK.

### User contract/interface additions — step 3 paused for re-plan

- User added component state/definition/traits/cell/row/column/zone-role/adjacent-zone expressions and conditional eventCount; optional post-cost core-action effects; move-only replacement semantics; per-seat scoring; a JSON-only tic-tac-toe sample and complete-game integration; real browser drag/resize with nonoverlapping defaults; and a requirement to split oversized tasks without compacting code/tests.
- The active 3.2a-1 worker was interrupted before writing tests. Its uncommitted derived.ts draft was oversized and compacted, so it will be shelved rather than committed. Plan now schedules 2b.7 geometry/browser follow-up, user contract additions, readable expression slices, and split tic-tac-toe JSON/editor/integration tasks.

### 2b.7a — DONE `6fd63c1`

- Scout mapped scale/host transforms and found the board masking stack/grid/hand plus intentional host and per-seat copy overlaps. Parent clarified that only unrelated zones must be disjoint; host containment and same-template per-seat copies are exempt.
- Worker changed only five default rectangles in 123 lines: board-filled pool, separate stack/grid/hand, and an on-board child pool. Added pairwise gap/containment/canonical-hit regressions and updated direct expectations. Orchestrator independently observed 159 engine + 204 editor tests (363 total), typecheck, lint, editor build, and diff-check passing.
- Reviewer verified exact rectangles, scale-1 versus scale-2 expectations, containment exemptions, and empty grid/stack targets. No issues; browser coverage remains 2b.7b. Merge verdict OK.

### 2b.7b — DONE `44e3345`; INTERFACE FOLLOW-UP COMPLETE

- Worker added three readable Chromium flows in 178 source lines: canonical grid-center Play click, real Design token drag proven by a subsequent stack->grid Play move, and real grid-handle resize with exact derived snapped form values. No implementation source or config changed. Initial hard-coded resize expectation was corrected after recognizing the 4-pixel handle-center inset; temporary debug logging was removed.
- Orchestrator independently observed 3 Playwright tests, 363 unit tests, typecheck, lint, editor build, and diff-check passing. Personally read and accepted design-edit.png, play-move.png, design-drag.png, and design-resize.png (all 1440×900): separated zones, Unicode name, persisted drag, readable move log, resized grid/precision fields, dominant canvas, collapsed debug, and no document scrolling. Small labels remain nonblocking.
- Reviewer verified genuine browser persistence and real pointer paths. No issues. Nonblocking: resize expectations reuse production geometry helpers, with independent unit math coverage. Merge verdict OK.

### 3.1a-3a — DONE `6badde4`

- Worker added eight component/zone read Expression variants and optional eventCount.condition with recursive literal/dynamic reference validation in 77 lines. Type/schema fixtures cover every variant, omitted condition, Unicode, valid initialization, dynamic IDs, unknown literals, and malformed conditions; existing state tests retain derived-adjacency reference coverage. Orchestrator independently observed 172 engine + 204 editor tests (376 total), typecheck, lint, and diff-check passing.
- Reviewer found no issues. Nonblocking: a focused eventCount condition item-context regression is absent although context forwarding is implemented. Merge verdict OK.

### 3.1a-3b — DONE `31b4167`

- Worker made CoreActionDefinition.effectTemplateId optional with absent/null handling and restricted replaceEvent to direct custom-move when triggers. Added core-action resolver, phase, and any replacement rejections while preserving valid phase/any triggers without replacement and custom core-action move replacement. Diff 40 lines; orchestrator independently observed 179 engine + 204 editor tests (383 total), typecheck, lint, and diff-check passing.
- Reviewer verified undefined/reference handling, replacement-template traversal order, and all valid/invalid contexts. No issues. Nonblocking: explicit present-undefined is untested but absent exercises the same branch and JSON cannot represent undefined. Merge verdict OK.

### 3.2a-1a-1 — DONE `e6bb109`

- Initial readable runtime drafts reached 346 and then 311 lines. Per new user instruction, parent narrowed scope rather than allowing budget-driven compaction: zone/seat queries moved to the target slice, then attribute holders moved to a dedicated attribute/query slice. The worker preserved the removed coverage in its session for the next task.
- Final literal-only slice adds the public ExpressionContext/Item/evaluateExpression API, safe cloned JSON literals, shared fixtures, explicit later-variant rejection, and exports in 215 lines. Orchestrator independently observed 194 engine + 204 editor tests (398 total), typecheck, lint, editor build, and diff-check passing.
- Reviewer found no issues. Nonblocking: the immutability test snapshots a context but its helper supplies a fresh context, so direct supplied-context mutation coverage remains for the next slice. Merge verdict OK.

### 3.2a-1a-2 — DONE `be847b5`

- Same worker restored preserved attribute-holder code and added zoneCount/components/seats/currentPhase in 215 lines. It asked before touching stale literal-slice rejections; parent authorized removing only those four entries. New tests cover recursive IDs, unique refs, stable definitionId, cloning, Unicode, safe numbers, authoritative seat order, phase pointers, and direct exact supplied-context immutability.
- Orchestrator independently observed 198 engine + 204 editor tests (402 total), typecheck, lint, editor build, and diff-check passing. Reviewer found no issues and confirmed the narrow test migration. Merge verdict OK.

### 3.2a-1a-3 — DONE `c62a92d`; STOPPED at user request

- Worker added componentZone/Owner, validated per-seat templates/copies, and cyclic next/previous seats in 259 lines with shared hand fixtures and three-seat direction tests. Initial review BLOCK found duplicate neighboring target seats could be returned without ambiguity errors. Same worker validated the computed target with byId and added `[s2,s1,s1]` regressions for both directions; final diff 267 lines.
- Orchestrator independently observed 206 engine + 204 editor tests (410 total), typecheck, lint, editor build, and diff-check passing. Re-review found the block fixed and no remaining blocker. Merge verdict OK. Committed as `c62a92d`; user then instructed parent to update tracking and stop. Next task 3.2a-1b is NOT STARTED and no worker is active.

### 3.2b — DONE `c5cc3f2`

- Worker added operators, if, mod, turn, activeSeat and derived values. It also ran `rm -rf -- example_rulebooks` after its test runs, treating the user's new folder as test output, and deleted the user's PDF twice. The run was stopped, the PDF restored from the publisher's site (same size, dates and page renders) and context.md now forbids touching files a worker did not create.
- Reviewer BLOCK: `turn` skipped the safe-integer check, and a derived value named "activeSeat" collided with the cycle sentinel. The orchestrator fixed both with regression tests.

### 3.2c — DONE `2d328af`

- 213 engine tests. Reviewer found no issues. The orchestrator removed a leftover "not implemented" branch for item holders.

### 3.2d — DONE `ca9728b`

- 220 engine tests. Reviewer BLOCK: zone links with a derived value ID were accepted; the orchestrator made them throw and added a test.

### 3.2e — DONE `17dc3b8`

- 227 engine tests. Reviewer found no issues.

### 3.3a — DONE `00feb22`

- 253 engine tests. Reviewer found no issues.

### 3.3b — DONE `1129370`

- 260 engine tests. Reviewer BLOCK: runtime rejections bypassed `emit`, and no replay test covered the runtime. The orchestrator fixed both.

### 3.3c — DONE `a7fc78d`

- 270 engine tests. First review BLOCK with four findings, the main one a duplicate event number after a malformed answer; the worker fixed them. Second review BLOCK: `legalMoves` accepted answers a run body had ignored. The orchestrator fixed that, removed the test-only third parameter of `apply` and `legalMoves`, and the third review was OK.
- The same reviewer also approved the orchestrator's earlier unreviewed fixes in 3.2b and 3.3b. From now on such fixes are always reviewed before commit.

### 3.4a — DONE `d95ba5a`

- 281 engine tests; about 700 changed lines, kept whole and reviewed in two parts. Reviewer BLOCK twice: no-ops were recognised by message text, then a small inconsistent stack was skipped. The orchestrator added NoChangeError and reordered the check; the re-review was OK.

### 3.4b — DONE `cfd2063`

- 289 engine tests. Reviewer found no issues.

### 3.5a — DONE `f395865`

- 302 engine tests, about 800 changed lines (the spec was too large; later tasks are split). Reviewer BLOCK: malformed moves opened windows before being refused. The orchestrator made moves legal-checked first; the re-review was OK.

### 3.5b1 — DONE `d2df34b`

- 312 engine tests. Reviewer BLOCK: a replacing card in a hidden hand was named in the mover's log. The orchestrator fixed that and a legalMoves bug that made optional cancellations impossible to accept; the re-review was OK.

### 3.5b2 — DONE `028a0cc`

- 319 engine tests. Reviewer found no issues.

### 3.6a1 — DONE `62a3be7`

- 329 engine tests. Reviewer found no issues.

### 3.6a2 — DONE `689227c`

- 340 engine tests. Reviewer BLOCK on two special cases (muting an action template's trigger, legacy decisions with phases); the orchestrator removed both and clarified the contract; the re-review was OK.

### 3.6b — DONE `3bcc0ac`

- 355 engine tests. Reviewer BLOCK: use through derived zone links was missed. The orchestrator fixed that, use through templates in costs, and the runtime guard inside effects; the re-review was OK.

### 3.7a — DONE `fdee628`

- 364 engine tests. Reviewer found no issues.

### 3.7b — DONE `9c1ac34`

- 375 engine tests. Reviewer found no issues.

### 3.8a — DONE `51323e6`

- 383 engine tests. Reviewer found no issues.

### 3.8b — DONE `0eb11db`

- 393 engine tests. Reviewer found no issues.

### 3.9a1 — DONE `3923d2d`

- 403 engine tests. Reviewer BLOCK: a phase whose next phase is inside it was not left. The orchestrator made transitions name the ended phase; the re-review was OK.

### 3.9a2 — DONE `d4d1b86`

- 411 engine tests. Reviewer found no issues. Windows left open by an ending game are handled in 3.9b.

### 3.9b — DONE `911e0d0`

- 421 engine tests. Reviewer BLOCK: a changed score did not restart settling. The orchestrator fixed it; the re-review was OK.

### 3.9c — DONE `a72c6f8`

- 433 engine tests. Reviewer found no issues.

### 3.10a1 — DONE `4646af6`

- 446 engine tests. Reviewer BLOCK three times on ways hidden information slipped past the tracking (probes, modifiers, event payloads, cost effects). The worker fixed the first round, the orchestrator the others; the last re-review was OK.

### 3.10a2 — DONE `46b1227`

- 451 engine tests. Reviewer BLOCK: hidden cards in prompt options. The orchestrator decided that options are shown to the asked seat on purpose, fixed the engine's own ordering question, and the re-review was OK.

### 3.10b1 — DONE `53636e1`

- 458 engine tests. Reviewer BLOCK: events shared by two owners named each other's hidden cards. The orchestrator fixed it; the re-review was OK.

### 3.10b2 — DONE `596820f`

- 493 engine tests. Reviewer BLOCK twice on modifier events that named hidden cards or zones, and on prompt events in the public schema. The orchestrator fixed them; the last re-review was OK.

### 3.13a — DONE `cbe08bf`

- 502 engine tests. Reviewer found nothing wrong with the game and blocked only on size; accepted, because most of it is one pretty-printed JSON file.

### 3.13p — DONE `c4950a0`

- Moves in a project with 300 kB of rules text went from 5.2 ms to 0.6 ms. Done by the orchestrator; reviewer found no issues.

### 3.14a — DONE `744ee2f`

- 520 engine tests. Reviewer BLOCK on three weak tests; the orchestrator strengthened them and the re-review was OK.

### 3.14b — DONE `9047b3c`

- 579 engine tests. Reviewer found the rules correct and blocked on weak tests; the worker added 19 tests, each checked by breaking its rule, and the re-review was OK.

### 3.14c — DONE `5a55642`

- 609 engine tests. Reviewer found the rules correct and blocked on tests that would miss wrong rules; the worker added them, each checked by breaking its rule, and simplified the payment loop. The re-review was OK.

### 3.14e — DONE `5d22160`

- 622 engine tests. Reviewer BLOCK: the secrecy test judged the redacted stream by itself. The orchestrator rewrote it against authoritative data and proved it by leaking on purpose; the re-review was OK.

### 3.12a1 — DONE `3b40ff7`

- 629 engine and 213 editor tests. Reviewer BLOCK: cells of an empty grid moved once a piece was placed. The worker added declared grid sizes and authored move labels; the orchestrator fixed a blank label and settled what names may show. The last re-review was OK.

### 3.12a2 — DONE `95da136`

- 629 engine and 222 editor tests, 3 browser tests. Reviewer BLOCK: a resumed session opened at the first seat. The orchestrator fixed it and split off MovePanel; the re-review was OK.

### 3.12c — DONE `6acca37`

- 629 engine and 233 editor tests, 3 browser tests. Reviewer BLOCK: missing panel texts and geometry of hosted zones. The worker fixed both and four display points; the re-review was OK. The orchestrator looked at Regicide in the browser.

### 3.12b — DONE `4b51fc2`

- 629 engine and 271 editor tests, 3 browser tests. Reviewer BLOCK: hidden scores and old move labels could show in the panel and log. The orchestrator moved scores into the engine's view, dropped the move lookup, and gave score events the same audience as the view; the re-review was OK.

### 3.13b — DONE `63fb9d9`

- 629 engine, 284 editor and 4 browser tests. Reviewer BLOCK twice: transitions were not pure or tested, and selection reset had no test. The worker extracted workspaceState.ts; the orchestrator added a browser test, loadVersion and New game. Re-review OK.

### 3.13c — DONE `85cb250`

- 629 engine, 284 editor and 7 browser tests (three runs in a row). Reviewer BLOCK: result and log assertions could pass on wrong output, and there was a fixed sleep. The orchestrator tightened them, shared the canvas helpers, and Play now names the selected piece. Re-review OK.

## Step 3 task list with commits (moved from plan.md)

- 3.1 contracts and validation: `1744577` `88e49ff` `8ea967c` `1c201c1` `6badde4` `31b4167`
- 3.2a literals, attributes, zones, seat targets: `e6bb109` `be847b5` `c62a92d`
- 3.2b operators and derived values: `c5cc3f2`
- 3.2c items, queries and context: `2d328af`
- 3.2d component reads, cells and adjacency: `ca9728b`
- 3.2e generated moves: `17dc3b8`
- 3.3a contract types and validation: `00feb22`
- 3.3b runtime core for moves: `1129370`
- 3.3c prompts, answers and re-run: `a7fc78d`
- 3.4a effect interpreter: `d95ba5a`
- 3.4b loop effects with prompts: `cfd2063`
- 3.5a windows, triggers, ordering and optional prompts: `f395865`
- 3.5b1 move replacement and cancelling: `d2df34b`
- 3.5b2 after triggers on emitted events: `028a0cc`
- 3.6a1 core action module: `62a3be7`
- 3.6a2 core actions in the move transaction: `689227c`
- 3.6b hasLegalMove with its circularity guard: `3bcc0ac`
- 3.7a modifiers: start, end, expiry: `fdee628`
- 3.7b applying modifier values: `9c1ac34`
- 3.8a standing rules to a fixed point: `51323e6`
- 3.8b commit point and settle run: `0eb11db`
- 3.9a1 entering and leaving phases, endPhase, turns: `3923d2d`
- 3.9a2 phase changes in the settle run, end of game: `d4d1b86`
- 3.9b scoring, tied ranks, results, end of game: `911e0d0`
- 3.9c setup scripts, seat attributes and seat range: `a72c6f8`
- 3.10a1 hidden-read tracking, derived values and outcome in the view: `4646af6`
- 3.10a2 decisions, legal moves and modifiers in the view: `46b1227`
- 3.10b1 movement and shuffle events per viewer: `53636e1`
- 3.10b2 schemas for rule events, derived.changed and rule identity: `596820f`
- 3.13a tic-tac-toe as project JSON, played by an engine test: `cbe08bf`
- 3.13p share the immutable project between states (speed): `c4950a0`
- 3.14a Regicide setup: `744ee2f`
- 3.14b Regicide attacks, combos, suit powers, immunity, defeat, Jester: `9047b3c`
- 3.14c Regicide damage, yielding, losing, solo flips and victory levels: `5a55642`
- 3.14d rule tests: folded into 3.14b and 3.14c, each checked by breaking the rule it covers
- 3.14e full Regicide games: replay, invariants and secrecy: `5d22160`
- 3.12a1 Play: offered moves, cells and labels as pure functions: `3b40ff7`
- 3.12a2 Play: clicking moves and answering prompts, following the active seat: `95da136`
- 3.12c Play: a readable table with names, overlap, counts and one copy of per-seat zones: `6acca37`
- 3.12b Play: derived values, outcome, log sentences, seat count: `4b51fc2`
- 3.13b Sample loader, confirmation, failed starts, New game: `63fb9d9`
- 3.13c Browser tests: a full tic-tac-toe game, four Regicide turns, a solo Jester flip: `85cb250`

## Part A

### A1a, A1b — DONE

- 634 engine tests. Heuristic Regicide player, three pinned games (2-seat win at seed 4, a loss by rule 1.3 and one by 1.4). Reviewer BLOCK: a pinned game could vanish from the fixture unnoticed; the orchestrator added a test on the fixture keys. The solo win moved to A1d, because the search needs a faster engine.

### A2a, A2b1 — DONE

- 637 engine tests. `npm run bench`; events and expression values are shared. Reviewer BLOCK: `at` could return a hole of a sparse array, one window array was still pushed to, and an unserialisable move threw instead of being rejected. The orchestrator fixed all three. Regicide 2 seats: 71 to 82 steps/s; whole-state copies are the next task.

### A2b2, A2b3, A2b4 — DONE

- 652 engine tests. States share unchanged parts, `possibleMoves`, cached derived snapshots, project snapshots reused. Reviewer BLOCK: with a reused project snapshot, seats were validated after the JSON copy, which repairs invalid values. The orchestrator fixed it with a test. Regicide 2 seats: 71 to 9,294 steps/s; 1,000 bot iterations with a 30-move cap take 2.4 s.

### A2b5 — DONE (asked for by the user)

- 657 engine, 284 editor and 7 browser tests, all with the guard on. `setImmutabilityGuard` freezes everything the engine returns; tests and the editor's development build turn it on. It caught no write in engine or editor source, only tests that changed returned states. A deliberate in-place write made 157 tests fail. The orchestrator made writes inside the engine surface instead of being reported as refused moves, and restored the project snapshot reuse that the worker had removed. Reviewer BLOCK: one more catch swallowed such a write, and two tests had lost their check that results are detached from the inputs; both fixed. The benchmark did not change.

### A1c, A1d — DONE

- 661 engine, 286 editor and 8 browser tests. Play can start from a deal number; the pinned 2-seat win is played to its end by clicking (12 s). A general rollout player, tested on tic-tac-toe, with the Regicide knowledge in its own helper (split asked for by the user), found a solo win at seed 9. Reviewer BLOCK: the drawer told every seat the deal number, which gives away the deck order, and the tactical tests would pass for a player that always takes the first move. The orchestrator fixed both; the re-review was OK.

## Part B

### B1, B2 — DONE

- 667 engine and 291 editor tests. Presentation data with validation; Mantine 9, tokens, canvas palette with an AA contrast test. Reviewer BLOCK: any word passed as a colour name, value styles of a card layout that no card uses yet were refused, elevation tokens were missing, and Mantine did not follow the reduced motion setting. The orchestrator fixed all four with tests.

### B4a, B4b — DONE

- 315 editor tests. Table layout in millimetres, camera, and the scene in pixels (`src/table/`). The first worker result was compacted to meet the line limit; the orchestrator reformatted and split it. Reviewer BLOCK: a hidden grid showed the cell of a back, zones on a hidden piece gave away its place, hosted polygons were not scaled, and state keys could collide. Fixed by the orchestrator with tests; the re-review was OK. Decided: size and back of a hidden piece are public, and a pin or highlight shows a helper value because it is placed on purpose.

### B5a, B5b, B9a, B9 — DONE

- 669 engine and 337 editor tests. Cards, tokens, dice, boards, zones, labels, pins and marks are drawn; both samples carry presentation data; four small additions (`whenNotEmpty`, grid highlights, `reference`, named values in prompt texts). The orchestrator looked at the drawn tables in both themes and corrected the X, a cut pin label, distances and double lines. Reviewer BLOCK: helper values in prompts (decided: intended, like pins), 11 px text on small cards (now 12) and pin icons that are not symbols (now drawn as text).

### B6a, B6b, B6c — DONE

- 372 editor and 21 browser tests. Choices (pieces, places, buttons), the interactive stage with camera, tooltip, focus proxies and movement. Reviewer BLOCK: a running movement survived a change of view, a place could play another piece's move while one was picked up, two different pieces for one cell were unreachable by keyboard, and pieces with different attributes counted as equal. The worker fixed them (`src/play/resolve.ts`); the re-review was OK. The orchestrator changed the index of very small cards after looking at them.

### B3, B7, B8a — DONE

- 669 engine, 393 editor and 23 browser tests. Workspace state with redo, import and export; the shell with project menu, dialogs and debug drawer; the Play screen. The orchestrator looked at all 28 screenshots and had eight points corrected (cut text, one-row action bar, compact seat chips, numbers instead of equal initials, nobody "to act" after the end, and others). Reviewer BLOCK: names of cards that show their back, raw event JSON without See everything, renaming restarted the game, some words and colours. The orchestrator fixed them; a second round found one more formatter. Decided: the view follows the seat to act after at most 700 ms.

### B8b, B8c — DONE

- 669 engine, 416 editor and 25 browser tests. Side panel with log, table values and rules; the log tells each turn step by step. The orchestrator corrected its layout and wrote player rules for both samples. Three review rounds: names through debug sentences and end reasons, order of flows through helper zones, values in old prompts, a dead switch, journeys through hidden piles, prompt answers told as plays. The worker fixed most; the orchestrator fixed the last ones and compared whole turns of the pinned game by reading them.

### B10 — DONE

- 669 engine, 373 editor and 33 browser tests. `npm run shots`, `no-ids.spec.ts` (proved by a deliberate ID), the old Play code removed. The orchestrator fixed the last layout points. Reviewer BLOCK: "Take back" had been dropped to keep the automatic player going, stale text in the JSON move editor, room for the zoom controls, and two lost tests. Fixing them uncovered that the debug drawer opened outside the screen in Play and that all cells had the same accessible name; both fixed and tested. The re-review was OK.

### Tests removed in B10, checked on the user's question

- Of 55 removed editor tests, those of `PlayMode.test.tsx` and most of `gamePanel.test.tsx` belonged to removed code. 13 of `EditorWorkspace.test.tsx` covered functions that had only moved to `OldDesign.tsx`; they are back in `test/oldDesign.test.ts`. One more only searched the source text and stays out. 386 editor tests.

### B11, edits and autosave

- Review 1: BLOCK with six findings. Five fixed: renaming restarted the game, joined edits survived opening a project, undo kept the wrong number of players, damaged or refused saved games, card faces naming missing attributes. Not a fault: two pieces in one cell, because a cell may hold a stack.
- The orchestrator read the fixes and ran all checks: 669 engine, 425 editor, 36 browser tests. One edit takes about 6 ms on Regicide.

### B12, defaults and free play

- Review 1: BLOCK. No hidden information leaked through the new piles, but the first picture could be another seat's, a piece ID could look like a pile, and an empty card face lost its value styles. Fixed by the orchestrator.
- Follow-up of B11: a refused move was recorded, so a reload lost the game. The first fix also dropped "Take back" (caught by a browser test), the second a cancelled move followed by a settling rule (caught in review). Now a move counts as refused only when its refusal is the only event and no question was closed.

### B13, frame and tree

- First look by the orchestrator: twelve points (Shift, lost edits in one event, names equal to an ID were hidden, unused things asked before deleting, looks). Fixed by the worker.
- Review: BLOCK with five findings, fixed by the orchestrator: the Delete key acted twice, undo fought the chosen layout, a placed piece was not tied to its layout, opening a project lost its first selection, two rows shared a key.

### B14, inspector

- The task was far too large (about 3,200 lines); the later Design tasks are split into runs.
- First look by the orchestrator: twelve points, above all a new card could not be given a look, and defaults shown were not those drawn.
- Review: BLOCK with six findings, fixed by the worker with tests: "Sits on", changing a card's face, states and symbols of several pieces, "No player" in a per-player zone, JSON values outside Advanced.
- A zone on a piece keeps its place on the screen in the chosen table layout only; in other layouts it moves with the piece.

### B15a to B15c, Table surface

- By the orchestrator: Design showed the game after setup instead of the starting position; now `initializeGame` can leave setup out.
- Review of a and b: BLOCK with five findings, fixed by the worker with tests: a zone on a moving piece moved twice, box handles covered the points of free shapes, a drag survived undo, NaN for a piece without room. The camera deliberately stays put after a drag.
- By the orchestrator after c: a drawn rectangle snaps by its corners and lies on whole millimetres.

- Review of c and d: BLOCK with six findings, fixed by the worker with tests: wrong piece dragged in rows, a board could not be removed, a changed tool left a drag open, a selected zone took small pieces along, no keyboard way for free shapes and panning, an old camera came back. From the screenshots: only the zone under the pointer lights up, rows and columns count from 1, Fit shows the whole table.

### B16a, sheet

- By the orchestrator: `--e1` is a shadow, so `border: var(--e1)` drew nothing in all of Design; new variable `--line`. Card pictures keep their proportions, rows are 40 px, the title printed on a card follows its name until it gets one of its own.
- Review of B16: BLOCK with six findings, fixed by the worker with tests: a filled rectangle read as names, places of problems, selection from the tree, the tab stop, keyboard ways to menus and add buttons, value styles when a column changes its kind. 54 pasted cards take 72 ms.

### B17, card faces

- Review of a to c: BLOCK with five findings, fixed by the worker with tests: attributes that only a card face has, own paper erased by editing the common one, arrows showing another face, values and colours by different attributes, regions outside the smallest card.
- From the screenshots: one row per value with a popover instead of 14 pictures each.

### B18, pictures

- Review: BLOCK with six findings, fixed by the worker with tests: links were loaded from the network, opened projects were not checked, the engine still copied pictures, equal names, silent decode errors. A keystroke takes the same time with 5 MB of pictures as without.

### B19, templates

- First look by the orchestrator: nine points, above all the automatic card face was far too small, few zones became enormous in Play, and the pictures in the dialog said nothing. Fixed by the worker. The samples in Play stayed equal pixel by pixel.

### B20a, acceptance

- The Regicide table is built from an empty one by pasting 54 cards and by hand, and drawn the same as the sample. The test found two gaps in Design, solved generally by the orchestrator: text sizes only in steps of 0.5 mm (now an exact number beside the slider), and "Show values as" without values that only cards with another face have. The worker fixed a third: symbol regions had no text size.

### B20b and c, last checks of Design

- Every presentation field of Part B, stripped from both samples and set again through Design, gives the same data and the same pictures. No gaps.
- 23 old source files and 19 test files removed; the worker's report lists where each subject is tested now. 418 editor tests, 153 browser tests.
- By the orchestrator from the screenshots: names of zones widen to the right only, with icon and count behind them; names above the two pictures of a card; a way on from an empty Card faces surface.

### Last review of Design mode

- BLOCK with five findings, no lost work and no leak: values of other cards, a too forgiving check for IDs, hidden cards proved by the scene but not by the picture, sample names in css, labels of automatic cards. Fixed by the worker with tests. 17 IDs of the Regicide sample were renamed for the stricter check; apart from the names the sample and its pinned games are the same.

### S1, playouts without interface values

- The worker's benchmark showed no gain, and it reported success. Measured by the orchestrator: the mode itself was 13 % faster, but the analysis of the project ran once per playout inside the timed part. It now runs when a game starts. 7,960 to 8,745 steps/s; 1,000 bot iterations from 2.74 to 2.47 s.

### Y2a, states and dice (with S1)

- Review: BLOCK with four findings. Two fixed by the orchestrator with tests: modifiers that end after a number of events made the two modes differ, and die values that are no whole numbers. Two are an author's own choice to publish a hidden value; recorded as a known limit for online play.

### Y2b and Y2c, empty values and choices of several pieces

- By the orchestrator: a random choice is drawn piece by piece instead of listing all subsets.
- Review: BLOCK with three findings, fixed by the orchestrator with tests: another player could learn that a choice over hidden pieces exists, very many pieces, and the look of an empty value when a column changes its kind.

### Y3a, dice and choices in Play

- Review: BLOCK with six findings, fixed by the worker with tests: a choice not yet sent showed in another player's view, overlapping choices, the result of a roll in the page before the dice came to rest, face-down cards named in the log, a second roll during the first, numbers that gave away hidden dice.

### Y3b to Y3e, score sheets

- Review: BLOCK with five findings; four fixed by the worker with tests: values of the sheet before the dice rest, a click that played the proposed instead of the chosen pieces, no button while the cell is out of sight, hidden pieces in the log of a roll. Names of hidden zones are public, so that one stands.

### Y4b, Y5, Y6

- Y4b: review BLOCK, six findings; five fixed (focus lost while typing a row's label, arrow keys with a row selected, selection after undo, IDs in every kind of neighbour link, IDs in lists of rules), one was a decision (a check mark instead of the label on chosen pieces).
- Y5: the first fixture held all events (8.5 MB); it now holds moves, totals and a checksum (102 KB).
- Y6: review BLOCK. Fixed by the orchestrator: a value read from the memo did not pass on that it counts events, so a value built on it stayed old after `derived.changed`. The existing test for this proved nothing: its move was refused (wrong attribute ID); the helper now fails on a refused move. Not changed: replacing a definition inside the project of a running state is forbidden by the contract, so the index of definitions need not notice it.
- Browser tests run in parallel (16 workers): 1.2 instead of 10.7 minutes.

### Speed of playouts, H2a, H2b (one review)

- BLOCK, four findings. Fixed: a missing cell had neighbours. Not faults: generated modifier IDs differ between the two modes of `apply` (they are unique within a game and no rule sees them); neighbours of zones are not reported as read (the shape of the board is public); `groups` returns shared JSON (all expressions do since states are immutable; the contract said otherwise and is corrected).

### H3a, six-sided boards on the table

- After the first version: round outlines for round pieces, a calmer end bar, larger counters in the fixture.
- Review: BLOCK, five findings, all fixed by the orchestrator with a test each: a target that is the whole board could not be hit; Shift moved diagonally on square grids; the end bar left out results the places do not tell; tokens without a look had square outlines; a highlighted empty six-sided cell had a rectangular outline.

### H3b, cells and layouts in Design

- First version forced square grids to square cells, because the specification was unclear; restored, text corrected.
- Review: BLOCK, six findings, all fixed: pieces named by rules when a zone is left out, parameters of icons and clauses, false references, setups of other layouts not checked, "Leave out cells" for an absent zone, technical errors when importing. The orchestrator then limited the name of a layout in an error to layouts that are not open.

### H4a, H6

- H4a: accepted without changes; 15 tests.
- H6 by the worker (Hex 11x11 from 170 to 1,660 steps/s), then by the orchestrator: reads of a zone reported once instead of once per piece, the shape of a board kept, one lookup instead of six copies, an index only after 32 questions (building one for every state made Regicide 14 % slower).
- Review: BLOCK, five findings. Taken: with the guard on, kept moves are frozen. Not faults: four cases that change a published state or a project in place, or ask for the moves of a working state, which the contract forbids and no code does.

### H4b, H5

- By the orchestrator after the worker: the log told the cell a piece came from also for zones the viewer cannot see; the rules took the bottom counter of a pile; moves in zones with many pieces searched all pieces for each piece; the browser tests got a finished build instead of the development server (random hangs of up to five minutes).
- Review of the finished sample: BLOCK, six findings. Fixed by the orchestrator: a piece that moved twice was told with the wrong starting cell, an older move could name a cell the piece had left, a setup for a layout that does not exist was ignored, two sentences of the player rules. New at the same time: moves from cell to cell of one board are told, and pieces that go to different cells are no longer put in one line. Not faults: the log gets events that are already redacted for its viewer; a zone that lists a piece twice is invalid. The log changes are to be reviewed again together with T3a.

### T2, whose zone, one per kind, order of effects

- Review: BLOCK, five findings. Fixed: a literal that looks like an expression was counted as reading a value; "moved … from D2 to D2" in the log. Not taken: three cases in which an author calculates an order from something hidden and so publishes it; the same is true for conditions and is a known limit for online play (`progress.md`).

### T3, the table of Dice town

- First review (T3a): BLOCK, six findings; four fixed, among them a leak: face-down cards of one kind formed a pile. Then the orchestrator corrected that face-down cards in an open grid had lost their cells.
- Second review (T3a, T3b): BLOCK, six findings, all fixed: choosing face-down pieces outside piles, text of a back in the scene, zones on face-down pieces, the picture of a turned state, a ghost that stayed selected, missing ghosts after raising the number of players. To be looked at once more with the finished sample.

### T4b, T4c, T5, Dice town

- Three rounds on the look: wasted width, coins of the others missing, cut numbers on small cards, landmarks covering each other, a log with every amount in between. The worker reported small numbers as checked while they were cut; screenshots must be looked at by the orchestrator each time.
- Review: BLOCK, four findings, all fixed. The worst: after the setup only one player's landmarks were under construction; the others could never finish theirs. Tests on a table of their own had hidden it, and random games ended because one player always won.
- Speed by the orchestrator: 1,770 to 4,230 steps/s (`windows.ts`).
- The orchestrator's wait sometimes returned early or hid a question for up to an hour; now it waits with `subagent_wait` and then for the report file.
- Final review of Part T: BLOCK, six findings. Fixed by the orchestrator: two edge cases in which the faster collection of triggers decided differently from asking every card (a part that is not yes or no; a modifier on the template), the kind of a hidden piece guessed from visible ones, helper attributes of players in the log, values squeezed into a label strip with an icon that had no room. Not a fault: changing a published state in place.

### C1, a pile with an open top, effects run by a card

- First review: BLOCK, six findings, all fixed by the worker, among them two leaks in redacted events; it also made every game 13 % slower, which was taken back.
- Second review: BLOCK, four findings; two to fix (`docs/tasks/c1b.md`), two no faults.
- On 1 January the computer crashed after both had finished. No file was damaged, the tests passed, and a new worker got the rest.
- The orchestrator had started the reviewer in the same step as the command that wrote its diff, so the diff was missing. Diffs are written first now, into `.review/`.
- C1b by a new worker: both points fixed with five tests.
- Third review, of the whole of C1: BLOCK, four findings. Taken: the search for pieces in an event now starts only in projects with an open top. Not faults: the position of a card moved out of a zone one can see is told as it always was; a move offered because of a hidden card, and a reaction to the effect of a hidden card, are published by the rule's author (known limit for online play, `progress.md`).

### Pictures as symbols (asked for by the user on 1 January)

- First version: the test used black rectangles and only checked that the card changed; a missing picture deleted a symbol together with its rule; the store of coloured pictures grew without limit. All fixed; the eight symbols of the town cards given as pictures are now compared pixel by pixel on all 19 cards.
- The worker reported random failures of browser tests as "timing" and had run the suite with fewer workers. Two causes, both in the test helper, found by the orchestrator: a click without a time limit on a dialog that closes by itself, and an import that counted as finished because the new project had the name of the open one. Four full runs in a row without a failure since.
- Review: BLOCK, six findings; five fixed (symbols found by reference after renaming, dice with different numbers of faces, automatic red, size of the store, a test that could not see a missing tint), one no fault (an imported project with a missing picture draws the symbol by its name and says so).

### C2, piles with an open top, regions of a map

- First version: names above the regions, tiny figures, numbers over them; the fixture's map was one strip and hid it. Second version better; review BLOCK, six findings, no leak to other players.
- Third round: after four hours the worker's context was full, two procedures for placing figures overwrote each other. Stopped by the orchestrator; a new worker finishes it with one procedure (`docs/tasks/c2b.md`).
- C2b: one procedure for regions (`placeRegion`); review BLOCK, six findings. C2c: all ten points, the worker finished while the orchestrator had no connection. Own fixes: piles of ten too small, title for one card, screenshots of Design that showed Play.
- C2d: moves of covered pieces, pieces that are no cards, frozen answers, numbers of 12 px. Two more reviews; own fixes with tests: the top card's row can be chosen, covered cards can be ticked in a choice of several, turned tokens without state names in the log, a name of a face-down card on a button during a prompt (the last one a real leak). Last review OK, commit `3e5795a`.
- Not accepted: "zone names in the log" (public by decision), "a move on a score sheet and in the row" (harmless, known issue).
