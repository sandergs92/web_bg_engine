Task 3.3c: prompts, answers and resuming by re-run, in /home/sanderg/Projects/web_bg_engine.

FILE SAFETY: never delete, move or revert any file or folder you did not create in this task, even if it is untracked. Do not touch example_rulebooks/ or any .md file. No git clean, stash, checkout, restore, no rm -rf. Report surprises instead.

READ FIRST: runtime_design.md (all), rule_contract.md sections "Prompts and resuming" and "Commit points"; packages/engine/src/runtime.ts, transaction.ts, apply.ts, events.ts (rejectMove), legal.ts; packages/engine/test/runtime.test.ts and legal.test.ts.

CHANGE ONLY
- packages/engine/src/prompts.ts (new)
- packages/engine/src/transaction.ts
- packages/engine/src/apply.ts
- packages/engine/test/prompts.test.ts (new)

BUILD
1. prompts.ts
   ```ts
   export interface PromptRequest { seatId: SeatId; prompt: string; required: boolean; options: Move[]; cause: EventCause }
   export function askPrompt(run: Run, request: PromptRequest): Move | null; // null means declined
   ```
   - The seat must exist exactly once. The decision ID is `decision:${nextEventSequence}`, taken before emitting.
   - No options: a required prompt throws an error containing "no legal option"; an optional one sets run.answer to {declined:true} and returns null, with no events.
   - Emit `decision.prompted` {decisionId, seatId, prompt, required}, owner-only for that seat.
   - Then consume run.entries from run.cursor. For `rejected` entries, append their recorded events literally: their sequences must equal the expected next sequences, otherwise throw an error about replay divergence. Continue to the next entry.
   - An `answer` entry: advance the cursor and emit `decision.answered` {decisionId, seatId, moveType, declined}, owner-only, parentSequence = the prompted event. For `decision.decline` set run.answer = {declined:true} and return null. Otherwise set run.answer to a clone of the payload and return a clone of the move.
   - No entry left: set run.state.pendingDecision = {id, kind:"prompt", seatId, moveId: run.move?.id ?? null, cause, options (cloned), prompt, required} and throw new Suspended().
2. transaction.ts
   - Give the body of a run a reusable shape:
     `executeRun(stage, originalState, move, entries, body: (run: Run) => void): { run: Run; suspended: boolean }`. It catches only Suspended.
   - When suspended, the returned state has pendingDecision.continuation = {stage, originalState, move, entries, emittedCount: run.events.length}. originalState must not itself contain a continuation.
   - A successful run clears pendingDecision.
   - nextMoveSequence of the returned state is always the CURRENT state's value + 1 for each public attempt, also after a re-run.
   - `answerDecision(state, move): ApplyResult` for a state whose pendingDecision has a continuation:
     a. The mover must be the prompted seat and the move must equal an offered option in type and payload (deep, key order ignored), or be `decision.decline` with an empty payload. Move IDs are ignored. Otherwise reject the answer: rejectRuntimeMove-style event, the decision stays pending, and the event is appended to the continuation as a `rejected` entry with emittedCount + 1.
     b. Decline of a required prompt in stage "move": roll back to originalState, keeping the current sequence counters, with one move.rejected event for the ORIGINAL move and reason "Required choice refused.". In stage "setup" or "settle" it is a rejected answer as in a.
     c. Otherwise re-run from originalState with entries + this answer and return only the events after emittedCount.
     d. If the re-run throws, reject only this answer as in a, with the resolverReason text.
   - The rollback state's turnEvents: those of originalState, plus the events already published by the suspended run, plus the rejection. Published events are never lost from turnEvents.
   - The body to re-run is chosen by stage. For now only stage "move" exists. Keep a small registry or switch that later tasks extend; it must throw a clear error for an unknown stage. For testing, export a way to run an arbitrary body, for example by letting the internal functions accept the body as a parameter. Do not add test-only branches to production code.
3. apply.ts: after structure and actor validation and the ended check, if state.pendingDecision has a continuation, call answerDecision. A pendingDecision without a continuation keeps today's behaviour.

OUT OF SCOPE: effects, windows, core actions, settle, setup, view redaction.

ACCEPTANCE
- Tests drive bodies written in the test (primitive moves plus askPrompt) and cover: suspend and resume; two prompts in a row, to different seats; a prompt inside a loop; optional decline; required decline rolls back; wrong seat, wrong option and a failing option are rejected answers and a later correct answer still gives contiguous sequences; events are returned exactly once over the whole exchange and their concatenation equals the events of one uninterrupted re-run; key order ignored; no nested continuation; the suspended state survives JSON round trip and resumes equally; random numbers drawn before a prompt stay the same after resuming; inputs not mutated.
- About 300 changed lines including tests; 400 is acceptable. Never compact code to save lines.
- From the repository root: `npm test`, `npm run typecheck`, `npm run lint` all pass.

Do not commit. Report changed files and test counts.
