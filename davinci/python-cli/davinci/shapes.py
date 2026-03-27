"""SVG shape renderers – ported from go-cli/renderer/shapes.go + fragments.go."""
from __future__ import annotations
import math
from .types import Theme, ElementStyle, LifelineStyle, Participant, ArrowType, ArrowHead
from .svg_helpers import esc, ml_text, _da, _fmt


def participant_box(p: Participant, x, y, w, h, theme: Theme, default_style=None):
    bx, by = x - w / 2, y - h / 2
    pf = theme.participant_fill
    if p.fill == 'none': pf = 'none'
    elif p.fill: pf = p.fill
    elif default_style and default_style.fill: pf = default_style.fill
    ps, psw, pd = theme.participant_stroke, 1.5, ''
    if p.border:
        if p.border.color: ps = p.border.color
        if p.border.width > 0: psw = p.border.width
        pd = _da(p.border.dash)
    elif default_style and default_style.border:
        b = default_style.border
        if b.color: ps = b.color
        if b.width > 0: psw = b.width
        pd = _da(b.dash)
    nt = lambda tx, ty, fs: ml_text(p.name, tx, ty, 'middle', theme.participant_text, fs)
    t = p.type
    if t == 'actor':
        hr, bh, a = 10, 10, 10
        return (f'<circle cx="{x:.1f}" cy="{by+hr:.1f}" r="{hr:.1f}" fill="{pf}" stroke="{ps}" stroke-width="{psw:.1f}"{pd} />'
                f'<line x1="{x:.1f}" y1="{by+hr*2:.1f}" x2="{x:.1f}" y2="{by+hr*2+bh:.1f}" stroke="{ps}" stroke-width="{psw:.1f}"{pd} />'
                f'<line x1="{x-a:.1f}" y1="{by+hr*2+5:.1f}" x2="{x+a:.1f}" y2="{by+hr*2+5:.1f}" stroke="{ps}" stroke-width="{psw:.1f}"{pd} />'
                f'<line x1="{x:.1f}" y1="{by+hr*2+bh:.1f}" x2="{x-7:.1f}" y2="{by+h:.1f}" stroke="{ps}" stroke-width="{psw:.1f}"{pd} />'
                f'<line x1="{x:.1f}" y1="{by+hr*2+bh:.1f}" x2="{x+7:.1f}" y2="{by+h:.1f}" stroke="{ps}" stroke-width="{psw:.1f}"{pd} />'
                + nt(x, by + h + 15, 12))
    if t == 'boundary':
        cr = 12; bxx = x - cr - 8
        return (f'<circle cx="{x+5:.1f}" cy="{y:.1f}" r="{cr:.1f}" fill="{pf}" stroke="{ps}" stroke-width="{psw:.1f}"{pd} />'
                f'<line x1="{bxx:.1f}" y1="{by+5:.1f}" x2="{bxx:.1f}" y2="{by+h-5:.1f}" stroke="{ps}" stroke-width="{psw:.1f}"{pd} />'
                f'<line x1="{bxx:.1f}" y1="{y:.1f}" x2="{x+5-cr:.1f}" y2="{y:.1f}" stroke="{ps}" stroke-width="{psw:.1f}"{pd} />'
                + nt(x, by + h + 15, 12))
    if t == 'control':
        cr = 12; cy = y + 5; ax = x - 3; ay = cy - cr
        return (f'<circle cx="{x:.1f}" cy="{cy:.1f}" r="{cr:.1f}" fill="{pf}" stroke="{ps}" stroke-width="{psw:.1f}"{pd} />'
                f'<polygon points="{ax:.1f},{ay:.1f} {ax+6:.1f},{ay-5:.1f} {ax+4:.1f},{ay:.1f} {ax+6:.1f},{ay+5:.1f}" fill="{ps}" stroke="{ps}" stroke-width="1" />'
                + nt(x, by + h + 15, 12))
    if t == 'entity':
        cr = 12
        return (f'<circle cx="{x:.1f}" cy="{y-3:.1f}" r="{cr:.1f}" fill="{pf}" stroke="{ps}" stroke-width="{psw:.1f}"{pd} />'
                f'<line x1="{x-15:.1f}" y1="{by+h-5:.1f}" x2="{x+15:.1f}" y2="{by+h-5:.1f}" stroke="{ps}" stroke-width="{psw:.1f}"{pd} />'
                + nt(x, by + h + 15, 12))
    if t == 'database':
        cw, ch, ery = w * 0.6, h - 5, 6; cx = x - cw / 2
        return (f'<path d="M {cx:.1f} {by+ery:.1f} L {cx:.1f} {by+ch-ery:.1f} Q {cx:.1f} {by+ch+ery:.1f} {x:.1f} {by+ch+ery:.1f} Q {cx+cw:.1f} {by+ch+ery:.1f} {cx+cw:.1f} {by+ch-ery:.1f} L {cx+cw:.1f} {by+ery:.1f}" fill="{pf}" stroke="{ps}" stroke-width="{psw:.1f}"{pd} />'
                f'<ellipse cx="{x:.1f}" cy="{by+ery:.1f}" rx="{cw/2:.1f}" ry="{ery:.1f}" fill="{pf}" stroke="{ps}" stroke-width="{psw:.1f}"{pd} />'
                + nt(x, by + h + 15, 12))
    if t == 'collections':
        o = 4
        return (f'<rect x="{bx+o*2:.1f}" y="{by:.1f}" width="{w-o*2:.1f}" height="{h-o*2:.1f}" rx="2" fill="{pf}" stroke="{ps}" stroke-width="{psw:.1f}"{pd} />'
                f'<rect x="{bx+o:.1f}" y="{by+o:.1f}" width="{w-o*2:.1f}" height="{h-o*2:.1f}" rx="2" fill="{pf}" stroke="{ps}" stroke-width="{psw:.1f}"{pd} />'
                f'<rect x="{bx:.1f}" y="{by+o*2:.1f}" width="{w-o*2:.1f}" height="{h-o*2:.1f}" rx="2" fill="{pf}" stroke="{ps}" stroke-width="{psw:.1f}"{pd} />'
                + nt(x, by + h + 15, 12))
    if t == 'queue':
        ry = 6; lines = p.name.split('\n'); lh = round(13 * 1.3)
        ty = y + 5 + (len(lines) - 1) * lh / 2
        return (f'<path d="M {bx+w-ry:.1f} {by:.1f} L {bx+ry:.1f} {by:.1f} Q {bx-ry:.1f} {by:.1f} {bx-ry:.1f} {by+h/2:.1f} Q {bx-ry:.1f} {by+h:.1f} {bx+ry:.1f} {by+h:.1f} L {bx+w-ry:.1f} {by+h:.1f}" fill="{pf}" stroke="{ps}" stroke-width="{psw:.1f}"{pd} />'
                f'<ellipse cx="{bx+w-ry:.1f}" cy="{by+h/2:.1f}" rx="{ry:.1f}" ry="{h/2:.1f}" fill="{pf}" stroke="{ps}" stroke-width="{psw:.1f}"{pd} />'
                + ml_text(p.name, x, ty, 'middle', theme.participant_text, 13))
    if t == 'rparticipant':
        return (f'<rect x="{bx:.1f}" y="{by:.1f}" width="{w:.1f}" height="{h:.1f}" rx="10" ry="10" fill="{pf}" stroke="{ps}" stroke-width="{psw:.1f}"{pd} />'
                + nt(x, y + 5, 13))
    # default: rectangle
    lines = p.name.split('\n'); lh = round(13 * 1.3)
    ty = y + 5 + (len(lines) - 1) * lh / 2
    return (f'<rect x="{bx:.1f}" y="{by:.1f}" width="{w:.1f}" height="{h:.1f}" rx="3" fill="{pf}" stroke="{ps}" stroke-width="{psw:.1f}"{pd} />'
            + ml_text(p.name, x, ty, 'middle', theme.participant_text, 13))


def message(fx, tx, y, text, atype, ahead, theme, mid, bi, smid, style, delay, mh):
    is_self = abs(fx - tx) < 1
    sda = 'stroke-dasharray="6,4"' if atype == ArrowType.DASHED else ''
    sc, tc = theme.message_stroke, theme.message_text
    if style:
        if style.line_color: sc = style.line_color
        if style.text_color: tc = style.text_color
    dp = delay * mh
    if is_self:
        lw, lh = 30, 25
        return (f'<path d="M {fx:.1f} {y:.1f} L {fx+lw:.1f} {y:.1f} L {fx+lw:.1f} {y+lh:.1f} L {fx+5:.1f} {y+lh:.1f}" '
                f'fill="none" stroke="{sc}" stroke-width="1.5" {sda} marker-end="url(#{mid})" />'
                + ml_text(text, fx + lw + 5, y + lh / 2 + 4, 'start', tc, 12))
    ty = y + dp; tx_ = (fx + tx) / 2; ty_ = (y + ty) / 2 - 6
    d = 1 if tx > fx else -1
    afx = fx + d * 3 if smid else fx
    atx = tx - d * 3 if ahead != ArrowHead.NONE else tx
    sa = f' marker-start="url(#{smid})"' if smid else ''
    ea = f'marker-end="url(#{mid})"' if ahead != ArrowHead.NONE else ''
    if bi: sa = f' marker-start="url(#{mid}-rev)"'
    bg = ''
    if style and style.background_color:
        mw = abs(tx - fx); my = min(y, ty)
        bg = f'<rect x="{min(fx,tx):.1f}" y="{my-15:.1f}" width="{mw:.1f}" height="{abs(dp)+20:.1f}" fill="{style.background_color}" opacity="0.3" rx="3" />'
    ang = 0
    if dp: ang = math.atan2(dp, tx - fx) * 180 / math.pi
    if ang > 90: ang -= 180
    if ang < -90: ang += 180
    tt = f' transform="rotate({ang:.1f}, {tx_:.1f}, {ty_:.1f})"' if ang else ''
    return f'{bg}<line x1="{afx:.1f}" y1="{y:.1f}" x2="{atx:.1f}" y2="{ty:.1f}" stroke="{sc}" stroke-width="1.5" {sda} {ea}{sa} /><g{tt}>{ml_text(text, tx_, ty_, "middle", tc, 12)}</g>'


def note(x, y, w, h, text, theme, style, shape):
    lines = text.split('\n')
    f, s, tc = theme.note_fill, theme.note_stroke, theme.note_text
    if style:
        if style.background_color: f = style.background_color
        if style.line_color: s = style.line_color
        if style.text_color: tc = style.text_color
    if len(lines) > 1:
        ts = ''.join(f'<tspan x="{x+w/2:.1f}" dy="{0 if i==0 else 16}">{esc(l)}</tspan>' for i, l in enumerate(lines))
    else:
        ts = esc(text)
    ty = y + 16 if len(lines) > 1 else y + h / 2 + 4
    te = f'<text x="{x+w/2:.1f}" y="{ty:.1f}" text-anchor="middle" fill="{tc}" font-family="Arial, sans-serif" font-size="11">{ts}</text>'
    sh = shape or 'note'
    if sh == 'box':
        sv = f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" fill="{f}" stroke="{s}" stroke-width="1" />'
    elif sh == 'rbox':
        sv = f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="6" ry="6" fill="{f}" stroke="{s}" stroke-width="1" />'
    elif sh == 'abox':
        a = 8
        sv = f'<polygon points="{x+a:.1f},{y:.1f} {x+w-a:.1f},{y:.1f} {x+w:.1f},{y+h/2:.1f} {x+w-a:.1f},{y+h:.1f} {x+a:.1f},{y+h:.1f} {x:.1f},{y+h/2:.1f}" fill="{f}" stroke="{s}" stroke-width="1" />'
    else:
        fs = 8
        sv = (f'<path d="M {x:.1f} {y:.1f} L {x+w-fs:.1f} {y:.1f} L {x+w:.1f} {y+fs:.1f} L {x+w:.1f} {y+h:.1f} L {x:.1f} {y+h:.1f} Z" fill="{f}" stroke="{s}" stroke-width="1" />'
              f'<path d="M {x+w-fs:.1f} {y:.1f} L {x+w-fs:.1f} {y+fs:.1f} L {x+w:.1f} {y+fs:.1f}" fill="none" stroke="{s}" stroke-width="1" />')
    return sv + te


def fragment(x, y, w, h, ft, label, theme, style=None):
    is_g = ft == 'group'
    tu = label if is_g and label else ft.upper() if not is_g else 'group'
    lbw, lbh = max(35, len(tu) * 9 + 12), 20
    f, s = theme.fragment_fill, theme.fragment_stroke
    if style:
        if style.background_color: f = style.background_color
        if style.line_color: s = style.line_color
    c = 6
    lt = ''
    if not is_g and label:
        lt = f'<text x="{x+lbw+10:.1f}" y="{y+14:.1f}" fill="{theme.fragment_text}" font-family="Arial, sans-serif" font-size="11">[{esc(label)}]</text>'
    return (f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" fill="{f}" fill-opacity="0.5" stroke="{s}" stroke-width="1.5" rx="2" />'
            f'<path d="M {x:.1f} {y:.1f} L {x+lbw:.1f} {y:.1f} L {x+lbw:.1f} {y+lbh-c:.1f} L {x+lbw-c:.1f} {y+lbh:.1f} L {x:.1f} {y+lbh:.1f} Z" fill="{f}" stroke="{s}" stroke-width="1" />'
            f'<text x="{x+5:.1f}" y="{y+14:.1f}" fill="{theme.fragment_text}" font-family="Arial, sans-serif" font-size="11" font-weight="bold">{esc(tu)}</text>{lt}')


def frag_divider(x, y, w, label, theme):
    lt = ''
    if label:
        lt = f'<text x="{x+10:.1f}" y="{y+15:.1f}" fill="{theme.fragment_text}" font-family="Arial, sans-serif" font-size="11">[{esc(label)}]</text>'
    return f'<line x1="{x:.1f}" y1="{y:.1f}" x2="{x+w:.1f}" y2="{y:.1f}" stroke="{theme.fragment_stroke}" stroke-width="1" stroke-dasharray="8,4" />{lt}'


def _div_text(cx, cy, text, theme):
    if not text: return ''
    lines = text.split('\n')
    sy = cy - (len(lines) - 1) * 7
    ts = ''.join(f'<tspan x="{cx:.1f}" dy="{0 if i==0 else 14}">{esc(l)}</tspan>' for i, l in enumerate(lines))
    return f'<text x="{cx:.1f}" y="{sy:.1f}" text-anchor="middle" fill="{theme.fragment_text}" font-family="Arial, sans-serif" font-size="12" font-weight="bold">{ts}</text>'


def divider(x, y, w, text, theme, style=None):
    s, tc, bg = theme.fragment_stroke, theme.fragment_text, theme.background
    if style:
        if style.line_color: s = style.line_color
        if style.text_color: tc = style.text_color
        if style.background_color: bg = style.background_color
    cy = y + 15
    def tri(x1, x2):
        return ''.join(f'<line x1="{x1:.1f}" y1="{cy+d:.1f}" x2="{x2:.1f}" y2="{cy+d:.1f}" stroke="{s}" stroke-width="1" />' for d in (-3, 0, 3))
    if not text: return tri(x, x + w)
    tw = len(text) * 7 + 20; tx = x + w / 2
    return (tri(x, tx - tw / 2) +
            f'<rect x="{tx-tw/2:.1f}" y="{y+3:.1f}" width="{tw:.1f}" height="24" fill="{bg}" rx="3" />'
            f'<text x="{tx:.1f}" y="{y+20:.1f}" text-anchor="middle" fill="{tc}" font-family="Arial, sans-serif" font-size="12" font-weight="bold">{esc(text)}</text>'
            + tri(tx + tw / 2, x + w))


def divider_delay(x, y, w, h, text, llxs, theme):
    b = ''
    for lx in llxs:
        b += f'<rect x="{lx-3:.1f}" y="{y:.1f}" width="6" height="{h:.1f}" fill="{theme.background}" />'
        b += f'<line x1="{lx:.1f}" y1="{y:.1f}" x2="{lx:.1f}" y2="{y+h:.1f}" stroke="#e53935" stroke-width="2" stroke-dasharray="2,3" />'
    return b + _div_text(x + w / 2, y + h / 2 + 4, text, theme)


def divider_tear(x, y, w, h, text, theme):
    s = '#e53935'; step = 8; amp = 4
    def zz(base_y):
        p = f'M {x:.1f} {base_y+amp:.1f}'
        px = x
        while px < x + w:
            d = amp if int((px - x) / step) % 2 == 0 else -amp
            nx = min(px + step, x + w)
            p += f' L {nx:.1f} {base_y+amp+d:.1f}'; px = nx
        return p
    return (f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" fill="{theme.background}" />'
            f'<path d="{zz(y)}" fill="none" stroke="{s}" stroke-width="1" />'
            f'<path d="{zz(y+h-2*amp)}" fill="none" stroke="{s}" stroke-width="1" />'
            + _div_text(x + w / 2, y + h / 2 + 4, text, theme))


def delay(x, y, w, h, theme, text):
    label = text or '...'
    lines = label.split('\n'); lh = round(11 * 1.3)
    ty = y + h / 2 + 4 + (len(lines) - 1) * lh / 2
    return (f'<line x1="{x:.1f}" y1="{y+5:.1f}" x2="{x+w:.1f}" y2="{y+5:.1f}" stroke="{theme.lifeline_stroke}" stroke-width="1" stroke-dasharray="3,3" />'
            f'<line x1="{x:.1f}" y1="{y+h-5:.1f}" x2="{x+w:.1f}" y2="{y+h-5:.1f}" stroke="{theme.lifeline_stroke}" stroke-width="1" stroke-dasharray="3,3" />'
            + ml_text(label, x + w / 2, ty, 'middle', theme.message_text, 11))


def reference(x, y, w, h, text, theme):
    return (f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" fill="{theme.note_fill}" stroke="{theme.note_stroke}" stroke-width="1.5" rx="2" />'
            f'<rect x="{x:.1f}" y="{y:.1f}" width="30" height="16" fill="{theme.note_stroke}" stroke="{theme.note_stroke}" stroke-width="1" />'
            f'<text x="{x+5:.1f}" y="{y+12:.1f}" fill="{theme.background}" font-family="Arial, sans-serif" font-size="10" font-weight="bold">ref</text>'
            f'<text x="{x+w/2:.1f}" y="{y+h/2+5:.1f}" text-anchor="middle" fill="{theme.note_text}" font-family="Arial, sans-serif" font-size="12">{esc(text)}</text>')


def box_region(x, y, w, h, title, color, theme):
    f = color or theme.fragment_fill
    ts = ''
    if title:
        ts = f'<text x="{x+w/2:.1f}" y="{y-5:.1f}" text-anchor="middle" fill="{theme.fragment_text}" font-family="Arial, sans-serif" font-size="11" font-weight="bold">{_fmt(title)}</text>'
    return f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" fill="{f}" fill-opacity="0.3" stroke="{theme.fragment_stroke}" stroke-width="1" stroke-dasharray="6,3" rx="4" />{ts}'


def group_region(x, y, w, h, label, color, theme, border=None):
    f = color or theme.fragment_fill
    sc, sw, d = theme.fragment_stroke, 1.5, ''
    if border:
        if border.color: sc = border.color
        if border.width > 0: sw = border.width
        d = _da(border.dash)
    ls = ml_text(label, x + w / 2, y - 5, 'middle', theme.fragment_text, 11) if label else ''
    return f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" fill="{f}" fill-opacity="0.2" stroke="{sc}" stroke-width="{sw:.1f}"{d} rx="4" />{ls}'


def frame(x, y, w, h, title, color, theme):
    s = color or theme.fragment_stroke
    lbw = max(50, len(title) * 7 + 20)
    return (f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" fill="none" stroke="{s}" stroke-width="2" rx="3" />'
            f'<rect x="{x:.1f}" y="{y:.1f}" width="{lbw:.1f}" height="22" fill="{theme.background}" stroke="{s}" stroke-width="1.5" rx="3" />'
            f'<text x="{x+8:.1f}" y="{y+16:.1f}" fill="{theme.fragment_text}" font-family="Arial, sans-serif" font-size="12" font-weight="bold">{esc(title)}</text>')
