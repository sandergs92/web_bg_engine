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

- **2.4c-2 DONE `196773e`:** shared attribute validation with instance/card reference and field-binding safety.

- **2.4c-3 DONE `e0984d5`:** controlled attribute list with validated defaults, on-blur editing, and explicit type resets.

- **2.5a DONE `5168549`:** kind-matched appearance updates through shared engine validation and deterministic die-face IDs.

- **2.5b-1 DONE `6f72881`:** board image and token shape/colour/custom-point editing through shared validation.

### 2.5b-2 Die appearance form — IN PROGRESS
- **Paths:** `apps/editor/src/DieAppearanceEditor.tsx`; focused tests.
- **Read:** 2.5a model and Die section.
- **Contract:** pure side-count grow/shrink helper plus form for face IDs/text/icons/values and add/remove through the model.
- **Accept:** deterministic faces, SSR controls, invalid count/reference/value coverage; diff under 300 lines.
- **Out:** card forms/zones/canvas/Play.

### 2.5c Card reference models — NOT STARTED
- **Paths:** `apps/editor/src/cardEdits.ts`, `attributeEdits.ts` export; focused tests.
- **Read:** Card layout/fields; 2.4c-2 and 2.5a models.
- **Contract:** update front/back faces and reusable layouts through appearance validation plus exported card-reference checks; layout edits revalidate every linked card and typed field value.
- **Accept:** valid Unicode/region edits initialize; broken icons/layouts/regions/bindings/types fail immutably; diff under 300 lines.
- **Out:** card forms/zones/canvas/Play.

### 2.5d Card-face form — NOT STARTED
- **Paths:** `apps/editor/src/CardFaceEditor.tsx`; focused tests.
- **Read:** 2.5c model and Card layout section; R15.
- **Contract:** edit front/back layout ID, exact title/text/image/icons and typed fields through the model.
- **Accept:** SSR fields and pure Unicode/reference/type coverage; diff under 300 lines.
- **Out:** reusable layout form/zones/canvas/Play.

### 2.5e Reusable card-layout form — NOT STARTED
- **Paths:** `apps/editor/src/CardLayoutEditor.tsx`; focused tests.
- **Read:** 2.5c model and Card layout section.
- **Contract:** edit region IDs/kinds/mm geometry/field bindings with deterministic add/remove through the model; revalidate all linked cards.
- **Accept:** SSR controls and pure geometry/reference failure coverage; diff under 300 lines.
- **Out:** zones/layout placement/canvas/Play.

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
