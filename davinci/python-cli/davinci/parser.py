"""DSL parser – ported from go-cli/parser/."""
from __future__ import annotations
import re
from .types import (
    ArrowType, ArrowHead, PARTICIPANT_TYPES, BorderStyle, LifelineStyle,
    Participant, ElementStyle, ActiveStyle, LayerStyle,
    Message, Activation, Note, FragmentStart, FragmentElse, FragmentEnd,
    Title, ParticipantDeclaration, BoxStart, BoxEnd, Reference, Create,
    Destroy, Divider, Space, Delay, Autonumber, AutoActivate,
    ParticipantGroupStart, ParticipantGroupEnd, FrameStart, FrameEnd,
    BottomParticipants, ParseError, ParticipantSpacing, ParticipantStyleDef,
    ParseResult,
)

# ── CSS named colours ──────────────────────────────────────────────
_CSS = {
    "black","silver","gray","white","maroon","red","purple","fuchsia","green",
    "lime","olive","yellow","navy","blue","teal","aqua","orange","aliceblue",
    "antiquewhite","aquamarine","azure","beige","bisque","blanchedalmond",
    "blueviolet","brown","burlywood","cadetblue","chartreuse","chocolate",
    "coral","cornflowerblue","cornsilk","crimson","cyan","darkblue","darkcyan",
    "darkgoldenrod","darkgray","darkgreen","darkgrey","darkkhaki","darkmagenta",
    "darkolivegreen","darkorange","darkorchid","darkred","darksalmon",
    "darkseagreen","darkslateblue","darkslategray","darkslategrey",
    "darkturquoise","darkviolet","deeppink","deepskyblue","dimgray","dimgrey",
    "dodgerblue","firebrick","floralwhite","forestgreen","gainsboro",
    "ghostwhite","gold","goldenrod","greenyellow","grey","honeydew","hotpink",
    "indianred","indigo","ivory","khaki","lavender","lavenderblush","lawngreen",
    "lemonchiffon","lightblue","lightcoral","lightcyan","lightgoldenrodyellow",
    "lightgray","lightgreen","lightgrey","lightpink","lightsalmon",
    "lightseagreen","lightskyblue","lightslategray","lightslategrey",
    "lightsteelblue","lightyellow","limegreen","linen","magenta",
    "mediumaquamarine","mediumblue","mediumorchid","mediumpurple",
    "mediumseagreen","mediumslateblue","mediumspringgreen","mediumturquoise",
    "mediumvioletred","midnightblue","mintcream","mistyrose","moccasin",
    "navajowhite","oldlace","olivedrab","orangered","orchid","palegoldenrod",
    "palegreen","paleturquoise","palevioletred","papayawhip","peachpuff",
    "peru","pink","plum","powderblue","rosybrown","royalblue","saddlebrown",
    "salmon","sandybrown","seagreen","seashell","sienna","skyblue","slateblue",
    "slategray","slategrey","snow","springgreen","steelblue","tan","thistle",
    "tomato","turquoise","violet","wheat","whitesmoke","yellowgreen",
}
_HEX_RE = re.compile(r'^#[0-9a-fA-F]{3,8}$')

def _resolve_color(raw: str) -> str:
    if not raw.startswith('#'):
        return raw if raw.lower() in _CSS else ''
    if raw.lower() == '#nofill':
        return 'none'
    if _HEX_RE.match(raw):
        return raw
    name = raw[1:].lower()
    return name if name in _CSS else ''

def _parse_style_tokens(raw: str) -> LifelineStyle:
    s = LifelineStyle()
    for tok in raw.split(';'):
        tok = tok.strip()
        if not tok:
            continue
        lo = tok.lower()
        if lo in ('solid', 'dashed', 'dotted'):
            s.dash = lo
        elif tok.isdigit():
            s.width = float(tok)
        else:
            c = _resolve_color(tok)
            if c:
                s.color = c
    return s

def _parse_border(raw: str) -> BorderStyle:
    ls = _parse_style_tokens(raw)
    return BorderStyle(color=ls.color, width=ls.width, dash=ls.dash)

def _nl(t: str) -> str:
    return t.replace('\\n', '\n')

def _clean(name: str) -> str:
    return _nl(name.strip().strip('"\'').strip())

_RE_ELEM_STYLE = re.compile(r'\s+(#(?:[a-fA-F0-9]{3,8}|[a-zA-Z]+))(?:\s|$)')

def _parse_element_style(text: str):
    m = _RE_ELEM_STYLE.search(text)
    if not m:
        return text, None
    color = m.group(1)
    clean = (text[:m.start()] + ' ' + text[m.end():]).strip()
    return clean, ElementStyle(background_color=color)

# ── Compiled patterns ──────────────────────────────────────────────
_P = {n: re.compile(p, re.IGNORECASE) for n, p in {
    'comment':       r'^\s*#',
    'empty':         r'^\s*$',
    'title':         r'^\s*title\s*:?\s+(.+)$',
    'participant':   r'^\s*(participant|actor|boundary|control|entity|database|collections|queue|rparticipant)\s+(.+?)(?:\s+as\s+(.+))?$',
    'message':       r'^\s*(.+?)\s*([ox]?<?--?>?>?[ox]?|[ox]?<?--?x)\s*(.+?)\s*:\s*(.*)$',
    'activate':      r'^\s*activate\s+(.+)$',
    'deactivate':    r'^\s*deactivate\s+(.+)$',
    'note_left':     r'^\s*(note|box|abox|rbox)\s+left\s+of\s+(.+?)\s*:\s*(.+)$',
    'note_right':    r'^\s*(note|box|abox|rbox)\s+right\s+of\s+(.+?)\s*:\s*(.+)$',
    'note_over':     r'^\s*(note|box|abox|rbox)\s+over\s+(.+?)\s*:\s*(.+)$',
    'note_across':   r'^\s*note\s+across\s*:\s*(.+)$',
    'ml_note_left':  r'^\s*(note|box|abox|rbox)\s+left\s+of\s+(.+?)\s*$',
    'ml_note_right': r'^\s*(note|box|abox|rbox)\s+right\s+of\s+(.+?)\s*$',
    'ml_note_over':  r'^\s*(note|box|abox|rbox)\s+over\s+(.+?)\s*$',
    'ml_note_across':r'^\s*note\s+across\s*$',
    'end_note':      r'^\s*end\s*note\s*$',
    'frag_start':    r'^\s*(alt|opt|loop|par|break|critical|ref|seq|strict|neg|ignore|consider|assert|region|group|expandable[+-]?)\s*(.*)$',
    'frag_else':     r'^\s*(else|and)\s*(.*)$',
    'frag_end':      r'^\s*end\s*$',
    'box_start':     r'^\s*(?:box|rect)\s*(?:"([^"]*)")?\s*(#[a-fA-F0-9]{3,8})?\s*$',
    'box_end':       r'^\s*end\s*box\s*$',
    'reference':     r'^\s*ref\s+over\s+(.+?)\s*:\s*(.+)$',
    'create':        r'^\s*create\s+(participant|actor|boundary|control|entity|database|collections|queue|rparticipant)?\s*(.+?)(?:\s+as\s+(.+))?\s*$',
    'destroy':       r'^\s*destroy\s+(.+)$',
    'divider':       r'^\s*divider\s*(?::\s*(.*))?$',
    'div_delay':     r'^\s*divider\s+delay\s*(?:with\s+height\s+(\d+))?\s*(?::\s*(.*))?$',
    'div_tear':      r'^\s*divider\s+tear\s*(?:with\s+height\s+(\d+))?\s*(?::\s*(.*))?$',
    'div_line':      r'^\s*==\s*(.+?)\s*==\s*$',
    'space':         r'^\s*\bspace\b\s*$',
    'space_n':       r'^\s*\bspace\s+(-?\d+)(px)?\b\s*$',
    'delay':         r'^\s*\.\.\.\s*(.*)$',
    'autonum':       r'^\s*autonumber\s*$',
    'autonum_off':   r'^\s*autonumber\s+off\s*$',
    'autonum_resume':r'^\s*autonumber\s+resume\s*$',
    'autonum_s':     r'^\s*autonumber\s+(\d+)\s*$',
    'autonum_si':    r'^\s*autonumber\s+(\d+)\s+(\d+)\s*$',
    'autoact':       r'^\s*autoactivate\s+(on|off)\s*$',
    'pgroup':        r'^\s*(?:participantgroup|group)\s+(.*?)\s*$',
    'pgroup_end':    r'^\s*end\s*(?:participantgroup|group)\s*$',
    'frame_start':   r'^\s*frame\s*(?:"([^"]*)")?\s*(#[a-fA-F0-9]{3,8})?\s*$',
    'frame_end':     r'^\s*end\s*frame\s*$',
    'bottom_p':      r'^\s*bottomparticipants\s+(true|false)\s*$',
    'pspacing':      r'^\s*participantspacing\s+(.+?)\s*$',
    'theme':         r'^\s*theme\s+(\S+)\s*$',
    'llstyle':       r'^\s*lifelinestyle\s+(?:([A-Za-z_]\w*)\s+)?(.*?)\s*$',
    'activecolor':   r'^\s*activecolor\s+(?:([A-Za-z_]\w*)\s+)?(.*?)\s*$',
    'pstyle':        r'^\s*participantstyle\s+(.*?)\s*$',
    'mstyle':        r'^\s*messagestyle\s+(.*?)\s*$',
    'layer':         r'^\s*layer\s+([A-Za-z_]\w*)\s+(.+?)\s*$',
    'layerstyle':    r'^\s*layerstyle\s+(?:"([^"]+)"\s+as\s+)?([A-Za-z_]\w*)\s+(#[a-fA-F0-9]{3,8})\s+(#[a-fA-F0-9]{3,8})\s*$',
}.items()}
_RE_COLOR_TOKENS = re.compile(r'\s+(#\S+|;\S+)')
_RE_DELAY_FROM = re.compile(r'^(.+?)\((\d+)\)$')
_RE_DELAY_TO   = re.compile(r'^\((\d+)\)(.+)$')

# ── Arrow parsing ──────────────────────────────────────────────────
def _parse_arrow(arrow: str):
    bi = arrow.startswith('<') and arrow.endswith('>')
    dashed = '--' in arrow
    is_open = '>>' in arrow or '<<' in arrow
    is_cross = arrow[-1:] in ('x', 'X')
    is_circle_end = arrow.endswith('o') and not arrow.startswith('o')
    is_circle_start = arrow.startswith('o')
    is_cross_start = arrow[0:1] in ('x', 'X')
    has_head = arrow.endswith('>') or arrow.startswith('<') or is_cross or is_circle_end

    head = ArrowHead.FILLED
    if is_cross:       head = ArrowHead.CROSS
    elif is_circle_end:head = ArrowHead.CIRCLE
    elif is_open:      head = ArrowHead.OPEN
    elif not has_head: head = ArrowHead.NONE

    start = ''
    if is_circle_start: start = 'circle'
    if is_cross_start:  start = 'cross'
    atype = ArrowType.DASHED if dashed else ArrowType.SOLID
    return atype, head, bi, start

# ── Main parse function ───────────────────────────────────────────
def parse(input_text: str) -> ParseResult:
    lines = input_text.split('\n')
    participants: dict[str, Participant] = {}
    order: list[str] = []
    elements = []
    errors = []
    title = ''
    has_bottom = False
    p_spacing = None
    ll_style = None
    ll_styles: dict[str, LifelineStyle] = {}
    act_style = None
    act_styles: dict[str, ActiveStyle] = {}
    p_layers: dict[str, str] = {}
    layer_styles: dict[str, LayerStyle] = {}
    theme_name = ''
    p_style_def = None
    msg_style = None
    open_groups = 0

    in_ml = False
    ml_lines = []
    ml_pos = ''
    ml_parts = []
    ml_lineno = 0
    ml_shape = 'note'

    def get_or_create(name: str) -> str:
        c = _clean(name)
        if c not in participants:
            participants[c] = Participant(id=c, name=c)
            order.append(c)
        return c

    P = _P
    for i, line in enumerate(lines):
        ln = i + 1

        if in_ml:
            if P['end_note'].match(line):
                elements.append(Note(position=ml_pos, participants=ml_parts,
                    text='\n'.join(ml_lines), note_shape=ml_shape, line_number=ml_lineno))
                in_ml = False; ml_lines = []
            else:
                ml_lines.append(line.strip())
            continue

        if P['comment'].match(line) or P['empty'].match(line):
            continue

        m = P['title'].match(line)
        if m:
            title = _nl(m.group(1).strip())
            elements.append(Title(text=title, line_number=ln)); continue

        m = P['theme'].match(line)
        if m:
            theme_name = m.group(1).lower(); continue

        m = P['bottom_p'].match(line)
        if m:
            has_bottom = m.group(1).lower() == 'true'
            elements.append(BottomParticipants(line_number=ln)); continue

        m = P['pspacing'].match(line)
        if m:
            parts = m.group(1).split(';')
            if len(parts) == 2:
                mode = 'abs' if parts[0].lower() == 'abs' else 'min'
                p_spacing = ParticipantSpacing(mode=mode, value=int(parts[1]))
            else:
                p_spacing = ParticipantSpacing(mode='min', value=int(parts[0]))
            continue

        m = P['llstyle'].match(line)
        if m:
            s = _parse_style_tokens(m.group(2))
            if m.group(1):
                get_or_create(m.group(1)); ll_styles[m.group(1)] = s
            else:
                ll_style = s
            continue

        m = P['activecolor'].match(line)
        if m:
            parts = m.group(2).split()
            a = ActiveStyle()
            if parts:
                c = _resolve_color(parts[0])
                if c: a.fill = c
            if len(parts) > 1:
                a.border = _parse_style_tokens(parts[1])
            if m.group(1):
                get_or_create(m.group(1)); act_styles[m.group(1)] = a
            else:
                act_style = a
            continue

        m = P['pstyle'].match(line)
        if m:
            parts = m.group(1).split()
            ps = ParticipantStyleDef()
            if parts:
                c = _resolve_color(parts[0])
                if c: ps.fill = c
            if len(parts) > 1:
                ps.border = _parse_border(parts[1])
            p_style_def = ps; continue

        m = P['mstyle'].match(line)
        if m:
            msg_style = _parse_style_tokens(m.group(1)); continue

        m = P['layer'].match(line)
        if m:
            ln_name = m.group(1).lower()
            for pid in m.group(2).split(','):
                pid = pid.strip()
                if pid:
                    get_or_create(pid); p_layers[pid] = ln_name
            continue

        m = P['layerstyle'].match(line)
        if m:
            layer_styles[m.group(2).lower()] = LayerStyle(
                primary=m.group(3), background=m.group(4), label=m.group(1) or '')
            continue

        m = P['autoact'].match(line)
        if m:
            elements.append(AutoActivate(enabled=m.group(1).lower()=='on', line_number=ln)); continue

        if P['autonum_off'].match(line):
            elements.append(Autonumber(enabled=False, line_number=ln)); continue
        if P['autonum_resume'].match(line):
            elements.append(Autonumber(enabled=True, resume=True, line_number=ln)); continue
        m = P['autonum_si'].match(line)
        if m:
            elements.append(Autonumber(enabled=True, start=int(m.group(1)),
                increment=int(m.group(2)), line_number=ln)); continue
        m = P['autonum_s'].match(line)
        if m:
            elements.append(Autonumber(enabled=True, start=int(m.group(1)), line_number=ln)); continue
        if P['autonum'].match(line):
            elements.append(Autonumber(enabled=True, line_number=ln)); continue

        m = P['div_tear'].match(line)
        if m:
            h = int(m.group(1)) if m.group(1) else 0
            elements.append(Divider(divider_type='tear', height=h,
                text=_nl((m.group(2) or '').strip()), line_number=ln)); continue

        m = P['div_delay'].match(line)
        if m:
            h = int(m.group(1)) if m.group(1) else 0
            elements.append(Divider(divider_type='delay', height=h,
                text=_nl((m.group(2) or '').strip()), line_number=ln)); continue

        m = P['divider'].match(line)
        if m:
            elements.append(Divider(divider_type='line',
                text=_nl((m.group(1) or '').strip()), line_number=ln)); continue

        m = P['div_line'].match(line)
        if m:
            elements.append(Divider(divider_type='line',
                text=_nl(m.group(1).strip()), line_number=ln)); continue

        m = P['space_n'].match(line)
        if m:
            px = int(m.group(1))
            if not m.group(2): px *= 45
            elements.append(Space(pixels=px, line_number=ln)); continue

        if P['space'].match(line):
            elements.append(Space(pixels=30, line_number=ln)); continue

        m = P['delay'].match(line)
        if m:
            elements.append(Delay(text=_nl(m.group(1).strip()), line_number=ln)); continue

        if P['box_end'].match(line):
            elements.append(BoxEnd(line_number=ln)); continue

        if P['pgroup_end'].match(line) or (P['frag_end'].match(line) and open_groups > 0):
            open_groups -= 1
            elements.append(ParticipantGroupEnd(line_number=ln)); continue

        if P['frame_end'].match(line):
            elements.append(FrameEnd(line_number=ln)); continue

        m = P['box_start'].match(line)
        if m:
            elements.append(BoxStart(box_title=m.group(1) or '', color=m.group(2) or '', line_number=ln)); continue

        m = P['pgroup'].match(line)
        if m:
            raw = m.group(1); tokens = raw.split()
            fill = ''; border = None; label_parts = []
            for tok in tokens:
                if tok.startswith('#') or tok.startswith(';'):
                    if ';' in tok:
                        border = _parse_style_tokens(tok)
                    elif not fill:
                        c = _resolve_color(tok)
                        if c: fill = c
                        else: label_parts.append(tok)
                    else:
                        border = _parse_style_tokens(tok)
                else:
                    label_parts.append(tok)
            elements.append(ParticipantGroupStart(label=_nl(' '.join(label_parts)),
                color=fill, border=border, line_number=ln))
            open_groups += 1; continue

        m = P['frame_start'].match(line)
        if m:
            elements.append(FrameStart(frame_title=m.group(1) or '', color=m.group(2) or '', line_number=ln)); continue

        m = P['reference'].match(line)
        if m:
            pids = [get_or_create(p.strip()) for p in m.group(1).split(',')]
            elements.append(Reference(participants=pids, text=m.group(2).strip(), line_number=ln)); continue

        m = P['create'].match(line)
        if m:
            ptype = (m.group(1) or 'participant').lower()
            name = _clean(m.group(2))
            alias = _clean(m.group(3)) if m.group(3) else ''
            pid = alias or name
            if pid not in participants: order.append(pid)
            participants[pid] = Participant(id=pid, name=name, alias=alias, type=ptype)
            elements.append(Create(participant_type=ptype, name=name, alias=alias, line_number=ln)); continue

        m = P['destroy'].match(line)
        if m:
            p = get_or_create(m.group(1))
            elements.append(Destroy(participant=p, line_number=ln)); continue

        m = P['participant'].match(line)
        if m:
            ptype = m.group(1).lower()
            raw_name = m.group(2).strip()
            alias = _clean(m.group(3)) if m.group(3) else ''
            fill = ''; border = None
            for cm in _RE_COLOR_TOKENS.findall(raw_name):
                t = cm.strip()
                raw_name = raw_name.replace(cm, '', 1)
                if t.startswith(';') or ';' in t:
                    border = _parse_border(t)
                elif not fill:
                    fill = _resolve_color(t)
                else:
                    border = _parse_border(t)
            raw_name = raw_name.strip()
            name = _clean(raw_name)
            pid = alias or name
            if pid not in participants: order.append(pid)
            participants[pid] = Participant(id=pid, name=name, alias=alias, type=ptype, fill=fill, border=border)
            elements.append(ParticipantDeclaration(participant=participants[pid], line_number=ln)); continue

        m = P['note_across'].match(line)
        if m:
            elements.append(Note(position='across', text=_nl(m.group(1).strip()), line_number=ln)); continue

        if P['ml_note_across'].match(line):
            in_ml = True; ml_pos = 'across'; ml_parts = []; ml_lineno = ln; ml_shape = 'note'; continue

        m = P['note_left'].match(line)
        if m:
            p = get_or_create(m.group(2))
            elements.append(Note(position='left', participants=[p], text=_nl(m.group(3).strip()),
                note_shape=m.group(1).lower(), line_number=ln)); continue

        m = P['note_right'].match(line)
        if m:
            p = get_or_create(m.group(2))
            elements.append(Note(position='right', participants=[p], text=_nl(m.group(3).strip()),
                note_shape=m.group(1).lower(), line_number=ln)); continue

        m = P['note_over'].match(line)
        if m:
            pids = [get_or_create(p.strip()) for p in m.group(2).split(',')]
            elements.append(Note(position='over', participants=pids, text=_nl(m.group(3).strip()),
                note_shape=m.group(1).lower(), line_number=ln)); continue

        m = P['ml_note_left'].match(line)
        if m:
            in_ml = True; ml_pos = 'left'; ml_parts = [get_or_create(m.group(2))]
            ml_shape = m.group(1).lower(); ml_lineno = ln; continue

        m = P['ml_note_right'].match(line)
        if m:
            in_ml = True; ml_pos = 'right'; ml_parts = [get_or_create(m.group(2))]
            ml_shape = m.group(1).lower(); ml_lineno = ln; continue

        m = P['ml_note_over'].match(line)
        if m:
            in_ml = True; ml_pos = 'over'
            ml_parts = [get_or_create(p.strip()) for p in m.group(2).split(',')]
            ml_shape = m.group(1).lower(); ml_lineno = ln; continue

        m = P['message'].match(line)
        if m:
            from_raw, arrow, to_raw, text = m.group(1).strip(), m.group(2), m.group(3).strip(), m.group(4).strip()
            is_left = arrow.startswith('<') or arrow[0:1] in ('x','X')
            delay = 0
            if is_left:
                dm = _RE_DELAY_FROM.match(from_raw)
                if dm: delay = int(dm.group(2)); from_raw = dm.group(1).strip()
            else:
                dm = _RE_DELAY_TO.match(to_raw)
                if dm: delay = int(dm.group(1)); to_raw = dm.group(2).strip()
            clean_text, style = _parse_element_style(text)
            text = _nl(clean_text)
            fr = get_or_create(from_raw); to = get_or_create(to_raw)
            atype, ahead, bi, smark = _parse_arrow(arrow)
            is_lp = is_left and not bi
            fh, fs = ahead, smark
            if is_lp and smark: fh = smark; fs = ''
            ff, ft = (to, fr) if is_lp else (fr, to)
            elements.append(Message(from_p=ff, to_p=ft, text=text, arrow_type=atype,
                arrow_head=fh, bidirectional=bi, start_marker=fs, delay=delay,
                style=style, line_number=ln)); continue

        m = P['activate'].match(line)
        if m:
            elements.append(Activation(is_activate=True, participant=get_or_create(m.group(1)), line_number=ln)); continue

        m = P['deactivate'].match(line)
        if m:
            elements.append(Activation(is_activate=False, participant=get_or_create(m.group(1)), line_number=ln)); continue

        m = P['frag_start'].match(line)
        if m:
            kw = m.group(1).lower().rstrip('+-')
            ft = 'group' if kw == 'expandable' else kw
            elements.append(FragmentStart(fragment_type=ft, label=_nl(m.group(2).strip()), line_number=ln)); continue

        m = P['frag_else'].match(line)
        if m:
            elements.append(FragmentElse(fragment_type=m.group(1).lower(), label=_nl(m.group(2).strip()), line_number=ln)); continue

        if P['frag_end'].match(line):
            elements.append(FragmentEnd(line_number=ln)); continue

        errors.append(ParseError(line=ln, message=f'Unknown syntax: {line.strip()!r}'))

    ordered = [participants[pid] for pid in order if pid in participants]
    return ParseResult(
        title=title, participants=ordered, elements=elements, errors=errors,
        bottom_participants=has_bottom, participant_spacing=p_spacing,
        lifeline_style=ll_style, lifeline_styles=ll_styles,
        active_style=act_style, active_styles=act_styles,
        participant_layers=p_layers, layer_styles=layer_styles,
        theme_name=theme_name, participant_style=p_style_def, message_style=msg_style,
    )
