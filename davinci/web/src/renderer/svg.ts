import type { ParseResult, LayoutConfig, ActiveActivation, Message, Theme } from '../types';
import { calculateLayout, defaultLayoutConfig } from './layout';
import { getTheme } from './themes';
import {
  createArrowHead, createStartMarker,
  renderParticipantBox, renderLifeline, renderMessage, renderNote,
  renderActivation, renderFragment, renderFragmentDivider,
  renderDivider, renderDividerDelay, renderDividerTear, renderDelay, renderDestroyX, renderReference,
  renderBoxRegion, renderGroupRegion, renderFrame, escapeXml, renderMultilineText,
} from './svg-helpers';

export function render(
  parseResult: ParseResult,
  themeName: string = 'default',
  config: LayoutConfig = defaultLayoutConfig
): string {
  const theme = getTheme(parseResult.themeName ?? themeName);
  const layout = calculateLayout(parseResult, config);
  const { participants, elements } = parseResult;

  // Build per-participant theme with layer overrides
  const mergedLayers = { ...theme.layers, ...parseResult.layerStyles };
  const pThemeCache = new Map<string, Theme>();
  const pTheme = (pid: string): Theme => {
    let t = pThemeCache.get(pid);
    if (t) return t;
    const layerName = parseResult.participantLayers?.get(pid);
    const layer = layerName ? mergedLayers[layerName] : undefined;
    if (!layer) { pThemeCache.set(pid, theme); return theme; }
    t = { ...theme,
      participantFill: layer.background,
      participantStroke: layer.primary,
      participantText: layer.primary,
      lifelineStroke: layer.primary,
      activationFill: layer.background,
      activationStroke: layer.activationStroke ?? layer.primary,
    };
    pThemeCache.set(pid, t);
    return t;
  };

  const pDefaultStyle = parseResult.participantStyle;
  const mDefaultStyle = parseResult.messageStyle;

  let svg = '';
  let defs = '<defs>';

  // Create arrow markers
  defs += createArrowHead('filled', 'arrow-filled', theme.messageStroke);
  defs += createArrowHead('open', 'arrow-open', theme.messageStroke);
  defs += createArrowHead('cross', 'arrow-cross', theme.messageStroke);
  defs += createArrowHead('circle', 'arrow-circle', theme.messageStroke);
  // Reverse markers for bidirectional
  defs += createArrowHead('filled', 'arrow-filled-rev', theme.messageStroke, true);
  defs += createArrowHead('open', 'arrow-open-rev', theme.messageStroke, true);
  // Start markers
  defs += createStartMarker('circle', 'start-circle', theme.messageStroke);
  defs += createStartMarker('cross', 'start-cross', theme.messageStroke);
  defs += '</defs>';

  // Background is added at final assembly stage (before fragments)

  /** Get width for a specific participant */
  const pw = (id: string) => layout.participantWidths.get(id) ?? config.participantWidth;
  const ph = (id: string) => layout.participantHeights.get(id) ?? config.participantHeight;

  // Render frame if present
  if (layout.frameRegion) {
    const fr = layout.frameRegion;
    const framePad = 15;
    svg += renderFrame(framePad, fr.startY, layout.width - framePad * 2, fr.endY - fr.startY, fr.title, fr.color, theme);
  }

  // Render box regions (behind everything)
  layout.boxRegions.forEach(box => {
    if (box.participants.length === 0) return;
    const positions = box.participants.map(id => layout.participantPositions.get(id)).filter(Boolean);
    if (positions.length === 0) return;
    const minX = Math.min(...box.participants.map(id => (layout.participantPositions.get(id)?.x ?? 0) - pw(id) / 2)) - 10;
    const maxX = Math.max(...box.participants.map(id => (layout.participantPositions.get(id)?.x ?? 0) + pw(id) / 2)) + 10;
    const boxTopOffset = layout.frameRegion ? 15 : 25;
    const boxBottom = layout.frameRegion ? layout.frameRegion.endY - 10 : layout.height - 10;
    svg += renderBoxRegion(minX, layout.participantTopY - boxTopOffset, maxX - minX, boxBottom - (layout.participantTopY - boxTopOffset), box.title, box.color, theme);
  });

  // Render group regions
  layout.groupRegions.forEach(group => {
    if (group.participants.length === 0) return;
    const positions = group.participants.map(id => layout.participantPositions.get(id)).filter(Boolean);
    if (positions.length === 0) return;
    const minX = Math.min(...group.participants.map(id => (layout.participantPositions.get(id)?.x ?? 0) - pw(id) / 2)) - 10;
    const maxX = Math.max(...group.participants.map(id => (layout.participantPositions.get(id)?.x ?? 0) + pw(id) / 2)) + 10;
    svg += renderGroupRegion(minX, layout.participantTopY - 25, maxX - minX, layout.height - config.padding, group.label, group.color, theme, group.border);
  });

  // Track activations
  const activeActivations: Map<string, ActiveActivation[]> = new Map();
  const activationRenders: string[] = [];
  const getActiveStyle = (pid: string) => parseResult.activeStyles?.get(pid) ?? parseResult.activeStyle;

  // Track autonumber state
  let autonumberEnabled = false;
  let autonumberCurrent = 1;
  let autonumberIncrement = 1;
  let autonumberLast = 0;

  // Track autoactivate state
  let autoActivateEnabled = false;

  // Find the last element with visual height before a given index, for a specific participant
  const findPrevVisualY = (idx: number, participant?: string): number | null => {
    for (let i = idx - 1; i >= 0; i--) {
      const p = layout.elementPositions.get(i);
      if (p && p.height > 0) {
        const el = elements[i];
        if (el && el.type === 'message' && el.delay) {
          const delayPx = el.delay * config.messageHeight;
          const sendY = p.y + (p.height - delayPx) / 2;
          // If activating the receiver, use arrival Y (send + delay)
          if (participant && participant === el.to) return sendY + delayPx;
          return sendY;
        }
        return p.y + p.height / 2;
      }
    }
    return null;
  };

  // First pass: collect activation info and process auto-activations
  elements.forEach((element, index) => {
    const pos = layout.elementPositions.get(index);
    if (!pos) return;

    if (element.type === 'autoactivate') {
      autoActivateEnabled = element.enabled;
    }

    if (element.type === 'activate') {
      const participant = element.participant;
      const list = activeActivations.get(participant) || [];
      let startY: number;
      if (index > 0) {
        startY = findPrevVisualY(index, participant) ?? pos.y;
      } else {
        startY = pos.y + pos.height / 2;
      }
      list.push({ participant, startY, depth: list.length, lineNumber: element.lineNumber });
      activeActivations.set(participant, list);
    } else if (element.type === 'deactivate') {
      const participant = element.participant;
      const list = activeActivations.get(participant);
      if (list && list.length > 0) {
        const activation = list.pop()!;
        const participantPos = layout.participantPositions.get(participant);
        if (participantPos) {
          let endY: number;
          if (index > 0) {
            endY = findPrevVisualY(index, participant) ?? pos.y;
          } else {
            endY = pos.y + pos.height / 2;
          }
          const actSvg = renderActivation(participantPos.x, activation.startY, endY, config.activationWidth, pTheme(participant), activation.depth, getActiveStyle(participant));
          activationRenders.push(`<g data-line="${activation.lineNumber}" style="cursor:pointer">${actSvg}</g>`);
        }
      }
    }

    // Auto-activate: solid arrow activates target, dashed arrow deactivates sender
    if (autoActivateEnabled && element.type === 'message') {
      const msg = element as Message;
      if (msg.from !== msg.to) {
        if (msg.arrowType === 'dashed') {
          // Return message — deactivate sender
          const fromList = activeActivations.get(msg.from);
          if (fromList && fromList.length > 0 && fromList[fromList.length - 1]!.auto) {
            const activation = fromList.pop()!;
            const fromParticipantPos = layout.participantPositions.get(msg.from);
            if (fromParticipantPos) {
              const actSvg = renderActivation(fromParticipantPos.x, activation.startY, pos.y + pos.height / 2, config.activationWidth, pTheme(msg.from), activation.depth, getActiveStyle(msg.from));
              activationRenders.push(`<g data-line="${activation.lineNumber}" style="cursor:pointer">${actSvg}</g>`);
            }
          }
        } else {
          // Call message — activate target
          const toList = activeActivations.get(msg.to) || [];
          toList.push({ participant: msg.to, startY: pos.y + pos.height / 2, depth: toList.length, lineNumber: element.lineNumber, auto: true });
          activeActivations.set(msg.to, toList);
        }
      }
    }
  });

  // Close any unclosed activations at the bottom of the diagram
  activeActivations.forEach((list, pid) => {
    const participantPos = layout.participantPositions.get(pid);
    if (!participantPos) return;
    while (list.length > 0) {
      const activation = list.pop()!;
      const endY = layout.height - config.padding;
      const actSvg = renderActivation(participantPos.x, activation.startY, endY, config.activationWidth, pTheme(pid), activation.depth, getActiveStyle(pid));
      activationRenders.push(`<g data-line="${activation.lineNumber}" style="cursor:pointer">${actSvg}</g>`);
    }
  });

  // Render lifelines (behind everything)
  let lifelineSvg = '';
  const lifelineEndY = layout.height - config.padding;
  const globalLS = parseResult.lifelineStyle;
  participants.forEach((participant) => {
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

  // Track fragments for proper sizing
  const fragmentStack: { startY: number; type: string; label: string; index: number; style?: import('../types').ElementStyle; minX: number; maxX: number; dividers: { y: number; label: string }[] }[] = [];
  const fragmentRenders: string[] = [];

  /** Expand fragment bounds to include an x-range */
  const expandFragments = (x1: number, x2: number) => {
    fragmentStack.forEach(f => {
      f.minX = Math.min(f.minX, x1);
      f.maxX = Math.max(f.maxX, x2);
    });
  };

  /** Add participant bounds to all active fragments */
  const addParticipantToFragments = (id: string) => {
    const p = layout.participantPositions.get(id);
    if (p) {
      const halfW = (layout.participantWidths.get(id) ?? config.participantWidth) / 2;
      expandFragments(p.x - halfW, p.x + halfW);
    }
  };

  // Render elements
  elements.forEach((element, index) => {
    const pos = layout.elementPositions.get(index);
    if (!pos) return;
    const ln = element.lineNumber;
    const svgBefore = svg.length;

    switch (element.type) {
      case 'title':
        svg += renderMultilineText(element.text, layout.width / 2, pos.y + pos.height, 'middle', theme.titleText, 20);
        break;

      case 'message': {
        // Track participants for fragment bounds
        addParticipantToFragments(element.from);
        addParticipantToFragments(element.to);
        const fromPos = layout.participantPositions.get(element.from);
        const toPos = layout.participantPositions.get(element.to);
        if (fromPos && toPos) {
          const markerId = `arrow-${element.arrowHead}`;
          let displayText = element.text;

          // Autonumber
          if (autonumberEnabled) {
            displayText = `${autonumberCurrent}. ${displayText}`;
            autonumberLast = autonumberCurrent;
            autonumberCurrent += autonumberIncrement;
          }

          const startMarkerId = element.startMarker ? `start-${element.startMarker}` : undefined;

          const delayPx = (element.delay ?? 0) * config.messageHeight;
          const msgY = delayPx ? pos.y + (pos.height - delayPx) / 2 : pos.y + pos.height / 2;
          svg += renderMessage(
            fromPos.x, toPos.x, msgY, displayText,
            element.arrowType, element.arrowHead, theme, markerId,
            element.bidirectional, startMarkerId,
            mDefaultStyle ? { lineColor: element.style?.lineColor ?? mDefaultStyle.color, textColor: element.style?.textColor, backgroundColor: element.style?.backgroundColor } : element.style,
            element.delay, config.messageHeight
          );
        }
        break;
      }

      case 'note': {
        // Track note bounds for fragment sizing
        element.participants.forEach(p => addParticipantToFragments(p));
        let nw = layout.noteWidths.get(index) ?? config.noteWidth;
        if (element.position === 'across') {
          const noteX = config.padding;
          const noteWidth = layout.width - config.padding * 2;
          svg += renderNote(noteX, pos.y, noteWidth, pos.height - 10, element.text, theme, element.style, element.noteShape);
          break;
        }
        const firstParticipantId = element.participants[0];
        if (!firstParticipantId) break;
        const firstParticipant = layout.participantPositions.get(firstParticipantId);
        if (firstParticipant) {
          let noteX: number;
          if (element.position === 'left') {
            noteX = firstParticipant.x - 15 - nw;
            const connY = pos.y + (pos.height - 10) / 2;
            svg += `<line x1="${firstParticipant.x}" y1="${connY}" x2="${firstParticipant.x - 15}" y2="${connY}" stroke="${theme.lifelineStroke}" stroke-width="1" />`;
          } else if (element.position === 'right') {
            noteX = firstParticipant.x + 15;
            const connY = pos.y + (pos.height - 10) / 2;
            svg += `<line x1="${firstParticipant.x}" y1="${connY}" x2="${firstParticipant.x + 15}" y2="${connY}" stroke="${theme.lifelineStroke}" stroke-width="1" />`;
          } else {
            if (element.participants.length > 1) {
              const lastParticipantId = element.participants[element.participants.length - 1];
              const lastParticipant = lastParticipantId ? layout.participantPositions.get(lastParticipantId) : undefined;
              if (lastParticipant) {
                const spanW = Math.abs(lastParticipant.x - firstParticipant.x) + 40;
                nw = Math.max(nw, spanW);
                noteX = (firstParticipant.x + lastParticipant.x) / 2 - nw / 2;
              } else {
                noteX = firstParticipant.x - nw / 2;
              }
            } else {
              noteX = firstParticipant.x - nw / 2;
            }
          }
          expandFragments(noteX, noteX + nw);
          svg += renderNote(noteX, pos.y, nw, pos.height - 10, element.text, theme, element.style, element.noteShape);
        }
        break;
      }

      case 'fragment_start':
        fragmentStack.push({ startY: pos.y, type: element.fragmentType, label: element.label, index, style: element.style, minX: Infinity, maxX: -Infinity, dividers: [] });
        break;

      case 'fragment_else': {
        const topFrag = fragmentStack[fragmentStack.length - 1];
        if (topFrag) {
          topFrag.dividers.push({ y: pos.y, label: element.label });
        }
        break;
      }

      case 'fragment_end': {
        const fragment = fragmentStack.pop();
        if (fragment && fragment.minX < Infinity) {
          const fx = fragment.minX - 15;
          const fw = fragment.maxX - fragment.minX + 30;
          const fragmentHeight = pos.y - fragment.startY + 10;
          fragment.dividers.forEach(d => {
            fragmentRenders.push(renderFragmentDivider(fx, d.y, fw, d.label, theme));
          });
          fragmentRenders.unshift(renderFragment(fx, fragment.startY, fw, fragmentHeight, fragment.type, fragment.label, theme, fragment.style));
        }
        break;
      }

      case 'reference': {
        const refParticipants = element.participants.map(id => layout.participantPositions.get(id)).filter(Boolean);
        if (refParticipants.length > 0) {
          const minX = Math.min(...refParticipants.map(p => p!.x)) - config.participantWidth / 2;
          const maxX = Math.max(...refParticipants.map(p => p!.x)) + config.participantWidth / 2;
          svg += renderReference(minX, pos.y, maxX - minX, 35, element.text, theme);
        }
        break;
      }

      case 'destroy': {
        const destroyPos = layout.participantPositions.get(element.participant);
        if (destroyPos) {
          svg += renderDestroyX(destroyPos.x, pos.y + 15, theme);
        }
        break;
      }

      case 'divider': {
        const dw = layout.width - config.padding * 2;
        if (element.dividerType === 'delay') {
          const lifelineXs = participants
            .filter(p => !layout.destroyedAt.has(p.id))
            .map(p => layout.participantPositions.get(p.id)?.x)
            .filter((x): x is number => x !== undefined);
          svg += renderDividerDelay(config.padding, pos.y, dw, pos.height, element.text, lifelineXs, theme);
        } else if (element.dividerType === 'tear') {
          svg += renderDividerTear(config.padding, pos.y, dw, pos.height, element.text, theme);
        } else {
          svg += renderDivider(config.padding, pos.y, dw, element.text, theme, element.style);
        }
        break;
      }

      case 'delay':
        svg += renderDelay(config.padding, pos.y, layout.width - config.padding * 2, pos.height, theme, (element as import('../types').Delay).text);
        break;

      case 'autonumber': {
        const an = element as import('../types').Autonumber;
        if (an.resume) {
          autonumberEnabled = true;
          autonumberCurrent = autonumberLast + autonumberIncrement;
        } else if (an.enabled) {
          autonumberEnabled = true;
          if (an.start !== undefined) autonumberCurrent = an.start;
          if (an.increment !== undefined) autonumberIncrement = an.increment;
        } else {
          autonumberEnabled = false;
        }
        break;
      }

      case 'autoactivate':
        autoActivateEnabled = element.enabled;
        break;
    }

    // Wrap added SVG content with data-line for click-to-focus
    if (ln && svg.length > svgBefore) {
      const added = svg.slice(svgBefore);
      svg = svg.slice(0, svgBefore) + `<g data-line="${ln}" style="cursor:pointer">${added}</g>`;
    }
  });

  // Render activations (on top of lifelines)
  svg += activationRenders.join('');

  // Build participant -> lineNumber map for click-to-focus
  const participantLineMap = new Map<string, number>();
  elements.forEach(e => {
    if (e.type === 'participant_declaration' && !participantLineMap.has(e.participant.id)) {
      participantLineMap.set(e.participant.id, e.lineNumber);
    }
    if (e.type === 'message') {
      if (!participantLineMap.has(e.from)) participantLineMap.set(e.from, e.lineNumber);
      if (!participantLineMap.has(e.to)) participantLineMap.set(e.to, e.lineNumber);
    }
  });

  // Render participant boxes at top
  participants.forEach((participant) => {
    const pos = layout.participantPositions.get(participant.id);
    if (pos) {
      const pLine = participantLineMap.get(participant.id);
      const wrapOpen = pLine ? `<g data-line="${pLine}" style="cursor:pointer">` : '';
      const wrapClose = pLine ? '</g>' : '';
      // If created mid-diagram, render at creation point instead
      const createIndex = layout.createdAt.get(participant.id);
      if (createIndex !== undefined) {
        const createPos = layout.elementPositions.get(createIndex);
        if (createPos) {
          const nextMsgIndex = elements.findIndex((e, i) => i > createIndex && e.type === 'message' && ((e as Message).to === participant.id));
          if (nextMsgIndex >= 0) {
            const msgPos = layout.elementPositions.get(nextMsgIndex);
            if (msgPos) {
              svg += wrapOpen + renderParticipantBox(participant, pos.x, msgPos.y + msgPos.height / 2, pw(participant.id), ph(participant.id), pTheme(participant.id), pDefaultStyle) + wrapClose;
              return;
            }
          }
          svg += wrapOpen + renderParticipantBox(participant, pos.x, createPos.y + ph(participant.id) / 2, pw(participant.id), ph(participant.id), pTheme(participant.id), pDefaultStyle) + wrapClose;
          return;
        }
      }
      svg += wrapOpen + renderParticipantBox(participant, pos.x, pos.y, pw(participant.id), ph(participant.id), pTheme(participant.id), pDefaultStyle) + wrapClose;
    }
  });

  // Render bottom participants if enabled
  if (layout.bottomParticipants) {
    const maxPH = Math.max(...participants.map(p => ph(p.id)));
    const bottomY = layout.height - config.padding - maxPH / 2;
    participants.forEach((participant) => {
      const pos = layout.participantPositions.get(participant.id);
      if (pos && !layout.destroyedAt.has(participant.id)) {
        svg += renderParticipantBox(participant, pos.x, bottomY, pw(participant.id), ph(participant.id), pTheme(participant.id), pDefaultStyle);
      }
    });
  }

  // Add fragments (rendered behind other elements but on top of background)
  const bgRect = `<rect width="100%" height="100%" fill="${theme.background}" />`;

  // Render layer legend if layers are used
  let legendSvg = '';
  let legendHeight = 0;
  if (parseResult.participantLayers?.size) {
    const usedLayers = new Map<string, import('../types').LayerStyle>();
    for (const layerName of parseResult.participantLayers.values()) {
      const ls = mergedLayers[layerName];
      if (ls && !usedLayers.has(layerName)) usedLayers.set(layerName, ls);
    }
    if (usedLayers.size > 0) {
      const swatchW = 16, swatchH = 16, fontSize = 13, itemGap = 28, swatchTextGap = 8;
      const charWidth = fontSize * 0.62;
      const titleCase = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\b\w/g, c => c.toUpperCase());
      const legendY = layout.height + 12;

      // Calculate total width to center the legend
      let totalW = 0;
      for (const [name, ls] of usedLayers) {
        const display = ls.label || titleCase(name);
        totalW += swatchW + swatchTextGap + display.length * charWidth + itemGap;
      }
      totalW -= itemGap; // no trailing gap

      let lx = Math.max(config.padding, (layout.width - totalW) / 2);
      const textY = legendY + swatchH / 2 + fontSize * 0.35;

      legendSvg += `<line x1="${config.padding}" y1="${legendY - 8}" x2="${layout.width - config.padding}" y2="${legendY - 8}" stroke="#e5e7eb" stroke-width="1"/>`;
      for (const [name, ls] of usedLayers) {
        const display = ls.label || titleCase(name);
        legendSvg += `<rect x="${lx}" y="${legendY}" width="${swatchW}" height="${swatchH}" rx="3" fill="${ls.background}" stroke="${ls.primary}" stroke-width="1.5"/>`;
        legendSvg += `<text x="${lx + swatchW + swatchTextGap}" y="${textY}" font-family="Arial, sans-serif" font-size="${fontSize}" fill="${theme.messageText}">${escapeXml(display)}</text>`;
        lx += swatchW + swatchTextGap + display.length * charWidth + itemGap;
      }
      legendHeight = 48;
    }
  }

  const totalHeight = layout.height + legendHeight;
  const finalSvg = bgRect + lifelineSvg + fragmentRenders.join('') + svg + legendSvg;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${totalHeight}" viewBox="0 ${layout.minY} ${layout.width} ${totalHeight}">
${defs}
${finalSvg}
</svg>`;
}
