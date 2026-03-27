const PATTERNS = {
  comment: /^\s*#/,
  empty: /^\s*$/,
  title: /^\s*title\s*:?\s+(.+)$/i,
  participantGeneric: /^\s*(participant|actor|boundary|control|entity|database|collections|queue|rparticipant)\s+(.+?)(?:\s+as\s+(.+))?$/i,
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
  fragmentStart: /^\s*(alt|opt|loop|par|break|critical|ref|seq|strict|neg|ignore|consider|assert|region|group|expandable[+-]?)\s*(.*)$/i,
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

const CSS_COLORS = new Set(['black','silver','gray','white','maroon','red','purple','fuchsia','green','lime','olive','yellow','navy','blue','teal','aqua','orange','aliceblue','antiquewhite','aquamarine','azure','beige','bisque','blanchedalmond','blueviolet','brown','burlywood','cadetblue','chartreuse','chocolate','coral','cornflowerblue','cornsilk','crimson','cyan','darkblue','darkcyan','darkgoldenrod','darkgray','darkgreen','darkgrey','darkkhaki','darkmagenta','darkolivegreen','darkorange','darkorchid','darkred','darksalmon','darkseagreen','darkslateblue','darkslategray','darkslategrey','darkturquoise','darkviolet','deeppink','deepskyblue','dimgray','dimgrey','dodgerblue','firebrick','floralwhite','forestgreen','gainsboro','ghostwhite','gold','goldenrod','greenyellow','grey','honeydew','hotpink','indianred','indigo','ivory','khaki','lavender','lavenderblush','lawngreen','lemonchiffon','lightblue','lightcoral','lightcyan','lightgoldenrodyellow','lightgray','lightgreen','lightgrey','lightpink','lightsalmon','lightseagreen','lightskyblue','lightslategray','lightslategrey','lightsteelblue','lightyellow','limegreen','linen','magenta','mediumaquamarine','mediumblue','mediumorchid','mediumpurple','mediumseagreen','mediumslateblue','mediumspringgreen','mediumturquoise','mediumvioletred','midnightblue','mintcream','mistyrose','moccasin','navajowhite','oldlace','olivedrab','orangered','orchid','palegoldenrod','palegreen','paleturquoise','palevioletred','papayawhip','peachpuff','peru','pink','plum','powderblue','rosybrown','royalblue','saddlebrown','salmon','sandybrown','seagreen','seashell','sienna','skyblue','slateblue','slategray','slategrey','snow','springgreen','steelblue','tan','thistle','tomato','turquoise','violet','wheat','whitesmoke','yellowgreen']);

function resolveColor(raw) {
  if (!raw.startsWith('#')) return CSS_COLORS.has(raw.toLowerCase()) ? raw : undefined;
  if (raw.toLowerCase() === '#nofill') return 'none';
  if (/^#[0-9a-fA-F]{3,8}$/.test(raw)) return raw;
  const name = raw.slice(1).toLowerCase();
  return CSS_COLORS.has(name) ? name : undefined;
}

function parseStyleTokens(raw) {
  const result = {};
  for (const tok of raw.split(';').map(s => s.trim()).filter(Boolean)) {
    if (/^(solid|dashed|dotted)$/i.test(tok)) result.dash = tok.toLowerCase();
    else if (/^\d+$/.test(tok)) result.width = parseInt(tok);
    else { const c = resolveColor(tok); if (c) result.color = c; }
  }
  return result;
}

function parseArrow(arrow) {
  const bidirectional = arrow.startsWith('<') && arrow.endsWith('>');
  const isDashed = arrow.includes('--');
  const isOpen = arrow.includes('>>') || arrow.includes('<<');
  const isCross = arrow.endsWith('x') || arrow.endsWith('X');
  const isCircleEnd = arrow.endsWith('o') && !arrow.startsWith('o');
  const isCircleStart = arrow.startsWith('o');
  const isCrossStart = arrow.startsWith('x') || arrow.startsWith('X');
  const hasHead = arrow.endsWith('>') || arrow.startsWith('<') || isCross || isCircleEnd;

  let arrowHead = 'filled';
  if (isCross) arrowHead = 'cross';
  else if (isCircleEnd) arrowHead = 'circle';
  else if (isOpen) arrowHead = 'open';
  else if (!hasHead) arrowHead = 'none';

  let startMarker;
  if (isCircleStart) startMarker = 'circle';
  if (isCrossStart) startMarker = 'cross';

  return { arrowType: isDashed ? 'dashed' : 'solid', arrowHead, bidirectional, startMarker };
}

function parseElementStyle(text) {
  const styleMatch = text.match(/\s+(#(?:[a-fA-F0-9]{3,8}|[a-zA-Z]+))(?:\s|$)/);
  if (!styleMatch) return { cleanText: text };
  const colorStr = styleMatch[1];
  const cleanText = text.replace(styleMatch[0], ' ').trim();
  return { cleanText, style: { backgroundColor: colorStr } };
}

function cleanName(name) { return nl(name.replace(/^["']|["']$/g, '').trim()); }
function nl(text) { return text.replace(/\\n/g, '\n'); }

export function parse(input) {
  const lines = input.split('\n');
  const participants = new Map();
  const elements = [];
  const errors = [];
  let title;
  const participantOrder = [];
  let hasBottomParticipants = false;
  let participantSpacing;
  let lifelineStyle;
  const lifelineStyles = new Map();
  let activeStyle;
  const activeStyles = new Map();
  let participantLayers;
  let layerStyles;
  let participantStyle;
  let messageStyle;
  let themeName;

  let inMultilineNote = false;
  let openGroupCount = 0;
  let multilineNoteLines = [];
  let multilineNotePosition = 'over';
  let multilineNoteParticipants = [];
  let multilineNoteLineNumber = 0;
  let multilineNoteShape = 'note';

  const getOrCreateParticipant = (name) => {
    const cleanedName = cleanName(name);
    if (!participants.has(cleanedName)) {
      participants.set(cleanedName, { id: cleanedName, name: cleanedName, type: 'participant' });
      participantOrder.push(cleanedName);
    }
    return cleanedName;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const lineNumber = i + 1;

    if (inMultilineNote) {
      if (PATTERNS.endNote.test(line)) {
        elements.push({ type: 'note', position: multilineNotePosition, participants: multilineNoteParticipants, text: multilineNoteLines.join('\n'), noteShape: multilineNoteShape, lineNumber: multilineNoteLineNumber });
        inMultilineNote = false;
        multilineNoteLines = [];
      } else {
        multilineNoteLines.push(line.trim());
      }
      continue;
    }

    if (PATTERNS.comment.test(line) || PATTERNS.empty.test(line)) continue;

    let match;

    // Title
    if ((match = line.match(PATTERNS.title))) {
      title = nl((match[1] ?? '').trim());
      elements.push({ type: 'title', text: title, lineNumber });
      continue;
    }

    // Theme
    if ((match = line.match(/^\s*theme\s+(\S+)\s*$/i))) {
      themeName = match[1].toLowerCase();
      continue;
    }

    // Bottom participants
    if ((match = line.match(PATTERNS.bottomParticipants))) {
      hasBottomParticipants = (match[1] ?? '').toLowerCase() === 'true';
      elements.push({ type: 'bottom_participants', lineNumber });
      continue;
    }

    // Participant spacing
    if ((match = line.match(PATTERNS.participantSpacing))) {
      const raw = match[1] ?? '';
      const parts = raw.split(';');
      if (parts.length === 2) {
        participantSpacing = { mode: parts[0].toLowerCase() === 'abs' ? 'abs' : 'min', value: parseInt(parts[1]) };
      } else {
        participantSpacing = { mode: 'min', value: parseInt(parts[0]) };
      }
      continue;
    }

    // Lifeline style
    if ((match = line.match(/^\s*lifelinestyle\s+(?:([A-Za-z_]\w*)\s+)?(.*?)\s*$/i))) {
      const style = parseStyleTokens(match[2] ?? '');
      if (match[1]) { getOrCreateParticipant(match[1]); lifelineStyles.set(match[1], style); }
      else lifelineStyle = style;
      continue;
    }

    // Active color
    if ((match = line.match(/^\s*activecolor\s+(?:([A-Za-z_]\w*)\s+)?(.*?)\s*$/i))) {
      const parts = (match[2] ?? '').split(/\s+/);
      const style = {};
      if (parts[0]) { const c = resolveColor(parts[0]); if (c) style.fill = c; }
      if (parts[1]) style.border = parseStyleTokens(parts[1]);
      if (match[1]) { getOrCreateParticipant(match[1]); activeStyles.set(match[1], style); }
      else activeStyle = style;
      continue;
    }

    // Participant style
    if ((match = line.match(/^\s*participantstyle\s+(.*?)\s*$/i))) {
      const parts = (match[1] ?? '').split(/\s+/);
      const ps = {};
      if (parts[0]) { const c = resolveColor(parts[0]); if (c) ps.fill = c; }
      if (parts[1]) ps.border = parseStyleTokens(parts[1]);
      participantStyle = ps;
      continue;
    }

    // Message style
    if ((match = line.match(/^\s*messagestyle\s+(.*?)\s*$/i))) {
      messageStyle = parseStyleTokens(match[1] ?? '');
      continue;
    }

    // Layer assignment
    if ((match = line.match(/^\s*layer\s+([A-Za-z_]\w*)\s+(.+?)\s*$/i))) {
      const layerName = match[1].toLowerCase();
      const pids = match[2].split(',').map(s => s.trim()).filter(Boolean);
      if (!participantLayers) participantLayers = new Map();
      for (const pid of pids) { getOrCreateParticipant(pid); participantLayers.set(pid, layerName); }
      continue;
    }

    // Layer style
    if ((match = line.match(/^\s*layerstyle\s+(?:"([^"]+)"\s+as\s+)?([A-Za-z_]\w*)\s+(#[a-fA-F0-9]{3,8})\s+(#[a-fA-F0-9]{3,8})\s*$/i))) {
      if (!layerStyles) layerStyles = {};
      const label = match[1] || undefined;
      layerStyles[match[2].toLowerCase()] = { primary: match[3], background: match[4], label };
      continue;
    }

    // Autoactivate
    if ((match = line.match(PATTERNS.autoactivate))) {
      elements.push({ type: 'autoactivate', enabled: (match[1] ?? '').toLowerCase() === 'on', lineNumber });
      continue;
    }

    // Autonumber variations
    if ((match = line.match(PATTERNS.autonumberOff))) { elements.push({ type: 'autonumber', enabled: false, lineNumber }); continue; }
    if ((match = line.match(PATTERNS.autonumberResume))) { elements.push({ type: 'autonumber', enabled: true, resume: true, lineNumber }); continue; }
    if ((match = line.match(PATTERNS.autonumberStartInc))) { elements.push({ type: 'autonumber', enabled: true, start: parseInt(match[1]), increment: parseInt(match[2]), lineNumber }); continue; }
    if ((match = line.match(PATTERNS.autonumberStart))) { elements.push({ type: 'autonumber', enabled: true, start: parseInt(match[1]), lineNumber }); continue; }
    if (PATTERNS.autonumber.test(line)) { elements.push({ type: 'autonumber', enabled: true, lineNumber }); continue; }

    // Divider tear
    if ((match = line.match(PATTERNS.dividerTear))) {
      elements.push({ type: 'divider', dividerType: 'tear', height: match[1] ? parseInt(match[1]) : undefined, text: nl((match[2] ?? '').trim()), lineNumber });
      continue;
    }

    // Divider delay
    if ((match = line.match(PATTERNS.dividerDelay))) {
      elements.push({ type: 'divider', dividerType: 'delay', height: match[1] ? parseInt(match[1]) : undefined, text: nl((match[2] ?? '').trim()), lineNumber });
      continue;
    }

    // Divider plain
    if ((match = line.match(PATTERNS.divider))) {
      elements.push({ type: 'divider', dividerType: 'line', text: nl((match[1] ?? '').trim()), lineNumber });
      continue;
    }

    // Divider line (== text ==)
    if ((match = line.match(PATTERNS.dividerLine))) {
      elements.push({ type: 'divider', dividerType: 'line', text: nl((match[1] ?? '').trim()), lineNumber });
      continue;
    }

    // Space with pixels
    if ((match = line.match(PATTERNS.spaceN))) {
      const pixels = match[2] ? parseInt(match[1]) : parseInt(match[1]) * 45;
      elements.push({ type: 'space', pixels, lineNumber });
      continue;
    }

    // Default space
    if (PATTERNS.space.test(line)) { elements.push({ type: 'space', pixels: 30, lineNumber }); continue; }

    // Delay
    if ((match = line.match(PATTERNS.delay))) {
      elements.push({ type: 'delay', text: nl(match[1]?.trim() || ''), lineNumber });
      continue;
    }

    // Box end
    if (PATTERNS.boxEnd.test(line)) { elements.push({ type: 'box_end', lineNumber }); continue; }

    // Participant group end
    if (PATTERNS.participantGroupEnd.test(line) || (/^\s*end\s*$/i.test(line) && openGroupCount > 0)) {
      openGroupCount--;
      elements.push({ type: 'participant_group_end', lineNumber });
      continue;
    }

    // Frame end
    if (PATTERNS.frameEnd.test(line)) { elements.push({ type: 'frame_end', lineNumber }); continue; }

    // Box start
    if ((match = line.match(PATTERNS.boxStart))) {
      elements.push({ type: 'box_start', title: match[1] || undefined, color: match[2] || undefined, lineNumber });
      continue;
    }

    // Participant group start
    if ((match = line.match(PATTERNS.participantGroupStart))) {
      const raw = match[1] ?? '';
      const tokens = raw.split(/\s+/);
      let fill, border;
      const labelParts = [];
      for (const tok of tokens) {
        if (tok.startsWith('#') || tok.startsWith(';')) {
          if (tok.includes(';')) border = parseStyleTokens(tok);
          else if (!fill) { const c = resolveColor(tok); if (c) fill = c; else labelParts.push(tok); }
          else border = parseStyleTokens(tok);
        } else labelParts.push(tok);
      }
      elements.push({ type: 'participant_group_start', label: nl(labelParts.join(' ')), color: fill, border, lineNumber });
      openGroupCount++;
      continue;
    }

    // Frame start
    if ((match = line.match(PATTERNS.frameStart))) {
      elements.push({ type: 'frame_start', title: match[1] || '', color: match[2] || undefined, lineNumber });
      continue;
    }

    // Reference
    if ((match = line.match(PATTERNS.reference))) {
      const refParticipants = (match[1] ?? '').split(',').map(p => getOrCreateParticipant(p.trim()));
      elements.push({ type: 'reference', participants: refParticipants, text: (match[2] ?? '').trim(), lineNumber });
      continue;
    }

    // Create
    if ((match = line.match(PATTERNS.create))) {
      const pType = (match[1] ?? 'participant').toLowerCase();
      const name = cleanName(match[2] ?? '');
      const alias = match[3] ? cleanName(match[3]) : undefined;
      const id = alias || name;
      if (!participants.has(id)) participantOrder.push(id);
      participants.set(id, { id, name, alias, type: pType });
      elements.push({ type: 'create', participantType: pType, name, alias, lineNumber });
      continue;
    }

    // Destroy
    if ((match = line.match(PATTERNS.destroy))) {
      elements.push({ type: 'destroy', participant: getOrCreateParticipant(match[1] ?? ''), lineNumber });
      continue;
    }

    // Participant declaration
    if ((match = line.match(PATTERNS.participantGeneric))) {
      const participantType = (match[1] ?? 'participant').toLowerCase();
      let rawName = (match[2] ?? '').trim();
      const alias = match[3] ? cleanName(match[3]) : undefined;
      let fill, border;
      const colorTokens = rawName.match(/\s+(#\S+|\;\S+)/g);
      if (colorTokens) {
        for (const tok of colorTokens) {
          const t = tok.trim();
          rawName = rawName.replace(t, '').trim();
          if (t.startsWith(';')) border = parseStyleTokens(t);
          else if (t.includes(';')) border = parseStyleTokens(t);
          else if (!fill) fill = resolveColor(t);
          else border = parseStyleTokens(t);
        }
      }
      const name = cleanName(rawName);
      const id = alias || name;
      if (!participants.has(id)) participantOrder.push(id);
      participants.set(id, { id, name, alias, type: participantType, fill, border });
      const p = participants.get(id);
      if (p) elements.push({ type: 'participant_declaration', participant: p, lineNumber });
      continue;
    }

    // Note across (inline)
    if ((match = line.match(PATTERNS.noteAcross))) {
      elements.push({ type: 'note', position: 'across', participants: [], text: nl((match[1] ?? '').trim()), lineNumber });
      continue;
    }

    // Multiline note across
    if (PATTERNS.noteMultilineAcross.test(line)) {
      inMultilineNote = true; multilineNotePosition = 'across'; multilineNoteParticipants = []; multilineNoteLineNumber = lineNumber;
      continue;
    }

    // Note left
    if ((match = line.match(PATTERNS.noteLeft))) {
      elements.push({ type: 'note', position: 'left', participants: [getOrCreateParticipant(match[2] ?? '')], text: nl((match[3] ?? '').trim()), noteShape: (match[1] ?? 'note').toLowerCase(), lineNumber });
      continue;
    }

    // Note right
    if ((match = line.match(PATTERNS.noteRight))) {
      elements.push({ type: 'note', position: 'right', participants: [getOrCreateParticipant(match[2] ?? '')], text: nl((match[3] ?? '').trim()), noteShape: (match[1] ?? 'note').toLowerCase(), lineNumber });
      continue;
    }

    // Note over
    if ((match = line.match(PATTERNS.noteOver))) {
      elements.push({ type: 'note', position: 'over', participants: (match[2] ?? '').split(',').map(p => getOrCreateParticipant(p.trim())), text: nl((match[3] ?? '').trim()), noteShape: (match[1] ?? 'note').toLowerCase(), lineNumber });
      continue;
    }

    // Multiline notes
    if ((match = line.match(PATTERNS.noteMultilineLeft))) {
      inMultilineNote = true; multilineNotePosition = 'left'; multilineNoteParticipants = [getOrCreateParticipant(match[2] ?? '')];
      multilineNoteShape = (match[1] ?? 'note').toLowerCase(); multilineNoteLineNumber = lineNumber;
      continue;
    }
    if ((match = line.match(PATTERNS.noteMultilineRight))) {
      inMultilineNote = true; multilineNotePosition = 'right'; multilineNoteParticipants = [getOrCreateParticipant(match[2] ?? '')];
      multilineNoteShape = (match[1] ?? 'note').toLowerCase(); multilineNoteLineNumber = lineNumber;
      continue;
    }
    if ((match = line.match(PATTERNS.noteMultilineOver))) {
      inMultilineNote = true; multilineNotePosition = 'over';
      multilineNoteParticipants = (match[2] ?? '').split(',').map(p => getOrCreateParticipant(p.trim()));
      multilineNoteShape = (match[1] ?? 'note').toLowerCase(); multilineNoteLineNumber = lineNumber;
      continue;
    }

    // Message
    if ((match = line.match(PATTERNS.message))) {
      let fromRaw = (match[1] ?? '').trim();
      const arrow = match[2] ?? '->';
      let toRaw = (match[3] ?? '').trim();
      let text = (match[4] ?? '').trim();

      const isLeftArrow = arrow.startsWith('<') || arrow.startsWith('x') || arrow.startsWith('X');
      let delay;
      if (isLeftArrow) {
        const dm = fromRaw.match(/^(.+?)\((\d+)\)$/);
        if (dm) { delay = parseInt(dm[2]); fromRaw = dm[1].trim(); }
      } else {
        const dm = toRaw.match(/^\((\d+)\)(.+)$/);
        if (dm) { delay = parseInt(dm[1]); toRaw = dm[2].trim(); }
      }

      const { cleanText, style } = parseElementStyle(text);
      text = nl(cleanText);

      const from = getOrCreateParticipant(fromRaw);
      const to = getOrCreateParticipant(toRaw);
      const { arrowType, arrowHead, bidirectional, startMarker } = parseArrow(arrow);

      const isLeftPointing = isLeftArrow && !bidirectional;
      const finalArrowHead = isLeftPointing && startMarker ? startMarker : arrowHead;
      const finalStartMarker = isLeftPointing && startMarker ? undefined : startMarker;

      elements.push({
        type: 'message', from: isLeftPointing ? to : from, to: isLeftPointing ? from : to, text, arrowType, arrowHead: finalArrowHead,
        bidirectional: bidirectional || undefined, startMarker: finalStartMarker, delay, style, lineNumber,
      });
      continue;
    }

    // Activate / Deactivate
    if ((match = line.match(PATTERNS.activate))) { elements.push({ type: 'activate', participant: getOrCreateParticipant(match[1] ?? ''), lineNumber }); continue; }
    if ((match = line.match(PATTERNS.deactivate))) { elements.push({ type: 'deactivate', participant: getOrCreateParticipant(match[1] ?? ''), lineNumber }); continue; }

    // Fragment start
    if ((match = line.match(PATTERNS.fragmentStart))) {
      let keyword = (match[1] ?? 'alt').toLowerCase().replace(/[+-]$/, '');
      const fragmentType = keyword === 'expandable' ? 'group' : keyword;
      elements.push({ type: 'fragment_start', fragmentType, label: nl((match[2] ?? '').trim()), lineNumber });
      continue;
    }

    // Fragment else/and
    if ((match = line.match(PATTERNS.fragmentElse))) {
      elements.push({ type: 'fragment_else', fragmentType: (match[1] ?? 'else').toLowerCase(), label: nl((match[2] ?? '').trim()), lineNumber });
      continue;
    }

    // Fragment end
    if (PATTERNS.fragmentEnd.test(line)) { elements.push({ type: 'fragment_end', lineNumber }); continue; }

    errors.push({ line: lineNumber, message: `Unknown syntax: "${line.trim()}"` });
  }

  const orderedParticipants = participantOrder.map(id => participants.get(id)).filter(Boolean);

  if (inMultilineNote) {
    errors.push({ line: multilineNoteLineNumber, message: 'Unclosed multiline note (missing "end note")' });
  }

  return {
    title, participants: orderedParticipants, elements, errors,
    bottomParticipants: hasBottomParticipants || undefined,
    participantSpacing, lifelineStyle,
    lifelineStyles: lifelineStyles.size > 0 ? lifelineStyles : undefined,
    activeStyle, activeStyles: activeStyles.size > 0 ? activeStyles : undefined,
    participantLayers, layerStyles, themeName, participantStyle, messageStyle,
  };
}
