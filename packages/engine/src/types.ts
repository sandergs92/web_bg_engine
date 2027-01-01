/** JSON values are the only data representation used by persisted engine data. */
export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | JsonObject;
export interface JsonObject {
  [key: string]: JsonValue;
}

export type EntityId = string;
export type SeatId = EntityId;

/** All lengths and distances are millimetres. */
export interface Size {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface TableDefinition {
  width: number;
  height: number;
  /** A null grid derives its cell size from component footprints. */
  snapGrid: Size | null;
}

export interface RuleSource {
  id: EntityId;
  title: string;
  version: string;
  kind: "rulebook" | "scenario" | "faq" | "component";
}

export interface Rulebook {
  markdown: string;
  version: string;
  sources: RuleSource[];
}

export type AttributeType = "string" | "number" | "boolean" | "json";
export type Audience = "players" | "helper";

export interface AttributeDefinition {
  id: EntityId;
  name: string;
  type: AttributeType;
  defaultValue: JsonValue;
  optional?: boolean;
  audience?: Audience;
}

/** An attribute value held by the game, a seat, or a component. */
export interface Attribute {
  id: EntityId;
  definitionId: EntityId;
  name: string;
  type: AttributeType;
  value: JsonValue;
}

export type AttributeHolder =
  | { kind: "game" }
  | { kind: "seat"; seatId: SeatId }
  | { kind: "component"; componentId: EntityId };

export type EffectHolder =
  | { kind: "game" }
  | { kind: "seat"; seatId: Expression }
  | { kind: "component"; componentId: Expression }
  | { kind: "item"; depth?: number };

export type Expression =
  | { kind: "literal"; value: JsonValue }
  | { kind: "attribute"; holder: EffectHolder; attributeId: EntityId }
  | { kind: "zoneCount"; zoneId: Expression }
  | { kind: "components"; zoneId: Expression }
  | { kind: "cellComponents"; zoneId: Expression; cell: Expression }
  | { kind: "cells"; zoneId: Expression }
  | { kind: "adjacentCells"; zoneId: Expression; cell: Expression; axis?: Expression }
  | { kind: "cellAt"; row: Expression; column: Expression }
  | { kind: "cellRow"; cell: Expression }
  | { kind: "cellColumn"; cell: Expression }
  | { kind: "seats" }
  | { kind: "derived"; derivedValueId: EntityId; seatId?: Expression }
  | { kind: "hasLegalMove"; seatId: Expression }
  | { kind: "eventCount"; eventType: string; condition?: Expression }
  | { kind: "activeSeat" }
  | { kind: "currentPhase" }
  | { kind: "item"; depth?: number }
  | { kind: "at"; of: Expression; index: Expression }
  | { kind: "sourceComponent" }
  | { kind: "eventActor" }
  | { kind: "eventPayload"; path: string[] }
  | { kind: "answer"; path: string[] }
  | { kind: "parameter"; name: string }
  | { kind: "componentZone"; componentId: Expression }
  | { kind: "componentOwner"; componentId: Expression }
  | { kind: "componentState"; componentId: Expression }
  | { kind: "shownValue"; componentId: Expression }
  | { kind: "componentDefinition"; componentId: Expression }
  | { kind: "componentTraits"; componentId: Expression }
  | { kind: "componentCell"; componentId: Expression }
  | { kind: "componentCellRow"; componentId: Expression }
  | { kind: "componentCellColumn"; componentId: Expression }
  | { kind: "componentZoneRole"; componentId: Expression }
  | { kind: "adjacentZones"; zoneId: Expression }
  | { kind: "zoneSeat"; zoneId: Expression }
  | { kind: "groups"; of: Expression; neighbours: Expression }
  | { kind: "distinct"; of: Expression; by: Expression }
  | { kind: "perSeatZone"; zoneId: Expression; seatId: Expression }
  | { kind: "nextSeat"; seatId: Expression }
  | { kind: "previousSeat"; seatId: Expression }
  | { kind: "filter"; of: Expression; by: Expression }
  | { kind: "eq"; args: [Expression, Expression] }
  | { kind: "neq"; args: [Expression, Expression] }
  | { kind: "lt"; args: [Expression, Expression] }
  | { kind: "lte"; args: [Expression, Expression] }
  | { kind: "gt"; args: [Expression, Expression] }
  | { kind: "gte"; args: [Expression, Expression] }
  | { kind: "and"; args: Expression[] }
  | { kind: "or"; args: Expression[] }
  | { kind: "not"; arg: Expression }
  | { kind: "add"; args: [Expression, Expression] }
  | { kind: "sub"; args: [Expression, Expression] }
  | { kind: "mul"; args: [Expression, Expression] }
  | { kind: "div"; args: [Expression, Expression] }
  | { kind: "mod"; args: [Expression, Expression] }
  | { kind: "if"; condition: Expression; then: Expression; else: Expression }
  | { kind: "turn" }
  | { kind: "count"; of: Expression }
  | { kind: "sum"; of: Expression; by?: Expression }
  | { kind: "most"; of: Expression; by: Expression }
  | { kind: "ties"; of: Expression; by: Expression };

export type ComponentType = "board" | "card" | "token" | "die";

export type CardSide = "front" | "back";

export type ComponentStateLook = "normal" | "faded" | "turned";

export interface ComponentStateDefinition {
  id: EntityId;
  name: string;
  side?: CardSide;
  look?: ComponentStateLook;
}

export interface IconDefinition {
  id: EntityId;
  name: string;
  /** A project picture used instead of the built-in symbol named by `name`. */
  picture?: `asset:${EntityId}`;
  effectTemplateId: EntityId | null;
  actionId: EntityId | null;
  parameters: JsonObject;
}

export interface ClauseDefinition {
  id: EntityId;
  sourceText: string;
  effectTemplateId: EntityId | null;
  parameters: JsonObject;
  status: "mapped" | "unmapped";
}

export interface DieFace {
  id: EntityId;
  text: string;
  icon: EntityId | null;
  value: number | null;
}

export type FacePattern = "plain" | "lattice" | "stripes" | "dots" | "rays";

export interface CardFaceStyle {
  background: string;
  accent: string;
  pattern: FacePattern;
}

export type SymbolName =
  | "heart" | "diamond" | "club" | "spade" | "star" | "crown"
  | "shield" | "sword" | "skull" | "coin" | "drop" | "flame" | "leaf" | "bolt"
  | "wheat" | "cow" | "bread" | "cup" | "gear" | "factory" | "fruit" | "tower";

export type SymbolReference = SymbolName | `asset:${EntityId}`;

export interface ValueStyle {
  text?: string;
  symbol?: SymbolReference;
  color?: string;
}

export interface CardFace {
  layoutId: EntityId;
  title: string;
  text: string;
  image: string | null;
  icons: EntityId[];
  fields: JsonObject;
  style?: CardFaceStyle;
}

export interface CardRegionStyle {
  size?: number;
  weight?: "regular" | "bold";
  align?: "left" | "center" | "right";
  valign?: "top" | "middle" | "bottom";
  rotate?: 0 | 180;
  color?: string;
  colorBy?: EntityId;
  fill?: boolean;
}

export interface CardRegionDefinition {
  id: EntityId;
  kind: "title" | "text" | "icon" | "image" | "field";
  x: number;
  y: number;
  width: number;
  height: number;
  fieldAttributeId: EntityId | null;
  style?: CardRegionStyle;
}

export interface CardFaceLayoutDefinition {
  id: EntityId;
  name: string;
  regions: CardRegionDefinition[];
  valueStyles?: Record<string, Record<string, ValueStyle>>;
}

export type TokenShape =
  | "pawn" | "meeple" | "custom" | "cross" | "ring" | "disc"
  | "square" | "cube" | "cylinder" | "crown";

export type ComponentAppearance =
  | { kind: "board"; image: string }
  | { kind: "card"; front: CardFace; back: CardFace }
  | {
      kind: "token";
      shape: TokenShape;
      color: string;
      customShape: Point[] | null;
    }
  | { kind: "die"; sideCount: number; faces: DieFace[] };

export interface ComponentDefinition {
  id: EntityId;
  type: ComponentType;
  name?: string;
  size: Size;
  appearance?: ComponentAppearance;
  /** A hard supply limit, or null for an unlimited supply. */
  quantity: number | null;
  states: ComponentStateDefinition[];
  attributes: AttributeDefinition[];
  icons: IconDefinition[];
  traits: EntityId[];
  keywords: EntityId[];
  clauses: ClauseDefinition[];
}

export interface CellAddress {
  [key: string]: JsonValue;
  row: number;
  column: number;
}

export interface GridDefinition {
  rows: number;
  columns: number;
  cells?: "square" | "hex";
  missing?: CellAddress[];
}

export type GridSide = "top" | "bottom" | "left" | "right";

export interface ZoneSides {
  top?: string;
  bottom?: string;
  left?: string;
  right?: string;
}

export interface CellNames {
  rows: "numbers" | "letters";
  columns: "numbers" | "letters";
  fromBottom?: boolean;
}

export interface ComponentInstance {
  id: EntityId;
  definitionId: EntityId;
  zoneId: EntityId;
  /** Position in an ordered zone; grid zones also use cell. */
  position: number;
  cell: CellAddress | null;
  state: EntityId | null;
  /** A seat ID, or null for no owner. */
  owner: SeatId | null;
  attributes: Attribute[];
  childZoneIds: EntityId[];
}

export type RectangleZoneShape = {
  kind: "rectangle";
  x: number;
  y: number;
  width: number;
  height: number;
};

export type PolygonZoneShape = {
  kind: "polygon";
  points: Point[];
};

export type ZoneShape = RectangleZoneShape | PolygonZoneShape;

/** A table place for a copy of another player's public per-seat zone. */
export interface OtherPlace {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ZoneHost =
  | { kind: "table" }
  | { kind: "board"; componentId: EntityId }
  | { kind: "component"; componentId: EntityId };

export type ZoneType = "stack" | "pool" | "grid" | "row" | "track" | "hand";
export type Visibility = "public" | "owner-only" | "hidden-from-all";

export interface ZoneAdjacency {
  id: EntityId;
  zoneId: EntityId;
  targetZoneId: EntityId;
  kind: "zone" | "derived";
  derivedValueId: EntityId | null;
}

export interface ZoneDefinition {
  id: EntityId;
  name: string;
  type: ZoneType;
  grid?: GridDefinition;
  shape: ZoneShape;
  host: ZoneHost;
  perSeat: boolean;
  roleGranted: EntityId | null;
  visibility: Visibility;
  /** A seat ID, or null for no owner. */
  owner: SeatId | null;
  adjacency: ZoneAdjacency[];
  shownInPlay?: boolean | "whenNotEmpty";
  /** Group equal visible pieces into numbered piles in rows, groups and hands. */
  stackEqual?: boolean;
  /** The face-up top piece of a non-public stack is public to everybody. */
  topVisible?: boolean;
  /** Places for the other players' copies, in seat order from the viewer. */
  otherPlaces?: OtherPlace[];
  /** Colours along the outer edges of a grid with a fixed size. */
  sides?: ZoneSides;
  /** Row and column names used on the table and in player-facing text. */
  cellNames?: CellNames;
}

export interface ZoneInstance {
  id: EntityId;
  definitionId: EntityId;
  /** Set for a per-seat copy; null for a shared zone. */
  seatId: SeatId | null;
  /** Ordered component IDs; pool membership does not assign meaning to order. */
  componentIds: EntityId[];
}

export interface SetupStep {
  id: EntityId;
  effectTemplateId: EntityId;
  parameters: JsonObject;
}

export interface LayoutDefinition {
  id: EntityId;
  name: string;
  /** Zone copies and starting placements for every component instance. */
  zones: ZoneInstance[];
  components: ComponentInstance[];
  setupScript: SetupStep[];
}

export interface CoreActionSelection {
  field: string;
  of: Expression;
  minimum: Expression;
  maximum: Expression;
  initial?: Expression;
  label?: string;
}

export interface CoreActionMove {
  type: string;
  label?: string;
  payload: Record<string, Expression>;
  select?: CoreActionSelection;
}

export interface GeneratedMoves {
  of: Expression;
  move: CoreActionMove;
}

export type PinTarget =
  | { kind: "zone"; zoneId: EntityId }
  | { kind: "component"; componentDefinitionId: EntityId };

export interface DerivedPin {
  target: PinTarget;
  label: string;
  icon?: string;
  outOf?: EntityId;
}

export interface DerivedValueDefinition {
  id: EntityId;
  name: string;
  formula: Expression;
  sourceId: EntityId;
  reference?: string;
  perSeat?: boolean;
  audience?: Audience;
  pins?: DerivedPin[];
  highlight?: boolean | { zoneId: EntityId };
}

export interface CoreActionDefinition {
  id: EntityId;
  name: string;
  condition: Expression;
  cost: Expression;
  effectTemplateId?: EntityId | null;
  costEffect?: EffectNode;
  sourceId: EntityId;
  reference?: string;
  moves: CoreActionMove[];
  generatedMoves?: GeneratedMoves;
  budgetExempt: boolean;
}

export interface TriggerDefinition {
  eventType: string;
  timing: "when" | "after";
  optional: boolean;
  order: number | Expression;
  equalOrder?: "ask" | "any";
  condition?: Expression;
}

export type EffectNode =
  | { kind: "noop" }
  | { kind: "sequence"; nodes: EffectNode[] }
  | { kind: "if"; condition: Expression; then: EffectNode; else?: EffectNode }
  | { kind: "repeat"; times: Expression; do: EffectNode }
  | { kind: "forEach"; of: Expression; do: EffectNode }
  | { kind: "while"; condition: Expression; do: EffectNode }
  | { kind: "template"; effectTemplateId: EntityId; parameters?: Record<string, Expression> }
  | {
      kind: "moveComponent";
      componentId: Expression;
      toZoneId: Expression;
      position: number | null | "top" | "bottom" | Expression;
      cell: CellAddress | null | Expression;
    }
  | { kind: "setAttribute"; holder: EffectHolder; attributeId: EntityId; value: Expression }
  | {
      kind: "transferAttribute";
      fromHolder: EffectHolder;
      fromAttributeId: EntityId;
      toHolder: EffectHolder;
      toAttributeId: EntityId;
      amount: Expression;
    }
  | { kind: "shuffle"; zoneId: Expression }
  | { kind: "setState"; componentId: Expression; state: Expression }
  | { kind: "roll"; componentId: Expression }
  | {
      kind: "prompt";
      seatId: Expression;
      prompt: string;
      required: boolean;
      options: CoreActionMove[];
      generatedOptions?: GeneratedMoves;
      then?: EffectNode;
    }
  | { kind: "startModifier"; modifier: ModifierTemplate }
  | { kind: "endModifier"; modifierId: Expression }
  | { kind: "componentEffect"; componentId: Expression }
  | { kind: "endPhase"; nextPhaseId?: EntityId }
  | { kind: "endGame"; reason: string }
  | { kind: "replaceEvent"; effect: EffectNode | null };

export interface StandingRuleDefinition {
  id: EntityId;
  name: string;
  condition: Expression;
  effectTemplateId: EntityId;
  sourceId: EntityId;
  reference?: string;
}

export interface PhaseDefinition {
  id: EntityId;
  name: string;
  parentId: EntityId | null;
  /** Authored active-seat expression, such as a seat ID or an all-seats value. */
  active: Expression | null;
  legalMoveIds: EntityId[];
  endCondition: Expression | null;
  sourceId: EntityId;
  reference?: string;
  kind: "setup" | "round" | "phase" | "turn" | "step" | "end";
  nextPhaseId: EntityId | null;
  actionBudget?: number;
}

export interface ScoringDefinition {
  sourceId: EntityId;
  score: Expression;
  result?: Expression;
  endReason: string;
  showScores?: boolean;
  shared?: boolean;
}

export type SeatResult = "win" | "loss" | "draw";

export interface RuleConfig {
  maxAutomaticIterations: number;
}

export interface EffectTemplateDefinition {
  id: EntityId;
  name: string;
  textPattern: string;
  parameters: JsonObject;
  workspace: JsonObject;
  compiled: EffectNode;
  sourceId: EntityId;
  reference?: string;
  trigger?: TriggerDefinition;
}

export interface VocabularyConcept {
  kind: "role" | "zone" | "attribute" | "derived";
  id: EntityId;
}

export interface VocabularyEntry {
  id: EntityId;
  term: string;
  concept: VocabularyConcept;
}

export type ModifierScope =
  | { kind: "all" }
  | { kind: "seat"; seatId: SeatId }
  | { kind: "component"; componentId: EntityId }
  | { kind: "zone"; zoneId: EntityId };

export type EffectModifierScope =
  | { kind: "all" }
  | { kind: "seat"; seatId: Expression }
  | { kind: "component"; componentId: Expression }
  | { kind: "zone"; zoneId: Expression };

export interface ModifierTemplate {
  id: EntityId;
  sourceId: Expression;
  ruleId: EntityId;
  ruleSourceId: EntityId;
  scope: EffectModifierScope;
  duration: ModifierDuration;
  value: Expression;
  sourceZoneId?: Expression;
}

export type ModifierDuration =
  | { kind: "source" }
  | { kind: "event"; eventType: string }
  | { kind: "sequence"; endSequence: number }
  | { kind: "events"; count: number };

export interface ModifierInstance {
  id: EntityId;
  sourceId: EntityId;
  ruleId: EntityId;
  ruleSourceId?: EntityId;
  scope: ModifierScope;
  duration: ModifierDuration;
  value: JsonValue;
  sourceZoneId?: EntityId;
  readZoneIds?: EntityId[];
  /** Whole-zone reads, kept separately when component reads need metadata. */
  readDirectZoneIds?: EntityId[];
  /** Component reads and their audiences at the time they were collected. */
  readComponents?: ComponentRead[];
  /** Audiences of nonpublic events its values were read from. */
  readAudiences?: EventAudience[];
  startSequence?: number;
  templateId?: EntityId;
}

export type SeatKind = "human" | "bot" | "open";

export interface Seat {
  id: SeatId;
  kind: SeatKind;
  displayName: string;
  attributes: Attribute[];
}

export type RuleKind =
  | "coreAction"
  | "standingRule"
  | "phase"
  | "effectTemplate"
  | "setupStep"
  | "modifier"
  | "scoring";

export interface RuleReference {
  kind: RuleKind;
  id: EntityId;
}

export interface EventCause {
  moveId: EntityId | null;
  clauseId: EntityId | null;
  effectId: EntityId | null;
  parentSequence: number | null;
  rule?: RuleReference;
  componentId?: EntityId | null;
}

/** Who may see an event. */
export interface EventAudience {
  visibility: Visibility;
  viewers: SeatId[];
}

/** A component read and the audience it had when the read was collected. */
export interface ComponentRead {
  componentId: EntityId;
  zoneId: EntityId;
  audience: EventAudience;
}

export interface GameEvent {
  sequence: number;
  /** A seat ID, or null for a system event. */
  actor: SeatId | null;
  type: string;
  cause: EventCause;
  payload: JsonObject;
  visibility: Visibility;
  /** Seats allowed to see an owner-only event; empty for other visibilities. */
  viewers: SeatId[];
  /** Component audiences at emission, used for topVisible event redaction. */
  componentReads?: ComponentRead[];
}

export interface MoveSelection {
  field: string;
  of: EntityId[];
  minimum: number;
  maximum: number;
  label?: string;
}

export interface Move {
  id: EntityId;
  type: string;
  label?: string;
  actor: SeatId;
  payload: JsonObject;
  select?: MoveSelection;
}

export type PendingDecisionKind = "choice" | "prompt";

export interface PendingDecision {
  id: EntityId;
  kind: PendingDecisionKind;
  seatId: SeatId;
  moveId: EntityId | null;
  cause: EventCause;
  options: Move[];
  prompt: string | null;
  required?: boolean;
  continuation?: MoveContinuation;
}

export interface QueuedEffect {
  id: EntityId;
  clauseId: EntityId | null;
  effectTemplateId: EntityId;
  optional: boolean;
  parameters: JsonObject;
  order?: number;
  sourceComponentId?: EntityId;
  /** Reads used to calculate an expression order, for redacting its events. */
  orderReadZoneIds?: EntityId[];
  orderReadAudiences?: EventAudience[];
}

export type ContinuationEntry =
  | { kind: "answer"; move: Move }
  | { kind: "rejected"; events: GameEvent[] };

/** Derived values before a move, to report what changed after settling. */
export interface DerivedRunSnapshot {
  moveId: EntityId | null;
  values: Array<{
    derivedValueId: EntityId;
    seatId: SeatId | null;
    value: JsonValue;
    publicOnly: boolean;
  }>;
}

export interface MoveContinuation {
  stage: "setup" | "move" | "settle";
  originalState: GameState;
  move: Move | null;
  entries: ContinuationEntry[];
  emittedCount: number;
  /** Set for a settle run, whose original state is already after the move. */
  derivedBefore?: DerivedRunSnapshot;
}

export interface OpenWindow {
  id: EntityId;
  name: string;
  timing: "when" | "after";
  eventSequence: number;
  cause: EventCause;
  queuedEffects: QueuedEffect[];
  /** Restriction caused by an expression order, hidden from other viewers. */
  orderAudience?: EventAudience;
}

/** The complete persisted state of the Mulberry32 generator. */
export interface GeneratorState {
  algorithm: "mulberry32";
  /** The original unsigned 32-bit seed. */
  seed: number;
  /** The current unsigned 32-bit state, advanced by each random step. */
  state: number;
}

export interface UInt32Step {
  state: GeneratorState;
  /** An unsigned 32-bit integer in the interval [0, 2^32 - 1]. */
  value: number;
}

export interface RandomStep {
  state: GeneratorState;
  /** A deterministic float in the interval [0, 1). */
  value: number;
}

export interface IntegerStep {
  state: GeneratorState;
  value: number;
}

export interface ShuffleStep<T> {
  state: GeneratorState;
  items: T[];
}

export interface SequenceMetadata {
  nextEventSequence: number;
  nextMoveSequence: number;
}

export interface GameState {
  /** Immutable project snapshot captured when the selected layout is instantiated. */
  readonly project: Project;
  readonly layoutId: EntityId;
  seats: Seat[];
  phasePointer: EntityId | null;
  phaseRequest?: { nextPhaseId: EntityId };
  zones: ZoneInstance[];
  components: ComponentInstance[];
  attributes: Attribute[];
  modifiers: ModifierInstance[];
  pendingDecision: PendingDecision | null;
  openWindows: OpenWindow[];
  generator: GeneratorState;
  sequence: SequenceMetadata;
  turn?: number;
  turnEvents?: GameEvent[];
  status?: "playing" | "ended";
  scores?: Record<SeatId, number>;
  ranking?: SeatId[];
  ranks?: Record<SeatId, number>;
  results?: Record<SeatId, SeatResult>;
  endReason?: string | null;
}

export interface ProjectAsset {
  id: EntityId;
  name: string;
  data: string;
  /** Fill the picture's shape with the colour of the symbol being drawn. */
  oneColour?: boolean;
}

export interface SheetRow {
  id: EntityId;
  kind: "heading" | "line" | "total";
  label: string;
  valueId?: EntityId;
  attributeId?: EntityId;
  previewId?: EntityId;
  actionId?: EntityId;
}

export interface SheetDefinition {
  id: EntityId;
  name: string;
  shape: RectangleZoneShape;
  rows: SheetRow[];
  shownInPlay?: boolean;
}

export interface Project {
  id: EntityId;
  name: string;
  description: string;
  table: TableDefinition;
  rulebook: Rulebook;
  componentDefinitions: ComponentDefinition[];
  cardLayouts?: CardFaceLayoutDefinition[];
  zoneDefinitions: ZoneDefinition[];
  layouts: LayoutDefinition[];
  attributes: AttributeDefinition[];
  seatAttributes?: AttributeDefinition[];
  seatRange?: { minimum: number; maximum: number };
  derivedValues: DerivedValueDefinition[];
  coreActions: CoreActionDefinition[];
  standingRules: StandingRuleDefinition[];
  phases: PhaseDefinition[];
  effectTemplates: EffectTemplateDefinition[];
  vocabulary: VocabularyEntry[];
  scoring?: ScoringDefinition;
  ruleConfig?: RuleConfig;
  /** Pictures used by the interface; never copied into a running game state. */
  assets?: ProjectAsset[];
  /** Score sheets drawn on the table, with one column per player. */
  sheets?: SheetDefinition[];
}

export interface ApplyResult {
  state: GameState;
  events: GameEvent[];
}

export type DerivedValuesMode = "all" | "rules";

export interface ApplyOptions {
  values?: DerivedValuesMode;
}

/**
 * State-only projection for a player. Authoritative project/layout snapshots,
 * generator state, and the external event stream are deliberately excluded.
 * Runtime redaction of nested state is implemented by the view task.
 */
export interface PlayerView {
  seats: Seat[];
  phasePointer: EntityId | null;
  zones: ZoneInstance[];
  components: ComponentInstance[];
  attributes: Attribute[];
  modifiers: ModifierInstance[];
  pendingDecision: (Omit<PendingDecision, "continuation"> & { canDecline: boolean }) | null;
  waitingFor?: SeatId;
  openWindows: Array<Omit<OpenWindow, "queuedEffects">>;
  sequence: SequenceMetadata;
  derivedValues?: Record<string, JsonValue>;
  scores?: Record<SeatId, number>;
  ranking?: SeatId[];
  ranks?: Record<SeatId, number>;
  results?: Record<SeatId, SeatResult>;
  endReason?: string | null;
  status?: "playing" | "ended";
  hiddenZones?: Array<{
    zoneId: EntityId;
    definitionId: EntityId;
    seatId: SeatId | null;
    count: number;
  }>;
  legalMoves?: Move[];
  activeSeats: SeatId[];
}

export type ApplyFunction = (
  state: GameState,
  move: Move,
  options?: ApplyOptions,
) => ApplyResult;
export type LegalMovesFunction = (state: GameState, player: SeatId) => Move[];
export type ViewForFunction = (state: GameState, player: SeatId) => PlayerView;
