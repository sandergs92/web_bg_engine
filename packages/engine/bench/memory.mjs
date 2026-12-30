/* global console */
import process from "node:process";
import {
  apply, createGenerator, initializeGame, possibleMoves, randomInteger, randomSelection,
} from "../dist/src/index.js";
import { layoutId, makeProject, makeSeats } from "../test/hex-table.mjs";

const project = makeProject(11, "board-11");
const opening = initializeGame(
  project, layoutId(11, "board-11"), makeSeats(), 1000,
).state;

/** Play at most 30 possible-move steps without retaining the resulting state. */
function playout(seed) {
  let state = opening;
  let random = createGenerator(seed);
  let moves = 0;
  while (state.status !== "ended" && moves < 30) {
    let seatId = state.pendingDecision?.seatId;
    let offered = seatId === undefined ? [] : possibleMoves(state, seatId);
    if (seatId === undefined) {
      for (const seat of state.seats) {
        offered = possibleMoves(state, seat.id);
        if (offered.length > 0) {
          seatId = seat.id;
          break;
        }
      }
    }
    if (seatId === undefined || offered.length === 0) break;
    let advanced = false;
    while (offered.length > 0) {
      const choice = randomInteger(random, 0, offered.length - 1);
      const selected = randomSelection(offered[choice.value], choice.state);
      random = selected.state;
      const result = apply(state, selected.move, { values: "rules" });
      if (result.events.some((event) =>
        event.type === "move.rejected" || event.type === "move.cancelled"
      )) {
        offered.splice(choice.value, 1);
        continue;
      }
      state = result.state;
      moves += 1;
      advanced = true;
      break;
    }
    if (!advanced) break;
  }
}

function measure(iterations) {
  for (let index = 0; index < iterations; index += 1) playout(2000 + index);
  globalThis.gc();
  globalThis.gc();
  const memory = process.memoryUsage();
  console.log(JSON.stringify({
    iterations,
    heapUsedMiB: memory.heapUsed / 1048576,
    externalMiB: memory.external / 1048576,
    arrayBuffersMiB: memory.arrayBuffers / 1048576,
  }));
}

for (let index = 0; index < 20; index += 1) playout(1000 + index);
measure(100);
measure(500);
measure(1000);
