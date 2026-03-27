import { calculateLayout } from './layout.js';
import { defaultLayoutConfig } from './types.js';
import { getTheme } from './themes.js';
import {
  createArrowHead, createStartMarker, renderLifeline, renderActivation,
  renderDestroyX, renderFragment, renderFragmentDivider, renderDivider,
  renderDividerDelay, renderDividerTear, renderDelay, renderReference,
  renderBoxRegion, renderGroupRegion, renderFrame, escapeXml, renderMultilineText,
} from './svg-helpers.js';
import { renderParticipantBox, renderMessage, renderNote } from './shapes.js';

export function render(parseResult, themeName = 'default', config = defaultLayoutConfig) {
  const theme = getTheme(parseResult.themeName ?? themeName);
  const layout = calculateLayout(parseResult, config);
  const { participants, elements } = parseResult;
  const { fontSize, spacing, sizes } = config;

  // Per-participant theme with layer overrides
  const mergedLayers = { ...theme.layers, ...parseResult.layerStyles };
  const pThemeCache = new Map();
  const pTheme = (pid) => {
    let t = pThemeCache.get(pid);
    if (t) return t;
    const layerName = parseResult.participantLayers?.get(pid);
    const layer = layerName ? mergedLayers[layerName] : undefined;
    if (!layer) { pThemeCache.set(pid, theme); return theme; }
    t = { ...theme, participantFill: layer.background, participantStroke: layer.primary, participantText: layer.primary,
      lifelineStroke: layer.primary, activationFill: layer.background, activationStroke: layer.activationStroke ?? layer.primary };
    pThemeCache.set(pid, t);
    return t;
  };

  const pDefaultStyle = parseResult.participantStyle;
  const mDefaultStyle = parseResult.messageStyle;

  let svg = '';
  let defs = '<defs>';
  defs += createArrowHead('filled', 'arrow-filled', theme.messageStroke);
  defs += createArrowHead('open', 'arrow-open', theme.messageStroke);
  defs += createArrowHead('cross', 'arrow-cross', theme.messageStroke);
  defs += createArrowHead('circle', 'arrow-circle', theme.messageStroke);
  defs += createArrowHead('filled', 'arrow-filled-rev', theme.messageStroke, true);
  defs += createArrowHead('open', 'arrow-open-rev', theme.messageStroke, true);
  defs += createStartMarker('circle', 'start-circle', theme.messageStroke);
  defs += createStartMarker('cross', 'start-cross', theme.messageStroke);
  defs += '</defs>';

  const pw = (id) => layout.participantWidths.get(id) ?? config.participantWidth;
  const ph = (id) => layout.participantHeights.get(id) ?? config.participantHeight;

  // Frame
  if (layout.frameRegion) {
    const fr = layout.frameRegion, pad = spacing.fragmentSidePadding;
    svg += renderFrame(pad, fr.startY, layout.width - pad * 2, fr.endY - fr.startY, fr.title, fr.color, theme);
  }

  // Box regions
  layout.boxRegions.forEach(box => {
    if (box.participants.length === 0) return;
    const minX = Math.min(...box.participants.map(id => (layout.participantPositions.get(id)?.x ?? 0) - pw(id) / 2)) - spacing.noteEdgePadding;
    const maxX = Math.max(...box.participants.map(id => (layout.participantPositions.get(id)?.x ?? 0) + pw(id) / 2)) + spacing.noteEdgePadding;
    const boxTopOffset = layout.frameRegion ? spacing.fragmentSidePadding : sizes.boxTopOffset;
    const boxBottom = layout.frameRegion ? layout.frameRegion.endY - spacing.noteEdgePadding : layout.height - spacing.noteEdgePadding;
    svg += renderBoxRegion(minX, layout.participantTopY - boxTopOffset, maxX - minX, boxBottom - (layout.participantTopY - boxTopOffset), box.title, box.color, theme);
  });

  // Group regions
  layout.groupRegions.forEach(group => {
    if (group.participants.length === 0) return;
    const minX = Math.min(...group.participants.map(id => (layout.participantPositions.get(id)?.x ?? 0) - pw(id) / 2)) - spacing.noteEdgePadding;
    const maxX = Math.max(...group.participants.map(id => (layout.participantPositions.get(id)?.x ?? 0) + pw(id) / 2)) + spacing.noteEdgePadding;
    svg += renderGroupRegion(minX, layout.participantTopY - sizes.boxTopOffset, maxX - minX, layout.height - config.padding, group.label, group.color, theme, group.border);
  });

  // Activation tracking
  const activeActivations = new Map();
  const activationRenders = [];
  const getActiveStyle = (pid) => parseResult.activeStyles?.get(pid) ?? parseResult.activeStyle;

  let autonumberEnabled = false, autonumberCurrent = 1, autonumberIncrement = 1, autonumberLast = 0;
  let autoActivateEnabled = false;

  const findPrevVisualY = (idx, participant) => {
    for (let i = idx - 1; i >= 0; i--) {
      const p = layout.elementPositions.get(i);
      if (p && p.height > 0) {
        const el = elements[i];
        if (el && el.type === 'message' && el.delay) {
          const delayPx = el.delay * config.messageHeight;
          const sendY = p.y + (p.height - delayPx) / 2;
          if (participant && participant === el.to) return sendY + delayPx;
          return sendY;
        }
        return p.y + p.height / 2;
      }
    }
    return null;
  };

  // First pass: activations
  elements.forEach((element, index) => {
    const pos = layout.elementPositions.get(index);
    if (!pos) return;

    if (element.type === 'autoactivate') autoActivateEnabled = element.enabled;

    if (element.type === 'activate') {
      const pid = element.participant;
      const list = activeActivations.get(pid) || [];
      const startY = index > 0 ? (findPrevVisualY(index, pid) ?? pos.y) : pos.y + pos.height / 2;
      list.push({ participant: pid, startY, depth: list.length, lineNumber: element.lineNumber });
      activeActivations.set(pid, list);
    } else if (element.type === 'deactivate') {
      const pid = element.participant;
      const list = activeActivations.get(pid);
      if (list && list.length > 0) {
        const activation = list.pop();
        const ppos = layout.participantPositions.get(pid);
        if (ppos) {
          const endY = index > 0 ? (findPrevVisualY(index, pid) ?? pos.y) : pos.y + pos.height / 2;
          activationRenders.push(renderActivation(ppos.x, activation.startY, endY, config.activationWidth, pTheme(pid), activation.depth, getActiveStyle(pid)));
        }
      }
    }

    if (autoActivateEnabled && element.type === 'message' && element.from !== element.to) {
      if (element.arrowType === 'dashed') {
        const fromList = activeActivations.get(element.from);
        if (fromList && fromList.length > 0 && fromList[fromList.length - 1].auto) {
          const activation = fromList.pop();
          const fpos = layout.participantPositions.get(element.from);
          if (fpos) activationRenders.push(renderActivation(fpos.x, activation.startY, pos.y + pos.height / 2, config.activationWidth, pTheme(element.from), activation.depth, getActiveStyle(element.from)));
        }
      } else {
        const toList = activeActivations.get(element.to) || [];
        toList.push({ participant: element.to, startY: pos.y + pos.height / 2, depth: toList.length, lineNumber: element.lineNumber, auto: true });
        activeActivations.set(element.to, toList);
      }
    }
  });

  // Close unclosed activations
  activeActivations.forEach((list, pid) => {
    const ppos = layout.participantPositions.get(pid);
    if (!ppos) return;
    while (list.length > 0) {
      const activation = list.pop();
      activationRenders.push(renderActivation(ppos.x, activation.startY, layout.height - config.padding, config.activationWidth, pTheme(pid), activation.depth, getActiveStyle(pid)));
    }
  });

  // Lifelines
  let lifelineSvg = '';
  const lifelineEndY = layout.height - config.padding;
  const globalLS = parseResult.lifelineStyle;
  participants.forEach(participant => {
    const pos = layout.participantPositions.get(participant.id);
    if (pos) {
      const destroyY = layout.destroyedAt.get(participant.id);
      const endY = destroyY ?? lifelineEndY;
      const lifelineStartY = pos.y + ph(participant.id) / 2
        + (['actor','boundary','control','entity','database','collections'].includes(participant.type) ? 18 : 0);
      const ls = parseResult.lifelineStyles?.get(participant.id) ?? globalLS;
      lifelineSvg += renderLifeline(pos.x, lifelineStartY, endY, pTheme(participant.id), ls);
    }
  });

  // Fragment tracking
  const fragmentStack = [];
  const fragmentRenders = [];

  const expandFragments = (x1, x2) => { fragmentStack.forEach(f => { f.minX = Math.min(f.minX, x1); f.maxX = Math.max(f.maxX, x2); }); };
  const addParticipantToFragments = (id) => {
    const p = layout.participantPositions.get(id);
    if (p) { const hw = (layout.participantWidths.get(id) ?? config.participantWidth) / 2; expandFragments(p.x - hw, p.x + hw); }
  };

  // Render elements
  elements.forEach((element, index) => {
    const pos = layout.elementPositions.get(index);
    if (!pos) return;

    switch (element.type) {
      case 'title':
        svg += renderMultilineText(element.text, layout.width / 2, pos.y + pos.height, 'middle', theme.titleText, fontSize.title);
        break;

      case 'message': {
        addParticipantToFragments(element.from);
        addParticipantToFragments(element.to);
        const fromPos = layout.participantPositions.get(element.from);
        const toPos = layout.participantPositions.get(element.to);
        if (fromPos && toPos) {
          let displayText = element.text;
          if (autonumberEnabled) { displayText = `${autonumberCurrent}. ${displayText}`; autonumberLast = autonumberCurrent; autonumberCurrent += autonumberIncrement; }
          const delayPx = (element.delay ?? 0) * config.messageHeight;
          const msgY = delayPx ? pos.y + (pos.height - delayPx) / 2 : pos.y + pos.height / 2;
          svg += renderMessage(fromPos.x, toPos.x, msgY, displayText, element.arrowType, element.arrowHead, theme, `arrow-${element.arrowHead}`,
            element.bidirectional, element.startMarker ? `start-${element.startMarker}` : undefined,
            mDefaultStyle ? { lineColor: element.style?.lineColor ?? mDefaultStyle.color, textColor: element.style?.textColor, backgroundColor: element.style?.backgroundColor } : element.style,
            element.delay, config.messageHeight, fontSize.body, sizes);
        }
        break;
      }

      case 'note': {
        element.participants.forEach(p => addParticipantToFragments(p));
        let nw = layout.noteWidths.get(index) ?? config.noteWidth;
        if (element.position === 'across') {
          svg += renderNote(config.padding, pos.y, layout.width - config.padding * 2, pos.height - spacing.noteEdgePadding, element.text, theme, element.style, element.noteShape, fontSize.note);
          break;
        }
        const firstPid = element.participants[0];
        if (!firstPid) break;
        const fp = layout.participantPositions.get(firstPid);
        if (fp) {
          let noteX;
          if (element.position === 'left') {
            noteX = fp.x - spacing.noteConnector - nw;
            svg += `<line x1="${fp.x}" y1="${pos.y+(pos.height-spacing.noteEdgePadding)/2}" x2="${fp.x-spacing.noteConnector}" y2="${pos.y+(pos.height-spacing.noteEdgePadding)/2}" stroke="${theme.lifelineStroke}" stroke-width="1" />`;
          } else if (element.position === 'right') {
            noteX = fp.x + spacing.noteConnector;
            svg += `<line x1="${fp.x}" y1="${pos.y+(pos.height-spacing.noteEdgePadding)/2}" x2="${fp.x+spacing.noteConnector}" y2="${pos.y+(pos.height-spacing.noteEdgePadding)/2}" stroke="${theme.lifelineStroke}" stroke-width="1" />`;
          } else {
            if (element.participants.length > 1) {
              const lp = layout.participantPositions.get(element.participants[element.participants.length - 1]);
              if (lp) { const spanW = Math.abs(lp.x - fp.x) + sizes.referenceHeight; nw = Math.max(nw, spanW); noteX = (fp.x + lp.x) / 2 - nw / 2; }
              else noteX = fp.x - nw / 2;
            } else noteX = fp.x - nw / 2;
          }
          expandFragments(noteX, noteX + nw);
          svg += renderNote(noteX, pos.y, nw, pos.height - spacing.noteEdgePadding, element.text, theme, element.style, element.noteShape, fontSize.note);
        }
        break;
      }

      case 'fragment_start':
        fragmentStack.push({ startY: pos.y, type: element.fragmentType, label: element.label, index, style: element.style, minX: Infinity, maxX: -Infinity, dividers: [] });
        break;

      case 'fragment_else': {
        const top = fragmentStack[fragmentStack.length - 1];
        if (top) top.dividers.push({ y: pos.y, label: element.label });
        break;
      }

      case 'fragment_end': {
        const fragment = fragmentStack.pop();
        if (fragment && fragment.minX < Infinity) {
          const fx = fragment.minX - spacing.fragmentSidePadding, fw = fragment.maxX - fragment.minX + spacing.fragmentSidePadding * 2;
          fragment.dividers.forEach(d => fragmentRenders.push(renderFragmentDivider(fx, d.y, fw, d.label, theme)));
          fragmentRenders.unshift(renderFragment(fx, fragment.startY, fw, pos.y - fragment.startY + spacing.noteEdgePadding, fragment.type, fragment.label, theme, fragment.style, fontSize.fragment));
        }
        break;
      }

      case 'reference': {
        const rps = element.participants.map(id => layout.participantPositions.get(id)).filter(Boolean);
        if (rps.length > 0) {
          const minX = Math.min(...rps.map(p => p.x)) - config.participantWidth / 2;
          const maxX = Math.max(...rps.map(p => p.x)) + config.participantWidth / 2;
          svg += renderReference(minX, pos.y, maxX - minX, sizes.referenceBoxHeight, element.text, theme, fontSize.body);
        }
        break;
      }

      case 'destroy': {
        const dp = layout.participantPositions.get(element.participant);
        if (dp) svg += renderDestroyX(dp.x, pos.y + sizes.destroyOffset, theme);
        break;
      }

      case 'divider': {
        const dw = layout.width - config.padding * 2;
        if (element.dividerType === 'delay') {
          const lxs = participants.filter(p => !layout.destroyedAt.has(p.id)).map(p => layout.participantPositions.get(p.id)?.x).filter(x => x !== undefined);
          svg += renderDividerDelay(config.padding, pos.y, dw, pos.height, element.text, lxs, theme);
        } else if (element.dividerType === 'tear') svg += renderDividerTear(config.padding, pos.y, dw, pos.height, element.text, theme);
        else svg += renderDivider(config.padding, pos.y, dw, element.text, theme, element.style);
        break;
      }

      case 'delay':
        svg += renderDelay(config.padding, pos.y, layout.width - config.padding * 2, pos.height, theme, element.text, fontSize.note);
        break;

      case 'autonumber': {
        if (element.resume) { autonumberEnabled = true; autonumberCurrent = autonumberLast + autonumberIncrement; }
        else if (element.enabled) { autonumberEnabled = true; if (element.start !== undefined) autonumberCurrent = element.start; if (element.increment !== undefined) autonumberIncrement = element.increment; }
        else autonumberEnabled = false;
        break;
      }

      case 'autoactivate':
        autoActivateEnabled = element.enabled;
        break;
    }
  });

  svg += activationRenders.join('');

  // Participant boxes
  participants.forEach(participant => {
    const pos = layout.participantPositions.get(participant.id);
    if (pos) {
      const createIndex = layout.createdAt.get(participant.id);
      if (createIndex !== undefined) {
        const createPos = layout.elementPositions.get(createIndex);
        if (createPos) {
          const nextMsgIndex = elements.findIndex((e, i) => i > createIndex && e.type === 'message' && e.to === participant.id);
          if (nextMsgIndex >= 0) {
            const msgPos = layout.elementPositions.get(nextMsgIndex);
            if (msgPos) { svg += renderParticipantBox(participant, pos.x, msgPos.y + msgPos.height / 2, pw(participant.id), ph(participant.id), pTheme(participant.id), pDefaultStyle, fontSize.participant); return; }
          }
          svg += renderParticipantBox(participant, pos.x, createPos.y + ph(participant.id) / 2, pw(participant.id), ph(participant.id), pTheme(participant.id), pDefaultStyle, fontSize.participant);
          return;
        }
      }
      svg += renderParticipantBox(participant, pos.x, pos.y, pw(participant.id), ph(participant.id), pTheme(participant.id), pDefaultStyle, fontSize.participant);
    }
  });

  // Bottom participants
  if (layout.bottomParticipants) {
    const maxPH = Math.max(...participants.map(p => ph(p.id)));
    const bottomY = layout.height - config.padding - maxPH / 2;
    participants.forEach(participant => {
      const pos = layout.participantPositions.get(participant.id);
      if (pos && !layout.destroyedAt.has(participant.id))
        svg += renderParticipantBox(participant, pos.x, bottomY, pw(participant.id), ph(participant.id), pTheme(participant.id), pDefaultStyle, fontSize.participant);
    });
  }

  const bgRect = `<rect width="100%" height="100%" fill="${theme.background}" />`;

  // Layer legend
  let legendSvg = '', legendHeight = 0;
  if (parseResult.participantLayers?.size) {
    const usedLayers = new Map();
    for (const layerName of parseResult.participantLayers.values()) {
      const ls = mergedLayers[layerName];
      if (ls && !usedLayers.has(layerName)) usedLayers.set(layerName, ls);
    }
    if (usedLayers.size > 0) {
      const swatchW = 16, swatchH = 16, itemGap = 28, swatchTextGap = 8;
      const charWidth = fontSize.legend * 0.62;
      const titleCase = (s) => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\b\w/g, c => c.toUpperCase());
      const legendY = layout.height + 12;
      let totalW = 0;
      for (const [name, ls] of usedLayers) { totalW += swatchW + swatchTextGap + (ls.label || titleCase(name)).length * charWidth + itemGap; }
      totalW -= itemGap;
      let lx = Math.max(config.padding, (layout.width - totalW) / 2);
      const textY = legendY + swatchH / 2 + fontSize.legend * 0.35;
      legendSvg += `<line x1="${config.padding}" y1="${legendY-8}" x2="${layout.width-config.padding}" y2="${legendY-8}" stroke="#e5e7eb" stroke-width="1"/>`;
      for (const [name, ls] of usedLayers) {
        const display = ls.label || titleCase(name);
        legendSvg += `<rect x="${lx}" y="${legendY}" width="${swatchW}" height="${swatchH}" rx="3" fill="${ls.background}" stroke="${ls.primary}" stroke-width="1.5"/>`;
        legendSvg += `<text x="${lx+swatchW+swatchTextGap}" y="${textY}" font-family="Arial, sans-serif" font-size="${fontSize.legend}" fill="${theme.messageText}">${escapeXml(display)}</text>`;
        lx += swatchW + swatchTextGap + display.length * charWidth + itemGap;
      }
      legendHeight = 48;
    }
  }

  const totalHeight = layout.height + legendHeight;
  const finalSvg = bgRect + lifelineSvg + fragmentRenders.join('') + svg + legendSvg;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${totalHeight}" viewBox="0 ${layout.minY} ${layout.width} ${totalHeight}">\n${defs}\n${finalSvg}\n</svg>`;
}
