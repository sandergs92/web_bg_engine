# Build plan

Only the current build step appears here. History is in `history.md`; worker diffs stay under about 300 changed lines including tests. The new `design_doc.md` **User interface** section governs this milestone. Step 3 is paused until step 2b’s browser screenshots are inspected and accepted.

## Step 2b — Full editor and Play interface

### 2b.1a App shell and panel selection — READY (not started)
- **Paths:** `apps/editor/src/EditorWorkspace.tsx`, `App.tsx`, `styles.css`; focused SSR tests.
- **Read:** design_doc.md User interface; current workspace/forms.
- **Contract:** one-screen top bar + left list + largest central canvas + right properties/log; no page scrolling. Left component/zone/layout selections open only the relevant right properties. Preserve existing editors and mode helper exports.
- **Accept:** SSR proves shell regions, selection-driven properties, central canvas, and existing tests/build pass; diff under 300 lines.
- **Out:** canvas pointer interaction/Play controls/browser test.

### 2b.1b Top-bar history, reset, and visibility toggles — NOT STARTED
- **Paths:** `apps/editor/src/EditorWorkspace.tsx`, `playSession.ts`; focused tests.
- **Read:** design_doc.md User interface; current session controller.
- **Contract:** top-bar project name, Design/Play switch, layout selector, Undo and Reset. Undo reverses the latest Design edit or Play move; Reset restarts the current layout/session without discarding project edits. Separate See everything and full-log toggles never remove the table.
- **Accept:** pure history/undo/reset behavior and SSR controls pass; diff under 300 lines.
- **Out:** pointer interaction/Play click moves/browser test.

### 2b.2 Canvas pan, zoom, and hit testing — NOT STARTED
- **Paths:** `apps/editor/src/tableGeometry.ts`, `TableCanvas.tsx`; focused tests.
- **Read:** design_doc.md User interface; current geometry/renderer.
- **Contract:** responsive central canvas with ResizeObserver, wheel zoom around the cursor, pointer pan, clamped positive zoom, and pure point-in-polygon/component/zone hit testing using the same transform as drawing.
- **Accept:** transform/hit-test unit tests and mocked ResizeObserver/pointer tests cover zoom/pan/select and preserve input state; diff under 300 lines.
- **Out:** drag/drop/zone geometry/Play moves.

### 2b.3a Design component drag and drop — NOT STARTED
- **Paths:** `apps/editor/src/EditorWorkspace.tsx`, `TableCanvas.tsx`, `layoutDraft.ts`; focused tests.
- **Read:** design_doc.md User interface; current layout helpers.
- **Contract:** drag component definitions from the left list onto a canvas zone to create an instance; drag existing components between zones. Drop hit testing uses canvas coordinates and atomically updates layout membership before engine validation.
- **Accept:** definition drop, existing-component move, invalid-target errors, membership purity, and engine initialization pass; diff under 300 lines.
- **Out:** zone move/resize/Play interaction.

### 2b.3b Design zone move and resize with snapping — NOT STARTED
- **Paths:** `apps/editor/src/TableCanvas.tsx`, `tableGeometry.ts`, `EditorWorkspace.tsx`; focused tests.
- **Read:** design_doc.md User interface; current zone model/editor.
- **Contract:** select and move zones, resize rectangle frames and polygon bounds with grid snapping, and commit through updateZoneDefinition with seats. Keep precision number fields in the right properties panel and show errors beside the canvas/control.
- **Accept:** rectangle/polygon move/resize, derived/null grid handling, invalid geometry rollback, and SSR/geometry tests pass; diff under 300 lines.
- **Out:** Play interaction/browser test.

### 2b.4a Manual legal moves and seat canvas projection — NOT STARTED
- **Paths:** `apps/editor/src/manualMoves.ts`, `TableCanvas.tsx`, `tableGeometry.ts`; focused tests.
- **Read:** design_doc.md User interface/Engine contract; current viewFor/legalMoves boundary.
- **Contract:** finite editor-only manual component.move options filtered through public apply, including deterministic grid-cell choices. Canvas always remains visible: See everything shows authoritative components; seat view shows visible components and hidden zones as backs/counts without identities. Full-log toggle remains independent.
- **Accept:** legal/illegal targets, finite grid options, hidden-count redaction, independent toggles, and input purity pass; diff under 300 lines.
- **Out:** Play controls/log/browser test. Engine legalMoves remains unchanged until step 3.

### 2b.4b Play click/drag moves and prompt buttons — NOT STARTED
- **Paths:** `apps/editor/src/PlayMode.tsx`, `TableCanvas.tsx`, `manualMoves.ts`; focused tests.
- **Read:** design_doc.md User interface; 2b.4a provider.
- **Contract:** click a component then a highlighted legal zone, or drag it onto that zone, to apply the matching move. Highlight legal targets and show pending prompt options as buttons rather than requiring JSON. Keep seat selection and session resume intact.
- **Accept:** click and drag move application, target highlighting, prompt-button answers, rejected-move logging, and redaction/session tests pass; diff under 300 lines.
- **Out:** readable log/browser test.

### 2b.5 Readable nested log and collapsed debug drawer — NOT STARTED
- **Paths:** `apps/editor/src/PlayMode.tsx`, `styles.css`; focused tests.
- **Read:** design_doc.md User interface/Game log.
- **Contract:** nested log entries use readable actor/action/target sentences with sequence/cause context and raw JSON only inside per-event expandable details. The manual JSON move box moves into a collapsed debug drawer; it is not the primary interaction. Errors stay beside their controls.
- **Accept:** sentence mapping, parent/child nesting, expandable raw detail, collapsed debug drawer, and SSR tests pass; diff under 300 lines.
- **Out:** browser test/screenshot review.

### 2b.6 Playwright browser test and screenshot review — NOT STARTED
- **Paths:** `apps/editor/playwright.config.ts`, `test-browser/editor.spec.ts`, `package.json`, root `package.json`/lockfile, `screenshots/*`.
- **Read:** design_doc.md User interface; all step 2b acceptance criteria.
- **Contract:** install Playwright/Chromium, load the Vite app, perform one Design edit and one Play move by clicking actual controls/canvas, assert visible results/log/no page scroll, and save `screenshots/design-edit.png` and `screenshots/play-move.png`.
- **Accept:** browser test passes and the orchestrator personally reads both screenshots with the read tool, checks layout/readability/hidden information, and records acceptance or fixes before step 3 resumes.
- **Out:** step 3 until screenshot acceptance.

## Paused next step

Step 3 rule runtime remains paused with no active worker and no partial implementation. Resume only after step 2b.6 screenshot acceptance.
