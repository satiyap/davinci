import { defaultLayoutConfig } from './types.js';

function estimateTextWidth(text, fontSize) {
  const clean = text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\/\/(.+?)\/\//g, '$1')
    .replace(/__(.+?)__/g, '$1').replace(/~~(.+?)~~/g, '$1').replace(/"(.+?)"/g, '$1');
  return clean.length * fontSize * 0.6;
}

function maxLineWidth(text, fontSize) {
  return Math.max(...text.split('\n').map(l => estimateTextWidth(l, fontSize)));
}

function wrapText(text, maxWidth, fontSize) {
  return text.split('\n').map(line => {
    if (estimateTextWidth(line, fontSize) <= maxWidth) return line;
    const words = line.split(/\s+/);
    const lines = [];
    let cur = '';
    for (const w of words) {
      const test = cur ? cur + ' ' + w : w;
      if (estimateTextWidth(test, fontSize) > maxWidth && cur) { lines.push(cur); cur = w; }
      else cur = test;
    }
    if (cur) lines.push(cur);
    return lines.join('\n');
  }).join('\n');
}

export function calculateLayout(parseResult, config = defaultLayoutConfig) {
  const { participants, elements } = parseResult;
  const { fontSize, spacing, sizes } = config;
  const lineH = (fs) => Math.round(fs * config.lineHeightMultiplier);

  const hasTitle = elements.some(e => e.type === 'title');
  let titleY;
  let participantTopY = config.padding;

  if (hasTitle) {
    const titleEl = elements.find(e => e.type === 'title');
    const titleLines = titleEl ? titleEl.text.split('\n').length : 1;
    titleY = config.padding / 2;
    participantTopY = config.padding + titleLines * lineH(fontSize.title) + spacing.titleBottomMargin;
  }

  const hasGroups = elements.some(e => e.type === 'participant_group_start' || e.type === 'box_start');
  if (hasGroups) participantTopY += spacing.groupTopOffset;

  const hasFrame = elements.some(e => e.type === 'frame_start');
  if (hasFrame) participantTopY += hasGroups ? spacing.frameOffsetWithGroups : spacing.frameOffsetSmall;

  const participantWidths = new Map();
  const participantHeights = new Map();
  let maxParticipantHeight = config.participantHeight;
  participants.forEach(p => {
    const nameW = maxLineWidth(p.name, fontSize.body) + spacing.participantNamePadding;
    participantWidths.set(p.id, Math.max(config.participantWidth, nameW));
    const lines = p.name.split('\n').length;
    const minH = ['queue', 'database'].includes(p.type) ? Math.max(config.participantHeight, sizes.minDbQueueHeight) : config.participantHeight;
    const h = lines > 1 ? minH + (lines - 1) * lineH(fontSize.body) : minH;
    participantHeights.set(p.id, h);
    if (h > maxParticipantHeight) maxParticipantHeight = h;
  });

  const pIds = participants.map(p => p.id);
  const pIndex = new Map();
  pIds.forEach((id, i) => pIndex.set(id, i));

  const spacingSetting = parseResult.participantSpacing;
  const baseGap = spacingSetting ? spacingSetting.value * 10 : config.participantGap;
  const isAbsMode = spacingSetting?.mode === 'abs';
  const minGaps = new Array(Math.max(0, pIds.length - 1)).fill(baseGap);

  let extraRight = 0, extraLeft = 0;

  if (isAbsMode) {
    const wrapWidth = baseGap - spacing.messagePadding;
    elements.forEach(el => {
      if (el.type === 'message') el.text = wrapText(el.text, wrapWidth, fontSize.body);
      if (el.type === 'note' && el.position !== 'across') el.text = wrapText(el.text, wrapWidth, fontSize.note);
    });
  }

  elements.forEach(element => {
    if (element.type === 'message' && element.from !== element.to) {
      const fi = pIndex.get(element.from), ti = pIndex.get(element.to);
      if (fi !== undefined && ti !== undefined) {
        const lo = Math.min(fi, ti), hi = Math.max(fi, ti), span = hi - lo;
        const textW = maxLineWidth(element.text, fontSize.body) + spacing.messagePadding;
        if (!isAbsMode) {
          const perGap = textW / span;
          for (let g = lo; g < hi; g++) minGaps[g] = Math.max(minGaps[g], perGap);
        }
      }
    }
    if (element.type === 'note' && element.participants.length > 0 && element.position !== 'across') {
      const noteTextW = maxLineWidth(element.text, fontSize.note) + spacing.noteTextPadding;
      const pi = pIndex.get(element.participants[0]);
      if (pi !== undefined) {
        if (element.position === 'right') {
          if (pi < pIds.length - 1) { if (!isAbsMode) minGaps[pi] = Math.max(minGaps[pi], noteTextW); }
          else extraRight = Math.max(extraRight, noteTextW + spacing.noteEdgePadding);
        } else if (element.position === 'left') {
          if (pi > 0) { if (!isAbsMode) minGaps[pi - 1] = Math.max(minGaps[pi - 1], noteTextW); }
          else extraLeft = Math.max(extraLeft, noteTextW + spacing.noteEdgePadding);
        } else if (element.position === 'over') {
          const overW = noteTextW;
          if (!isAbsMode) {
            if (pi > 0) minGaps[pi - 1] = Math.max(minGaps[pi - 1], overW / 2);
            if (pi < pIds.length - 1) minGaps[pi] = Math.max(minGaps[pi], overW / 2);
          }
          if (pi === 0) extraLeft = Math.max(extraLeft, overW / 2);
          if (pi === pIds.length - 1) extraRight = Math.max(extraRight, overW / 2);
        }
      }
    }
  });

  const participantPositions = new Map();
  let currentX = config.padding + extraLeft;

  participants.forEach((participant, i) => {
    const w = participantWidths.get(participant.id);
    participantPositions.set(participant.id, { x: currentX + w / 2, y: participantTopY + maxParticipantHeight / 2 });
    if (i < participants.length - 1) {
      const gap = minGaps[i] ?? config.participantGap;
      currentX += w / 2 + gap + (participantWidths.get(pIds[i + 1]) ?? config.participantWidth) / 2;
    }
  });

  const lastW = participants.length > 0 ? participantWidths.get(pIds[pIds.length - 1]) ?? config.participantWidth : config.participantWidth;
  const contentWidth = currentX + lastW + config.padding + extraRight;

  const titleElement = elements.find(e => e.type === 'title');
  const titleWidth = titleElement ? maxLineWidth(titleElement.text, fontSize.title) + config.padding * 2 : 0;

  const width = Math.max(contentWidth, config.padding * 2 + config.participantWidth, titleWidth) + (hasFrame ? spacing.frameSidePadding : 0);

  const offsetX = (width - contentWidth) / 2;
  if (offsetX > 0) {
    participantPositions.forEach((pos, id) => {
      participantPositions.set(id, { x: pos.x + offsetX, y: pos.y });
    });
  }

  const createdAt = new Map();
  const destroyedAt = new Map();
  const boxStack = [];
  const boxRegions = [];
  const groupStack = [];
  const groupRegions = [];
  let frameRegion;
  let frameStartY = 0, frameTitle = '', frameColor, inFrame = false;

  const elementPositions = new Map();
  const noteWidths = new Map();
  let currentY = participantTopY + maxParticipantHeight + spacing.postParticipant;

  elements.forEach((element, index) => {
    switch (element.type) {
      case 'title': {
        const titleLines = element.text.split('\n');
        const titleH = titleLines.length * sizes.titleLineHeight;
        elementPositions.set(index, { y: titleY, height: titleH });
        break;
      }
      case 'participant_declaration':
        if (boxStack.length > 0) boxStack[boxStack.length - 1].participants.push(element.participant.id);
        if (groupStack.length > 0) groupStack[groupStack.length - 1].participants.push(element.participant.id);
        elementPositions.set(index, { y: currentY, height: 0 });
        break;
      case 'message': {
        const msgLines = element.text.split('\n');
        const extraLines = Math.max(0, msgLines.length - 1) * lineH(fontSize.body);
        const delayPx = (element.delay ?? 0) * config.messageHeight;
        const h = (element.from === element.to ? config.messageHeight + sizes.selfMessageExtra : config.messageHeight) + extraLines + delayPx;
        elementPositions.set(index, { y: currentY, height: h });
        currentY += h;
        break;
      }
      case 'activate':
      case 'deactivate':
        elementPositions.set(index, { y: currentY, height: 0 });
        break;
      case 'note': {
        const noteLines = element.text.split('\n');
        const noteTextW = maxLineWidth(element.text, fontSize.note) + spacing.noteTextPadding;
        const noteW = Math.max(config.noteWidth, noteTextW);
        noteWidths.set(index, noteW);
        const noteH = Math.max(config.noteHeight, noteLines.length * lineH(fontSize.note) + lineH(fontSize.body)) + spacing.noteEdgePadding;
        elementPositions.set(index, { y: currentY, height: noteH });
        currentY += noteH;
        break;
      }
      case 'fragment_start':
        elementPositions.set(index, { y: currentY, height: spacing.fragmentHeader });
        currentY += spacing.fragmentHeader;
        break;
      case 'fragment_else':
        elementPositions.set(index, { y: currentY, height: spacing.fragmentElse });
        currentY += spacing.fragmentElse;
        break;
      case 'fragment_end':
        elementPositions.set(index, { y: currentY, height: spacing.fragmentEnd });
        currentY += spacing.fragmentEnd;
        break;
      case 'box_start':
        boxStack.push({ startIndex: index, participants: [], title: element.title, color: element.color });
        elementPositions.set(index, { y: currentY, height: 0 });
        break;
      case 'box_end': {
        const box = boxStack.pop();
        if (box) boxRegions.push({ ...box, endIndex: index });
        elementPositions.set(index, { y: currentY, height: 0 });
        break;
      }
      case 'participant_group_start':
        groupStack.push({ startIndex: index, participants: [], label: element.label, color: element.color, border: element.border });
        elementPositions.set(index, { y: currentY, height: 0 });
        break;
      case 'participant_group_end': {
        const group = groupStack.pop();
        if (group) groupRegions.push({ ...group, endIndex: index });
        elementPositions.set(index, { y: currentY, height: 0 });
        break;
      }
      case 'frame_start':
        inFrame = true; frameStartY = participantTopY - sizes.frameTopOffset; frameTitle = element.title; frameColor = element.color;
        elementPositions.set(index, { y: currentY, height: 0 });
        break;
      case 'frame_end':
        if (inFrame) { frameRegion = { startY: frameStartY, endY: currentY + sizes.frameEndExtension, title: frameTitle, color: frameColor }; inFrame = false; }
        elementPositions.set(index, { y: currentY, height: 0 });
        break;
      case 'reference':
        elementPositions.set(index, { y: currentY, height: sizes.referenceHeight });
        currentY += sizes.referenceHeight;
        break;
      case 'create':
        createdAt.set(element.alias || element.name, index);
        elementPositions.set(index, { y: currentY, height: 0 });
        break;
      case 'destroy':
        destroyedAt.set(element.participant, currentY + sizes.destroyOffset);
        elementPositions.set(index, { y: currentY, height: sizes.destroyHeight });
        currentY += sizes.destroyHeight;
        break;
      case 'divider': {
        const textLines = element.text ? element.text.split('\n').length : 0;
        const pad = element.dividerType === 'line' ? lineH(fontSize.body) + 2 : lineH(fontSize.body) * 2;
        const textH = textLines * lineH(fontSize.body) + pad;
        const minH = element.height ?? spacing.defaultSpacePixels;
        const dh = Math.max(minH, textH);
        elementPositions.set(index, { y: currentY, height: dh });
        currentY += dh;
        break;
      }
      case 'space': {
        elementPositions.set(index, { y: currentY, height: element.pixels });
        currentY += element.pixels;
        const minAllowedY = participantTopY + maxParticipantHeight + spacing.postParticipant;
        if (currentY < minAllowedY) {
          const shift = minAllowedY - currentY;
          elementPositions.forEach((p, idx) => { if (idx !== index) p.y += shift; });
          currentY = minAllowedY;
        }
        break;
      }
      case 'delay': {
        const delayText = element.text || '...';
        const delayLines = delayText.split('\n').length;
        const delayH = Math.max(spacing.defaultSpacePixels, delayLines * lineH(fontSize.note) + lineH(fontSize.body));
        elementPositions.set(index, { y: currentY, height: delayH });
        currentY += delayH;
        break;
      }
      case 'autonumber':
      case 'autoactivate':
      case 'bottom_participants':
        elementPositions.set(index, { y: currentY, height: 0 });
        break;
    }
  });

  if (inFrame) frameRegion = { startY: frameStartY, endY: currentY + sizes.frameEndExtension, title: frameTitle, color: frameColor };

  let minY = 0, maxY = currentY;
  elementPositions.forEach(p => {
    if (p.y < minY) minY = p.y;
    if (p.height > 0) { const bottom = p.y + p.height; if (bottom > maxY) maxY = bottom; }
  });

  const height = (parseResult.bottomParticipants
    ? Math.max(currentY, maxY) + spacing.lifelineExtension + maxParticipantHeight + config.padding
    : Math.max(currentY, maxY) + spacing.lifelineExtension + config.padding) - minY;

  const lifelineEnd = currentY + spacing.lifelineExtension;

  return {
    width, height, minY, lifelineEnd, participantPositions, participantWidths, participantHeights,
    participantTopY, elementPositions, noteWidths, titleY, createdAt, destroyedAt,
    boxRegions, groupRegions, frameRegion, bottomParticipants: !!parseResult.bottomParticipants,
  };
}
