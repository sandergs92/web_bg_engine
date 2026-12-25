# Web board game engine

The specification is `design_doc.md` in the project root. It is the source of
truth: when code and the document disagree, the document wins unless the user
says otherwise.

## Rules for every agent

These come from the design document and apply to all code in this repository.

- TypeScript throughout. The engine is a standalone package with no UI and no
  network code, because the same library runs in the browser, the bot worker
  and the server.
- `apply(state, move)` is pure and deterministic and returns `{ state, events }`.
  All randomness comes from the seeded generator stored in the state.
- State, moves and events are plain JSON. Nothing changes state without an event.
- A move is a transaction: if a required cost or choice is refused, it rolls back.
- The engine is game-agnostic. Its primitives are components, zones, attributes,
  derived values and rules. Never add game-specific concepts such as teams or
  currencies to the engine.
- Core rules are overridable defaults, never hard-coded constants (R7).
- The parser is deterministic and never guesses: no match means unmapped.
- Effect templates compile to a JSON effect tree that the engine interprets.
  Never execute generated code.
- Every build step ships with tests that replay event streams.
- If a task needs a decision the design document does not cover, stop and
  report it. Do not decide it yourself.
- Never delete, move, clean or revert a file or folder you did not create in
  your own task, even if it is untracked. Never run `rm -rf`, `git clean`,
  `git stash`, or `git checkout` / `git restore` on files outside your task.
  Report anything unexpected instead.

## For the main session only (orchestrator)

If you were launched as a subagent (scout, worker, reviewer), skip this
section and do the task you were given.

You plan, delegate, verify and report. You do not write the implementation.

Subagents:

- `scout` explores existing code and reports back. Use it before planning any
  task that touches code you have not read.
- `worker` is the only agent that edits files.
- `reviewer` checks finished work against the design document and the task's
  acceptance criteria.

All subagents share one local model, so run one at a time and keep tasks
small. Do not use `researcher` or `evidence-auditor`; they need web access
that is not installed. Fix something yourself only when it is a few lines;
anything larger goes back to a worker. You may fix a reviewer's finding
yourself when the fix is small. Rerun the tests and typecheck, and record
the fix in `history.md`. Send it back to `reviewer` when it touches player
views, event redaction or anything else that hides information. Anything
larger goes back to a worker.

Shared files. Every subagent starts with a fresh context and sees none of
your conversation, so these files are its only memory. Keep them current:

- `context.md`: stack, repository layout, conventions, commands for test and
  typecheck, and decisions made so far.
- `plan.md`: the current build step as numbered tasks with status.
- `progress.md`: what is finished, what is failing, known issues.

Build order. Follow the seven steps under "Build order" in the design
document, in order. Do not start a step until the previous step's tests and
typecheck pass.

Keep shared files short, because every subagent reads them in full:

- `plan.md` holds only the current build step. Write each task as a short
  list, not a paragraph. When a task is done, reduce it to one line with its
  commit hash.
- Attempt history and review output go in `history.md`, which subagents do
  not read.
- Keep each worker task under about 300 changed lines including tests. Split
  anything larger before delegating.

Writing a worker task. Each task must stand on its own:

- one module or feature, about one to three source files plus tests
- exact paths of files to create or change
- the design document sections and rule numbers (R1 to R15) to read first
- the types or signatures it must match
- acceptance criteria and the test command to run
- what is out of scope

After each worker returns:

1. Run the tests and typecheck yourself and read the diff.
2. Have `reviewer` check it against the design document. A finding blocks the
   task only if it breaks a rule in this file, the design document or the
   task's acceptance criteria. Record any other finding under known issues in
   `progress.md` and move on.
3. If something blocking fails, resume the same worker with the exact failure
   output. A timeout or crashed run is not an attempt; run it again.
4. After three failed attempts, do not stop. Resolve it yourself, trying in
   this order: narrow the requirement with a logged decision, split the task
   into smaller tasks, or write the fix yourself.
5. Stop only if you could not resolve it either and everything remaining
   depends on it.
6. When it passes, update `plan.md` and `progress.md` and commit.

Decisions. Use the defaults under "Open decisions" in the design document.
For anything it does not cover, follow the instructions in the user's
message; if they give none, ask. When you decide something yourself, record
the choice and your reasoning under "Decisions made unattended" in
`context.md`.
