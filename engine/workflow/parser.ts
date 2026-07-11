/**
 * Workflow (flowchart) DSL parser — Phase 1.
 *
 * Line-oriented, same lexical family as sequence: `title:`, `theme`, `#`
 * comments, `kind "Name" as Alias`, the arrow grammar, `block … end` grouping.
 * Layout is edge-driven, not statement-driven (unlike sequence).
 */
import type {
  WorkflowModel,
  WfNode,
  WfEdge,
  WfLane,
  WfNote,
  WfNodeKind,
  WfArrangeHints,
  Diagnostic,
  ElementStyle,
} from '../types';
import { nl, cleanName, resolveColor, parseStyleTokens, parseArrow, parseElementStyle } from '../core/lexer';
import { diag, ErrorCodes, suggestKeyword } from '../core/diagnostics';

const WF_PATTERNS = {
  comment: /^\s*#/,
  empty: /^\s*$/,
  title: /^\s*title\s*:?\s+(.+)$/i,
  direction: /^\s*direction\s+(TB|LR)\s*$/i,
  theme: /^\s*theme\s+(\S+)\s*$/i,
  node: /^\s*(start|stop|task|decision|subprocess|input|output|wait|fork|join)\s+(.+?)(?:\s+as\s+([A-Za-z_]\w*))?\s*$/i,
  edge: /^\s*(.+?)\s*(<?--?>?>?|--?x)\s*(.+?)\s*(?::\s*(.*))?$/,
  laneStart: /^\s*lane\s+(.+?)\s*$/i,
  laneEnd: /^\s*end\s*lane\s*$/i,
  noteInline: /^\s*note\s+(left|right)\s+of\s+(.+?)\s*:\s*(.+)$/i,
  noteOverInline: /^\s*note\s+over\s+(.+?)\s*:\s*(.+)$/i,
  noteMultiline: /^\s*note\s+(left|right)\s+of\s+(.+?)\s*$/i,
  noteMultilineOver: /^\s*note\s+over\s+(.+?)\s*$/i,
  noteAcross: /^\s*note\s+across\s*:\s*(.+)$/i,
  endNote: /^\s*end\s*note\s*$/i,
  // arrange hints (match before edges — they contain no arrow)
  arrangeRankSame: /^\s*arrange\s+rank\s+same\s+(.+)$/i,
  arrangeBefore: /^\s*arrange\s+(\S+)\s+before\s+(\S+)\s*$/i,
  arrangeOrder: /^\s*arrange\s+order\s+(.+)$/i,
  arrangeAlign: /^\s*arrange\s+align\s+(.+)$/i,
  arrangeSpacing: /^\s*arrange\s+spacing\s+(\d+)(?:\s+(\d+))?\s*$/i,
  arrangeQuality: /^\s*arrange\s+quality\s+(fast|tidy)\s*$/i,
  diagramHeader: /^\s*diagram\s+(\w+)\s*$/i,
};

const WORKFLOW_KEYWORDS = [
  'start', 'stop', 'task', 'decision', 'subprocess', 'input', 'output', 'wait', 'fork', 'join',
  'lane', 'end', 'note', 'over', 'left', 'right', 'across', 'direction', 'theme', 'title',
  'arrange', 'rank', 'same', 'before', 'order', 'align', 'spacing', 'quality', 'diagram', 'fast', 'tidy',
];

export function parseWorkflow(input: string): WorkflowModel {
  const lines = input.split('\n');
  const nodes = new Map<string, WfNode>();
  const nodeOrder: string[] = [];
  const edges: WfEdge[] = [];
  const lanes: WfLane[] = [];
  const notes: WfNote[] = [];
  const diagnostics: Diagnostic[] = [];
  const hints: WfArrangeHints = { sameRank: [], before: [], order: [], align: [] };
  let title: string | undefined;
  let direction: 'TB' | 'LR' = 'TB';
  let themeName: string | undefined;

  // Lane tracking
  let inLane = false;
  let openLaneId: string | undefined;
  let laneOrder = 0;
  // Multiline note tracking
  let inMultilineNote = false;
  let mlLines: string[] = [];
  let mlNodeId = '';
  let mlPosition: 'left' | 'right' = 'right';
  let mlLineNumber = 0;

  const getOrCreateNode = (id: string, lineNo: number, implicitKind: WfNodeKind = 'task'): WfNode => {
    if (nodes.has(id)) return nodes.get(id)!;
    const n: WfNode = {
      id,
      name: id,
      kind: implicitKind,
      laneId: openLaneId,
      lineNumber: lineNo,
    };
    nodes.set(id, n);
    nodeOrder.push(id);
    return n;
  };

  // Style-token stripping helper (mirrors sequence participant handling).
  const stripNodeStyle = (
    rawName: string,
  ): { name: string; fill?: string; border?: { color?: string; width?: number; dash?: string } } => {
    let name = rawName;
    let fill: string | undefined;
    let border: { color?: string; width?: number; dash?: string } | undefined;
    const colorTokens = name.match(/\s+(#\S+|\;\S+)/g);
    if (colorTokens) {
      for (const tok of colorTokens) {
        const t = tok.trim();
        name = name.replace(t, '').trim();
        if (t.startsWith(';') || t.includes(';')) border = parseStyleTokens(t);
        else if (!fill) {
          const c = resolveColor(t);
          if (c) fill = c;
        } else border = parseStyleTokens(t);
      }
    }
    return { name, fill, border };
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const lineNumber = i + 1;

    // Multiline note content
    if (inMultilineNote) {
      if (WF_PATTERNS.endNote.test(line)) {
        notes.push({ nodeId: mlNodeId, position: mlPosition, text: mlLines.join('\n'), lineNumber: mlLineNumber });
        inMultilineNote = false;
        mlLines = [];
      } else {
        mlLines.push(line.trim());
      }
      continue;
    }

    if (WF_PATTERNS.comment.test(line) || WF_PATTERNS.empty.test(line)) continue;

    let m: RegExpMatchArray | null;

    // diagram header (defensive — dispatch strips it, but tolerate a stray one)
    m = line.match(WF_PATTERNS.diagramHeader);
    if (m) continue;

    // title
    m = line.match(WF_PATTERNS.title);
    if (m) { title = nl((m[1] ?? '').trim()); continue; }

    // theme
    m = line.match(WF_PATTERNS.theme);
    if (m) { themeName = (m[1] ?? '').toLowerCase(); continue; }

    // direction
    m = line.match(WF_PATTERNS.direction);
    if (m) { direction = ((m[1] ?? 'TB').toUpperCase() === 'LR' ? 'LR' : 'TB') as 'TB' | 'LR'; continue; }

    // arrange hints — match before edges (no arrow present)
    m = line.match(WF_PATTERNS.arrangeRankSame);
    if (m) { hints.sameRank.push((m[1] ?? '').split(',').map((s) => s.trim()).filter(Boolean)); continue; }
    m = line.match(WF_PATTERNS.arrangeBefore);
    if (m) { hints.before.push([m[1]!, m[2]!]); continue; }
    m = line.match(WF_PATTERNS.arrangeOrder);
    if (m) { hints.order.push((m[1] ?? '').split(',').map((s) => s.trim()).filter(Boolean)); continue; }
    m = line.match(WF_PATTERNS.arrangeAlign);
    if (m) { hints.align.push((m[1] ?? '').split(',').map((s) => s.trim()).filter(Boolean)); continue; }
    m = line.match(WF_PATTERNS.arrangeSpacing);
    if (m) {
      hints.rankGap = parseInt(m[1]!);
      if (m[2]) hints.nodeGap = parseInt(m[2]);
      else hints.nodeGap = Math.round(parseInt(m[1]!) * 0.8);
      continue;
    }
    m = line.match(WF_PATTERNS.arrangeQuality);
    if (m) { hints.quality = (m[1]! as 'fast' | 'tidy'); continue; }

    // lane end
    if (WF_PATTERNS.laneEnd.test(line)) {
      if (!inLane) {
        diagnostics.push(diag(lineNumber, ErrorCodes.DV0001, 'error', '`end lane` without an open lane.'));
      } else {
        inLane = false;
        openLaneId = undefined;
      }
      continue;
    }

    // lane start
    m = line.match(WF_PATTERNS.laneStart);
    if (m) {
      if (inLane) {
        diagnostics.push(diag(lineNumber, ErrorCodes.DV0001, 'error', 'Nested lanes are not allowed.'));
        continue;
      }
      const raw = m[1] ?? '';
      let label = raw;
      let fill: string | undefined;
      const tokens = raw.split(/\s+/);
      const labelParts: string[] = [];
      for (const tok of tokens) {
        if (tok.startsWith('#')) { const c = resolveColor(tok); if (c) fill = c; else labelParts.push(tok); }
        else labelParts.push(tok);
      }
      label = nl(labelParts.join(' ').trim());
      const id = `lane${laneOrder}`;
      lanes.push({ id, label, fill, order: laneOrder });
      openLaneId = id;
      inLane = true;
      laneOrder++;
      continue;
    }

    // note across (inline) — not supported in v1; degrade to right with warning
    m = line.match(WF_PATTERNS.noteAcross);
    if (m) {
      diagnostics.push(diag(lineNumber, ErrorCodes.DV0001, 'warning', '`note across` is not supported in workflow; rendering as `note right`.'));
      // No target node — attach to the last declared node if any.
      const last = nodeOrder[nodeOrder.length - 1];
      if (last) notes.push({ nodeId: last, position: 'right', text: nl((m[1] ?? '').trim()), lineNumber });
      continue;
    }

    // note over (inline) — not supported; warn + degrade to right
    m = line.match(WF_PATTERNS.noteOverInline);
    if (m) {
      diagnostics.push(diag(lineNumber, ErrorCodes.DV0001, 'warning', '`note over` is not supported in workflow; rendering as `note right`.'));
      const tgt = (m[1] ?? '').split(',')[0]!.trim();
      if (tgt) { getOrCreateNode(tgt, lineNumber); notes.push({ nodeId: tgt, position: 'right', text: nl((m[2] ?? '').trim()), lineNumber }); }
      continue;
    }

    // note left/right (inline)
    m = line.match(WF_PATTERNS.noteInline);
    if (m) {
      const position = (m[1] ?? 'right').toLowerCase() as 'left' | 'right';
      const nodeId = (m[2] ?? '').trim();
      getOrCreateNode(nodeId, lineNumber);
      notes.push({ nodeId, position, text: nl((m[3] ?? '').trim()), lineNumber });
      continue;
    }

    // multiline note left/right
    m = line.match(WF_PATTERNS.noteMultiline);
    if (m) {
      inMultilineNote = true;
      mlPosition = (m[1] ?? 'right').toLowerCase() as 'left' | 'right';
      mlNodeId = (m[2] ?? '').trim();
      getOrCreateNode(mlNodeId, lineNumber);
      mlLineNumber = lineNumber;
      continue;
    }

    // multiline note over — degrade to right
    m = line.match(WF_PATTERNS.noteMultilineOver);
    if (m) {
      diagnostics.push(diag(lineNumber, ErrorCodes.DV0001, 'warning', '`note over` is not supported in workflow; rendering as `note right`.'));
      inMultilineNote = true;
      mlPosition = 'right';
      mlNodeId = (m[1] ?? '').split(',')[0]!.trim();
      getOrCreateNode(mlNodeId, lineNumber);
      mlLineNumber = lineNumber;
      continue;
    }

    // edge
    m = line.match(WF_PATTERNS.edge);
    if (m) {
      const fromRaw = (m[1] ?? '').trim();
      const arrow = (m[2] ?? '->').trim();
      const toRaw = (m[3] ?? '').trim();
      let label = (m[4] ?? '').trim();
      // implicit node creation + DV1001 warning
      if (!nodes.has(fromRaw)) {
        diagnostics.push(diag(lineNumber, ErrorCodes.DV1001, 'warning', `Edge references undeclared node "${fromRaw}"; auto-created as a task.`));
        getOrCreateNode(fromRaw, lineNumber, 'task');
      }
      if (!nodes.has(toRaw)) {
        diagnostics.push(diag(lineNumber, ErrorCodes.DV1001, 'warning', `Edge references undeclared node "${toRaw}"; auto-created as a task.`));
        getOrCreateNode(toRaw, lineNumber, 'task');
      }
      const { arrowType, arrowHead, bidirectional } = parseArrow(arrow);
      let style: ElementStyle | undefined;
      if (label) {
        const { cleanText, style: s } = parseElementStyle(label);
        label = nl(cleanText);
        style = s;
      }
      let effectiveHead: 'filled' | 'cross' = 'filled';
      let effectiveType: 'solid' | 'dashed' = arrowType;
      if (arrowHead === 'cross') effectiveHead = 'cross';
      if (bidirectional) {
        diagnostics.push(diag(lineNumber, ErrorCodes.DV0001, 'warning', '`<->` is meaningless in a flowchart; rendering as `->`.'));
        effectiveType = arrowType;
      }
      edges.push({ from: fromRaw, to: toRaw, label: label || undefined, arrowType: effectiveType, arrowHead: effectiveHead, style, lineNumber });
      continue;
    }

    // node declaration
    m = line.match(WF_PATTERNS.node);
    if (m) {
      const kind = (m[1] ?? 'task').toLowerCase() as WfNodeKind;
      const rawName = (m[2] ?? '').trim();
      const alias = m[3] ? cleanName(m[3]) : undefined;
      const { name: stripped, fill, border } = stripNodeStyle(rawName);
      const name = cleanName(stripped);
      const id = alias ?? name;
      nodes.set(id, { id, name, kind, fill, border, laneId: openLaneId, lineNumber });
      if (!nodeOrder.includes(id)) nodeOrder.push(id);
      continue;
    }

    // unknown
    const firstToken = (line.trim().split(/\s+/)[0] || '').replace(/[^A-Za-z_]/g, '');
    const hint = firstToken ? suggestKeyword(firstToken, WORKFLOW_KEYWORDS) : undefined;
    const message = `Unknown syntax: "${line.trim()}"`;
    diagnostics.push(diag(lineNumber, ErrorCodes.DV0001, 'error', message, hint ? `did you mean "${hint}"?` : undefined));
  }

  if (inMultilineNote) {
    // auto-close an unterminated multiline note
    notes.push({ nodeId: mlNodeId, position: mlPosition, text: mlLines.join('\n'), lineNumber: mlLineNumber });
  }
  if (inLane) {
    diagnostics.push(diag(lines.length, ErrorCodes.DV0001, 'warning', '`lane` block was not closed; auto-closed at end of file.'));
  }

  // Validate arrange hints: unknown ids → DV4002 (dropped), cyclic before → DV4001 (later loses).
  validateHints(hints, nodeOrder, diagnostics);

  // Validation warnings that need graph info: DV1002, DV1003, DV1004.
  validateGraph(nodes, nodeOrder, edges, diagnostics);

  return {
    title,
    direction,
    themeName,
    nodes: nodeOrder.map((id) => nodes.get(id)!).filter(Boolean),
    edges,
    lanes,
    notes,
    hints,
    diagnostics,
  };
}

/** Validate arrange hints against the declared node ids. */
function validateHints(
  hints: WfArrangeHints,
  nodeIds: string[],
  diagnostics: Diagnostic[],
): void {
  const known = new Set(nodeIds);

  // sameRank
  hints.sameRank = hints.sameRank.filter((g) => {
    const bad = g.filter((id) => !known.has(id));
    if (bad.length) {
      diagnostics.push(diag(0, ErrorCodes.DV4002, 'warning', `arrange rank same: unknown id(s) ${bad.map((b) => `"${b}"`).join(', ')} — constraint dropped.`));
      return false;
    }
    return true;
  });

  // order
  hints.order = hints.order.filter((g) => {
    const bad = g.filter((id) => !known.has(id));
    if (bad.length) {
      diagnostics.push(diag(0, ErrorCodes.DV4002, 'warning', `arrange order: unknown id(s) ${bad.map((b) => `"${b}"`).join(', ')} — constraint dropped.`));
      return false;
    }
    return true;
  });

  // align
  hints.align = hints.align.filter((g) => {
    const bad = g.filter((id) => !known.has(id));
    if (bad.length) {
      diagnostics.push(diag(0, ErrorCodes.DV4002, 'warning', `arrange align: unknown id(s) ${bad.map((b) => `"${b}"`).join(', ')} — constraint dropped.`));
      return false;
    }
    return true;
  });

  // before — drop unknown ids, detect cycles (later line loses)
  const beforeSeen = new Set<string>();
  const accepted: [string, string][] = [];
  for (const [a, b] of hints.before) {
    if (!known.has(a) || !known.has(b)) {
      diagnostics.push(diag(0, ErrorCodes.DV4002, 'warning', `arrange before: unknown id "${!known.has(a) ? a : b}" — constraint dropped.`));
      continue;
    }
    const key = `${a}->${b}`;
    if (beforeSeen.has(key)) continue; // dedupe
    beforeSeen.add(key);
    accepted.push([a, b]);
  }
  // Cycle detection: build graph, find cycle; the last edge that closes a cycle loses.
  {
    const adj = new Map<string, Set<string>>();
    nodeIds.forEach((id) => adj.set(id, new Set()));
    for (const [a, b] of accepted) adj.get(a)!.add(b);
    const final: [string, string][] = [];
    for (const [a, b] of accepted) {
      adj.get(a)!.delete(b);
      // cycle from b back to a?
      if (reachable(b, a, adj)) {
        diagnostics.push(diag(0, ErrorCodes.DV4001, 'warning', `arrange before ${a} ${b}: contradicts earlier constraints — the later line loses.`));
        // leave this edge out (don't re-add)
      } else {
        adj.get(a)!.add(b);
        final.push([a, b]);
      }
    }
    hints.before = final;
  }
}

function reachable(from: string, to: string, adj: Map<string, Set<string>>): boolean {
  if (from === to) return true;
  const seen = new Set<string>();
  const stack = [from];
  while (stack.length) {
    const n = stack.pop()!;
    if (seen.has(n)) continue;
    seen.add(n);
    for (const x of adj.get(n) ?? []) {
      if (x === to) return true;
      stack.push(x);
    }
  }
  return false;
}

/** Graph-level validation warnings (DV1002/DV1003/DV1004). */
function validateGraph(
  nodes: Map<string, WfNode>,
  nodeOrder: string[],
  edges: WfEdge[],
  diagnostics: Diagnostic[],
): void {
  // DV1002: decision with >1 unlabeled outgoing edge
  for (const id of nodeOrder) {
    const n = nodes.get(id)!;
    if (n.kind !== 'decision') continue;
    const outs = edges.filter((e) => e.from === id);
    if (outs.length > 1) {
      const unlabeled = outs.filter((e) => !e.label);
      if (unlabeled.length > 1) {
        diagnostics.push(diag(n.lineNumber, ErrorCodes.DV1002, 'warning', `Decision "${n.name}" has ${unlabeled.length} unlabeled outgoing edges; branch labels should distinguish them.`));
      }
    }
  }

  // DV1004: start with inbound / stop with outbound (suspicious)
  const starts = nodeOrder.filter((id) => nodes.get(id)!.kind === 'start');
  const stops = nodeOrder.filter((id) => nodes.get(id)!.kind === 'stop');
  for (const s of starts) {
    if (edges.some((e) => e.to === s)) {
      diagnostics.push(diag(nodes.get(s)!.lineNumber, ErrorCodes.DV1004, 'warning', `Start node "${nodes.get(s)!.name}" has an inbound edge.`));
    }
  }
  for (const s of stops) {
    if (edges.some((e) => e.from === s)) {
      diagnostics.push(diag(nodes.get(s)!.lineNumber, ErrorCodes.DV1004, 'warning', `Stop node "${nodes.get(s)!.name}" has an outbound edge.`));
    }
  }

  // DV1003: unreachable node (no start exists → skip; else BFS from all starts)
  if (starts.length === 0) return;
  const adj = new Map<string, string[]>();
  nodeOrder.forEach((id) => adj.set(id, []));
  for (const e of edges) if (adj.has(e.from)) adj.get(e.from)!.push(e.to);
  const seen = new Set<string>(starts);
  const stack = [...starts];
  while (stack.length) {
    const n = stack.pop()!;
    for (const x of adj.get(n) ?? []) if (!seen.has(x)) { seen.add(x); stack.push(x); }
  }
  for (const id of nodeOrder) {
    const n = nodes.get(id)!;
    if (n.kind === 'start') continue;
    if (!seen.has(id)) {
      diagnostics.push(diag(n.lineNumber, ErrorCodes.DV1003, 'warning', `Node "${n.name}" is unreachable from any start node.`));
    }
  }
}