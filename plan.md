# Build plan

Only the current build step appears here. History is in `history.md`; worker diffs stay under about 300 changed lines including tests.

## Step 2 — Editor and local Play

- **2.1a DONE `568393e`:** React/Vite workspace, strict app configuration, and real Design/Play mode shell.

- **2.1b DONE `24f49bf`:** editor shell styling, server/pure mode tests, and test-inclusive tsconfig.

- **2.2a DONE `3ba98d7`:** additive board/card/token/die, card-face/layout, and die-face JSON contracts.

- **2.2b DONE `4fc87ce`:** initialization validation for visual kinds, card references/fields, token geometry, and dice.

- **2.3 DONE `203e58f`:** deterministic engine-valid default project/seats with all visual kinds and engine-first scripts.

- **2.4a DONE `1f99e75`:** validated immutable project metadata edits and controlled form.

- **2.4b DONE `53a2fc3`:** validated component basics with supply, appearance, and same-layout board-host safety.

- **2.4c-1 DONE `625e3e9`:** deterministic component state lists with instance-reference protection and controlled form.

### 2.4c-2 Attribute reference model — IN PROGRESS
- **Paths:** `apps/editor/src/attributeEdits.ts`, `packages/engine/src/index.ts`; focused tests.
- **Read:** Attributes/States/Card fields; R8/R15 and safe-integer decision.
- **Contract:** validate full attribute-definition lists, unique IDs/types/defaults via shared engine validator, instance override types/values, and card layout/face field references.
- **Accept:** valid add/edit/remove initializes; duplicate/invalid defaults and broken typed references fail immutably; diff under 300 lines.
- **Out:** attribute form/appearance/zones/canvas.

### 2.4c-3 Attribute list form — NOT STARTED
- **Paths:** `apps/editor/src/ComponentAttributesEditor.tsx`; focused tests.
- **Read:** 2.4c-2 model and existing controlled-form patterns.
- **Contract:** readOnly IDs, editable names/types/defaults, deterministic add/remove using 2.4c-2; string/number/boolean/JSON inputs and role=alert errors.
- **Accept:** SSR fields plus pure add/edit/remove/error coverage; diff under 300 lines.
- **Out:** appearance/zones/canvas/Play.

### 2.5 Appearance and card-layout forms — NOT STARTED
- **Paths:** `apps/editor/src/AppearanceEditor.tsx`; focused tests.
- **Read:** Board/card/token/die and Card layout sections; R15.
- **Contract:** edit board image, card front/back title/text/image/icons/fields, token shape/colour/custom points, die sides/faces, and reusable card regions using 2.2 types.
- **Accept:** all appearance kinds and card fields round-trip exactly; invalid dice/references are rejected; diff under 300 lines.
- **Out:** zone/layout/canvas/Play.

### 2.6 Zone definition forms — NOT STARTED
- **Paths:** `apps/editor/src/ZoneEditor.tsx`; focused tests.
- **Read:** Table/zones/layouts; R13/R15.
- **Contract:** edit zone name/type/rectangle or polygon/host/per-seat/role/visibility/owner/adjacency with stable IDs and mm geometry.
- **Accept:** every zone type/host/visibility edits immutably and invalid references/geometry are rejected; diff under 300 lines.
- **Out:** layouts/canvas/Play.

### 2.7 Layout placement forms — NOT STARTED
- **Paths:** `apps/editor/src/LayoutEditor.tsx`; focused tests.
- **Read:** Table/zones/layouts; setup/teardown boundaries.
- **Contract:** select layouts and edit every starting component’s zone/position/cell/owner/state/attribute overrides/child zones while preserving exactly-one-zone and per-seat rules; setup script remains data for step 4.
- **Accept:** valid placements initialize, ambiguous/invalid placements show errors, inputs immutable; diff under 300 lines.
- **Out:** setup execution/canvas/Play.

### 2.8 Canvas table renderer — NOT STARTED
- **Paths:** `apps/editor/src/TableCanvas.tsx`; focused tests.
- **Read:** Table/zones/layouts; Open decisions 2D canvas.
- **Contract:** draw mm-scaled table/grid, rectangle/polygon zones, component footprints/state/ownership and nested/per-seat copies on a 2D canvas; expose pure layout geometry for tests.
- **Accept:** geometry/snap calculations and canvas draw calls cover zones/components without engine/UI coupling reversal; diff under 300 lines.
- **Out:** drag rules/Play/log.

### 2.9 Local Play manual moves and log — NOT STARTED
- **Paths:** `apps/editor/src/PlayMode.tsx`, `usePlay.ts`; focused tests.
- **Read:** Engine contract, Players/local play, Game log.
- **Contract:** one-click initialize current project/layout with seats+seed, fill empty seats as bots, apply manual JSON moves through engine `apply`, show current player view and sequence/actor/cause/result log with full-local and per-seat redaction.
- **Accept:** manual accepted/rejected moves update state/log immutably; hidden data stays redacted; bot seats are labeled but no bot AI yet; diff under 300 lines.
- **Out:** setup effects/timing/bots/online.

### 2.10 Step 2 integration and replay — NOT STARTED
- **Paths:** `apps/editor/test/editor-replay.test.ts`, `src/App.tsx` only for wiring.
- **Read:** all step 2 acceptance criteria and Game log replay.
- **Contract:** wire Design and Play in one view; edit a default project, initialize Play, apply manual moves, switch back without rebuild, and replay the produced stream.
- **Accept:** editor model and engine final state/event stream match replay; root tests/typecheck/lint/review pass; diff under 300 lines.
- **Out:** steps 3–7.
