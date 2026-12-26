import type { GameState } from "../src/types.js";

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Copy everything in a state that can change. The project is an immutable
 * snapshot made by initializeGame, so all states of a game share it; copying
 * it for every step would dominate the cost of a move.
 */
export function cloneState(state: GameState): GameState {
  const { project, pendingDecision, ...changing } = state;
  const copy = { ...cloneJson(changing), project } as GameState;
  const continuation = pendingDecision?.continuation;
  if (pendingDecision === null || pendingDecision === undefined || continuation === undefined) {
    copy.pendingDecision = pendingDecision == null ? null : cloneJson(pendingDecision);
    return copy;
  }
  const { originalState, ...rest } = continuation;
  const { continuation: _continuation, ...decision } = pendingDecision;
  void _continuation;
  copy.pendingDecision = {
    ...cloneJson(decision),
    continuation: { ...cloneJson(rest), originalState: cloneState(originalState) },
  };
  return copy;
}
