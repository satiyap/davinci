from __future__ import annotations
from dataclasses import dataclass, field
from typing import Optional


class ArrowType:
    SOLID = "solid"
    DASHED = "dashed"


class ArrowHead:
    FILLED = "filled"
    OPEN = "open"
    CROSS = "cross"
    CIRCLE = "circle"
    NONE = "none"


PARTICIPANT_TYPES = {
    "participant", "actor", "boundary", "control", "entity",
    "database", "collections", "queue", "rparticipant",
}


@dataclass
class BorderStyle:
    color: str = ""
    width: float = 0
    dash: str = ""


@dataclass
class LifelineStyle:
    color: str = ""
    width: float = 0
    dash: str = ""


@dataclass
class Participant:
    id: str = ""
    name: str = ""
    alias: str = ""
    type: str = "participant"
    fill: str = ""
    border: Optional[BorderStyle] = None


@dataclass
class ElementStyle:
    background_color: str = ""
    line_color: str = ""
    text_color: str = ""


@dataclass
class ActiveStyle:
    fill: str = ""
    border: Optional[LifelineStyle] = None


@dataclass
class LayerStyle:
    primary: str = ""
    background: str = ""
    activation_stroke: str = ""
    label: str = ""


@dataclass
class Theme:
    name: str = ""
    background: str = "#ffffff"
    participant_fill: str = "#ffffff"
    participant_stroke: str = "#000000"
    participant_text: str = "#000000"
    lifeline_stroke: str = "#999999"
    message_stroke: str = "#000000"
    message_text: str = "#000000"
    activation_fill: str = "#ffffff"
    activation_stroke: str = "#000000"
    note_fill: str = "#ffffcc"
    note_stroke: str = "#999999"
    note_text: str = "#000000"
    fragment_stroke: str = "#999999"
    fragment_fill: str = "#ffffff"
    fragment_text: str = "#000000"
    title_text: str = "#000000"
    layers: dict[str, LayerStyle] = field(default_factory=dict)


# --- Diagram elements ---

class DiagramElement:
    def element_type(self) -> str:
        raise NotImplementedError
    def line(self) -> int:
        return 0


@dataclass
class Message(DiagramElement):
    from_p: str = ""
    to_p: str = ""
    text: str = ""
    arrow_type: str = ArrowType.SOLID
    arrow_head: str = ArrowHead.FILLED
    bidirectional: bool = False
    start_marker: str = ""
    delay: int = 0
    style: Optional[ElementStyle] = None
    line_number: int = 0
    def element_type(self): return "message"
    def line(self): return self.line_number


@dataclass
class Activation(DiagramElement):
    is_activate: bool = True
    participant: str = ""
    line_number: int = 0
    def element_type(self): return "activate" if self.is_activate else "deactivate"
    def line(self): return self.line_number


@dataclass
class Note(DiagramElement):
    position: str = ""
    participants: list[str] = field(default_factory=list)
    text: str = ""
    note_shape: str = "note"
    style: Optional[ElementStyle] = None
    line_number: int = 0
    def element_type(self): return "note"
    def line(self): return self.line_number


@dataclass
class FragmentStart(DiagramElement):
    fragment_type: str = ""
    label: str = ""
    style: Optional[ElementStyle] = None
    line_number: int = 0
    def element_type(self): return "fragment_start"
    def line(self): return self.line_number


@dataclass
class FragmentElse(DiagramElement):
    fragment_type: str = ""
    label: str = ""
    line_number: int = 0
    def element_type(self): return "fragment_else"
    def line(self): return self.line_number


@dataclass
class FragmentEnd(DiagramElement):
    line_number: int = 0
    def element_type(self): return "fragment_end"
    def line(self): return self.line_number


@dataclass
class Title(DiagramElement):
    text: str = ""
    line_number: int = 0
    def element_type(self): return "title"
    def line(self): return self.line_number


@dataclass
class ParticipantDeclaration(DiagramElement):
    participant: Optional[Participant] = None
    line_number: int = 0
    def element_type(self): return "participant_declaration"
    def line(self): return self.line_number


@dataclass
class BoxStart(DiagramElement):
    box_title: str = ""
    color: str = ""
    line_number: int = 0
    def element_type(self): return "box_start"
    def line(self): return self.line_number


@dataclass
class BoxEnd(DiagramElement):
    line_number: int = 0
    def element_type(self): return "box_end"
    def line(self): return self.line_number


@dataclass
class Reference(DiagramElement):
    participants: list[str] = field(default_factory=list)
    text: str = ""
    line_number: int = 0
    def element_type(self): return "reference"
    def line(self): return self.line_number


@dataclass
class Create(DiagramElement):
    participant_type: str = "participant"
    name: str = ""
    alias: str = ""
    line_number: int = 0
    def element_type(self): return "create"
    def line(self): return self.line_number


@dataclass
class Destroy(DiagramElement):
    participant: str = ""
    line_number: int = 0
    def element_type(self): return "destroy"
    def line(self): return self.line_number


@dataclass
class Divider(DiagramElement):
    divider_type: str = "line"
    text: str = ""
    height: int = 0
    style: Optional[ElementStyle] = None
    line_number: int = 0
    def element_type(self): return "divider"
    def line(self): return self.line_number


@dataclass
class Space(DiagramElement):
    pixels: int = 30
    line_number: int = 0
    def element_type(self): return "space"
    def line(self): return self.line_number


@dataclass
class Delay(DiagramElement):
    text: str = ""
    line_number: int = 0
    def element_type(self): return "delay"
    def line(self): return self.line_number


@dataclass
class Autonumber(DiagramElement):
    enabled: bool = False
    start: int = 0
    increment: int = 0
    resume: bool = False
    line_number: int = 0
    def element_type(self): return "autonumber"
    def line(self): return self.line_number


@dataclass
class AutoActivate(DiagramElement):
    enabled: bool = False
    line_number: int = 0
    def element_type(self): return "autoactivate"
    def line(self): return self.line_number


@dataclass
class ParticipantGroupStart(DiagramElement):
    label: str = ""
    color: str = ""
    border: Optional[LifelineStyle] = None
    line_number: int = 0
    def element_type(self): return "participant_group_start"
    def line(self): return self.line_number


@dataclass
class ParticipantGroupEnd(DiagramElement):
    line_number: int = 0
    def element_type(self): return "participant_group_end"
    def line(self): return self.line_number


@dataclass
class FrameStart(DiagramElement):
    frame_title: str = ""
    color: str = ""
    line_number: int = 0
    def element_type(self): return "frame_start"
    def line(self): return self.line_number


@dataclass
class FrameEnd(DiagramElement):
    line_number: int = 0
    def element_type(self): return "frame_end"
    def line(self): return self.line_number


@dataclass
class BottomParticipants(DiagramElement):
    line_number: int = 0
    def element_type(self): return "bottom_participants"
    def line(self): return self.line_number


@dataclass
class ParseError:
    line: int = 0
    message: str = ""


@dataclass
class ParticipantSpacing:
    mode: str = "min"
    value: int = 0


@dataclass
class ParticipantStyleDef:
    fill: str = ""
    border: Optional[BorderStyle] = None


@dataclass
class ParseResult:
    title: str = ""
    participants: list[Participant] = field(default_factory=list)
    elements: list[DiagramElement] = field(default_factory=list)
    errors: list[ParseError] = field(default_factory=list)
    bottom_participants: bool = False
    participant_spacing: Optional[ParticipantSpacing] = None
    lifeline_style: Optional[LifelineStyle] = None
    lifeline_styles: dict[str, LifelineStyle] = field(default_factory=dict)
    active_style: Optional[ActiveStyle] = None
    active_styles: dict[str, ActiveStyle] = field(default_factory=dict)
    participant_layers: dict[str, str] = field(default_factory=dict)
    layer_styles: dict[str, LayerStyle] = field(default_factory=dict)
    theme_name: str = ""
    participant_style: Optional[ParticipantStyleDef] = None
    message_style: Optional[LifelineStyle] = None


@dataclass
class Position:
    x: float = 0
    y: float = 0


@dataclass
class FontSizes:
    body: float = 12
    note: float = 11
    title: float = 20
    participant: float = 13
    fragment: float = 11
    legend: float = 13


@dataclass
class Spacing:
    participant_name_padding: float = 24
    post_participant: float = 20
    message_padding: float = 30
    note_text_padding: float = 16
    note_connector: float = 15
    note_edge_padding: float = 10
    fragment_header: float = 25
    fragment_else: float = 20
    fragment_end: float = 20
    fragment_side_padding: float = 15
    group_top_offset: float = 25
    frame_offset_small: float = 10
    frame_offset_with_groups: float = 20
    frame_side_padding: float = 20
    lifeline_extension: float = 30
    title_bottom_margin: float = 20
    default_space_pixels: float = 30


@dataclass
class ElementSizes:
    self_message_extra: float = 10
    self_message_width: float = 30
    self_message_height: float = 25
    reference_height: float = 40
    reference_box_height: float = 35
    min_db_queue_height: float = 50
    title_line_height: float = 26
    destroy_height: float = 30
    destroy_offset: float = 15
    frame_end_extension: float = 40
    frame_top_offset: float = 35
    box_top_offset: float = 25


@dataclass
class LayoutConfig:
    participant_width: float = 100
    participant_height: float = 36
    participant_gap: float = 80
    message_height: float = 45
    note_width: float = 120
    note_height: float = 35
    padding: float = 30
    activation_width: float = 10
    fragment_padding: float = 8
    font_size: FontSizes = field(default_factory=FontSizes)
    spacing: Spacing = field(default_factory=Spacing)
    sizes: ElementSizes = field(default_factory=ElementSizes)
    line_height_multiplier: float = 1.3


DEFAULT_LAYOUT_CONFIG = LayoutConfig()
