import { escapeXml, renderMultilineText } from './svg-helpers.js';

export function renderParticipantBox(participant, x, y, width, height, theme, defaultStyle, fontSize = 13) {
  const boxX = x - width / 2, boxY = y - height / 2;
  const pFill = participant.fill === 'none' ? 'none' : (participant.fill ?? defaultStyle?.fill ?? theme.participantFill);
  const pStroke = participant.border?.color ?? defaultStyle?.border?.color ?? theme.participantStroke;
  const pStrokeW = participant.border?.width ?? defaultStyle?.border?.width ?? 1.5;
  const dashMap = { dashed: '6,4', dotted: '2,3' };
  const effectiveDash = participant.border?.dash ?? defaultStyle?.border?.dash;
  const pDash = effectiveDash && dashMap[effectiveDash] ? ` stroke-dasharray="${dashMap[effectiveDash]}"` : '';
  const lineH = Math.round(fontSize * 1.3);

  const nameText = (tx, ty, fs = 12) => renderMultilineText(participant.name, tx, ty, 'middle', theme.participantText, fs);

  switch (participant.type) {
    case 'actor': {
      const hr = 10, bh = 10, as = 10;
      return `<circle cx="${x}" cy="${boxY+hr}" r="${hr}" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} /><line x1="${x}" y1="${boxY+hr*2}" x2="${x}" y2="${boxY+hr*2+bh}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} /><line x1="${x-as}" y1="${boxY+hr*2+5}" x2="${x+as}" y2="${boxY+hr*2+5}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} /><line x1="${x}" y1="${boxY+hr*2+bh}" x2="${x-7}" y2="${boxY+height}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} /><line x1="${x}" y1="${boxY+hr*2+bh}" x2="${x+7}" y2="${boxY+height}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />${nameText(x, boxY+height+15)}`;
    }
    case 'boundary': {
      const cr = 12, bx = x - cr - 8;
      return `<circle cx="${x+5}" cy="${y}" r="${cr}" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} /><line x1="${bx}" y1="${boxY+5}" x2="${bx}" y2="${boxY+height-5}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} /><line x1="${bx}" y1="${y}" x2="${x+5-cr}" y2="${y}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />${nameText(x, boxY+height+15)}`;
    }
    case 'control': {
      const cr = 12, cy = y + 5, ax = x - 3, ay = cy - cr;
      return `<circle cx="${x}" cy="${cy}" r="${cr}" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} /><polygon points="${ax},${ay} ${ax+6},${ay-5} ${ax+4},${ay} ${ax+6},${ay+5}" fill="${pStroke}" stroke="${pStroke}" stroke-width="1" />${nameText(x, boxY+height+15)}`;
    }
    case 'entity': {
      const cr = 12;
      return `<circle cx="${x}" cy="${y-3}" r="${cr}" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} /><line x1="${x-15}" y1="${boxY+height-5}" x2="${x+15}" y2="${boxY+height-5}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />${nameText(x, boxY+height+15)}`;
    }
    case 'database': {
      const cw = width * 0.6, ch = height - 5, ery = 6, cx = x - cw / 2;
      return `<path d="M ${cx} ${boxY+ery} L ${cx} ${boxY+ch-ery} Q ${cx} ${boxY+ch+ery} ${x} ${boxY+ch+ery} Q ${cx+cw} ${boxY+ch+ery} ${cx+cw} ${boxY+ch-ery} L ${cx+cw} ${boxY+ery}" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} /><ellipse cx="${x}" cy="${boxY+ery}" rx="${cw/2}" ry="${ery}" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />${nameText(x, boxY+height+15)}`;
    }
    case 'collections': {
      const o = 4;
      return `<rect x="${boxX+o*2}" y="${boxY}" width="${width-o*2}" height="${height-o*2}" rx="2" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} /><rect x="${boxX+o}" y="${boxY+o}" width="${width-o*2}" height="${height-o*2}" rx="2" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} /><rect x="${boxX}" y="${boxY+o*2}" width="${width-o*2}" height="${height-o*2}" rx="2" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />${nameText(x, boxY+height+15)}`;
    }
    case 'queue': {
      const ry = 6;
      const lines = participant.name.split('\n');
      const textY = y + 5 + (lines.length - 1) * lineH / 2;
      return `<path d="M ${boxX+width-ry} ${boxY} L ${boxX+ry} ${boxY} Q ${boxX-ry} ${boxY} ${boxX-ry} ${boxY+height/2} Q ${boxX-ry} ${boxY+height} ${boxX+ry} ${boxY+height} L ${boxX+width-ry} ${boxY+height}" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} /><ellipse cx="${boxX+width-ry}" cy="${boxY+height/2}" rx="${ry}" ry="${height/2}" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />${renderMultilineText(participant.name, x, textY, 'middle', theme.participantText, fontSize)}`;
    }
    case 'rparticipant':
      return `<rect x="${boxX}" y="${boxY}" width="${width}" height="${height}" rx="10" ry="10" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />${nameText(x, y+5, fontSize)}`;
    default: {
      const lines = participant.name.split('\n');
      const textY = y + 5 + (lines.length - 1) * lineH / 2;
      return `<rect x="${boxX}" y="${boxY}" width="${width}" height="${height}" rx="3" fill="${pFill}" stroke="${pStroke}" stroke-width="${pStrokeW}"${pDash} />${renderMultilineText(participant.name, x, textY, 'middle', theme.participantText, fontSize)}`;
    }
  }
}

export function renderMessage(fromX, toX, y, text, arrowType, _arrowHead, theme, markerId, bidirectional, startMarkerId, style, delay, messageHeight, fontSize = 12, sizes = {}) {
  const isSelfMessage = Math.abs(fromX - toX) < 1;
  const strokeDasharray = arrowType === 'dashed' ? 'stroke-dasharray="6,4"' : '';
  const strokeColor = style?.lineColor || theme.messageStroke;
  const textColor = style?.textColor || theme.messageText;
  const delayPx = (delay ?? 0) * (messageHeight ?? 45);
  const selfW = sizes.selfMessageWidth ?? 30;
  const selfH = sizes.selfMessageHeight ?? 25;

  if (isSelfMessage) {
    return `<path d="M ${fromX} ${y} L ${fromX+selfW} ${y} L ${fromX+selfW} ${y+selfH} L ${fromX+5} ${y+selfH}" fill="none" stroke="${strokeColor}" stroke-width="1.5" ${strokeDasharray} marker-end="url(#${markerId})" />${renderMultilineText(text, fromX+selfW+5, y+selfH/2+4, 'start', textColor, fontSize, theme.background)}`;
  }

  const toY = y + delayPx;
  const textX = (fromX + toX) / 2, textY = (y + toY) / 2 - 6;
  const direction = toX > fromX ? 1 : -1;
  const adjustedFromX = startMarkerId ? fromX + direction * 3 : fromX;
  const adjustedToX = _arrowHead !== 'none' ? toX - direction * 3 : toX;
  const startMarkerAttr = startMarkerId ? `marker-start="url(#${startMarkerId})"` : '';
  const endMarkerStr = _arrowHead !== 'none' ? `marker-end="url(#${markerId})"` : '';
  const endMarkerAttr = bidirectional ? `marker-start="url(#${markerId}-rev)" ${endMarkerStr}` : `${endMarkerStr} ${startMarkerAttr}`;

  let bgRect = '';
  if (style?.backgroundColor) {
    const msgWidth = Math.abs(toX - fromX);
    const minY = Math.min(y, toY);
    bgRect = `<rect x="${Math.min(fromX, toX)}" y="${minY-15}" width="${msgWidth}" height="${Math.abs(delayPx)+20}" fill="${style.backgroundColor}" opacity="0.3" rx="3" />`;
  }

  let angle = delayPx !== 0 ? Math.atan2(delayPx, toX - fromX) * 180 / Math.PI : 0;
  if (angle > 90) angle -= 180;
  if (angle < -90) angle += 180;
  const textTransform = angle !== 0 ? ` transform="rotate(${angle.toFixed(1)}, ${textX}, ${textY})"` : '';

  return `${bgRect}<line x1="${adjustedFromX}" y1="${y}" x2="${adjustedToX}" y2="${toY}" stroke="${strokeColor}" stroke-width="1.5" ${strokeDasharray} ${endMarkerAttr} /><g${textTransform}>${renderMultilineText(text, textX, textY, 'middle', textColor, fontSize, theme.background)}</g>`;
}

export function renderNote(x, y, width, height, text, theme, style, noteShape, fontSize = 11) {
  const lines = text.split('\n');
  const fill = style?.backgroundColor || theme.noteFill;
  const stroke = style?.lineColor || theme.noteStroke;
  const textColor = style?.textColor || theme.noteText;
  const lineH = Math.round(fontSize * 1.3);

  const textSvg = lines.length > 1
    ? lines.map((line, i) => `<tspan x="${x+width/2}" dy="${i === 0 ? 0 : lineH}">${escapeXml(line)}</tspan>`).join('')
    : escapeXml(text);
  const textY = lines.length > 1 ? y + lineH + 2 : y + height / 2 + 4;
  const textEl = `<text x="${x+width/2}" y="${textY}" text-anchor="middle" fill="${textColor}" font-family="Arial, sans-serif" font-size="${fontSize}">${textSvg}</text>`;

  const shape = noteShape || 'note';
  let shapeSvg;
  if (shape === 'box') shapeSvg = `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}" stroke="${stroke}" stroke-width="1" />`;
  else if (shape === 'rbox') shapeSvg = `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="6" ry="6" fill="${fill}" stroke="${stroke}" stroke-width="1" />`;
  else if (shape === 'abox') {
    const a = 8;
    shapeSvg = `<polygon points="${x+a},${y} ${x+width-a},${y} ${x+width},${y+height/2} ${x+width-a},${y+height} ${x+a},${y+height} ${x},${y+height/2}" fill="${fill}" stroke="${stroke}" stroke-width="1" />`;
  } else {
    const fs = 8;
    shapeSvg = `<path d="M ${x} ${y} L ${x+width-fs} ${y} L ${x+width} ${y+fs} L ${x+width} ${y+height} L ${x} ${y+height} Z" fill="${fill}" stroke="${stroke}" stroke-width="1" /><path d="M ${x+width-fs} ${y} L ${x+width-fs} ${y+fs} L ${x+width} ${y+fs}" fill="none" stroke="${stroke}" stroke-width="1" />`;
  }
  return `${shapeSvg}\n${textEl}`;
}
