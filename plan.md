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

- **2b.3b-2a DONE `6ef8520`:** selected-zone handles and draft pointer modes with host-local coordinates, error cleanup, and reference-preserving clones.

- **2b.3b-2b DONE `8738211`:** complete zone workflow with concrete instance mapping, clicked-override preservation through commits, and transition cleanup.

- **2b.4a-1 DONE `eff5e06`:** finite visible-only manual moves with engine filtering and hidden-occupant-safe grid choices.

- **2b.4a-2 DONE `1a8fddb`:** seat-view hidden counts, visible-only hit testing/resize activation, and independent See everything/full-log toggles with canvas always present.

- **2b.4b DONE `fdfa52d`:** Play click/drag moves with per-dragged-component validation, legal highlights, and filtered prompt buttons.

- **2b.5 DONE `6b93573`:** readable cause-nested sentences with expandable raw details and a collapsed manual-JSON debug drawer.

### 2b.6 Playwright browser test and screenshot review — IN PROGRESS
- **Paths:** `apps/editor/playwright.config.ts`, `test-browser/editor.spec.ts`, `package.json`, root `package.json`/lockfile, `screenshots/*`.
- **Read:** design_doc.md User interface; all step 2b acceptance criteria.
- **Contract:** install Playwright/Chromium, load the Vite app, perform one Design edit and one Play move by clicking actual controls/canvas, assert visible results/log/no page scroll, and save `screenshots/design-edit.png` and `screenshots/play-move.png`.
- **Accept:** browser test passes and the orchestrator personally reads both screenshots with the read tool, checks layout/readability/hidden information, and records acceptance or fixes before step 3 resumes.
- **Out:** step 3 until screenshot acceptance.

## Paused next step

Step 3 rule runtime remains paused with no active worker and no partial implementation. Resume only after step 2b.6 screenshot acceptance.
