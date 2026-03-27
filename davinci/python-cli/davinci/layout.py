"""Layout engine – ported from go-cli/layout/layout.go."""
from __future__ import annotations
import math, re
from dataclasses import dataclass, field
from typing import Optional
from .types import (
    LayoutConfig, Position, ParseResult, LifelineStyle,
    Message, Activation, Note, FragmentStart, FragmentElse, FragmentEnd,
    Title, ParticipantDeclaration, BoxStart, BoxEnd, Reference, Create,
    Destroy, Divider, Space, Delay, Autonumber, AutoActivate,
    ParticipantGroupStart, ParticipantGroupEnd, FrameStart, FrameEnd,
    BottomParticipants,
)

_STRIP_FMT = re.compile(r'\*\*(.+?)\*\*|//(.+?)//|__(.+?)__|~~(.+?)~~|--(.+?)--|\+\+(.+?)\+\+|""(.+?)""|<color:#?\w+>(.+?)</color>|<size:\d+>(.+?)</size>|<sub>(.+?)</sub>|<sup>(.+?)</sup>|"(.+?)"')

def _est_text_w(text: str, fs: float) -> float:
    clean = _STRIP_FMT.sub(lambda m: next((g for g in m.groups() if g), ''), text)
    return len(clean) * fs * 0.6

def _max_line_w(text: str, fs: float) -> float:
    return max((_est_text_w(l, fs) for l in text.split('\n')), default=0)

def _wrap(text: str, max_w: float, fs: float) -> str:
    result = []
    for line in text.split('\n'):
        if _est_text_w(line, fs) <= max_w:
            result.append(line); continue
        words = line.split(); lines = []; cur = ''
        for w in words:
            test = (cur + ' ' + w) if cur else w
            if _est_text_w(test, fs) > max_w and cur:
                lines.append(cur); cur = w
            else:
                cur = test
        if cur: lines.append(cur)
        result.append('\n'.join(lines))
    return '\n'.join(result)


@dataclass
class ElementPos:
    y: float = 0; height: float = 0

@dataclass
class BoxRegion:
    start_index: int = 0; end_index: int = 0; title: str = ''; color: str = ''
    participants: list[str] = field(default_factory=list)

@dataclass
class GroupRegion:
    start_index: int = 0; end_index: int = 0; label: str = ''; color: str = ''
    border: Optional[LifelineStyle] = None; participants: list[str] = field(default_factory=list)

@dataclass
class FrameRegion:
    start_y: float = 0; end_y: float = 0; title: str = ''; color: str = ''

@dataclass
class Layout:
    width: float = 0; height: float = 0; min_y: float = 0; lifeline_end: float = 0
    participant_positions: dict[str, Position] = field(default_factory=dict)
    participant_widths: dict[str, float] = field(default_factory=dict)
    participant_heights: dict[str, float] = field(default_factory=dict)
    participant_top_y: float = 0
    element_positions: dict[int, ElementPos] = field(default_factory=dict)
    note_widths: dict[int, float] = field(default_factory=dict)
    title_y: float = 0; has_title: bool = False
    created_at: dict[str, int] = field(default_factory=dict)
    destroyed_at: dict[str, float] = field(default_factory=dict)
    box_regions: list[BoxRegion] = field(default_factory=list)
    group_regions: list[GroupRegion] = field(default_factory=list)
    frame_region: Optional[FrameRegion] = None
    bottom_participants: bool = False


def calculate_layout(pr: ParseResult, cfg: LayoutConfig) -> Layout:
    participants = pr.participants
    elements = pr.elements
    fs = cfg.font_size
    sp = cfg.spacing
    sz = cfg.sizes
    lh = lambda f: round(f * cfg.line_height_multiplier)

    has_title = any(e.element_type() == 'title' for e in elements)
    title_y = 0.0
    ptop = cfg.padding

    if has_title:
        title_el = next((e for e in elements if e.element_type() == 'title'), None)
        tl = len(title_el.text.split('\n')) if title_el else 1
        title_y = cfg.padding / 2
        ptop = cfg.padding + tl * lh(fs.title) + sp.title_bottom_margin

    has_groups = any(e.element_type() in ('participant_group_start', 'box_start') for e in elements)
    has_frame = any(e.element_type() == 'frame_start' for e in elements)
    if has_groups: ptop += sp.group_top_offset
    if has_frame: ptop += sp.frame_offset_with_groups if has_groups else sp.frame_offset_small

    pw_map: dict[str, float] = {}
    ph_map: dict[str, float] = {}
    max_ph = cfg.participant_height
    for p in participants:
        nw = _max_line_w(p.name, fs.body) + sp.participant_name_padding
        pw_map[p.id] = max(cfg.participant_width, nw)
        lines = len(p.name.split('\n'))
        minh = max(cfg.participant_height, sz.min_db_queue_height) if p.type in ('queue', 'database') else cfg.participant_height
        h = minh + max(0, lines - 1) * lh(fs.body)
        ph_map[p.id] = h
        if h > max_ph: max_ph = h

    pids = [p.id for p in participants]
    pidx = {pid: i for i, pid in enumerate(pids)}

    spacing_setting = pr.participant_spacing
    base_gap = cfg.participant_gap
    is_abs = False
    if spacing_setting:
        base_gap = spacing_setting.value * 10
        is_abs = spacing_setting.mode == 'abs'

    n = max(0, len(pids) - 1)
    min_gaps = [base_gap] * n
    extra_r = extra_l = 0.0

    if is_abs:
        ww = base_gap - sp.message_padding
        for el in elements:
            if isinstance(el, Message): el.text = _wrap(el.text, ww, fs.body)
            if isinstance(el, Note) and el.position != 'across': el.text = _wrap(el.text, ww, fs.note)

    for el in elements:
        if isinstance(el, Message) and el.from_p != el.to_p:
            fi, ti = pidx.get(el.from_p), pidx.get(el.to_p)
            if fi is not None and ti is not None:
                lo, hi = min(fi, ti), max(fi, ti)
                tw = _max_line_w(el.text, fs.body) + sp.message_padding
                if not is_abs:
                    pg = tw / (hi - lo)
                    for g in range(lo, hi): min_gaps[g] = max(min_gaps[g], pg)
        if isinstance(el, Note) and el.participants and el.position != 'across':
            ntw = _max_line_w(el.text, fs.note) + sp.note_text_padding
            pi = pidx.get(el.participants[0])
            if pi is not None:
                if el.position == 'right':
                    if pi < len(pids) - 1:
                        if not is_abs: min_gaps[pi] = max(min_gaps[pi], ntw)
                    else: extra_r = max(extra_r, ntw + sp.note_edge_padding)
                elif el.position == 'left':
                    if pi > 0:
                        if not is_abs: min_gaps[pi - 1] = max(min_gaps[pi - 1], ntw)
                    else: extra_l = max(extra_l, ntw + sp.note_edge_padding)
                elif el.position == 'over':
                    ow = ntw
                    if not is_abs:
                        if pi > 0: min_gaps[pi - 1] = max(min_gaps[pi - 1], ow / 2)
                        if pi < len(pids) - 1: min_gaps[pi] = max(min_gaps[pi], ow / 2)
                    if pi == 0: extra_l = max(extra_l, ow / 2)
                    if pi == len(pids) - 1: extra_r = max(extra_r, ow / 2)

    pp = {}
    cx = cfg.padding + extra_l
    for i, p in enumerate(participants):
        w = pw_map[p.id]
        pp[p.id] = Position(x=cx + w / 2, y=ptop + max_ph / 2)
        if i < len(participants) - 1:
            nw = pw_map[pids[i + 1]]
            cx += w / 2 + min_gaps[i] + nw / 2

    last_w = pw_map[pids[-1]] if pids else cfg.participant_width
    content_w = cx + last_w + cfg.padding + extra_r

    title_w = 0.0
    for e in elements:
        if isinstance(e, Title):
            title_w = _max_line_w(e.text, fs.title) + cfg.padding * 2; break

    width = max(content_w, cfg.padding * 2 + cfg.participant_width, title_w)
    if has_frame: width += sp.frame_side_padding

    off = (width - content_w) / 2
    if off > 0:
        for pid in pp: pp[pid] = Position(x=pp[pid].x + off, y=pp[pid].y)

    created_at: dict[str, int] = {}
    destroyed_at: dict[str, float] = {}
    box_stack = []; box_regions = []
    group_stack = []; group_regions = []
    frame_region = None; frame_start_y = 0.0; frame_title = ''; frame_color = ''; in_frame = False

    epos: dict[int, ElementPos] = {}
    nw_map: dict[int, float] = {}
    cy = ptop + max_ph + sp.post_participant

    for idx, el in enumerate(elements):
        et = el.element_type()
        if et == 'title':
            tl = el.text.split('\n')
            epos[idx] = ElementPos(y=title_y, height=len(tl) * sz.title_line_height)
        elif et == 'participant_declaration':
            if box_stack: box_stack[-1]['parts'].append(el.participant.id)
            if group_stack: group_stack[-1]['parts'].append(el.participant.id)
            epos[idx] = ElementPos(y=cy, height=0)
        elif et == 'message':
            ml = len(el.text.split('\n'))
            extra = max(0, ml - 1) * lh(fs.body)
            dp = el.delay * cfg.message_height
            h = cfg.message_height + extra + dp
            if el.from_p == el.to_p: h += sz.self_message_extra
            epos[idx] = ElementPos(y=cy, height=h); cy += h
        elif et in ('activate', 'deactivate'):
            epos[idx] = ElementPos(y=cy, height=0)
        elif et == 'note':
            nl = len(el.text.split('\n'))
            ntw = _max_line_w(el.text, fs.note) + sp.note_text_padding
            nw = max(cfg.note_width, ntw); nw_map[idx] = nw
            nh = max(cfg.note_height, nl * lh(fs.note) + lh(fs.body)) + sp.note_edge_padding
            epos[idx] = ElementPos(y=cy, height=nh); cy += nh
        elif et == 'fragment_start':
            epos[idx] = ElementPos(y=cy, height=sp.fragment_header); cy += sp.fragment_header
        elif et == 'fragment_else':
            epos[idx] = ElementPos(y=cy, height=sp.fragment_else); cy += sp.fragment_else
        elif et == 'fragment_end':
            epos[idx] = ElementPos(y=cy, height=sp.fragment_end); cy += sp.fragment_end
        elif et == 'box_start':
            box_stack.append({'si': idx, 'title': el.box_title, 'color': el.color, 'parts': []})
            epos[idx] = ElementPos(y=cy, height=0)
        elif et == 'box_end':
            if box_stack:
                b = box_stack.pop()
                box_regions.append(BoxRegion(start_index=b['si'], end_index=idx,
                    title=b['title'], color=b['color'], participants=b['parts']))
            epos[idx] = ElementPos(y=cy, height=0)
        elif et == 'participant_group_start':
            group_stack.append({'si': idx, 'label': el.label, 'color': el.color, 'border': el.border, 'parts': []})
            epos[idx] = ElementPos(y=cy, height=0)
        elif et == 'participant_group_end':
            if group_stack:
                g = group_stack.pop()
                group_regions.append(GroupRegion(start_index=g['si'], end_index=idx,
                    label=g['label'], color=g['color'], border=g['border'], participants=g['parts']))
            epos[idx] = ElementPos(y=cy, height=0)
        elif et == 'frame_start':
            in_frame = True; frame_start_y = ptop - sz.frame_top_offset; frame_title = el.frame_title; frame_color = el.color
            epos[idx] = ElementPos(y=cy, height=0)
        elif et == 'frame_end':
            if in_frame:
                frame_region = FrameRegion(start_y=frame_start_y, end_y=cy + sz.frame_end_extension, title=frame_title, color=frame_color)
                in_frame = False
            epos[idx] = ElementPos(y=cy, height=0)
        elif et == 'reference':
            epos[idx] = ElementPos(y=cy, height=sz.reference_height); cy += sz.reference_height
        elif et == 'create':
            pid = el.alias or el.name
            created_at[pid] = idx
            epos[idx] = ElementPos(y=cy, height=0)
        elif et == 'destroy':
            destroyed_at[el.participant] = cy + sz.destroy_offset
            epos[idx] = ElementPos(y=cy, height=sz.destroy_height); cy += sz.destroy_height
        elif et == 'divider':
            tl = len(el.text.split('\n')) if el.text else 0
            pad = lh(fs.body) * 2 if el.divider_type != 'line' else lh(fs.body) + 2
            th = tl * lh(fs.body) + pad
            minh = float(el.height) if el.height > 0 else sp.default_space_pixels
            dh = max(minh, th)
            epos[idx] = ElementPos(y=cy, height=dh); cy += dh
        elif et == 'space':
            epos[idx] = ElementPos(y=cy, height=float(el.pixels)); cy += el.pixels
            cy = max(cy, ptop + max_ph + sp.post_participant)
        elif et == 'delay':
            dt = el.text or '...'
            dl = len(dt.split('\n'))
            dh = max(sp.default_space_pixels, dl * lh(fs.note) + lh(fs.body))
            epos[idx] = ElementPos(y=cy, height=dh); cy += dh
        else:
            epos[idx] = ElementPos(y=cy, height=0)

    if in_frame:
        frame_region = FrameRegion(start_y=frame_start_y, end_y=cy + sz.frame_end_extension, title=frame_title, color=frame_color)

    max_y = cy
    for p in epos.values():
        if p.height > 0:
            b = p.y + p.height
            if b > max_y: max_y = b

    height = max(cy, max_y) + sp.lifeline_extension + cfg.padding
    if pr.bottom_participants: height += max_ph

    return Layout(
        width=width, height=height, min_y=0, lifeline_end=cy + sp.lifeline_extension,
        participant_positions=pp, participant_widths=pw_map, participant_heights=ph_map,
        participant_top_y=ptop, element_positions=epos, note_widths=nw_map,
        title_y=title_y, has_title=has_title, created_at=created_at,
        destroyed_at=destroyed_at, box_regions=box_regions, group_regions=group_regions,
        frame_region=frame_region, bottom_participants=pr.bottom_participants,
    )
