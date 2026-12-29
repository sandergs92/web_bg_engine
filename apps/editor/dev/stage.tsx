import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { Button, Group, Text, Title } from "@mantine/core";
import { viewFor } from "@web-bg/engine";
import type {
  CellAddress,
  CoreActionMove,
  EntityId,
  Expression,
  GameState,
  JsonValue,
  Move,
  Project,
  SeatId,
} from "@web-bg/engine";
import { createDefaultProject, createDefaultSeats } from "../test/fixtures/defaultProject.js";
import { samples } from "../src/samples/index.js";
import { applyPlayMove, createPlaySession } from "../src/playSession.js";
import type { PlaySession } from "../src/playSession.js";
import { instruction, legalTargetsFor, readChoices } from "../src/play/choices.js";
import { describeItem, moveForPiece, moveForPlace } from "../src/play/resolve.js";
import { componentName, moveLabel, zoneName } from "../src/playMoves.js";
import { layoutTable } from "../src/table/layout.js";
import { TableStage } from "../src/table/stage/TableStage.js";
import type { SceneItem } from "../src/table/scene.js";
import { ThemeProvider } from "../src/theme/ThemeProvider.js";
import "../src/theme/base.css";
import "./stage.css";

function shownFor(state: GameState, viewer: SeatId) {
  const view = viewFor(state, viewer);
  const layout = layoutTable(state, { viewer, view, play: true });
  return {
    pieces: new Set(
      layout.zones.flatMap((zone) =>
        zone.pieces.flatMap((piece) => (piece.componentId === null ? [] : [piece.componentId])),
      ),
    ),
    zones: new Set(layout.zones.map((zone) => zone.zoneId)),
  };
}

function literal(value: JsonValue): Expression {
  return { kind: "literal", value };
}

function resolveProject(): Project {
  const project = createDefaultProject();
  project.name = "Resolve test";
  project.componentDefinitions.find((definition) => definition.id === "card")!.name = "Card";
  project.componentDefinitions.find((definition) => definition.id === "die")!.name = "Die";
  const gridDefinition = project.zoneDefinitions.find((definition) => definition.id === "grid")!;
  gridDefinition.name = "Grid";
  gridDefinition.grid = { rows: 1, columns: 2 };
  const layout = project.layouts[0]!;
  const hand = layout.zones.find((zone) => zone.id === "hand")!;
  const grid = layout.zones.find((zone) => zone.id === "grid")!;
  hand.componentIds = ["card", "die"];
  grid.componentIds = [];
  for (const component of layout.components) {
    if (component.id === "die") {
      component.zoneId = "hand";
      component.owner = "s1";
    }
    component.cell = null;
  }
  const moves: CoreActionMove[] = [];
  for (const componentId of ["card", "die"]) {
    for (const cell of [
      { row: 0, column: 0 },
      { row: 0, column: 1 },
    ]) {
      moves.push({
        type: "component.move",
        label: `Move ${componentId}`,
        payload: {
          componentId: literal(componentId),
          toZoneId: literal("grid"),
          cell: literal(cell),
          position: literal(null),
        },
      });
    }
  }
  project.coreActions.push({
    id: "resolve-test",
    name: "Resolve test",
    condition: literal(true),
    cost: literal(null),
    moves,
    effectTemplateId: null,
    budgetExempt: true,
    sourceId: "source-rulebook",
  });
  return project;
}

const resolveTestProject = resolveProject();

function StageDemo({ sampleId, suppliedProject }: { sampleId: string; suppliedProject?: Project }) {
  const sample = samples.find((candidate) => candidate.id === sampleId);
  const [session, setSession] = useState<PlaySession>(() => {
    const project = suppliedProject ?? sample?.load();
    if (project === undefined) throw new Error(`Missing project ${sampleId}`);
    const layout = project.layouts[0];
    if (layout === undefined) throw new Error(`Missing layout for ${sampleId}`);
    const seats = createDefaultSeats(2).map((seat) => ({ ...seat, kind: "human" as const }));
    return createPlaySession(project, layout.id, seats, 42);
  });
  const [viewer, setViewer] = useState<SeatId>("s1");
  const [selected, setSelected] = useState<EntityId | null>(null);
  const [fullView, setFullView] = useState(false);
  const state = session.state;
  const playerView = viewFor(state, viewer);
  const view = fullView ? null : playerView;
  const shown = useMemo(() => shownFor(state, viewer), [state, viewer]);
  const choices = readChoices(state, viewer, shown);
  const play = (move: Move | undefined): void => {
    if (move === undefined) return;
    setSession((current) => applyPlayMove(current, move));
    setSelected(null);
  };
  const pieceName = (id: EntityId): string => componentName(state, id) ?? "Piece";
  const zoneLabel = (id: EntityId): string => zoneName(state, id) ?? "Zone";
  const describe = (item: SceneItem): string | null =>
    describeItem(item, choices, selected, { piece: pieceName, zone: zoneLabel });
  const onPiece = (id: EntityId): void => {
    const direct = moveForPiece(choices, id);
    if (direct !== null) {
      play(direct);
      return;
    }
    if (choices.sources.has(id)) setSelected(id);
  };
  const onPlace = (zoneId: EntityId, cell: CellAddress | null): void => {
    play(moveForPlace(choices, selected, zoneId, cell) ?? undefined);
  };
  const onDrop = (id: EntityId, zoneId: EntityId, cell: CellAddress | null): void => {
    play(moveForPlace(choices, id, zoneId, cell) ?? undefined);
  };
  const interaction = {
    selected,
    legalPieces: new Set([...choices.pieceMoves.keys(), ...choices.sources.keys()]),
    legalTargets: legalTargetsFor(choices, selected),
  };

  return (
    <section className="stageDemo" data-stage={sampleId}>
      <div className="stageDemoHeader">
        <Title order={3}>{suppliedProject?.name ?? sample?.name ?? sampleId}</Title>
        <Group gap="xs">
          {sampleId === "regicide" ? (
            <Button
              size="compact-sm"
              variant="default"
              data-view-toggle={sampleId}
              onClick={() => setFullView((current) => !current)}
            >
              {fullView ? "Redacted view" : "See everything"}
            </Button>
          ) : null}
          {state.seats.map((seat) => (
            <Button
              key={seat.id}
              size="compact-sm"
              variant={viewer === seat.id ? "filled" : "default"}
              onClick={() => {
                setViewer(seat.id);
                setSelected(null);
              }}
            >
              {seat.displayName}
            </Button>
          ))}
        </Group>
      </div>
      <Text className="stageInstruction" size="sm">
        {instruction(state, viewer, choices)}
      </Text>
      <div className="stageTable">
        <TableStage
          state={state}
          view={view}
          viewer={viewer}
          play={true}
          values={playerView.derivedValues ?? {}}
          insets={{ top: 12, right: 12, bottom: 12, left: 12 }}
          interaction={interaction}
          names={{ piece: pieceName, zone: zoneLabel }}
          describe={describe}
          onPiece={onPiece}
          onPlace={onPlace}
          onDrop={onDrop}
          onClear={() => setSelected(null)}
          targetsFor={(item) =>
            item.piece.componentId === null
              ? []
              : (choices.sources.get(item.piece.componentId) ?? [])
          }
        />
      </div>
      <div className="stageActions">
        {choices.buttons.map((button, index) => (
          <Button
            key={`${button.move.id}:${index}`}
            size="compact-sm"
            variant="default"
            onClick={() => play(button.move)}
          >
            {button.label}
          </Button>
        ))}
        {choices.decline !== null ? (
          <Button
            size="compact-sm"
            variant="subtle"
            onClick={() => play(choices.decline ?? undefined)}
          >
            {moveLabel(state, choices.decline, playerView)}
          </Button>
        ) : null}
      </div>
    </section>
  );
}

const root = document.getElementById("root");
if (root === null) throw new Error("Stage root is missing.");
createRoot(root).render(
  <ThemeProvider>
    <main className="stageGallery">
      <StageDemo sampleId="regicide" />
      <StageDemo sampleId="tic-tac-toe" />
      <StageDemo sampleId="resolve" suppliedProject={resolveTestProject} />
    </main>
  </ThemeProvider>,
);
