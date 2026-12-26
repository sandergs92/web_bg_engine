/* global console */
import { readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import process from "node:process";
import { performance } from "node:perf_hooks";
import { URL } from "node:url";
import {
  apply, createGenerator, initializeGame, legalMoves, randomInteger,
} from "../dist/src/index.js";

const games = [
  { name: "Tic-tac-toe", file: "../../../apps/editor/src/samples/tic-tac-toe.json" },
  { name: "Regicide", file: "../../../apps/editor/src/samples/regicide.json" },
];
const quick = process.argv.includes("--quick");
const warmupMs = quick ? 500 : 1000;
const measurementMs = quick ? 500 : 3000;
const maxMoves = 1000;
const positionCount = 32;

function makeSeats(count) {
  return Array.from({ length: count }, (_, index) => ({
    id: `s${index + 1}`,
    kind: "bot",
    displayName: `Seat ${index + 1}`,
    attributes: [],
  }));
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
  const move = moves[choice.value];
  return {
    state: apply(state, move).state,
    random: choice.state,
    seatId,
    move,
  };
}

/** A complete legal-move random playout, including initialization. */
function playoutLegal(project, layoutId, seats, seed) {
  let state = initializeGame(project, layoutId, seats, seed).state;
  let random = createGenerator(seed);
  let moves = 0;
  while (state.status !== "ended" && moves < maxMoves) {
    const step = playoutStep(state, random);
    if (step === null) break;
    state = step.state;
    random = step.random;
    moves += 1;
  }
  return moves;
}

function randomPositions(project, layoutId, seats, seed) {
  let state = initializeGame(project, layoutId, seats, seed).state;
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

function measurePlayouts(project, layoutId, seats, durationMs, seed) {
  const started = performance.now();
  let playouts = 0;
  let moves = 0;
  let timed = 0;
  while (performance.now() - started < durationMs) {
    const before = performance.now();
    const count = playoutLegal(project, layoutId, seats, seed + playouts);
    timed += performance.now() - before;
    moves += count;
    playouts += 1;
  }
  return {
    playoutsPerSecond: playouts * 1000 / timed,
    stepsPerSecond: moves * 1000 / timed,
    averageMoves: moves / playouts,
  };
}

const rows = [];
for (const [gameIndex, game] of games.entries()) {
  const project = JSON.parse(await readFile(new URL(game.file, import.meta.url), "utf8"));
  const layoutId = project.layouts[0].id;
  for (let count = project.seatRange.minimum; count <= project.seatRange.maximum; count += 1) {
    const seats = makeSeats(count);
    const seed = 1000 + gameIndex * 100 + count;
    measurePlayouts(project, layoutId, seats, warmupMs, seed);
    const positions = randomPositions(project, layoutId, seats, seed);
    const applyPerSecond = measureApply(positions, measurementMs);
    const legalMovesPerSecond = measureLegalMoves(positions, measurementMs);
    const playout = measurePlayouts(project, layoutId, seats, measurementMs, seed);
    rows.push({ name: game.name, seats: count, applyPerSecond, legalMovesPerSecond, ...playout });
  }
}

const table = [
  "| Game | Seats | apply/s | legalMoves/s | playouts/s | steps/s | average moves per playout |",
  "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
  ...rows.map((row) => `| ${row.name} | ${row.seats} | ${row.applyPerSecond.toFixed(1)} | ${row.legalMovesPerSecond.toFixed(1)} | ${row.playoutsPerSecond.toFixed(3)} | ${row.stepsPerSecond.toFixed(1)} | ${row.averageMoves.toFixed(2)} |`),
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
  "- **playouts/s**: complete random playouts per second, including initialization.",
  "- **steps/s**: chosen and applied moves per second across those playouts.",
  "- **average moves per playout**: mean moves made, with playouts capped at 1,000.",
].join("\n");
const machine = `**Machine:** ${os.cpus()[0].model}  \n**Node:** ${process.version}  \n**Date:** ${new Date().toISOString()}`;
let markdown = `# Engine benchmarks\n\n${explanations}\n\n${machine}\n\n${table}\n`;
if (history !== "") markdown += `\n${history}`;
await writeFile(output, markdown);
