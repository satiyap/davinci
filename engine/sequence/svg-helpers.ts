import type { Theme, ElementStyle } from '../types';
import { FONT_FAMILY } from '../core/text';

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function parseFormattedText(text: string): string {
  // Handle escape sequences first: \* \/ \- \+ → placeholders
  let result = text
    .replace(/\\\*/g, '\x01').replace(/\\\//g, '\x02')
    .replace(/\\-/g, '\x03').replace(/\\\+/g, '\x04');
  result = escapeXml(result);
  // Bold **text** (s flag for cross-line)
  result = result.replace(/\*\*(.+?)\*\*/gs, '<tspan font-weight="bold">$1</tspan>');
  // Italic //text//
  result = result.replace(/\/\/(.+?)\/\//gs, '<tspan font-style="italic">$1</tspan>');
  // Underline __text__
  result = result.replace(/__(.+?)__/gs, '<tspan text-decoration="underline">$1</tspan>');
  // Strikethrough ~~text~~
  result = result.replace(/~~(.+?)~~/gs, '<tspan text-decoration="line-through">$1</tspan>');
  // Small --text--
  result = result.replace(/--(.+?)--/gs, '<tspan font-size="0.8em">$1</tspan>');
  // Big ++text++
  result = result.replace(/\+\+(.+?)\+\+/gs, '<tspan font-size="1.2em">$1</tspan>');
  // Monospace ""text""
  result = result.replace(/&quot;&quot;(.+?)&quot;&quot;/g, '<tspan font-family="monospace">$1</tspan>');
  // Color <color:#name or #hex>text</color>
  result = result.replace(/&lt;color:(#?\w+)&gt;(.+?)&lt;\/color&gt;/g, (_, c, t) => {
    const color = c.startsWith('#') && !/^#[0-9a-fA-F]{3,8}$/.test(c) ? c.slice(1) : c;
    return `<tspan fill="${color}">${t}</tspan>`;
  });
  // Size <size:n>text</size>
  result = result.replace(/&lt;size:(\d+)&gt;(.+?)&lt;\/size&gt;/g, '<tspan font-size="$1">$2</tspan>');
  // Stroke <stroke:weight:#color>text</stroke>
  result = result.replace(/&lt;stroke:(\d+):(#?\w+)&gt;(.+?)&lt;\/stroke&gt;/g, (_, w, c, t) => {
    const color = c.startsWith('#') && !/^#[0-9a-fA-F]{3,8}$/.test(c) ? c.slice(1) : c;
    return `<tspan stroke="${color}" stroke-width="${w}" paint-order="stroke">${t}</tspan>`;
  });
  // Background <background:#color>text</background>
  // SVG text doesn't support background natively; approximate with a filter
  result = result.replace(/&lt;background:(#?\w+)&gt;(.+?)&lt;\/background&gt;/g, (_, c, t) => {
    const color = c.startsWith('#') && !/^#[0-9a-fA-F]{3,8}$/.test(c) ? c.slice(1) : c;
    return `<tspan style="background:${color};outline:2px solid ${color}">${t}</tspan>`;
  });
  // Difference (inverse) <difference>text</difference>
  result = result.replace(/&lt;difference&gt;(.+?)&lt;\/difference&gt;/g, '<tspan filter="url(#invert)">$1</tspan>');
  // Align <align:left|center|right>text</align>
  result = result.replace(/&lt;align:(left|center|right)&gt;(.+?)&lt;\/align&gt;/g, (_, a, t) => {
    const anchor = a === 'left' ? 'start' : a === 'right' ? 'end' : 'middle';
    return `<tspan text-anchor="${anchor}">${t}</tspan>`;
  });
  // Position <position:left|right>text</position>
  result = result.replace(/&lt;position:(left|right)&gt;(.+?)&lt;\/position&gt;/g, (_, p, t) => {
    const anchor = p === 'left' ? 'start' : 'end';
    return `<tspan text-anchor="${anchor}">${t}</tspan>`;
  });
  // Word wrap <wordwrap:n>text</wordwrap> — insert newlines at word boundaries
  result = result.replace(/&lt;wordwrap:(\d+)&gt;(.+?)&lt;\/wordwrap&gt;/g, (_, n, t) => {
    const max = parseInt(n);
    const words = t.split(/\s+/);
    const lines: string[] = [];
    let line = '';
    for (const w of words) {
      if (line.length + w.length + 1 > max && line) { lines.push(line); line = w; }
      else { line = line ? line + ' ' + w : w; }
    }
    if (line) lines.push(line);
    return lines.map((l, i) => i === 0 ? l : `<tspan x="inherit" dy="1.2em">${l}</tspan>`).join('');
  });
  // Subscript <sub>text</sub>
  result = result.replace(/&lt;sub&gt;(.+?)&lt;\/sub&gt;/g, '<tspan baseline-shift="sub" font-size="0.7em">$1</tspan>');
  // Superscript <sup>text</sup>
  result = result.replace(/&lt;sup&gt;(.+?)&lt;\/sup&gt;/g, '<tspan baseline-shift="super" font-size="0.7em">$1</tspan>');
  // Restore escaped chars
  result = result.replace(/\x01/g, '*').replace(/\x02/g, '/').replace(/\x03/g, '-').replace(/\x04/g, '+');
  return result;
}

export function createArrowHead(type: 'filled' | 'open' | 'cross' | 'circle', id: string, color: string, reverse?: boolean): string {
  const orient = reverse ? 'auto-start-reverse' : 'auto';
  if (type === 'filled') {
    return `<marker id="${id}" markerWidth="10" markerHeight="7" refX="10" refY="3.5" orient="${orient}">
      <polygon points="0 0, 10 3.5, 0 7" fill="${color}" />
    </marker>`;
  } else if (type === 'open') {
    return `<marker id="${id}" markerWidth="10" markerHeight="7" refX="10" refY="3.5" orient="${orient}">
      <polyline points="0 0, 10 3.5, 0 7" fill="none" stroke="${color}" stroke-width="1.5" />
    </marker>`;
  } else if (type === 'circle') {
    return `<marker id="${id}" markerWidth="10" markerHeight="10" refX="5" refY="5" orient="${orient}">
      <circle cx="5" cy="5" r="4" fill="none" stroke="${color}" stroke-width="1.5" />
    </marker>`;
  } else {
    return `<marker id="${id}" markerWidth="10" markerHeight="10" refX="5" refY="5" orient="${orient}">
      <line x1="0" y1="0" x2="10" y2="10" stroke="${color}" stroke-width="2" />
      <line x1="10" y1="0" x2="0" y2="10" stroke="${color}" stroke-width="2" />
    </marker>`;
  }
}

export function createStartMarker(type: 'circle' | 'cross', id: string, color: string): string {
  if (type === 'circle') {
    return `<marker id="${id}" markerWidth="10" markerHeight="10" refX="5" refY="5" orient="auto">
      <circle cx="5" cy="5" r="4" fill="none" stroke="${color}" stroke-width="1.5" />
    </marker>`;
  }
  return `<marker id="${id}" markerWidth="10" markerHeight="10" refX="5" refY="5" orient="auto">
    <line x1="0" y1="0" x2="10" y2="10" stroke="${color}" stroke-width="2" />
    <line x1="10" y1="0" x2="0" y2="10" stroke="${color}" stroke-width="2" />
  </marker>`;
}

export function renderParticipantBox(
  participant: { id: string; name: string; type: string; fill?: string; border?: { color?: string; width?: number; dash?: string } },
  x: number, y: number, width: number, height: number, theme: Theme,
  defaultStyle?: { fill?: string; border?: { color?: string; width?: number; dash?: string } }
): string {
  const boxX = x - width / 2;
  const boxY = y - height / 2;
  const pFill = participant.fill === 'none' ? 'none' : (participant.fill ?? defaultStyle?.fill ?? theme.participantFill);
  const pStroke = participant.border?.color ?? defaultStyle?.border?.color ?? theme.participantStroke;
  const pStrokeW = participant.border?.width ?? defaultStyle?.border?.width ?? 1.5;
  const dashMap: Record<string, string> = { dashed: '6,4', dotted: '2,3' };
  const effectiveDash = participant.border?.dash ?? defaultStyle?.border?.dash;
  const pDash = effectiveDash && dashMap[effectiveDash] ? ` stroke-dasharray="${dashMap[effectiveDash]}"` : '';

  const nameText = (textX: number, textY: number, fontSize: number = 12) =>
    renderMultilineText(participant.name, textX, textY, 'middle', theme.participantText, fontSize);

  switch (participant.type) {
    case 'actor': {
      const headRadius = 10;
      const bodyHeight = 10;
      const armSpan = 10;
      return `
        <circle cx="${x}" cy="${boxY + headRadius}" r="${headRadius}" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />
        <line x1="${x}" y1="${boxY + headRadius * 2}" x2="${x}" y2="${boxY + headRadius * 2 + bodyHeight}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />
        <line x1="${x - armSpan}" y1="${boxY + headRadius * 2 + 5}" x2="${x + armSpan}" y2="${boxY + headRadius * 2 + 5}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />
        <line x1="${x}" y1="${boxY + headRadius * 2 + bodyHeight}" x2="${x - 7}" y2="${boxY + height}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />
        <line x1="${x}" y1="${boxY + headRadius * 2 + bodyHeight}" x2="${x + 7}" y2="${boxY + height}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />
        ${nameText(x, boxY + height + 15)}
      `;
    }
    case 'boundary': {
      const circleR = 12;
      const bracketX = x - circleR - 8;
      return `
        <circle cx="${x + 5}" cy="${y}" r="${circleR}" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />
        <line x1="${bracketX}" y1="${boxY + 5}" x2="${bracketX}" y2="${boxY + height - 5}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />
        <line x1="${bracketX}" y1="${y}" x2="${x + 5 - circleR}" y2="${y}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />
        ${nameText(x, boxY + height + 15)}
      `;
    }
    case 'control': {
      const circleR = 12;
      const circleY = y + 5;
      const ax = x - 3;
      const ay = circleY - circleR;
      return `
        <circle cx="${x}" cy="${circleY}" r="${circleR}" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />
        <polygon points="${ax},${ay} ${ax + 6},${ay - 5} ${ax + 4},${ay} ${ax + 6},${ay + 5}" fill="${pStroke}" stroke="${pStroke}" stroke-width="1" />
        ${nameText(x, boxY + height + 15)}
      `;
    }
    case 'entity': {
      const circleR = 12;
      return `
        <circle cx="${x}" cy="${y - 3}" r="${circleR}" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />
        <line x1="${x - 15}" y1="${boxY + height - 5}" x2="${x + 15}" y2="${boxY + height - 5}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />
        ${nameText(x, boxY + height + 15)}
      `;
    }
    case 'database': {
      const cylWidth = width * 0.6;
      const cylHeight = height - 5;
      const ellipseRy = 6;
      const cylX = x - cylWidth / 2;
      return `
        <path d="M ${cylX} ${boxY + ellipseRy} L ${cylX} ${boxY + cylHeight - ellipseRy} Q ${cylX} ${boxY + cylHeight + ellipseRy} ${x} ${boxY + cylHeight + ellipseRy} Q ${cylX + cylWidth} ${boxY + cylHeight + ellipseRy} ${cylX + cylWidth} ${boxY + cylHeight - ellipseRy} L ${cylX + cylWidth} ${boxY + ellipseRy}" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />
        <ellipse cx="${x}" cy="${boxY + ellipseRy}" rx="${cylWidth / 2}" ry="${ellipseRy}" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />
        ${nameText(x, boxY + height + 15)}
      `;
    }
    case 'collections': {
      const offset = 4;
      return `
        <rect x="${boxX + offset * 2}" y="${boxY}" width="${width - offset * 2}" height="${height - offset * 2}" rx="2" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />
        <rect x="${boxX + offset}" y="${boxY + offset}" width="${width - offset * 2}" height="${height - offset * 2}" rx="2" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />
        <rect x="${boxX}" y="${boxY + offset * 2}" width="${width - offset * 2}" height="${height - offset * 2}" rx="2" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />
        ${nameText(x, boxY + height + 15)}
      `;
    }
    case 'queue': {
      const ry = 6;
      const lines = participant.name.split('\n');
      const lineH = Math.round(13 * 1.3);
      const textY = y + 5 + (lines.length - 1) * lineH / 2;
      return `
        <path d="M ${boxX + width - ry} ${boxY} L ${boxX + ry} ${boxY} Q ${boxX - ry} ${boxY} ${boxX - ry} ${boxY + height / 2} Q ${boxX - ry} ${boxY + height} ${boxX + ry} ${boxY + height} L ${boxX + width - ry} ${boxY + height}" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />
        <ellipse cx="${boxX + width - ry}" cy="${boxY + height / 2}" rx="${ry}" ry="${height / 2}" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />
        ${renderMultilineText(participant.name, x, textY, 'middle', theme.participantText, 13)}
      `;
    }
    case 'rparticipant': {
      return `
        <rect x="${boxX}" y="${boxY}" width="${width}" height="${height}" rx="10" ry="10" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />
        ${nameText(x, y + 5, 13)}
      `;
    }
    default: {
      const lines = participant.name.split('\n');
      const lineH = Math.round(13 * 1.3);
      const textY = y + 5 + (lines.length - 1) * lineH / 2;
      return `
        <rect x="${boxX}" y="${boxY}" width="${width}" height="${height}" rx="3" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />
        ${renderMultilineText(participant.name, x, textY, 'middle', theme.participantText, 13)}
      `;
    }
  }
}

export function renderLifeline(x: number, startY: number, endY: number, theme: Theme, ls?: import('../types').LifelineStyle): string {
  const color = ls?.color ?? theme.lifelineStroke;
  const width = ls?.width ?? 1;
  const dashMap: Record<string, string> = { dashed: '6,4', dotted: '2,3' };
  const dash = ls?.dash && dashMap[ls.dash] ? ` stroke-dasharray="${dashMap[ls.dash]}"` : '';
  return `<line x1="${x}" y1="${startY}" x2="${x}" y2="${endY}" stroke="${color}" stroke-width="${width}"${dash} />`;
}

/** Render text that may contain newlines as SVG tspan elements */
export function renderMultilineText(text: string, x: number, y: number, anchor: string, fill: string, fontSize: number = 12, bgColor?: string): string {
  // Apply formatting to full text first (handles cross-line spans like ++big\ntext++)
  const formatted = parseFormattedText(text);
  const lines = formatted.split('\n');
  const rawLines = text.split('\n');
  const lineH = Math.round(fontSize * 1.3);
  let bg = '';
  if (bgColor) {
    const estW = Math.max(...rawLines.map(l => l.length * fontSize * 0.6)) + 8;
    const h = rawLines.length * lineH + 4;
    const startY = rawLines.length <= 1 ? y - lineH : y - rawLines.length * lineH;
    const bx = anchor === 'middle' ? x - estW / 2 : anchor === 'end' ? x - estW : x;
    bg = `<rect x="${bx}" y="${startY}" width="${estW}" height="${h}" fill="${bgColor}" />`;
  }
  if (lines.length <= 1) {
    return `${bg}<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${fill}" font-family="${FONT_FAMILY}" font-size="${fontSize}">${formatted}</text>`;
  }
  const startY = y - (lines.length - 1) * lineH;
  // Track unclosed tspan tags so styles carry across line breaks
  const tspans = lines.map((line, i) => {
    // Find all open tspan tags in all previous lines combined
    const prior = lines.slice(0, i).join('\n');
    const opens = [...prior.matchAll(/<tspan([^>]*)>/g)].map(m => m[1] ?? '');
    const closeCount = (prior.match(/<\/tspan>/g) || []).length;
    const unclosed = opens.slice(closeCount);
    const prefix = unclosed.map(a => `<tspan${a}>`).join('');
    const suffix = unclosed.map(() => '</tspan>').join('');
    return `<tspan x="${x}" dy="${i === 0 ? 0 : lineH}">${prefix}${line}${suffix}</tspan>`;
  }).join('');
  return `${bg}<text x="${x}" y="${startY}" text-anchor="${anchor}" fill="${fill}" font-family="${FONT_FAMILY}" font-size="${fontSize}">${tspans}</text>`;
}

export function renderMessage(
  fromX: number, toX: number, y: number, text: string,
  arrowType: 'solid' | 'dashed', _arrowHead: string,
  theme: Theme, markerId: string,
  bidirectional?: boolean, startMarkerId?: string,
  style?: ElementStyle, delay?: number, messageHeight?: number
): string {
  const isSelfMessage = Math.abs(fromX - toX) < 1;
  const strokeDasharray = arrowType === 'dashed' ? 'stroke-dasharray="6,4"' : '';
  const strokeColor = style?.lineColor || theme.messageStroke;
  const textColor = style?.textColor || theme.messageText;
  const delayPx = (delay ?? 0) * (messageHeight ?? 45);

  if (isSelfMessage) {
    const loopWidth = 30;
    const loopHeight = 25;
    return `
      <path d="M ${fromX} ${y} L ${fromX + loopWidth} ${y} L ${fromX + loopWidth} ${y + loopHeight} L ${fromX + 5} ${y + loopHeight}"
        fill="none" stroke="${strokeColor}" stroke-width="1.5" ${strokeDasharray} marker-end="url(#${markerId})" />
      ${renderMultilineText(text, fromX + loopWidth + 5, y + loopHeight / 2 + 4, 'start', textColor, 12, theme.background)}
    `;
  }

  const toY = y + delayPx;
  const textX = (fromX + toX) / 2;
  const textY = (y + toY) / 2 - 6;
  const direction = toX > fromX ? 1 : -1;
  const adjustedFromX = startMarkerId ? fromX + direction * 3 : fromX;
  const adjustedToX = _arrowHead !== 'none' ? toX - direction * 3 : toX;
  const startMarkerAttr = startMarkerId ? `marker-start="url(#${startMarkerId})"` : '';
  const endMarkerStr = _arrowHead !== 'none' ? `marker-end="url(#${markerId})"` : '';
  const endMarkerAttr = bidirectional
    ? `marker-start="url(#${markerId}-rev)" ${endMarkerStr}`
    : `${endMarkerStr} ${startMarkerAttr}`;

  let bgRect = '';
  if (style?.backgroundColor) {
    const msgWidth = Math.abs(toX - fromX);
    const minY = Math.min(y, toY);
    bgRect = `<rect x="${Math.min(fromX, toX)}" y="${minY - 15}" width="${msgWidth}" height="${Math.abs(delayPx) + 20}" fill="${style.backgroundColor}" opacity="0.3" rx="3" />`;
  }

  let angle = delayPx !== 0 ? Math.atan2(delayPx, toX - fromX) * 180 / Math.PI : 0;
  if (angle > 90) angle -= 180;
  if (angle < -90) angle += 180;
  const textTransform = angle !== 0 ? ` transform="rotate(${angle.toFixed(1)}, ${textX}, ${textY})"` : '';

  return `
    ${bgRect}
    <line x1="${adjustedFromX}" y1="${y}" x2="${adjustedToX}" y2="${toY}" stroke="${strokeColor}" stroke-width="1.5" ${strokeDasharray} ${endMarkerAttr} />
    <g${textTransform}>${renderMultilineText(text, textX, textY, 'middle', textColor, 12, theme.background)}</g>
  `;
}

export function renderNote(
  x: number, y: number, width: number, height: number, text: string, theme: Theme, style?: ElementStyle, noteShape?: 'note' | 'box' | 'abox' | 'rbox'
): string {
  const lines = text.split('\n');
  const fill = style?.backgroundColor || theme.noteFill;
  const stroke = style?.lineColor || theme.noteStroke;
  const textColor = style?.textColor || theme.noteText;

  const textSvg = lines.length > 1
    ? lines.map((line, i) => `<tspan x="${x + width / 2}" dy="${i === 0 ? 0 : 16}">${escapeXml(line)}</tspan>`).join('')
    : escapeXml(text);

  const textY = lines.length > 1 ? y + 16 : y + height / 2 + 4;
  const textEl = `<text x="${x + width / 2}" y="${textY}" text-anchor="middle" fill="${textColor}" font-family="${FONT_FAMILY}" font-size="11">${textSvg}</text>`;

  const shape = noteShape || 'note';
  let shapeSvg: string;
  if (shape === 'box') {
    shapeSvg = `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}" stroke="${stroke}" stroke-width="1" />`;
  } else if (shape === 'rbox') {
    shapeSvg = `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="6" ry="6" fill="${fill}" stroke="${stroke}" stroke-width="1" />`;
  } else if (shape === 'abox') {
    const a = 8;
    shapeSvg = `<polygon points="${x + a},${y} ${x + width - a},${y} ${x + width},${y + height / 2} ${x + width - a},${y + height} ${x + a},${y + height} ${x},${y + height / 2}" fill="${fill}" stroke="${stroke}" stroke-width="1" />`;
  } else {
    const foldSize = 8;
    shapeSvg = `<path d="M ${x} ${y} L ${x + width - foldSize} ${y} L ${x + width} ${y + foldSize} L ${x + width} ${y + height} L ${x} ${y + height} Z" fill="${fill}" stroke="${stroke}" stroke-width="1" />
    <path d="M ${x + width - foldSize} ${y} L ${x + width - foldSize} ${y + foldSize} L ${x + width} ${y + foldSize}" fill="none" stroke="${stroke}" stroke-width="1" />`;
  }

  return `${shapeSvg}\n    ${textEl}`;
}

export function renderActivation(
  x: number, startY: number, endY: number, width: number, theme: Theme, depth: number = 0, style?: import('../types').ActiveStyle
): string {
  const offsetX = x - width / 2 + depth * 3;
  const height = Math.max(endY - startY, 10);
  const fill = style?.fill ?? theme.activationFill;
  const stroke = style?.border?.color ?? theme.activationStroke;
  const sw = style?.border?.width ?? 1;
  const dashMap: Record<string, string> = { dashed: '6,4', dotted: '2,3' };
  const dash = style?.border?.dash && dashMap[style.border.dash] ? ` stroke-dasharray="${dashMap[style.border.dash]}"` : '';
  return `<rect x="${offsetX}" y="${startY}" width="${width}" height="${height}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash} />`;
}

export function renderFragment(
  x: number, y: number, width: number, height: number, type: string, label: string, theme: Theme, style?: ElementStyle
): string {
  const displayLabel = escapeXml(label);
  const isGroup = type === 'group';
  const typeUpper = isGroup ? (label || 'group') : type.toUpperCase();
  const labelBoxWidth = Math.max(35, typeUpper.length * 9 + 12);
  const labelBoxHeight = 20;
  const fill = style?.backgroundColor || theme.fragmentFill;
  const stroke = style?.lineColor || theme.fragmentStroke;

  const cut = 6;
  return `
    <rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}" fill-opacity="0.5" stroke="${stroke}" stroke-width="1.5" rx="2" />
    <path d="M ${x} ${y} L ${x + labelBoxWidth} ${y} L ${x + labelBoxWidth} ${y + labelBoxHeight - cut} L ${x + labelBoxWidth - cut} ${y + labelBoxHeight} L ${x} ${y + labelBoxHeight} Z" fill="${fill}" stroke="${stroke}" stroke-width="1" />
    <text x="${x + 5}" y="${y + 14}" fill="${theme.fragmentText}" font-family="${FONT_FAMILY}" font-size="11" font-weight="bold">${escapeXml(typeUpper)}</text>
    ${!isGroup && label ? `<text x="${x + labelBoxWidth + 10}" y="${y + 14}" fill="${theme.fragmentText}" font-family="${FONT_FAMILY}" font-size="11">[${displayLabel}]</text>` : ''}
  `;
}

export function renderFragmentDivider(x: number, y: number, width: number, label: string, theme: Theme): string {
  const displayLabel = escapeXml(label);
  return `
    <line x1="${x}" y1="${y}" x2="${x + width}" y2="${y}" stroke="${theme.fragmentStroke}" stroke-width="1" stroke-dasharray="8,4" />
    ${label ? `<text x="${x + 10}" y="${y + 15}" fill="${theme.fragmentText}" font-family="${FONT_FAMILY}" font-size="11">[${displayLabel}]</text>` : ''}
  `;
}

export function renderDivider(x: number, y: number, width: number, text: string, theme: Theme, style?: ElementStyle): string {
  const stroke = style?.lineColor || theme.fragmentStroke;
  const textColor = style?.textColor || theme.fragmentText;
  const bg = style?.backgroundColor || theme.background;
  const cy = y + 15;
  const triLine = (x1: number, x2: number) =>
    `<line x1="${x1}" y1="${cy - 3}" x2="${x2}" y2="${cy - 3}" stroke="${stroke}" stroke-width="1" />
     <line x1="${x1}" y1="${cy}" x2="${x2}" y2="${cy}" stroke="${stroke}" stroke-width="1" />
     <line x1="${x1}" y1="${cy + 3}" x2="${x2}" y2="${cy + 3}" stroke="${stroke}" stroke-width="1" />`;
  if (!text) return triLine(x, x + width);
  const displayText = escapeXml(text);
  const textWidth = text.length * 7 + 20;
  const textX = x + width / 2;
  return `
    ${triLine(x, textX - textWidth / 2)}
    <rect x="${textX - textWidth / 2}" y="${y + 3}" width="${textWidth}" height="24" fill="${bg}" rx="3" />
    <text x="${textX}" y="${y + 20}" text-anchor="middle" fill="${textColor}" font-family="${FONT_FAMILY}" font-size="12" font-weight="bold">${displayText}</text>
    ${triLine(textX + textWidth / 2, x + width)}
  `;
}

function renderDividerText(cx: number, cy: number, text: string, theme: Theme): string {
  if (!text) return '';
  const lines = text.split('\n');
  const startY = cy - (lines.length - 1) * 7;
  const tspans = lines.map((line, i) =>
    `<tspan x="${cx}" dy="${i === 0 ? 0 : 14}">${escapeXml(line)}</tspan>`
  ).join('');
  return `<text x="${cx}" y="${startY}" text-anchor="middle" fill="${theme.fragmentText}" font-family="${FONT_FAMILY}" font-size="12" font-weight="bold">${tspans}</text>`;
}

export function renderDividerDelay(x: number, y: number, width: number, height: number, text: string, lifelineXs: number[], theme: Theme): string {
  // Mask solid lifelines with background, then draw dotted ones
  let svg = lifelineXs.map(lx =>
    `<rect x="${lx - 3}" y="${y}" width="6" height="${height}" fill="${theme.background}" />
     <line x1="${lx}" y1="${y}" x2="${lx}" y2="${y + height}" stroke="#e53935" stroke-width="2" stroke-dasharray="2,3" />`
  ).join('');
  svg += renderDividerText(x + width / 2, y + height / 2 + 4, text, theme);
  return svg;
}

export function renderDividerTear(x: number, y: number, width: number, height: number, text: string, theme: Theme): string {
  const stroke = '#e53935';
  // Jagged zigzag line
  const step = 8;
  const amp = 4;
  let topPath = `M ${x} ${y + amp}`;
  let botPath = `M ${x} ${y + height - amp}`;
  for (let px = x; px < x + width; px += step) {
    const dir = ((px - x) / step) % 2 === 0 ? -amp : amp;
    topPath += ` L ${Math.min(px + step, x + width)} ${y + amp + dir}`;
    botPath += ` L ${Math.min(px + step, x + width)} ${y + height - amp + dir}`;
  }
  let svg = `
    <rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${theme.background}" />
    <path d="${topPath}" fill="none" stroke="${stroke}" stroke-width="1" />
    <path d="${botPath}" fill="none" stroke="${stroke}" stroke-width="1" />`;
  svg += renderDividerText(x + width / 2, y + height / 2 + 4, text, theme);
  return svg;
}

export function renderDelay(x: number, y: number, width: number, height: number, theme: Theme, text?: string): string {
  const label = text || '...';
  const lines = label.split('\n');
  const lineH = Math.round(11 * 1.3);
  const textY = y + height / 2 + 4 + (lines.length - 1) * lineH / 2;
  return `
    <line x1="${x}" y1="${y + 5}" x2="${x + width}" y2="${y + 5}" stroke="${theme.lifelineStroke}" stroke-width="1" stroke-dasharray="3,3" />
    <line x1="${x}" y1="${y + height - 5}" x2="${x + width}" y2="${y + height - 5}" stroke="${theme.lifelineStroke}" stroke-width="1" stroke-dasharray="3,3" />
    ${renderMultilineText(label, x + width / 2, textY, 'middle', theme.messageText, 11)}
  `;
}

export function renderDestroyX(x: number, y: number, theme: Theme): string {
  const size = 10;
  return `
    <line x1="${x - size}" y1="${y - size}" x2="${x + size}" y2="${y + size}" stroke="${theme.messageStroke}" stroke-width="2.5" />
    <line x1="${x + size}" y1="${y - size}" x2="${x - size}" y2="${y + size}" stroke="${theme.messageStroke}" stroke-width="2.5" />
  `;
}

export function renderReference(
  x: number, y: number, width: number, height: number, text: string, theme: Theme
): string {
  const displayText = escapeXml(text);
  const labelBoxWidth = 30;
  const labelBoxHeight = 16;
  return `
    <rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${theme.noteFill}" stroke="${theme.noteStroke}" stroke-width="1.5" rx="2" />
    <rect x="${x}" y="${y}" width="${labelBoxWidth}" height="${labelBoxHeight}" fill="${theme.noteStroke}" stroke="${theme.noteStroke}" stroke-width="1" />
    <text x="${x + 5}" y="${y + 12}" fill="${theme.background}" font-family="${FONT_FAMILY}" font-size="10" font-weight="bold">ref</text>
    <text x="${x + width / 2}" y="${y + height / 2 + 5}" text-anchor="middle" fill="${theme.noteText}" font-family="${FONT_FAMILY}" font-size="12">${displayText}</text>
  `;
}

export function renderBoxRegion(
  x: number, y: number, width: number, height: number, title: string | undefined, color: string | undefined, theme: Theme
): string {
  const fill = color || theme.fragmentFill;
  return `
    <rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}" fill-opacity="0.3" stroke="${theme.fragmentStroke}" stroke-width="1" stroke-dasharray="6,3" rx="4" />
    ${title ? `<text x="${x + width / 2}" y="${y - 5}" text-anchor="middle" fill="${theme.fragmentText}" font-family="${FONT_FAMILY}" font-size="11" font-weight="bold">${parseFormattedText(title)}</text>` : ''}
  `;
}

export function renderGroupRegion(
  x: number, y: number, width: number, height: number, label: string, color: string | undefined, theme: Theme, border?: import('../types').LifelineStyle
): string {
  const fill = color || theme.fragmentFill;
  const strokeColor = border?.color ?? theme.fragmentStroke;
  const strokeWidth = border?.width ?? 1.5;
  const dashMap: Record<string, string> = { dashed: '6,4', dotted: '2,3' };
  const dash = border?.dash && dashMap[border.dash] ? ` stroke-dasharray="${dashMap[border.dash]}"` : '';
  return `
    <rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}" fill-opacity="0.2" stroke="${strokeColor}" stroke-width="${strokeWidth}"${dash} rx="4" />
    ${label ? renderMultilineText(label, x + width / 2, y - 5, 'middle', theme.fragmentText, 11) : ''}
  `;
}

export function renderFrame(
  x: number, y: number, width: number, height: number, title: string, color: string | undefined, theme: Theme
): string {
  const stroke = color || theme.fragmentStroke;
  const labelBoxWidth = Math.max(50, title.length * 7 + 20);
  return `
    <rect x="${x}" y="${y}" width="${width}" height="${height}" fill="none" stroke="${stroke}" stroke-width="2" rx="3" />
    <rect x="${x}" y="${y}" width="${labelBoxWidth}" height="22" fill="${theme.background}" stroke="${stroke}" stroke-width="1.5" rx="3" />
    <text x="${x + 8}" y="${y + 16}" fill="${theme.fragmentText}" font-family="${FONT_FAMILY}" font-size="12" font-weight="bold">${escapeXml(title)}</text>
  `;
}
