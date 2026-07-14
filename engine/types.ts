// Sequence Diagram Types

/** A structured diagnostic, emitted by every diagram-type parser. */
export interface Diagnostic {
  line: number;                 // 1-based
  column?: number;              // 1-based, when cheaply known
  severity: 'error' | 'warning';
  code: string;                 // stable, e.g. 'DV0001'
  message: string;              // human-readable, complete sentence
  hint?: string;                // actionable fix, e.g. 'did you mean "participant"?'
}

export type DiagramType = 'sequence' | 'workflow' | 'architecture';

export type ArrowType = 'solid' | 'dashed';
export type ArrowHead = 'filled' | 'open' | 'cross' | 'circle' | 'none';

export type ParticipantType =
  | 'participant'
  | 'actor'
  | 'boundary'
  | 'control'
  | 'entity'
  | 'database'
  | 'collections'
  | 'queue'
  | 'rparticipant';

export interface Participant {
  id: string;
  name: string;
  alias?: string;
  type: ParticipantType;
  fill?: string;
  border?: { color?: string; width?: number; dash?: string };
}

export interface ElementStyle {
  backgroundColor?: string;
  lineColor?: string;
  textColor?: string;
}

export interface Message {
  type: 'message';
  from: string;
  to: string;
  text: string;
  arrowType: ArrowType;
  arrowHead: ArrowHead;
  bidirectional?: boolean;
  startMarker?: 'circle' | 'cross';
  delay?: number;
  style?: ElementStyle;
  lineNumber: number;
}

export interface Activation {
  type: 'activate' | 'deactivate';
  participant: string;
  lineNumber: number;
}

export interface Note {
  type: 'note';
  position: 'left' | 'right' | 'over' | 'across';
  participants: string[];
  text: string;
  noteShape?: 'note' | 'box' | 'abox' | 'rbox';
  style?: ElementStyle;
  lineNumber: number;
}

export interface FragmentStart {
  type: 'fragment_start';
  fragmentType: 'alt' | 'opt' | 'loop' | 'par' | 'break' | 'critical' | 'ref' | 'seq' | 'strict' | 'neg' | 'ignore' | 'consider' | 'assert' | 'region' | 'group' | 'expandable';
  label: string;
  style?: ElementStyle;
  lineNumber: number;
}

export interface FragmentElse {
  type: 'fragment_else';
  fragmentType: 'else' | 'and';
  label: string;
  lineNumber: number;
}

export interface FragmentEnd {
  type: 'fragment_end';
  lineNumber: number;
}

export interface Title {
  type: 'title';
  text: string;
  lineNumber: number;
}

export interface ParticipantDeclaration {
  type: 'participant_declaration';
  participant: Participant;
  lineNumber: number;
}

export interface BoxStart {
  type: 'box_start';
  title?: string;
  color?: string;
  lineNumber: number;
}

export interface BoxEnd {
  type: 'box_end';
  lineNumber: number;
}

export interface Reference {
  type: 'reference';
  participants: string[];
  text: string;
  lineNumber: number;
}

export interface Create {
  type: 'create';
  participantType: ParticipantType;
  name: string;
  alias?: string;
  lineNumber: number;
}

export interface Destroy {
  type: 'destroy';
  participant: string;
  lineNumber: number;
}

export interface Divider {
  type: 'divider';
  dividerType: 'line' | 'delay' | 'tear';
  text: string;
  height?: number;
  style?: ElementStyle;
  lineNumber: number;
}

export interface Space {
  type: 'space';
  pixels: number;
  lineNumber: number;
}

export interface Delay {
  type: 'delay';
  text?: string;
  lineNumber: number;
}

export interface Autonumber {
  type: 'autonumber';
  enabled: boolean;
  start?: number;
  increment?: number;
  resume?: boolean;
  lineNumber: number;
}

export interface AutoActivate {
  type: 'autoactivate';
  enabled: boolean;
  lineNumber: number;
}

export interface ParticipantGroupStart {
  type: 'participant_group_start';
  label: string;
  color?: string;
  border?: LifelineStyle;
  lineNumber: number;
}

export interface ParticipantGroupEnd {
  type: 'participant_group_end';
  lineNumber: number;
}

export interface FrameStart {
  type: 'frame_start';
  title: string;
  color?: string;
  lineNumber: number;
}

export interface FrameEnd {
  type: 'frame_end';
  lineNumber: number;
}

export interface BottomParticipants {
  type: 'bottom_participants';
  lineNumber: number;
}

export type DiagramElement =
  | Message
  | Activation
  | Note
  | FragmentStart
  | FragmentElse
  | FragmentEnd
  | Title
  | ParticipantDeclaration
  | BoxStart
  | BoxEnd
  | Reference
  | Create
  | Destroy
  | Divider
  | Space
  | Delay
  | Autonumber
  | AutoActivate
  | ParticipantGroupStart
  | ParticipantGroupEnd
  | FrameStart
  | FrameEnd
  | BottomParticipants;

export interface ParseError {
  line: number;
  message: string;
}

export interface LifelineStyle {
  color?: string;
  width?: number;
  dash?: string; // 'solid' | 'dashed' | 'dotted'
}

export interface ActiveStyle {
  fill?: string;
  border?: LifelineStyle; // color;width;dash for border
}

export interface ParseResult {
  title?: string;
  participants: Participant[];
  elements: DiagramElement[];
  errors: ParseError[];
  /** Structured diagnostics (errors + warnings) — the underlying representation. */
  diagnostics?: Diagnostic[];
  bottomParticipants?: boolean;
  participantSpacing?: { mode: 'min' | 'abs'; value: number };
  lifelineStyle?: LifelineStyle;
  lifelineStyles?: Map<string, LifelineStyle>;
  activeStyle?: ActiveStyle;
  activeStyles?: Map<string, ActiveStyle>;
  participantLayers?: Map<string, string>;
  layerStyles?: Record<string, LayerStyle>;
  themeName?: string;
  participantStyle?: { fill?: string; border?: { color?: string; width?: number; dash?: string } };
  messageStyle?: { color?: string; width?: number; dash?: string };
}

// ——— Dispatch: the multi-diagram-type model (Phase 0+) ———

export type WfNodeKind =
  | 'start'
  | 'stop'
  | 'task'
  | 'decision'
  | 'subprocess'
  | 'input'
  | 'output'
  | 'wait'
  | 'fork'
  | 'join';

export interface WfNode {
  id: string;
  name: string;
  kind: WfNodeKind;
  fill?: string;
  border?: { color?: string; width?: number; dash?: string };
  laneId?: string;
  lineNumber: number;
}

export interface WfEdge {
  from: string;
  to: string;
  label?: string;
  arrowType: 'solid' | 'dashed';
  arrowHead: 'filled' | 'cross';
  /** Emphasis edge (Hotfix 14 W4, `=>`): heavy stroke, drawn above normal
   *  edges. Architecture only; workflow/sequence never set it. */
  emphasis?: boolean;
  style?: ElementStyle;
  lineNumber: number;
  isBack?: boolean; // set by layout, not parser
}

export interface WfLane {
  id: string;
  label: string;
  fill?: string;
  order: number;
}

export interface WfNote {
  nodeId: string;
  position: 'left' | 'right';
  text: string;
  lineNumber: number;
}

/** Arrange hints parsed from `arrange` lines (see implementation-plan §3.1). */
export interface WfArrangeHints {
  sameRank: string[][];       // arrange rank same A, B
  before: [string, string][]; // arrange A before B → rank(A) < rank(B)
  order: string[][];          // arrange order A, B, C → fixed relative order within a rank
  align: string[][];          // arrange align A, B → same column (TB) / row (LR)
  /** Spacing overrides. Unset → the architecture spacing race (Hotfix 13 W1)
   *  sets them internally per raced preset and picks by rule conformance.
   *  An explicit `arrange spacing X Y` directive PINS the gaps and skips the
   *  race entirely (`arrange spacing auto` clears any pin → race). */
  rankGap?: number;
  nodeGap?: number;
  /** Arrange tier. `arrange quality` was removed (always tidy); this stays for
   *  the internal >80-node fast safety cap and is never set by a directive. */
  quality?: 'fast' | 'tidy';
  /** Spatial bands (Hotfix 14 W2, `arrange band A, B, …`): ordered layer
   *  names forming rank-axis bands. Later `arrange band` lines replace the
   *  earlier one entirely. Workflow/sequence parsers never set it.
   *  Hotfix 15: written ONLY by the deprecated `arrange band` alias path;
   *  no new writer. `stagedSequences` is the general form. */
  bandOrder?: string[];
  /** Staged/scoped arrange sequences (Hotfix 15 W2). Each entry is one
   *  sequence in a scope (`scope` = resolved `ArchZone.id`, or undefined for
   *  the top level); `stages` are the ordered stages, each a list of typed
   *  items (node id | layer name | zone ref). Architecture-only; workflow and
   *  sequence parsers never set it. */
  stagedSequences?: {
    scope?: string;
    stages: { kind: 'node' | 'layer' | 'zone'; ref: string }[][];
  }[];
}

/**
 * Workflow model — populated when `kind === 'workflow'`. Phase 1.
 */
export interface WorkflowModel {
  title?: string;
  direction: 'TD' | 'LR';
  themeName?: string;
  nodes: WfNode[];
  edges: WfEdge[];
  lanes: WfLane[];
  notes: WfNote[];
  hints: WfArrangeHints;
  diagnostics: Diagnostic[];
}

export type ArchNodeKind =
  | 'person'
  | 'actor'
  | 'service'
  | 'app'
  | 'gateway'
  | 'database'
  | 'cache'
  | 'queue'
  | 'storage'
  | 'function'
  | 'external'
  | 'node';

export interface ArchZone {
  id: string;            // synthesized: z0, z1… in declaration order (stable)
  kind?: string;         // Phase 3: 'vpc' | 'region' | …
  label: string;
  alias?: string;        // Hotfix 15 W0: `zone "…" as Alias` — referenceable via `zone:Alias`
  fill?: string;
  parentId?: string;
  children: string[];   // zone ids
  nodeIds: string[];
  lineNumber: number;
}

export interface ArchNode {
  id: string;
  name: string;
  kind: ArchNodeKind;
  icon?: string;         // Phase 3: 'aws.lambda'
  zoneId?: string;
  fill?: string;
  border?: { color?: string; width?: number; dash?: string };
  lineNumber: number;
}

export interface ArchEdge extends Omit<WfEdge, 'isBack'> {
  bidirectional?: boolean;
}

/** Architecture model — populated when `kind === 'architecture'`. Phase 2. */
export interface ArchitectureModel {
  title?: string;
  direction: 'LR' | 'TD';
  themeName?: string;
  zones: ArchZone[];
  nodes: ArchNode[];
  edges: ArchEdge[];
  participantLayers?: Map<string, string> | undefined;
  layerStyles?: Record<string, LayerStyle> | undefined;
  /** Kind-derived default layers (Hotfix 14 W1, `layers auto`). When set,
   *  un-layered non-icon nodes take a default layer from their kind. */
  autoLayers?: boolean;
  hints: WfArrangeHints;   // shared arrange-hint shape (§3.1)
  iconpacks: string[];   // Phase 3
  diagnostics: Diagnostic[];
}

/** The unified, dispatchable diagram model. */
export interface DiagramModel {
  kind: DiagramType;
  sequence?: ParseResult;            // when kind === 'sequence'
  workflow?: WorkflowModel;          // when kind === 'workflow'
  architecture?: ArchitectureModel;   // when kind === 'architecture'
  diagnostics: Diagnostic[];         // merged errors + warnings, all types
}

// Renderer types
export interface FontSizes {
  body: number;
  note: number;
  title: number;
  participant: number;
  fragment: number;
  legend: number;
}

export interface Spacing {
  participantNamePadding: number;
  postParticipant: number;
  messagePadding: number;
  noteTextPadding: number;
  noteConnector: number;
  noteEdgePadding: number;
  fragmentHeader: number;
  fragmentElse: number;
  fragmentEnd: number;
  fragmentSidePadding: number;
  groupTopOffset: number;
  frameOffsetSmall: number;
  frameOffsetWithGroups: number;
  frameSidePadding: number;
  lifelineExtension: number;
  titleBottomMargin: number;
  defaultSpacePixels: number;
}

export interface ElementSizes {
  selfMessageExtra: number;
  selfMessageWidth: number;
  selfMessageHeight: number;
  referenceHeight: number;
  referenceBoxHeight: number;
  minDbQueueHeight: number;
  titleLineHeight: number;
  destroyHeight: number;
  destroyOffset: number;
  frameEndExtension: number;
  frameTopOffset: number;
  boxTopOffset: number;
}

export interface LayoutConfig {
  participantWidth: number;
  participantHeight: number;
  participantGap: number;
  messageHeight: number;
  noteWidth: number;
  noteHeight: number;
  padding: number;
  activationWidth: number;
  fragmentPadding: number;
  fontSize: FontSizes;
  spacing: Spacing;
  sizes: ElementSizes;
  lineHeightMultiplier: number;
}

export interface LayerStyle {
  primary: string;
  background: string;
  activationStroke?: string;
  label?: string;
}

export interface Theme {
  name: string;
  background: string;
  participantFill: string;
  participantStroke: string;
  participantText: string;
  lifelineStroke: string;
  messageStroke: string;
  messageText: string;
  activationFill: string;
  activationStroke: string;
  noteFill: string;
  noteStroke: string;
  noteText: string;
  fragmentStroke: string;
  fragmentFill: string;
  fragmentText: string;
  titleText: string;
  layers?: Record<string, LayerStyle>;
  /** Kind-derived default layer styles (Hotfix 14 W1). Merged per-key over
   *  the built-in `DEFAULT_LAYER_STYLES`; dark themes override backgrounds. */
  archDefaultLayers?: Record<string, LayerStyle>;
  // ——— Workflow theme slots (Phase 1; all optional, with built-in defaults) ———
  wfStartFill?: string;
  wfStartStroke?: string;
  wfTaskFill?: string;
  wfTaskStroke?: string;
  wfDecisionFill?: string;
  wfDecisionStroke?: string;
  wfIoFill?: string;
  wfIoStroke?: string;
  wfSubprocessFill?: string;
  wfSubprocessStroke?: string;
  wfWaitFill?: string;
  wfWaitStroke?: string;
  laneFill?: string;
  laneLabel?: string;
  wfEdge?: string;
  wfEdgeLabel?: string;
  wfNoteFill?: string;
  wfNoteStroke?: string;
  // ——— Architecture theme slots (Phase 2; all optional) ———
  zoneLabel?: string;
  archNodeFill?: string;
  archNodeStroke?: string;
  archEdge?: string;
  archEdgeLabel?: string;
  /** Emphasis-edge stroke (Hotfix 14 W4, `=>`); fallback `#1E293B`. */
  archEdgeEmphasis?: string;
  // ——— Sketch mode (the `casual` theme) ———
  /** Hand-drawn look: shapes and edges get a deterministic wobble filter
   *  (SVG feTurbulence/feDisplacementMap); node strokes collapse to the
   *  theme ink color. Text is NOT displaced — `fontFamily` carries the
   *  handwritten feel instead. */
  sketch?: boolean;
  /** Font-family override substituted at render assembly. */
  fontFamily?: string;
}

export interface Position {
  x: number;
  y: number;
}

export interface RenderedElement {
  type: string;
  svg: string;
  bounds: { x: number; y: number; width: number; height: number };
}

// Active activation tracking
export interface ActiveActivation {
  participant: string;
  startY: number;
  depth: number;
  lineNumber: number;
  auto?: boolean;
}
