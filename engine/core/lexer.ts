/**
 * Shared lexer utilities used by every diagram-type parser.
 *
 * Extracted from the original sequence parser so workflow/architecture parsers
 * reuse the same line-cleaning, color-resolution, style-token, and arrow-grammar
 * helpers. Pure string work — no DOM, no I/O.
 */
import type { ArrowType, ArrowHead, ElementStyle } from '../types';

/** Convert literal `\n` in DSL text to real newlines. */
export function nl(text: string): string {
  return text.replace(/\\n/g, '\n');
}

/** Strip surrounding quotes and resolve literal `\n`, returning the display name. */
export function cleanName(name: string): string {
  return nl(name.replace(/^["']|["']$/g, '').trim());
}

/** Named CSS colors accepted by the `#name` color token. */
export const CSS_COLORS = new Set([
  'black','silver','gray','white','maroon','red','purple','fuchsia','green','lime','olive','yellow','navy','blue','teal','aqua','orange','aliceblue','antiquewhite','aquamarine','azure','beige','bisque','blanchedalmond','blueviolet','brown','burlywood','cadetblue','chartreuse','chocolate','coral','cornflowerblue','cornsilk','crimson','cyan','darkblue','darkcyan','darkgoldenrod','darkgray','darkgreen','darkgrey','darkkhaki','darkmagenta','darkolivegreen','darkorange','darkorchid','darkred','darksalmon','darkseagreen','darkslateblue','darkslategray','darkslategrey','darkturquoise','darkviolet','deeppink','deepskyblue','dimgray','dimgrey','dodgerblue','firebrick','floralwhite','forestgreen','gainsboro','ghostwhite','gold','goldenrod','greenyellow','grey','honeydew','hotpink','indianred','indigo','ivory','khaki','lavender','lavenderblush','lawngreen','lemonchiffon','lightblue','lightcoral','lightcyan','lightgoldenrodyellow','lightgray','lightgreen','lightgrey','lightpink','lightsalmon','lightseagreen','lightskyblue','lightslategray','lightslategrey','lightsteelblue','lightyellow','limegreen','linen','magenta','mediumaquamarine','mediumblue','mediumorchid','mediumpurple','mediumseagreen','mediumslateblue','mediumspringgreen','mediumturquoise','mediumvioletred','midnightblue','mintcream','mistyrose','moccasin','navajowhite','oldlace','olivedrab','orangered','orchid','palegoldenrod','palegreen','paleturquoise','palevioletred','papayawhip','peachpuff','peru','pink','plum','powderblue','rosybrown','royalblue','saddlebrown','salmon','sandybrown','seagreen','seashell','sienna','skyblue','slateblue','slategray','slategrey','snow','springgreen','steelblue','tan','thistle','tomato','turquoise','violet','wheat','whitesmoke','yellowgreen',
]);

/**
 * Resolve a `#color` token: `#name` for a named CSS color, `#hex` for hex codes.
 * Returns `undefined` if the token is not a recognized color.
 */
export function resolveColor(raw: string): string | undefined {
  if (!raw.startsWith('#')) return CSS_COLORS.has(raw.toLowerCase()) ? raw : undefined;
  if (raw.toLowerCase() === '#nofill') return 'none';
  // Valid hex: #rgb, #rrggbb, #rrggbbaa
  if (/^#[0-9a-fA-F]{3,8}$/.test(raw)) return raw;
  // #namedcolor
  const name = raw.slice(1).toLowerCase();
  return CSS_COLORS.has(name) ? name : undefined;
}

/** Parse semicolon-separated style tokens: `#color;width;solid|dashed|dotted` (any order). */
export function parseStyleTokens(raw: string): { color?: string; width?: number; dash?: string } {
  const result: { color?: string; width?: number; dash?: string } = {};
  for (const tok of raw.split(';').map((s) => s.trim()).filter(Boolean)) {
    if (/^(solid|dashed|dotted)$/i.test(tok)) result.dash = tok.toLowerCase();
    else if (/^\d+$/.test(tok)) result.width = parseInt(tok);
    else {
      const c = resolveColor(tok);
      if (c) result.color = c;
    }
  }
  return result;
}

/** Parse an arrow grammar token into its type/head/bidirectional/start-marker fields. */
export function parseArrow(arrow: string): {
  arrowType: ArrowType;
  arrowHead: ArrowHead;
  bidirectional: boolean;
  startMarker?: 'circle' | 'cross';
} {
  const bidirectional = arrow.startsWith('<') && arrow.endsWith('>');
  const isDashed = arrow.includes('--');
  const isOpen = arrow.includes('>>') || arrow.includes('<<');
  const isCross = arrow.endsWith('x') || arrow.endsWith('X');
  const isCircleEnd = arrow.endsWith('o') && !arrow.startsWith('o');
  const isCircleStart = arrow.startsWith('o');
  const isCrossStart = arrow.startsWith('x') || arrow.startsWith('X');

  const hasHead = arrow.endsWith('>') || arrow.startsWith('<') || isCross || isCircleEnd;

  let arrowHead: ArrowHead = 'filled';
  if (isCross) arrowHead = 'cross';
  else if (isCircleEnd) arrowHead = 'circle';
  else if (isOpen) arrowHead = 'open';
  else if (!hasHead) arrowHead = 'none';

  let startMarker: 'circle' | 'cross' | undefined;
  if (isCircleStart) startMarker = 'circle';
  if (isCrossStart) startMarker = 'cross';

  return {
    arrowType: isDashed ? 'dashed' : 'solid',
    arrowHead,
    bidirectional,
    startMarker,
  };
}

/** Parse trailing `#color` suffix from a message/note text body into an ElementStyle. */
export function parseElementStyle(text: string): { cleanText: string; style?: ElementStyle } {
  const styleMatch = text.match(/\s+(#(?:[a-fA-F0-9]{3,8}|[a-zA-Z]+))(?:\s|$)/);
  if (!styleMatch) return { cleanText: text };
  const colorStr = styleMatch[1]!;
  const cleanText = text.replace(styleMatch[0], ' ').trim();
  return { cleanText, style: { backgroundColor: colorStr } };
}