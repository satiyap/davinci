"""Main SVG renderer – ported from go-cli/renderer/render.go."""
from __future__ import annotations
import math
from .types import (
    LayoutConfig, ParseResult, Theme, LayerStyle, ArrowType, ArrowHead,
    Message, Activation, Note, FragmentStart, FragmentElse, FragmentEnd,
    Title, ParticipantDeclaration, Reference, Destroy, Divider, Delay,
    Autonumber, AutoActivate, DEFAULT_LAYOUT_CONFIG,
)
from .themes import get_theme
from .layout import calculate_layout
from .svg_helpers import esc, ml_text, arrow_marker, start_marker, lifeline, activation, destroy_x
from . import shapes as S


def render(pr: ParseResult, theme_name: str = 'default', config: LayoutConfig | None = None) -> str:
    cfg = config or DEFAULT_LAYOUT_CONFIG
    tn = pr.theme_name or theme_name
    theme = get_theme(tn)
    lo = calculate_layout(pr, cfg)
    participants = pr.participants
    elements = pr.elements
    fs = cfg.font_size
    sp = cfg.spacing
    sz = cfg.sizes

    merged = {**theme.layers, **pr.layer_styles}

    _ptc: dict[str, Theme] = {}
    def pt(pid):
        if pid in _ptc: return _ptc[pid]
        ln = pr.participant_layers.get(pid)
        layer = merged.get(ln) if ln else None
        if not layer:
            _ptc[pid] = theme; return theme
        from dataclasses import replace
        t = replace(theme, participant_fill=layer.background, participant_stroke=layer.primary,
                    participant_text=layer.primary, lifeline_stroke=layer.primary,
                    activation_fill=layer.background, activation_stroke=layer.activation_stroke or layer.primary)
        _ptc[pid] = t; return t

    pw = lambda pid: lo.participant_widths.get(pid, cfg.participant_width)
    ph = lambda pid: lo.participant_heights.get(pid, cfg.participant_height)

    defs = '<defs>'
    for ht in ('filled', 'open', 'cross', 'circle'):
        defs += arrow_marker(ht, f'arrow-{ht}', theme.message_stroke)
    defs += arrow_marker('filled', 'arrow-filled-rev', theme.message_stroke, True)
    defs += arrow_marker('open', 'arrow-open-rev', theme.message_stroke, True)
    defs += start_marker('circle', 'start-circle', theme.message_stroke)
    defs += start_marker('cross', 'start-cross', theme.message_stroke)
    defs += '</defs>'

    svg = ''
    if lo.frame_region:
        fr = lo.frame_region; pad = sp.fragment_side_padding
        svg += S.frame(pad, fr.start_y, lo.width - pad * 2, fr.end_y - fr.start_y, fr.title, fr.color, theme)

    for box in lo.box_regions:
        if not box.participants: continue
        xs = [(lo.participant_positions[pid].x, pw(pid)) for pid in box.participants]
        mnx = min(px - hw / 2 for px, hw in xs) - sp.note_edge_padding
        mxx = max(px + hw / 2 for px, hw in xs) + sp.note_edge_padding
        bto = sp.fragment_side_padding if lo.frame_region else sz.box_top_offset
        bb = (lo.frame_region.end_y - sp.note_edge_padding) if lo.frame_region else lo.height - sp.note_edge_padding
        svg += S.box_region(mnx, lo.participant_top_y - bto, mxx - mnx, bb - (lo.participant_top_y - bto), box.title, box.color, theme)

    for grp in lo.group_regions:
        if not grp.participants: continue
        xs = [(lo.participant_positions[pid].x, pw(pid)) for pid in grp.participants]
        mnx = min(px - hw / 2 for px, hw in xs) - sp.note_edge_padding
        mxx = max(px + hw / 2 for px, hw in xs) + sp.note_edge_padding
        svg += S.group_region(mnx, lo.participant_top_y - sz.box_top_offset, mxx - mnx, lo.height - cfg.padding, grp.label, grp.color, theme, grp.border)

    # Activation tracking
    active: dict[str, list] = {}
    act_renders = []
    def gas(pid):
        if pid in pr.active_styles: return pr.active_styles[pid]
        return pr.active_style

    an_on = False; an_cur = 1; an_inc = 1; an_last = 0; aa_on = False

    def prev_y(idx, pid):
        for i in range(idx - 1, -1, -1):
            p = lo.element_positions.get(i)
            if p and p.height > 0:
                if isinstance(elements[i], Message) and elements[i].delay > 0:
                    dp = elements[i].delay * cfg.message_height
                    sy = p.y + (p.height - dp) / 2
                    return (sy + dp) if pid == elements[i].to_p else sy
                return p.y + p.height / 2
        return None

    for idx, el in enumerate(elements):
        pos = lo.element_positions.get(idx)
        if not pos: continue
        if isinstance(el, AutoActivate): aa_on = el.enabled
        if isinstance(el, Activation):
            if el.is_activate:
                lst = active.setdefault(el.participant, [])
                sy = pos.y
                py = prev_y(idx, el.participant)
                if py is not None: sy = py
                lst.append({'pid': el.participant, 'sy': sy, 'depth': len(lst), 'auto': False})
            else:
                lst = active.get(el.participant, [])
                if lst:
                    a = lst.pop()
                    pp_ = lo.participant_positions[el.participant]
                    ey = pos.y
                    py = prev_y(idx, el.participant)
                    if py is not None: ey = py
                    act_renders.append(activation(pp_.x, a['sy'], ey, cfg.activation_width, pt(el.participant), a['depth'], gas(el.participant)))
        if aa_on and isinstance(el, Message) and el.from_p != el.to_p:
            if el.arrow_type == ArrowType.DASHED:
                lst = active.get(el.from_p, [])
                if lst and lst[-1]['auto']:
                    a = lst.pop()
                    pp_ = lo.participant_positions[el.from_p]
                    act_renders.append(activation(pp_.x, a['sy'], pos.y + pos.height / 2, cfg.activation_width, pt(el.from_p), a['depth'], gas(el.from_p)))
            else:
                lst = active.setdefault(el.to_p, [])
                lst.append({'pid': el.to_p, 'sy': pos.y + pos.height / 2, 'depth': len(lst), 'auto': True})

    for pid, lst in active.items():
        pp_ = lo.participant_positions[pid]
        for a in lst:
            act_renders.append(activation(pp_.x, a['sy'], lo.height - cfg.padding, cfg.activation_width, pt(pid), a['depth'], gas(pid)))

    # Lifelines
    ll_svg = ''
    ll_ey = lo.height - cfg.padding
    for p in participants:
        pos = lo.participant_positions[p.id]
        ey = lo.destroyed_at.get(p.id, ll_ey)
        sy = pos.y + ph(p.id) / 2
        if p.type in ('actor', 'boundary', 'control', 'entity', 'database', 'collections'): sy += 18
        ls = pr.lifeline_styles.get(p.id) or pr.lifeline_style
        ll_svg += lifeline(pos.x, sy, ey, pt(p.id), ls)

    # Fragment tracking
    frag_stack = []; frag_renders = []
    def expand(x1, x2):
        for f in frag_stack:
            if x1 < f['mnx']: f['mnx'] = x1
            if x2 > f['mxx']: f['mxx'] = x2
    def add_p(pid):
        pos = lo.participant_positions[pid]; hw = pw(pid) / 2
        expand(pos.x - hw, pos.x + hw)

    aa_on = False
    for idx, el in enumerate(elements):
        pos = lo.element_positions.get(idx)
        if not pos: continue
        et = el.element_type()

        if et == 'title':
            svg += ml_text(el.text, lo.width / 2, pos.y + pos.height, 'middle', theme.title_text, fs.title)
        elif et == 'message':
            add_p(el.from_p); add_p(el.to_p)
            fp, tp = lo.participant_positions[el.from_p], lo.participant_positions[el.to_p]
            mid = f'arrow-{el.arrow_head}'
            dt = el.text
            if an_on:
                dt = f'{an_cur}. {dt}'; an_last = an_cur; an_cur += an_inc
            smid = f'start-{el.start_marker}' if el.start_marker else ''
            dp = el.delay * cfg.message_height
            my = pos.y + pos.height / 2
            if dp > 0: my = pos.y + (pos.height - dp) / 2
            ms = el.style
            if pr.message_style and (not ms or not ms.line_color):
                if not ms:
                    from .types import ElementStyle
                    ms = ElementStyle()
                ms.line_color = pr.message_style.color
            svg += S.message(fp.x, tp.x, my, dt, el.arrow_type, el.arrow_head, theme, mid, el.bidirectional, smid, ms, el.delay, cfg.message_height)
        elif et == 'note':
            for pid in el.participants: add_p(pid)
            nw = lo.note_widths.get(idx, cfg.note_width)
            if el.position == 'across':
                svg += S.note(cfg.padding, pos.y, lo.width - cfg.padding * 2, pos.height - sp.note_edge_padding, el.text, theme, el.style, el.note_shape)
            elif el.participants:
                fp = lo.participant_positions[el.participants[0]]
                nc = sp.note_connector
                nep = sp.note_edge_padding
                if el.position == 'left':
                    nx = fp.x - nc - nw; cy = pos.y + (pos.height - nep) / 2
                    svg += f'<line x1="{fp.x:.1f}" y1="{cy:.1f}" x2="{fp.x-nc:.1f}" y2="{cy:.1f}" stroke="{theme.lifeline_stroke}" stroke-width="1" />'
                elif el.position == 'right':
                    nx = fp.x + nc; cy = pos.y + (pos.height - nep) / 2
                    svg += f'<line x1="{fp.x:.1f}" y1="{cy:.1f}" x2="{fp.x+nc:.1f}" y2="{cy:.1f}" stroke="{theme.lifeline_stroke}" stroke-width="1" />'
                else:
                    if len(el.participants) > 1:
                        lp = lo.participant_positions[el.participants[-1]]
                        sw = abs(lp.x - fp.x) + sz.reference_height; nw = max(nw, sw)
                        nx = (fp.x + lp.x) / 2 - nw / 2
                    else:
                        nx = fp.x - nw / 2
                expand(nx, nx + nw)
                svg += S.note(nx, pos.y, nw, pos.height - nep, el.text, theme, el.style, el.note_shape)
        elif et == 'fragment_start':
            frag_stack.append({'sy': pos.y, 'ft': el.fragment_type, 'label': el.label, 'style': el.style, 'mnx': float('inf'), 'mxx': float('-inf'), 'divs': []})
        elif et == 'fragment_else':
            if frag_stack: frag_stack[-1]['divs'].append((pos.y, el.label))
        elif et == 'fragment_end':
            if frag_stack:
                f = frag_stack.pop()
                if f['mnx'] < float('inf'):
                    fsp = sp.fragment_side_padding
                    fx = f['mnx'] - fsp; fw = f['mxx'] - f['mnx'] + fsp * 2; fh = pos.y - f['sy'] + sp.note_edge_padding
                    for dy, dl in f['divs']:
                        frag_renders.append(S.frag_divider(fx, dy, fw, dl, theme))
                    frag_renders.insert(0, S.fragment(fx, f['sy'], fw, fh, f['ft'], f['label'], theme, f['style']))
        elif et == 'reference':
            rps = [lo.participant_positions[pid] for pid in el.participants]
            if rps:
                mnx = min(p.x for p in rps); mxx = max(p.x for p in rps)
                svg += S.reference(mnx - cfg.participant_width / 2, pos.y, mxx - mnx + cfg.participant_width, sz.reference_box_height, el.text, theme)
        elif et == 'destroy':
            dp = lo.participant_positions[el.participant]
            svg += destroy_x(dp.x, pos.y + sz.destroy_offset, theme)
        elif et == 'divider':
            dw = lo.width - cfg.padding * 2
            if el.divider_type == 'delay':
                llxs = [lo.participant_positions[p.id].x for p in participants if p.id not in lo.destroyed_at]
                svg += S.divider_delay(cfg.padding, pos.y, dw, pos.height, el.text, llxs, theme)
            elif el.divider_type == 'tear':
                svg += S.divider_tear(cfg.padding, pos.y, dw, pos.height, el.text, theme)
            else:
                svg += S.divider(cfg.padding, pos.y, dw, el.text, theme, el.style)
        elif et == 'delay':
            svg += S.delay(cfg.padding, pos.y, lo.width - cfg.padding * 2, pos.height, theme, el.text)
        elif et == 'autonumber':
            if el.resume:
                an_on = True; an_cur = an_last + an_inc
            elif el.enabled:
                an_on = True
                if el.start > 0: an_cur = el.start
                if el.increment > 0: an_inc = el.increment
            else:
                an_on = False
        elif et == 'autoactivate':
            aa_on = el.enabled

    svg += ''.join(act_renders)

    # Participant boxes
    for p in participants:
        pos = lo.participant_positions[p.id]
        ci = lo.created_at.get(p.id)
        if ci is not None:
            cp = lo.element_positions.get(ci)
            if cp:
                ry = cp.y + ph(p.id) / 2
                for j in range(ci + 1, len(elements)):
                    if isinstance(elements[j], Message) and elements[j].to_p == p.id:
                        mp = lo.element_positions.get(j)
                        if mp: ry = mp.y + mp.height / 2; break
                svg += S.participant_box(p, pos.x, ry, pw(p.id), ph(p.id), pt(p.id), pr.participant_style)
                continue
        svg += S.participant_box(p, pos.x, pos.y, pw(p.id), ph(p.id), pt(p.id), pr.participant_style)

    if lo.bottom_participants:
        mph = max((ph(p.id) for p in participants), default=0)
        by = lo.height - cfg.padding - mph / 2
        for p in participants:
            if p.id not in lo.destroyed_at:
                pos = lo.participant_positions[p.id]
                svg += S.participant_box(p, pos.x, by, pw(p.id), ph(p.id), pt(p.id), pr.participant_style)

    # Legend
    legend = ''; legend_h = 0
    if pr.participant_layers:
        used = {}; uord = []
        for ln in pr.participant_layers.values():
            ls = merged.get(ln)
            if ls and ln not in used:
                used[ln] = ls; uord.append(ln)
        if used:
            sw_, sh_, ig, stg = 16, 16, 28, 8
            cw_ = fs.legend * 0.62
            ly = lo.height + 12
            def tc(s):
                r = []
                for i, c in enumerate(s):
                    if i > 0 and c.isupper(): r.append(' ')
                    if i == 0 or (r and r[-1] == ' '): c = c.upper()
                    r.append(c)
                return ''.join(r)
            tw = sum(sw_ + stg + len(used[n].label or tc(n)) * cw_ + ig for n in uord) - ig
            lx = max(cfg.padding, (lo.width - tw) / 2)
            ty = ly + sh_ / 2 + fs.legend * 0.35
            legend += f'<line x1="{cfg.padding:.1f}" y1="{ly-8:.1f}" x2="{lo.width-cfg.padding:.1f}" y2="{ly-8:.1f}" stroke="#e5e7eb" stroke-width="1"/>'
            for n in uord:
                ls = used[n]; d = ls.label or tc(n)
                legend += f'<rect x="{lx:.1f}" y="{ly:.1f}" width="{sw_:.1f}" height="{sh_:.1f}" rx="3" fill="{ls.background}" stroke="{ls.primary}" stroke-width="1.5"/>'
                legend += f'<text x="{lx+sw_+stg:.1f}" y="{ty:.1f}" font-family="Arial, sans-serif" font-size="{fs.legend:.0f}" fill="{theme.message_text}">{esc(d)}</text>'
                lx += sw_ + stg + len(d) * cw_ + ig
            legend_h = 48

    total_h = lo.height + legend_h
    bg = f'<rect width="100%" height="100%" fill="{theme.background}" />'
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{lo.width:.0f}" height="{total_h:.0f}" viewBox="0 {lo.min_y:.0f} {lo.width:.0f} {total_h:.0f}">\n'
            f'{defs}\n{bg}{ll_svg}{"".join(frag_renders)}{svg}{legend}\n</svg>')
