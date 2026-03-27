"""SVG helper functions – ported from go-cli/renderer/helpers.go + shapes.go + fragments.go."""
from __future__ import annotations
import math, re
from html import escape as _esc
from .types import Theme, LifelineStyle, ElementStyle, ActiveStyle, Participant, BorderStyle, ArrowType, ArrowHead

def esc(t: str) -> str:
    return _esc(t, quote=True)

_RE_B = re.compile(r'\*\*(.+?)\*\*', re.S)
_RE_I = re.compile(r'//(.+?)//', re.S)
_RE_U = re.compile(r'__(.+?)__', re.S)
_RE_S = re.compile(r'~~(.+?)~~', re.S)
_RE_SM = re.compile(r'--(.+?)--', re.S)
_RE_BG = re.compile(r'\+\+(.+?)\+\+', re.S)
_RE_MONO = re.compile(r'&quot;&quot;(.+?)&quot;&quot;')
_RE_COLOR = re.compile(r'&lt;color:(#?\w+)&gt;(.+?)&lt;/color&gt;')
_RE_SIZE = re.compile(r'&lt;size:(\d+)&gt;(.+?)&lt;/size&gt;')
_RE_SUB = re.compile(r'&lt;sub&gt;(.+?)&lt;/sub&gt;')
_RE_SUP = re.compile(r'&lt;sup&gt;(.+?)&lt;/sup&gt;')

def _resolve_fmt_color(m):
    c = m.group(1)
    if c.startswith('#') and not re.match(r'^#[0-9a-fA-F]{3,8}$', c):
        c = c[1:]
    return f'<tspan fill="{c}">{m.group(2)}</tspan>'

def _fmt(t: str) -> str:
    # Escape sequences: \* \/ \- \+ → placeholders
    r = t.replace('\\*', '\x01').replace('\\/', '\x02').replace('\\-', '\x03').replace('\\+', '\x04')
    r = esc(r)
    r = _RE_B.sub(r'<tspan font-weight="bold">\1</tspan>', r)
    r = _RE_I.sub(r'<tspan font-style="italic">\1</tspan>', r)
    r = _RE_U.sub(r'<tspan text-decoration="underline">\1</tspan>', r)
    r = _RE_S.sub(r'<tspan text-decoration="line-through">\1</tspan>', r)
    r = _RE_SM.sub(r'<tspan font-size="0.8em">\1</tspan>', r)
    r = _RE_BG.sub(r'<tspan font-size="1.2em">\1</tspan>', r)
    r = _RE_MONO.sub('<tspan font-family="\'Courier New\', Menlo, monospace">\\1</tspan>', r)
    r = _RE_COLOR.sub(_resolve_fmt_color, r)
    r = _RE_SIZE.sub(r'<tspan font-size="\1">\2</tspan>', r)
    r = _RE_SUB.sub(r'<tspan baseline-shift="sub" font-size="0.7em">\1</tspan>', r)
    r = _RE_SUP.sub(r'<tspan baseline-shift="super" font-size="0.7em">\1</tspan>', r)
    # Restore escaped chars
    r = r.replace('\x01', '*').replace('\x02', '/').replace('\x03', '-').replace('\x04', '+')
    return r

def ml_text(text, x, y, anchor, fill, fs):
    f = _fmt(text); lines = f.split('\n'); lh = round(fs * 1.3)
    if len(lines) <= 1:
        return f'<text x="{x:.1f}" y="{y:.1f}" text-anchor="{anchor}" fill="{fill}" font-family="Arial, sans-serif" font-size="{fs:.0f}">{f}</text>'
    sy = y - (len(lines) - 1) * lh
    ts = ''.join(f'<tspan x="{x:.1f}" dy="{0 if i == 0 else lh}">{l}</tspan>' for i, l in enumerate(lines))
    return f'<text x="{x:.1f}" y="{sy:.1f}" text-anchor="{anchor}" fill="{fill}" font-family="Arial, sans-serif" font-size="{fs:.0f}">{ts}</text>'

def _da(d):
    if d == 'dashed': return ' stroke-dasharray="6,4"'
    if d == 'dotted': return ' stroke-dasharray="2,3"'
    return ''

def arrow_marker(ht, mid, color, rev=False):
    o = 'auto-start-reverse' if rev else 'auto'
    if ht == 'filled':
        return f'<marker id="{mid}" markerWidth="10" markerHeight="7" refX="10" refY="3.5" orient="{o}"><polygon points="0 0, 10 3.5, 0 7" fill="{color}" /></marker>'
    if ht == 'open':
        return f'<marker id="{mid}" markerWidth="10" markerHeight="7" refX="10" refY="3.5" orient="{o}"><polyline points="0 0, 10 3.5, 0 7" fill="none" stroke="{color}" stroke-width="1.5" /></marker>'
    if ht == 'circle':
        return f'<marker id="{mid}" markerWidth="10" markerHeight="10" refX="5" refY="5" orient="{o}"><circle cx="5" cy="5" r="4" fill="none" stroke="{color}" stroke-width="1.5" /></marker>'
    return f'<marker id="{mid}" markerWidth="10" markerHeight="10" refX="5" refY="5" orient="{o}"><line x1="0" y1="0" x2="10" y2="10" stroke="{color}" stroke-width="2" /><line x1="10" y1="0" x2="0" y2="10" stroke="{color}" stroke-width="2" /></marker>'

def start_marker(mt, mid, color):
    if mt == 'circle':
        return f'<marker id="{mid}" markerWidth="10" markerHeight="10" refX="5" refY="5" orient="auto"><circle cx="5" cy="5" r="4" fill="none" stroke="{color}" stroke-width="1.5" /></marker>'
    return f'<marker id="{mid}" markerWidth="10" markerHeight="10" refX="5" refY="5" orient="auto"><line x1="0" y1="0" x2="10" y2="10" stroke="{color}" stroke-width="2" /><line x1="10" y1="0" x2="0" y2="10" stroke="{color}" stroke-width="2" /></marker>'

def lifeline(x, sy, ey, theme, ls=None):
    c, w, d = theme.lifeline_stroke, 1.0, ''
    if ls:
        if ls.color: c = ls.color
        if ls.width > 0: w = ls.width
        d = _da(ls.dash)
    return f'<line x1="{x:.1f}" y1="{sy:.1f}" x2="{x:.1f}" y2="{ey:.1f}" stroke="{c}" stroke-width="{w:.1f}"{d} />'

def activation(x, sy, ey, w, theme, depth, style=None):
    ox = x - w / 2 + depth * 3; h = max(ey - sy, 10)
    f, s, sw, d = theme.activation_fill, theme.activation_stroke, 1.0, ''
    if style:
        if style.fill: f = style.fill
        if style.border:
            if style.border.color: s = style.border.color
            if style.border.width > 0: sw = style.border.width
            d = _da(style.border.dash)
    return f'<rect x="{ox:.1f}" y="{sy:.1f}" width="{w:.1f}" height="{h:.1f}" fill="{f}" stroke="{s}" stroke-width="{sw:.1f}"{d} />'

def destroy_x(x, y, theme):
    s = 10
    c = theme.message_stroke
    return (f'<line x1="{x-s:.1f}" y1="{y-s:.1f}" x2="{x+s:.1f}" y2="{y+s:.1f}" stroke="{c}" stroke-width="2.5" />'
            f'<line x1="{x+s:.1f}" y1="{y-s:.1f}" x2="{x-s:.1f}" y2="{y+s:.1f}" stroke="{c}" stroke-width="2.5" />')
