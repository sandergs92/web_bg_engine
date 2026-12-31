/* global console */
import { readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import process from "node:process";
import { performance } from "node:perf_hooks";
import { URL } from "node:url";
import {
  apply, createGenerator, initializeGame, legalMoves, possibleMoves, randomInteger,
  randomSelection,
} from "../dist/src/index.js";
const games = [
  { name: "Tic-tac-toe", file: "../../../apps/editor/src/samples/tic-tac-toe.json" },
  { name: "Regicide", file: "../../../apps/editor/src/samples/regicide.json" },
  { name: "Yacht dice", file: "../../../apps/editor/src/samples/yacht.json" },
  {
    name: "Dice town",
    file: "../../../apps/editor/src/samples/town.json",
    seatCounts: [2, 3, 4],
  },
  {
    name: "Hex 7x7",
    file: "../../../apps/editor/src/samples/hex.json",
    layoutName: "7 by 7",
    seatCounts: [2],
  },
  {
    name: "Hex 11x11",
    file: "../../../apps/editor/src/samples/hex.json",
    layoutName: "11 by 11",
    seatCounts: [2],
  },
];
const quick = process.argv.includes("--quick");
const warmupMs = quick ? 500 : 1000;
const measurementMs = quick ? 500 : 3000;
const maxMoves = 1000;
const botPlayouts = 200;
const botMoveCap = 30;
const positionCount = 32;
const botGoalSeconds = 3;

function makeSeats(count) {
  return Array.from({ length: count }, (_, index) => ({
    id: `s${index + 1}`,
    kind: "bot",
    displayName: `Seat ${index + 1}`,
    attributes: [],
  }));
}

function randomMove(move, random) {
  if (move.select === undefined) return { move, state: random };
  return randomSelection(move, random);
}

/** Choose uniformly and apply one legal move; all other work stays untimed. */
function playoutStep(state, random) {
  let seatId = state.pendingDecision?.seatId;
  let moves = seatId === undefined ? [] : legalMoves(state, seatId);
  if (seatId === undefined) {
    for (const seat of state.seats) {
      moves = legalMoves(state, seat.id);
      if (moves.length > 0) {
        seatId = seat.id;
        break;
      }
    }
  }
  if (seatId === undefined || moves.length === 0) return null;
  const choice = randomInteger(random, 0, moves.length - 1);
  const selected = randomMove(moves[choice.value], choice.state);
  return {
    state: apply(state, selected.move).state,
    random: selected.state,
    seatId,
    move: selected.move,
  };
}

/** Choose uniformly from possible moves, retrying refused choices. */
function playoutPossibleStep(state, random) {
  let seatId = state.pendingDecision?.seatId;
  let moves = seatId === undefined ? [] : possibleMoves(state, seatId);
  if (seatId === undefined) {
    for (const seat of state.seats) {
      moves = possibleMoves(state, seat.id);
      if (moves.length > 0) {
        seatId = seat.id;
        break;
      }
    }
  }
  if (seatId === undefined) return null;
  while (moves.length > 0) {
    const choice = randomInteger(random, 0, moves.length - 1);
    const selected = randomMove(moves[choice.value], choice.state);
    const move = selected.move;
    random = selected.state;
    const result = apply(state, move, { values: "rules" });
    if (result.events.some((event) => event.type === "move.rejected" || event.type === "move.cancelled")) {
      moves.splice(choice.value, 1);
      continue;
    }
    return { state: result.state, random, seatId, move };
  }
  return null;
}

function playoutFromState(opening, seed, stepFunction, moveCap = maxMoves) {
  let state = opening;
  let random = createGenerator(seed);
  let moves = 0;
  while (state.status !== "ended" && moves < moveCap) {
    const step = stepFunction(state, random);
    if (step === null) break;
    state = step.state;
    random = step.random;
    moves += 1;
  }
  return moves;
}

function randomPositions(opening, seed) {
  let state = opening;
  let random = createGenerator(seed);
  const positions = [];
  while (positions.length < positionCount && state.status !== "ended") {
    const step = playoutStep(state, random);
    if (step === null) break;
    positions.push({ state, seatId: step.seatId, move: step.move });
    state = step.state;
    random = step.random;
  }
  if (positions.length === 0) throw new Error("Random play produced no positions.");
  return positions;
}

function measureApply(positions, durationMs) {
  const started = performance.now();
  let calls = 0;
  let timed = 0;
  while (performance.now() - started < durationMs) {
    const position = positions[calls % positions.length];
    const before = performance.now();
    apply(position.state, position.move);
    timed += performance.now() - before;
    calls += 1;
  }
  return calls * 1000 / timed;
}

function measureLegalMoves(positions, durationMs) {
  const started = performance.now();
  let calls = 0;
  let timed = 0;
  while (performance.now() - started < durationMs) {
    const position = positions[calls % positions.length];
    const before = performance.now();
    legalMoves(position.state, position.seatId);
    timed += performance.now() - before;
    calls += 1;
  }
  return calls * 1000 / timed;
}

function measurePlayouts(project, layoutId, seats, durationMs, seed, stepFunction) {
  const started = performance.now();
  let playouts = 0;
  let moves = 0;
  let timed = 0;
  let stepsTimed = 0;
  while (performance.now() - started < durationMs) {
    const before = performance.now();
    const opening = initializeGame(project, layoutId, seats, seed + playouts).state;
    const initialized = performance.now();
    const count = playoutFromState(opening, seed + playouts, stepFunction);
    const finished = performance.now();
    timed += finished - before;
    stepsTimed += finished - initialized;
    moves += count;
    playouts += 1;
  }
  return {
    playoutsPerSecond: playouts * 1000 / timed,
    stepsPerSecond: moves * 1000 / stepsTimed,
    averageMoves: moves / playouts,
  };
}

/** Estimate 1,000 bot playouts from one initialized state, excluding setup. */
function measureBotIterations(opening, seed) {
  const started = performance.now();
  for (let index = 0; index < botPlayouts; index += 1) {
    playoutFromState(opening, seed + index, playoutPossibleStep, botMoveCap);
  }
  return (performance.now() - started) * (1000 / botPlayouts) / 1000;
}

/** A thousand games played to their end from the opening, without the setup. */
function fullGames(row) {
  return 1000 * row.averageMoves / row.stepsPerSecond;
}

function botGoal(seconds) {
  return seconds <= botGoalSeconds ? "met" : `missed by ${(seconds - botGoalSeconds).toFixed(1)} s`;
}

const rows = [];
for (const [gameIndex, game] of games.entries()) {
  const project = game.project ?? JSON.parse(
    await readFile(new URL(game.file, import.meta.url), "utf8"),
  );
  const namedLayout = game.layoutName === undefined
    ? undefined
    : project.layouts.find((layout) => layout.name === game.layoutName);
  if (game.layoutName !== undefined && namedLayout === undefined) {
    throw new Error(`Missing layout ${game.layoutName} in ${game.name}.`);
  }
  const layoutId = game.layoutId ?? namedLayout?.id ?? project.layouts[0].id;
  const seatCounts = game.seatCounts ?? Array.from(
    { length: project.seatRange.maximum - project.seatRange.minimum + 1 },
    (_, index) => project.seatRange.minimum + index,
  );
  for (const count of seatCounts) {
    const seats = game.makeSeats?.(count) ?? makeSeats(count);
    const seed = 1000 + gameIndex * 100 + count;
    const opening = initializeGame(project, layoutId, seats, seed).state;
    measurePlayouts(project, layoutId, seats, warmupMs, seed, playoutPossibleStep);
    measurePlayouts(project, layoutId, seats, warmupMs, seed, playoutStep);
    const positions = randomPositions(opening, seed);
    const applyPerSecond = measureApply(positions, measurementMs);
    const legalMovesPerSecond = measureLegalMoves(positions, measurementMs);
    const botIterationsSeconds = measureBotIterations(opening, seed);
    const playout = measurePlayouts(project, layoutId, seats, measurementMs, seed, playoutPossibleStep);
    const legalPlayout = measurePlayouts(project, layoutId, seats, measurementMs, seed, playoutStep);
    rows.push({
      name: game.name, seats: count, applyPerSecond, legalMovesPerSecond,
      ...playout, legalStepsPerSecond: legalPlayout.stepsPerSecond, botIterationsSeconds,
    });
  }
}

const table = [
  "| Game | Seats | apply/s | legalMoves/s | playouts/s | steps/s | steps/s via legalMoves | 1,000 bot iterations (s) | goal 3 s | 1,000 full games (s) | average moves per playout |",
  "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: |",
  ...rows.map((row) => `| ${row.name} | ${row.seats} | ${row.applyPerSecond.toFixed(1)} | ${row.legalMovesPerSecond.toFixed(1)} | ${row.playoutsPerSecond.toFixed(3)} | ${row.stepsPerSecond.toFixed(1)} | ${row.legalStepsPerSecond.toFixed(1)} | ${row.botIterationsSeconds.toFixed(3)} | ${botGoal(row.botIterationsSeconds)} | ${fullGames(row).toFixed(1)} | ${row.averageMoves.toFixed(2)} |`),
].join("\n");
console.log(table);

const output = new URL("../../../benchmarks.md", import.meta.url);
let previous = "";
try {
  previous = await readFile(output, "utf8");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const historyAt = previous.indexOf("## History");
const history = historyAt === -1 ? "" : previous.slice(historyAt);
const explanations = [
  "- **Game**: sample project name.",
  "- **Seats**: number of seats in the game.",
  "- **apply/s**: `apply` calls per second, with only call time summed.",
  "- **legalMoves/s**: `legalMoves` calls per second, with only call time summed.",
  "- **playouts/s**: complete random `possibleMoves` playouts per second, including initialization.",
  "- **steps/s**: chosen and applied moves per second across `possibleMoves` playouts, excluding initialization; refused moves are retried without replacement.",
  "- **steps/s via legalMoves**: chosen and applied moves per second across `legalMoves` playouts, excluding initialization.",
  "- **1,000 bot iterations (s)**: estimated seconds for 1,000 possible-move playouts from one initialized opening state, capped at 30 moves each; 200 playouts are timed and multiplied by five.",
  "- **goal 3 s**: whether 1,000 bot iterations take at most 3 seconds. The goal applies to every game; the reasons for a miss stand under History.",
  "- **1,000 full games (s)**: seconds for 1,000 random games from the opening to their end, without setup. The 30-move figure only means something where a game has a score before its end; without one, such as Hex, this is what 1,000 iterations cost at the start of a game, and less later on.",
  "- **average moves per playout**: mean moves made by `possibleMoves` playouts, capped at 1,000.",
].join("\n");
const machine = `**Machine:** ${os.cpus()[0].model}  \n**Node:** ${process.version}  \n**Date:** ${new Date().toISOString()}`;
let markdown = `# Engine benchmarks\n\n${explanations}\n\n${machine}\n\n${table}\n`;
if (history !== "") markdown += `\n${history}`;
await writeFile(output, markdown);
