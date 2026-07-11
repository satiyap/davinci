import type {
  ParseResult,
  ParseError,
  DiagramElement,
  Participant,
  Message,
  Activation,
  Note,
  FragmentStart,
  FragmentElse,
  FragmentEnd,
  Title,
  ParticipantDeclaration,
  ParticipantType,
  BoxStart,
  BoxEnd,
  Reference,
  Create,
  Destroy,
  Divider,
  Space,
  Delay,
  Autonumber,
  AutoActivate,
  ParticipantGroupStart,
  ParticipantGroupEnd,
  FrameStart,
  FrameEnd,
  BottomParticipants,
} from '../types';
import {
  nl,
  cleanName,
  resolveColor,
  parseStyleTokens,
  parseArrow,
  parseElementStyle,
} from '../core/lexer';
import { diag, ErrorCodes, suggestKeyword } from '../core/diagnostics';

// Regex patterns for parsing
const PATTERNS = {
  comment: /^\s*#/,
  empty: /^\s*$/,
  title: /^\s*title\s*:?\s+(.+)$/i,
  participantGeneric: /^\s*(participant|actor|boundary|control|entity|database|collections|queue|rparticipant)\s+(.+?)(?:\s+as\s+(.+))?$/i,
  // Extended message: captures all arrow variations including o->, ->o, <->, -x, x-, ->> etc.
  message: /^\s*(.+?)\s*([ox]?<?--?>?>?[ox]?|[ox]?<?--?x)\s*(.+?)\s*:\s*(.*)$/,
  activate: /^\s*activate\s+(.+)$/i,
  deactivate: /^\s*deactivate\s+(.+)$/i,
  noteLeft: /^\s*(note|box|abox|rbox)\s+left\s+of\s+(.+?)\s*:\s*(.+)$/i,
  noteRight: /^\s*(note|box|abox|rbox)\s+right\s+of\s+(.+?)\s*:\s*(.+)$/i,
  noteOver: /^\s*(note|box|abox|rbox)\s+over\s+(.+?)\s*:\s*(.+)$/i,
  noteAcross: /^\s*note\s+across\s*:\s*(.+)$/i,
  noteMultilineLeft: /^\s*(note|box|abox|rbox)\s+left\s+of\s+(.+?)\s*$/i,
  noteMultilineRight: /^\s*(note|box|abox|rbox)\s+right\s+of\s+(.+?)\s*$/i,
  noteMultilineOver: /^\s*(note|box|abox|rbox)\s+over\s+(.+?)\s*$/i,
  noteMultilineAcross: /^\s*note\s+across\s*$/i,
  endNote: /^\s*end\s*note\s*$/i,
  fragmentStart: /^\s*(alt|opt|loop|par|break|critical|ref|seq|strict|neg|ignore|consider|assert|region|group|expandable[+-]?)(?:\s+(.*))?\s*$/i,
  fragmentElse: /^\s*(else|and)\s*(.*)$/i,
  fragmentEnd: /^\s*end\s*$/i,
  boxStart: /^\s*(?:box|rect)\s*(?:"([^"]*)")?\s*(#[a-fA-F0-9]{3,8})?\s*$/i,
  boxEnd: /^\s*end\s*box\s*$/i,
  reference: /^\s*ref\s+over\s+(.+?)\s*:\s*(.+)$/i,
  create: /^\s*create\s+(participant|actor|boundary|control|entity|database|collections|queue|rparticipant)?\s*(.+?)(?:\s+as\s+(.+))?\s*$/i,
  destroy: /^\s*destroy\s+(.+)$/i,
  divider: /^\s*divider\s*(?::\s*(.*))?$/i,
  dividerDelay: /^\s*divider\s+delay\s*(?:with\s+height\s+(\d+))?\s*(?::\s*(.*))?$/i,
  dividerTear: /^\s*divider\s+tear\s*(?:with\s+height\s+(\d+))?\s*(?::\s*(.*))?$/i,
  dividerLine: /^\s*==\s*(.+?)\s*==\s*$/,
  space: /^\s*\bspace\b\s*$/i,
  spaceN: /^\s*\bspace\s+(-?\d+)(px)?\b\s*$/i,
  delay: /^\s*\.\.\.\s*(.*)$/,
  autonumber: /^\s*autonumber\s*$/i,
  autonumberOff: /^\s*autonumber\s+off\s*$/i,
  autonumberResume: /^\s*autonumber\s+resume\s*$/i,
  autonumberStart: /^\s*autonumber\s+(\d+)\s*$/i,
  autonumberStartInc: /^\s*autonumber\s+(\d+)\s+(\d+)\s*$/i,
  autoactivate: /^\s*autoactivate\s+(on|off)\s*$/i,
  participantGroupStart: /^\s*(?:participantgroup|group)\s+(.*?)\s*$/i,
  participantGroupEnd: /^\s*end\s*(?:participantgroup|group)\s*$/i,
  frameStart: /^\s*frame\s*(?:"([^"]*)")?\s*(#[a-fA-F0-9]{3,8})?\s*$/i,
  frameEnd: /^\s*end\s*frame\s*$/i,
  bottomParticipants: /^\s*bottomparticipants\s+(true|false)\s*$/i,
  participantSpacing: /^\s*participantspacing\s+(.+?)\s*$/i,
};

/** First-token keywords known to the sequence parser — used for "did you mean" hints. */
const SEQUENCE_KEYWORDS = [
  'participant','actor','boundary','control','entity','database','collections','queue','rparticipant',
  'note','box','abox','rbox','rect','over','left','right','across',
  'alt','opt','loop','par','break','critical','ref','seq','strict','neg','ignore','consider','assert','region','group','expandable',
  'else','and','end','activate','deactivate','create','destroy',
  'divider','space','delay','autonumber','autoactivate',
  'participantgroup','frame','bottomparticipants','participantspacing',
  'lifelinestyle','activecolor','participantstyle','messagestyle',
  'layer','layerstyle','theme','title','diagram',
];

export function parse(input: string): ParseResult {
  const lines = input.split('\n');
  const participants: Map<string, Participant> = new Map();
  const elements: DiagramElement[] = [];
  const errors: ParseError[] = [];
  const diagnostics: import('../types').Diagnostic[] = [];
  let title: string | undefined;
  const participantOrder: string[] = [];
  let hasBottomParticipants = false;
  let participantSpacing: import('../types').ParseResult['participantSpacing'];
  let lifelineStyle: import('../types').LifelineStyle | undefined;
  const lifelineStyles = new Map<string, import('../types').LifelineStyle>();
  let activeStyle: import('../types').ActiveStyle | undefined;
  const activeStyles = new Map<string, import('../types').ActiveStyle>();
  let participantLayers: Map<string, string> | undefined;
  let layerStyles: Record<string, import('../types').LayerStyle> | undefined;
  let participantStyle: import('../types').ParseResult['participantStyle'];
  let messageStyle: import('../types').ParseResult['messageStyle'];
  let themeName: string | undefined;

  // Multiline note tracking
  let inMultilineNote = false;
  let openGroupCount = 0;
  let multilineNoteLines: string[] = [];
  let multilineNotePosition: 'left' | 'right' | 'over' | 'across' = 'over';
  let multilineNoteParticipants: string[] = [];
  let multilineNoteLineNumber = 0;
  let multilineNoteShape: 'note' | 'box' | 'abox' | 'rbox' = 'note';

  const getOrCreateParticipant = (name: string): string => {
    const cleanedName = cleanName(name);
    if (!participants.has(cleanedName)) {
      participants.set(cleanedName, {
        id: cleanedName,
        name: cleanedName,
        type: 'participant',
      });
      participantOrder.push(cleanedName);
    }
    return cleanedName;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const lineNumber = i + 1;

    // Handle multiline note content
    if (inMultilineNote) {
      if (PATTERNS.endNote.test(line)) {
        elements.push({
          type: 'note',
          position: multilineNotePosition,
          participants: multilineNoteParticipants,
          text: multilineNoteLines.join('\n'),
          noteShape: multilineNoteShape,
          lineNumber: multilineNoteLineNumber,
        } as Note);
        inMultilineNote = false;
        multilineNoteLines = [];
      } else {
        multilineNoteLines.push(line.trim());
      }
      continue;
    }

    if (PATTERNS.comment.test(line) || PATTERNS.empty.test(line)) {
      continue;
    }

    let match: RegExpMatchArray | null;

    // Title
    match = line.match(PATTERNS.title);
    if (match) {
      title = nl((match[1] ?? '').trim());
      elements.push({ type: 'title', text: title, lineNumber } as Title);
      continue;
    }

    // Theme selection
    match = line.match(/^\s*theme\s+(\S+)\s*$/i);
    if (match) {
      themeName = match[1]!.toLowerCase();
      continue;
    }

    // Bottom participants
    match = line.match(PATTERNS.bottomParticipants);
    if (match) {
      hasBottomParticipants = (match[1] ?? '').toLowerCase() === 'true';
      elements.push({ type: 'bottom_participants', lineNumber } as BottomParticipants);
      continue;
    }

    // Participant spacing: participantspacing [min|abs;]N
    match = line.match(PATTERNS.participantSpacing);
    if (match) {
      const raw = match[1] ?? '';
      const parts = raw.split(';');
      if (parts.length === 2) {
        const mode = parts[0]!.toLowerCase() === 'abs' ? 'abs' as const : 'min' as const;
        participantSpacing = { mode, value: parseInt(parts[1]!) };
      } else {
        participantSpacing = { mode: 'min', value: parseInt(parts[0]!) };
      }
      continue;
    }

    // Lifeline style: lifelinestyle [participant] #color;width;solid|dashed|dotted
    match = line.match(/^\s*lifelinestyle\s+(?:([A-Za-z_]\w*)\s+)?(.*?)\s*$/i);
    if (match) {
      const style = parseStyleTokens(match[2] ?? '');
      if (match[1]) {
        getOrCreateParticipant(match[1]);
        lifelineStyles.set(match[1], style);
      } else {
        lifelineStyle = style;
      }
      continue;
    }

    // Active color: activecolor [participant] #fill [#borderColor;width;dash]
    match = line.match(/^\s*activecolor\s+(?:([A-Za-z_]\w*)\s+)?(.*?)\s*$/i);
    if (match) {
      const parts = (match[2] ?? '').split(/\s+/);
      const style: import('../types').ActiveStyle = {};
      if (parts[0]) { const c = resolveColor(parts[0]); if (c) style.fill = c; }
      if (parts[1]) style.border = parseStyleTokens(parts[1]);
      if (match[1]) {
        getOrCreateParticipant(match[1]);
        activeStyles.set(match[1], style);
      } else {
        activeStyle = style;
      }
      continue;
    }

    // participantstyle #fill #borderColor;width;dash
    match = line.match(/^\s*participantstyle\s+(.*?)\s*$/i);
    if (match) {
      const parts = (match[1] ?? '').split(/\s+/);
      const ps: NonNullable<typeof participantStyle> = {};
      if (parts[0]) { const c = resolveColor(parts[0]); if (c) ps.fill = c; }
      if (parts[1]) ps.border = parseStyleTokens(parts[1]);
      participantStyle = ps;
      continue;
    }

    // messagestyle #color;width;dash
    match = line.match(/^\s*messagestyle\s+(.*?)\s*$/i);
    if (match) {
      messageStyle = parseStyleTokens(match[1] ?? '');
      continue;
    }

    // Layer assignment: layer layerName Participant1, Participant2, ...
    match = line.match(/^\s*layer\s+([A-Za-z_]\w*)\s+(.+?)\s*$/i);
    if (match) {
      const layerName = match[1]!.toLowerCase();
      const pids = match[2]!.split(',').map(s => s.trim()).filter(Boolean);
      if (!participantLayers) participantLayers = new Map();
      for (const pid of pids) {
        getOrCreateParticipant(pid);
        participantLayers.set(pid, layerName);
      }
      continue;
    }

    // Layer style: layerstyle "Label" as id #primary #background  OR  layerstyle id #primary #background
    match = line.match(/^\s*layerstyle\s+(?:"([^"]+)"\s+as\s+)?([A-Za-z_]\w*)\s+(#[a-fA-F0-9]{3,8})\s+(#[a-fA-F0-9]{3,8})\s*$/i);
    if (match) {
      if (!layerStyles) layerStyles = {};
      const label = match[1] || undefined;
      layerStyles[match[2]!.toLowerCase()] = { primary: match[3]!, background: match[4]!, label };
      continue;
    }

    // Autoactivate
    match = line.match(PATTERNS.autoactivate);
    if (match) {
      elements.push({ type: 'autoactivate', enabled: (match[1] ?? '').toLowerCase() === 'on', lineNumber } as AutoActivate);
      continue;
    }

    // Autonumber variations (check specific patterns before generic)
    match = line.match(PATTERNS.autonumberOff);
    if (match) {
      elements.push({ type: 'autonumber', enabled: false, lineNumber } as Autonumber);
      continue;
    }
    match = line.match(PATTERNS.autonumberResume);
    if (match) {
      elements.push({ type: 'autonumber', enabled: true, resume: true, lineNumber } as Autonumber);
      continue;
    }
    match = line.match(PATTERNS.autonumberStartInc);
    if (match) {
      elements.push({ type: 'autonumber', enabled: true, start: parseInt(match[1]!), increment: parseInt(match[2]!), lineNumber } as Autonumber);
      continue;
    }
    match = line.match(PATTERNS.autonumberStart);
    if (match) {
      elements.push({ type: 'autonumber', enabled: true, start: parseInt(match[1]!), lineNumber } as Autonumber);
      continue;
    }
    if (PATTERNS.autonumber.test(line)) {
      elements.push({ type: 'autonumber', enabled: true, lineNumber } as Autonumber);
      continue;
    }

    // Divider tear (must be before delay and plain)
    match = line.match(PATTERNS.dividerTear);
    if (match) {
      elements.push({ type: 'divider', dividerType: 'tear', height: match[1] ? parseInt(match[1]) : undefined, text: nl((match[2] ?? '').trim()), lineNumber } as Divider);
      continue;
    }

    // Divider delay
    match = line.match(PATTERNS.dividerDelay);
    if (match) {
      elements.push({ type: 'divider', dividerType: 'delay', height: match[1] ? parseInt(match[1]) : undefined, text: nl((match[2] ?? '').trim()), lineNumber } as Divider);
      continue;
    }

    // Divider plain (keyword)
    match = line.match(PATTERNS.divider);
    if (match) {
      elements.push({ type: 'divider', dividerType: 'line', text: nl((match[1] ?? '').trim()), lineNumber } as Divider);
      continue;
    }

    // Divider line (== text ==)
    match = line.match(PATTERNS.dividerLine);
    if (match) {
      elements.push({ type: 'divider', dividerType: 'line', text: nl((match[1] ?? '').trim()), lineNumber } as Divider);
      continue;
    }

    // Space with pixels
    match = line.match(PATTERNS.spaceN);
    if (match) {
      const pixels = match[2] ? parseInt(match[1]!) : parseInt(match[1]!) * 45;
      elements.push({ type: 'space', pixels, lineNumber } as Space);
      continue;
    }

    // Default space
    if (PATTERNS.space.test(line)) {
      elements.push({ type: 'space', pixels: 30, lineNumber } as Space);
      continue;
    }

    // Delay
    match = line.match(PATTERNS.delay);
    if (match) {
      elements.push({ type: 'delay', text: nl(match[1]?.trim() || ''), lineNumber } as Delay);
      continue;
    }

    // Box end (must be before fragment end)
    if (PATTERNS.boxEnd.test(line)) {
      elements.push({ type: 'box_end', lineNumber } as BoxEnd);
      continue;
    }

    // Participant group end (must be before fragment end)
    if (PATTERNS.participantGroupEnd.test(line) || (/^\s*end\s*$/i.test(line) && openGroupCount > 0)) {
      openGroupCount--;
      elements.push({ type: 'participant_group_end', lineNumber } as ParticipantGroupEnd);
      continue;
    }

    // Frame end (must be before fragment end)
    if (PATTERNS.frameEnd.test(line)) {
      elements.push({ type: 'frame_end', lineNumber } as FrameEnd);
      continue;
    }

    // Box start
    match = line.match(PATTERNS.boxStart);
    if (match) {
      elements.push({ type: 'box_start', title: match[1] || undefined, color: match[2] || undefined, lineNumber } as BoxStart);
      continue;
    }

    // Participant group start
    match = line.match(PATTERNS.participantGroupStart);
    if (match) {
      const raw = match[1] ?? '';
      // Tokens: [#fill] [#borderColor;width;dash] [Name...]
      const tokens = raw.split(/\s+/);
      let fill: string | undefined;
      let border: import('../types').LifelineStyle | undefined;
      const labelParts: string[] = [];
      for (const tok of tokens) {
        if (tok.startsWith('#') || tok.startsWith(';')) {
          if (tok.includes(';')) { border = parseStyleTokens(tok); }
          else if (!fill) { const c = resolveColor(tok); if (c) fill = c; else labelParts.push(tok); }
          else { border = parseStyleTokens(tok); }
        } else {
          labelParts.push(tok);
        }
      }
      elements.push({ type: 'participant_group_start', label: nl(labelParts.join(' ')), color: fill, border, lineNumber } as ParticipantGroupStart);
      openGroupCount++;
      continue;
    }

    // Frame start
    match = line.match(PATTERNS.frameStart);
    if (match) {
      elements.push({ type: 'frame_start', title: match[1] || '', color: match[2] || undefined, lineNumber } as FrameStart);
      continue;
    }

    // Reference
    match = line.match(PATTERNS.reference);
    if (match) {
      const refParticipants = (match[1] ?? '').split(',').map(p => getOrCreateParticipant(p.trim()));
      elements.push({ type: 'reference', participants: refParticipants, text: (match[2] ?? '').trim(), lineNumber } as Reference);
      continue;
    }

    // Create
    match = line.match(PATTERNS.create);
    if (match) {
      const pType = (match[1] ?? 'participant').toLowerCase() as ParticipantType;
      const name = cleanName(match[2] ?? '');
      const alias = match[3] ? cleanName(match[3]) : undefined;
      const id = alias || name;
      if (!participants.has(id)) {
        participantOrder.push(id);
      }
      participants.set(id, { id, name, alias, type: pType });
      elements.push({ type: 'create', participantType: pType, name, alias, lineNumber } as Create);
      continue;
    }

    // Destroy
    match = line.match(PATTERNS.destroy);
    if (match) {
      const participant = getOrCreateParticipant(match[1] ?? '');
      elements.push({ type: 'destroy', participant, lineNumber } as Destroy);
      continue;
    }

    // Participant declaration
    match = line.match(PATTERNS.participantGeneric);
    if (match) {
      const participantType = (match[1] ?? 'participant').toLowerCase() as ParticipantType;
      let rawName = (match[2] ?? '').trim();
      const alias = match[3] ? cleanName(match[3]) : undefined;

      // Extract style tokens (#fill #border;width;dash or ;width;dash) from end of name
      let fill: string | undefined;
      let border: { color?: string; width?: number; dash?: string } | undefined;
      const colorTokens = rawName.match(/\s+(#\S+|\;\S+)/g);
      if (colorTokens) {
        for (const tok of colorTokens) {
          const t = tok.trim();
          rawName = rawName.replace(t, '').trim();
          if (t.startsWith(';')) { border = parseStyleTokens(t); }
          else if (t.includes(';')) { border = parseStyleTokens(t); }
          else if (!fill) { fill = resolveColor(t); }
          else { border = parseStyleTokens(t); }
        }
      }

      const name = cleanName(rawName);
      const id = alias || name;
      if (!participants.has(id)) {
        participantOrder.push(id);
      }
      participants.set(id, { id, name, alias, type: participantType, fill, border });
      const p = participants.get(id);
      if (p) {
        elements.push({ type: 'participant_declaration', participant: p, lineNumber } as ParticipantDeclaration);
      }
      continue;
    }

    // Note across (inline)
    match = line.match(PATTERNS.noteAcross);
    if (match) {
      elements.push({ type: 'note', position: 'across', participants: [], text: nl((match[1] ?? '').trim()), lineNumber } as Note);
      continue;
    }

    // Multiline note across
    if (PATTERNS.noteMultilineAcross.test(line)) {
      inMultilineNote = true;
      multilineNotePosition = 'across';
      multilineNoteParticipants = [];
      multilineNoteLineNumber = lineNumber;
      continue;
    }

    // Note left (inline)
    match = line.match(PATTERNS.noteLeft);
    if (match) {
      const participant = getOrCreateParticipant(match[2] ?? '');
      elements.push({ type: 'note', position: 'left', participants: [participant], text: nl((match[3] ?? '').trim()), noteShape: (match[1] ?? 'note').toLowerCase() as Note['noteShape'], lineNumber } as Note);
      continue;
    }

    // Note right (inline)
    match = line.match(PATTERNS.noteRight);
    if (match) {
      const participant = getOrCreateParticipant(match[2] ?? '');
      elements.push({ type: 'note', position: 'right', participants: [participant], text: nl((match[3] ?? '').trim()), noteShape: (match[1] ?? 'note').toLowerCase() as Note['noteShape'], lineNumber } as Note);
      continue;
    }

    // Note over (inline)
    match = line.match(PATTERNS.noteOver);
    if (match) {
      const participantNames = (match[2] ?? '').split(',').map(p => getOrCreateParticipant(p.trim()));
      elements.push({ type: 'note', position: 'over', participants: participantNames, text: nl((match[3] ?? '').trim()), noteShape: (match[1] ?? 'note').toLowerCase() as Note['noteShape'], lineNumber } as Note);
      continue;
    }

    // Multiline note left
    match = line.match(PATTERNS.noteMultilineLeft);
    if (match) {
      inMultilineNote = true;
      multilineNotePosition = 'left';
      multilineNoteParticipants = [getOrCreateParticipant(match[2] ?? '')];
      multilineNoteShape = (match[1] ?? 'note').toLowerCase() as Note['noteShape'] ?? 'note';
      multilineNoteLineNumber = lineNumber;
      continue;
    }

    // Multiline note right
    match = line.match(PATTERNS.noteMultilineRight);
    if (match) {
      inMultilineNote = true;
      multilineNotePosition = 'right';
      multilineNoteParticipants = [getOrCreateParticipant(match[2] ?? '')];
      multilineNoteShape = (match[1] ?? 'note').toLowerCase() as Note['noteShape'] ?? 'note';
      multilineNoteLineNumber = lineNumber;
      continue;
    }

    // Multiline note over
    match = line.match(PATTERNS.noteMultilineOver);
    if (match) {
      inMultilineNote = true;
      multilineNotePosition = 'over';
      multilineNoteParticipants = (match[2] ?? '').split(',').map(p => getOrCreateParticipant(p.trim()));
      multilineNoteShape = (match[1] ?? 'note').toLowerCase() as Note['noteShape'] ?? 'note';
      multilineNoteLineNumber = lineNumber;
      continue;
    }

    // Message (extended with activation suffixes and style)
    match = line.match(PATTERNS.message);
    if (match) {
      let fromRaw = (match[1] ?? '').trim();
      const arrow = match[2] ?? '->';
      let toRaw = (match[3] ?? '').trim();
      let text = (match[4] ?? '').trim();

      // Parse delay from arrowhead side only: toRaw for right-pointing, fromRaw for left-pointing
      const isLeftArrow = arrow.startsWith('<') || arrow.startsWith('x') || arrow.startsWith('X');
      let delay: number | undefined;
      if (isLeftArrow) {
        const delayMatch = fromRaw.match(/^(.+?)\((\d+)\)$/);
        if (delayMatch) {
          delay = parseInt(delayMatch[2]!);
          fromRaw = delayMatch[1]!.trim();
        }
      } else {
        const delayMatch = toRaw.match(/^\((\d+)\)(.+)$/);
        if (delayMatch) {
          delay = parseInt(delayMatch[1]!);
          toRaw = delayMatch[2]!.trim();
        }
      }

      // Parse element style from text
      const { cleanText, style } = parseElementStyle(text);
      text = nl(cleanText);

      const from = getOrCreateParticipant(fromRaw);
      const to = getOrCreateParticipant(toRaw);
      const { arrowType, arrowHead, bidirectional, startMarker } = parseArrow(arrow);

      // Left-pointing arrow (<-- or <- or x- or x--): swap from/to so arrow renders correctly
      const isLeftPointing = isLeftArrow && !bidirectional;
      const finalArrowHead = isLeftPointing && startMarker ? startMarker : arrowHead;
      const finalStartMarker = isLeftPointing && startMarker ? undefined : startMarker;

      elements.push({
        type: 'message', from: isLeftPointing ? to : from, to: isLeftPointing ? from : to, text, arrowType, arrowHead: finalArrowHead,
        bidirectional: bidirectional || undefined,
        startMarker: finalStartMarker,
        delay,
        style,
        lineNumber,
      } as Message);
      continue;
    }

    // Activate
    match = line.match(PATTERNS.activate);
    if (match) {
      elements.push({ type: 'activate', participant: getOrCreateParticipant(match[1] ?? ''), lineNumber } as Activation);
      continue;
    }

    // Deactivate
    match = line.match(PATTERNS.deactivate);
    if (match) {
      elements.push({ type: 'deactivate', participant: getOrCreateParticipant(match[1] ?? ''), lineNumber } as Activation);
      continue;
    }

    // Fragment start
    match = line.match(PATTERNS.fragmentStart);
    if (match) {
      let keyword = (match[1] ?? 'alt').toLowerCase().replace(/[+-]$/, '');
      const fragmentType = (keyword === 'expandable' ? 'group' : keyword) as FragmentStart['fragmentType'];
      elements.push({
        type: 'fragment_start',
        fragmentType,
        label: nl((match[2] ?? '').trim()),
        lineNumber,
      } as FragmentStart);
      continue;
    }

    // Fragment else/and
    match = line.match(PATTERNS.fragmentElse);
    if (match) {
      elements.push({
        type: 'fragment_else',
        fragmentType: (match[1] ?? 'else').toLowerCase() as FragmentElse['fragmentType'],
        label: nl((match[2] ?? '').trim()),
        lineNumber,
      } as FragmentElse);
      continue;
    }

    // Fragment end
    if (PATTERNS.fragmentEnd.test(line)) {
      elements.push({ type: 'fragment_end', lineNumber } as FragmentEnd);
      continue;
    }

    // Unknown line — emit a structured diagnostic with a "did you mean" hint.
    const firstToken = (line.trim().split(/\s+/)[0] || '').replace(/[^A-Za-z_]/g, '');
    const hint = firstToken ? suggestKeyword(firstToken, SEQUENCE_KEYWORDS) : undefined;
    const message = `Unknown syntax: "${line.trim()}"`;
    errors.push({ line: lineNumber, message });
    diagnostics.push(diag(lineNumber, ErrorCodes.DV0001, 'error', message, hint ? `did you mean "${hint}"?` : undefined));
  }

  const orderedParticipants = participantOrder
    .map(id => participants.get(id))
    .filter((p): p is Participant => p !== undefined);

  return {
    title,
    participants: orderedParticipants,
    elements,
    errors,
    diagnostics: diagnostics.length > 0 ? diagnostics : undefined,
    bottomParticipants: hasBottomParticipants || undefined,
    participantSpacing,
    lifelineStyle,
    lifelineStyles: lifelineStyles.size > 0 ? lifelineStyles : undefined,
    activeStyle,
    activeStyles: activeStyles.size > 0 ? activeStyles : undefined,
    participantLayers,
    layerStyles,
    themeName,
    participantStyle,
    messageStyle,
  };
}
