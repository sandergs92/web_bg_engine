# Build plan

Only the current build step appears here. History is in `history.md`; worker diffs stay under about 300 changed lines including tests. The new `design_doc.md` **User interface** section governs this milestone. Step 3 is paused until step 2b’s browser screenshots are inspected and accepted.

## Step 2b — Full editor and Play interface

- **2b.1a DONE `51fd238`:** responsive top bar, selectable left lists, central canvas, and selection-driven right properties.

- **2b.1b DONE `a11f8d2`:** mode-specific Undo with deep Design history and replayed Play moves, plus reset/remount.

- **2b.2a DONE `736c44f`:** zoom/offset geometry, cursor-centered zoom, and reverse-order hit testing.

- **2b.2b DONE `59229a4`:** responsive canvas sizing, cursor zoom, pointer pan/selection, and transformed table outline.

- **2b.3a-1 DONE `53cb69c`:** pure drop model with exact grid helper signature, stable row-major width, owner defaults, and same-zone rejection.

- **2b.3a-2a DONE `daaf8cc`:** canvas drop targets, component-versus-pan modes, and alpha-safe drag ghosts.

- **2b.3a-2b DONE `9695377`:** draggable definitions and validated create/move commits with concrete target-seat and existing-owner safety.

- **2b.3b-1 DONE `12d546c`:** pure snapping, derived grid sizes, shape-preserving moves, bounded resizes, and resize-handle hit testing.

### 2b.3b-2a Canvas zone draft and handle handling — IN PROGRESS
- **Paths:** `apps/editor/src/TableCanvas.tsx`; focused tests.
- **Read:** 2b.3b-1 model and design_doc.md User interface.
- **Contract:** selectedZoneId/onZoneGeometryChange props, bottom-right handle drawing, zone-move/resize pointer modes with local draft shapes and shape-override drawing, and commit/cancel cleanup.
- **Accept:** handle/draft drawing, mode priority, pointer-up commit/cancel behavior, and existing pointer tests pass; diff under 300 lines.
- **Out:** workspace commits/Play interaction/browser test.

### 2b.3b-2b Workspace zone geometry commits — NOT STARTED
- **Paths:** `apps/editor/src/EditorWorkspace.tsx`; focused tests.
- **Read:** 2b.3b-1 model, 2b.3b-2a canvas contract, and design_doc.md User interface.
- **Contract:** export commitZoneGeometry through updateZoneDefinition with seats, pass selectedZoneId/onZoneGeometryChange, and preserve canvas-adjacent errors/history.
- **Accept:** valid geometry commits initialize, invalid geometry preserves project, and SSR controls pass; diff under 300 lines.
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
