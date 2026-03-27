export function escapeXml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function parseFormattedText(text) {
  let result = text.replace(/\\\*/g, '\x01').replace(/\\\//g, '\x02')
    .replace(/\\-/g, '\x03').replace(/\\\+/g, '\x04');
  result = escapeXml(result);
  result = result.replace(/\*\*(.+?)\*\*/gs, '<tspan font-weight="bold">$1</tspan>');
  result = result.replace(/\/\/(.+?)\/\//gs, '<tspan font-style="italic">$1</tspan>');
  result = result.replace(/__(.+?)__/gs, '<tspan text-decoration="underline">$1</tspan>');
  result = result.replace(/~~(.+?)~~/gs, '<tspan text-decoration="line-through">$1</tspan>');
  result = result.replace(/--(.+?)--/gs, '<tspan font-size="0.8em">$1</tspan>');
  result = result.replace(/\+\+(.+?)\+\+/gs, '<tspan font-size="1.2em">$1</tspan>');
  result = result.replace(/&quot;&quot;(.+?)&quot;&quot;/g, '<tspan font-family="\'Courier New\', Menlo, monospace">$1</tspan>');
  result = result.replace(/&lt;color:(#?\w+)&gt;(.+?)&lt;\/color&gt;/g, (_, c, t) => {
    const color = c.startsWith('#') && !/^#[0-9a-fA-F]{3,8}$/.test(c) ? c.slice(1) : c;
    return `<tspan fill="${color}">${t}</tspan>`;
  });
  result = result.replace(/&lt;size:(\d+)&gt;(.+?)&lt;\/size&gt;/g, '<tspan font-size="$1">$2</tspan>');
  result = result.replace(/&lt;sub&gt;(.+?)&lt;\/sub&gt;/g, '<tspan baseline-shift="sub" font-size="0.7em">$1</tspan>');
  result = result.replace(/&lt;sup&gt;(.+?)&lt;\/sup&gt;/g, '<tspan baseline-shift="super" font-size="0.7em">$1</tspan>');
  result = result.replace(/\x01/g, '*').replace(/\x02/g, '/').replace(/\x03/g, '-').replace(/\x04/g, '+');
  return result;
}

export function renderMultilineText(text, x, y, anchor, fill, fontSize = 12, bgColor) {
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
    return `${bg}<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${fill}" font-family="Arial, sans-serif" font-size="${fontSize}">${formatted}</text>`;
  }
  const startY = y - (lines.length - 1) * lineH;
  const tspans = lines.map((line, i) => {
    const prior = lines.slice(0, i).join('\n');
    const opens = [...prior.matchAll(/<tspan([^>]*)>/g)].map(m => m[1] ?? '');
    const closeCount = (prior.match(/<\/tspan>/g) || []).length;
    const unclosed = opens.slice(closeCount);
    const prefix = unclosed.map(a => `<tspan${a}>`).join('');
    const suffix = unclosed.map(() => '</tspan>').join('');
    return `<tspan x="${x}" dy="${i === 0 ? 0 : lineH}">${prefix}${line}${suffix}</tspan>`;
  }).join('');
  return `${bg}<text x="${x}" y="${startY}" text-anchor="${anchor}" fill="${fill}" font-family="Arial, sans-serif" font-size="${fontSize}">${tspans}</text>`;
}

export function createArrowHead(type, id, color, reverse) {
  if (reverse) {
    // Manually mirrored markers for resvg compatibility (no auto-start-reverse)
    if (type === 'filled') return `<marker id="${id}" markerWidth="10" markerHeight="7" refX="0" refY="3.5" orient="auto"><polygon points="10 0, 0 3.5, 10 7" fill="${color}" /></marker>`;
    if (type === 'open') return `<marker id="${id}" markerWidth="10" markerHeight="7" refX="0" refY="3.5" orient="auto"><polyline points="10 0, 0 3.5, 10 7" fill="none" stroke="${color}" stroke-width="1.5" /></marker>`;
  }
  if (type === 'filled') return `<marker id="${id}" markerWidth="10" markerHeight="7" refX="10" refY="3.5" orient="auto"><polygon points="0 0, 10 3.5, 0 7" fill="${color}" /></marker>`;
  if (type === 'open') return `<marker id="${id}" markerWidth="10" markerHeight="7" refX="10" refY="3.5" orient="auto"><polyline points="0 0, 10 3.5, 0 7" fill="none" stroke="${color}" stroke-width="1.5" /></marker>`;
  if (type === 'circle') return `<marker id="${id}" markerWidth="10" markerHeight="10" refX="5" refY="5" orient="auto"><circle cx="5" cy="5" r="4" fill="none" stroke="${color}" stroke-width="1.5" /></marker>`;
  return `<marker id="${id}" markerWidth="10" markerHeight="10" refX="5" refY="5" orient="auto"><line x1="0" y1="0" x2="10" y2="10" stroke="${color}" stroke-width="2" /><line x1="10" y1="0" x2="0" y2="10" stroke="${color}" stroke-width="2" /></marker>`;
}

export function createStartMarker(type, id, color) {
  if (type === 'circle') return `<marker id="${id}" markerWidth="10" markerHeight="10" refX="5" refY="5" orient="auto"><circle cx="5" cy="5" r="4" fill="none" stroke="${color}" stroke-width="1.5" /></marker>`;
  return `<marker id="${id}" markerWidth="10" markerHeight="10" refX="5" refY="5" orient="auto"><line x1="0" y1="0" x2="10" y2="10" stroke="${color}" stroke-width="2" /><line x1="10" y1="0" x2="0" y2="10" stroke="${color}" stroke-width="2" /></marker>`;
}

export function renderLifeline(x, startY, endY, theme, ls) {
  const color = ls?.color ?? theme.lifelineStroke;
  const width = ls?.width ?? 1;
  const dashMap = { dashed: '6,4', dotted: '2,3' };
  const dash = ls?.dash && dashMap[ls.dash] ? ` stroke-dasharray="${dashMap[ls.dash]}"` : '';
  return `<line x1="${x}" y1="${startY}" x2="${x}" y2="${endY}" stroke="${color}" stroke-width="${width}"${dash} />`;
}

export function renderActivation(x, startY, endY, width, theme, depth = 0, style) {
  const offsetX = x - width / 2 + depth * 3;
  const height = Math.max(endY - startY, 10);
  const fill = style?.fill ?? theme.activationFill;
  const stroke = style?.border?.color ?? theme.activationStroke;
  const sw = style?.border?.width ?? 1;
  const dashMap = { dashed: '6,4', dotted: '2,3' };
  const dash = style?.border?.dash && dashMap[style.border.dash] ? ` stroke-dasharray="${dashMap[style.border.dash]}"` : '';
  return `<rect x="${offsetX}" y="${startY}" width="${width}" height="${height}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash} />`;
}

export function renderDestroyX(x, y, theme) {
  const s = 10;
  return `<line x1="${x-s}" y1="${y-s}" x2="${x+s}" y2="${y+s}" stroke="${theme.messageStroke}" stroke-width="2.5" /><line x1="${x+s}" y1="${y-s}" x2="${x-s}" y2="${y+s}" stroke="${theme.messageStroke}" stroke-width="2.5" />`;
}

export function renderFragment(x, y, width, height, type, label, theme, style, fontSize = 11) {
  const isGroup = type === 'group';
  const typeUpper = isGroup ? (label || 'group') : type.toUpperCase();
  const labelBoxWidth = Math.max(35, typeUpper.length * 9 + 12);
  const labelBoxHeight = 20;
  const fill = style?.backgroundColor || theme.fragmentFill;
  const stroke = style?.lineColor || theme.fragmentStroke;
  const cut = 6;
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}" fill-opacity="0.5" stroke="${stroke}" stroke-width="1.5" rx="2" /><path d="M ${x} ${y} L ${x+labelBoxWidth} ${y} L ${x+labelBoxWidth} ${y+labelBoxHeight-cut} L ${x+labelBoxWidth-cut} ${y+labelBoxHeight} L ${x} ${y+labelBoxHeight} Z" fill="${fill}" stroke="${stroke}" stroke-width="1" /><text x="${x+5}" y="${y+14}" fill="${theme.fragmentText}" font-family="Arial, sans-serif" font-size="${fontSize}" font-weight="bold">${escapeXml(typeUpper)}</text>${!isGroup && label ? `<text x="${x+labelBoxWidth+10}" y="${y+14}" fill="${theme.fragmentText}" font-family="Arial, sans-serif" font-size="${fontSize}">[${escapeXml(label)}]</text>` : ''}`;
}

export function renderFragmentDivider(x, y, width, label, theme) {
  return `<line x1="${x}" y1="${y}" x2="${x+width}" y2="${y}" stroke="${theme.fragmentStroke}" stroke-width="1" stroke-dasharray="8,4" />${label ? `<text x="${x+10}" y="${y+15}" fill="${theme.fragmentText}" font-family="Arial, sans-serif" font-size="11">[${escapeXml(label)}]</text>` : ''}`;
}

function renderDividerText(cx, cy, text, theme) {
  if (!text) return '';
  const lines = text.split('\n');
  const startY = cy - (lines.length - 1) * 7;
  const tspans = lines.map((line, i) => `<tspan x="${cx}" dy="${i === 0 ? 0 : 14}">${escapeXml(line)}</tspan>`).join('');
  return `<text x="${cx}" y="${startY}" text-anchor="middle" fill="${theme.fragmentText}" font-family="Arial, sans-serif" font-size="12" font-weight="bold">${tspans}</text>`;
}

export function renderDivider(x, y, width, text, theme, style) {
  const stroke = style?.lineColor || theme.fragmentStroke;
  const textColor = style?.textColor || theme.fragmentText;
  const bg = style?.backgroundColor || theme.background;
  const cy = y + 15;
  const triLine = (x1, x2) =>
    `<line x1="${x1}" y1="${cy-3}" x2="${x2}" y2="${cy-3}" stroke="${stroke}" stroke-width="1" /><line x1="${x1}" y1="${cy}" x2="${x2}" y2="${cy}" stroke="${stroke}" stroke-width="1" /><line x1="${x1}" y1="${cy+3}" x2="${x2}" y2="${cy+3}" stroke="${stroke}" stroke-width="1" />`;
  if (!text) return triLine(x, x + width);
  const textWidth = text.length * 7 + 20;
  const textX = x + width / 2;
  return `${triLine(x, textX - textWidth/2)}<rect x="${textX - textWidth/2}" y="${y+3}" width="${textWidth}" height="24" fill="${bg}" rx="3" /><text x="${textX}" y="${y+20}" text-anchor="middle" fill="${textColor}" font-family="Arial, sans-serif" font-size="12" font-weight="bold">${escapeXml(text)}</text>${triLine(textX + textWidth/2, x + width)}`;
}

export function renderDividerDelay(x, y, width, height, text, lifelineXs, theme) {
  let svg = lifelineXs.map(lx =>
    `<rect x="${lx-3}" y="${y}" width="6" height="${height}" fill="${theme.background}" /><line x1="${lx}" y1="${y}" x2="${lx}" y2="${y+height}" stroke="#e53935" stroke-width="2" stroke-dasharray="2,3" />`
  ).join('');
  svg += renderDividerText(x + width / 2, y + height / 2 + 4, text, theme);
  return svg;
}

export function renderDividerTear(x, y, width, height, text, theme) {
  const stroke = '#e53935';
  const step = 8, amp = 4;
  let topPath = `M ${x} ${y+amp}`, botPath = `M ${x} ${y+height-amp}`;
  for (let px = x; px < x + width; px += step) {
    const dir = ((px - x) / step) % 2 === 0 ? -amp : amp;
    topPath += ` L ${Math.min(px+step, x+width)} ${y+amp+dir}`;
    botPath += ` L ${Math.min(px+step, x+width)} ${y+height-amp+dir}`;
  }
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${theme.background}" /><path d="${topPath}" fill="none" stroke="${stroke}" stroke-width="1" /><path d="${botPath}" fill="none" stroke="${stroke}" stroke-width="1" />${renderDividerText(x + width/2, y + height/2 + 4, text, theme)}`;
}

export function renderDelay(x, y, width, height, theme, text, fontSize = 11) {
  const label = text || '...';
  const lines = label.split('\n');
  const lineH = Math.round(fontSize * 1.3);
  const textY = y + height / 2 + 4 + (lines.length - 1) * lineH / 2;
  return `<line x1="${x}" y1="${y+5}" x2="${x+width}" y2="${y+5}" stroke="${theme.lifelineStroke}" stroke-width="1" stroke-dasharray="3,3" /><line x1="${x}" y1="${y+height-5}" x2="${x+width}" y2="${y+height-5}" stroke="${theme.lifelineStroke}" stroke-width="1" stroke-dasharray="3,3" />${renderMultilineText(label, x + width/2, textY, 'middle', theme.messageText, fontSize)}`;
}

export function renderReference(x, y, width, height, text, theme, fontSize = 12) {
  const labelBoxWidth = 30, labelBoxHeight = 16;
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${theme.noteFill}" stroke="${theme.noteStroke}" stroke-width="1.5" rx="2" /><rect x="${x}" y="${y}" width="${labelBoxWidth}" height="${labelBoxHeight}" fill="${theme.noteStroke}" stroke="${theme.noteStroke}" stroke-width="1" /><text x="${x+5}" y="${y+12}" fill="${theme.background}" font-family="Arial, sans-serif" font-size="10" font-weight="bold">ref</text><text x="${x+width/2}" y="${y+height/2+5}" text-anchor="middle" fill="${theme.noteText}" font-family="Arial, sans-serif" font-size="${fontSize}">${escapeXml(text)}</text>`;
}

export function renderBoxRegion(x, y, width, height, title, color, theme) {
  const fill = color || theme.fragmentFill;
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}" fill-opacity="0.3" stroke="${theme.fragmentStroke}" stroke-width="1" stroke-dasharray="6,3" rx="4" />${title ? `<text x="${x+width/2}" y="${y-5}" text-anchor="middle" fill="${theme.fragmentText}" font-family="Arial, sans-serif" font-size="11" font-weight="bold">${parseFormattedText(title)}</text>` : ''}`;
}

export function renderGroupRegion(x, y, width, height, label, color, theme, border) {
  const fill = color || theme.fragmentFill;
  const strokeColor = border?.color ?? theme.fragmentStroke;
  const strokeWidth = border?.width ?? 1.5;
  const dashMap = { dashed: '6,4', dotted: '2,3' };
  const dash = border?.dash && dashMap[border.dash] ? ` stroke-dasharray="${dashMap[border.dash]}"` : '';
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}" fill-opacity="0.2" stroke="${strokeColor}" stroke-width="${strokeWidth}"${dash} rx="4" />${label ? renderMultilineText(label, x + width/2, y - 5, 'middle', theme.fragmentText, 11) : ''}`;
}

export function renderFrame(x, y, width, height, title, color, theme) {
  const stroke = color || theme.fragmentStroke;
  const labelBoxWidth = Math.max(50, title.length * 7 + 20);
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="none" stroke="${stroke}" stroke-width="2" rx="3" /><rect x="${x}" y="${y}" width="${labelBoxWidth}" height="22" fill="${theme.background}" stroke="${stroke}" stroke-width="1.5" rx="3" /><text x="${x+8}" y="${y+16}" fill="${theme.fragmentText}" font-family="Arial, sans-serif" font-size="12" font-weight="bold">${escapeXml(title)}</text>`;
}
