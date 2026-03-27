from .types import Theme, LayerStyle

_LIV_BASE = dict(
    background="#ffffff",
    participant_fill="#DCFCE7", participant_stroke="#16A34A", participant_text="#16A34A",
    lifeline_stroke="#D1D5DB", message_stroke="#374151", message_text="#374151",
    activation_fill="#DCFCE7", activation_stroke="#15803D",
    fragment_stroke="#D1D5DB", fragment_fill="#F9FAFB", fragment_text="#374151",
    title_text="#374151",
)

def _liv(name, note_fill, note_stroke, note_text, layers):
    return Theme(name=name, note_fill=note_fill, note_stroke=note_stroke, note_text=note_text,
                 layers={k: LayerStyle(**v) for k, v in layers.items()}, **_LIV_BASE)

THEMES: dict[str, Theme] = {
    "default": Theme(
        name="Default", background="#f8fafc",
        participant_fill="#ffffff", participant_stroke="#1e40af", participant_text="#1e40af",
        lifeline_stroke="#93c5fd", message_stroke="#1e40af", message_text="#1e40af",
        activation_fill="#dbeafe", activation_stroke="#1e40af",
        note_fill="#fef3c7", note_stroke="#d97706", note_text="#92400e",
        fragment_stroke="#3b82f6", fragment_fill="#eff6ff", fragment_text="#1e40af",
        title_text="#1e3a8a",
    ),
    "vivid": _liv("Vivid", "#FFE4E6", "#BE123C", "#BE123C", {
        "app": dict(primary="#2563EB", background="#DBEAFE"),
        "gateway": dict(primary="#7C3AED", background="#EDE9FE"),
        "service": dict(primary="#059669", background="#D1FAE5"),
        "analytics": dict(primary="#EA580C", background="#FFEDD5"),
        "infrastructure": dict(primary="#CA8A04", background="#FEF9C3", activation_stroke="#A16207"),
        "datastore": dict(primary="#0F766E", background="#CCFBF1"),
        "externalservice": dict(primary="#64748B", background="#F1F5F9"),
    }),
    "corporate": _liv("Corporate", "#FEF3C7", "#A16207", "#A16207", {
        "app": dict(primary="#3730A3", background="#E0E7FF"),
        "gateway": dict(primary="#6B21A8", background="#F3E8FF"),
        "service": dict(primary="#0E7490", background="#D5F5F6"),
        "analytics": dict(primary="#B91C1C", background="#FEE2E2"),
        "infrastructure": dict(primary="#4B5563", background="#E5E7EB"),
        "datastore": dict(primary="#1E40AF", background="#DBEAFE"),
        "externalservice": dict(primary="#78716C", background="#F5F5F4"),
    }),
    "ocean": _liv("Ocean", "#FEF9C3", "#A16207", "#A16207", {
        "app": dict(primary="#0E7490", background="#CFFAFE"),
        "gateway": dict(primary="#1D4ED8", background="#DBEAFE"),
        "service": dict(primary="#047857", background="#D1FAE5"),
        "analytics": dict(primary="#BE123C", background="#FFE4E6"),
        "infrastructure": dict(primary="#6D28D9", background="#EDE9FE"),
        "datastore": dict(primary="#3730A3", background="#E0E7FF"),
        "externalservice": dict(primary="#475569", background="#F1F5F9"),
    }),
    "earth": _liv("Earth", "#F3E8FF", "#7E22CE", "#7E22CE", {
        "app": dict(primary="#B45309", background="#FEF3C7"),
        "gateway": dict(primary="#166534", background="#D1FAE5"),
        "service": dict(primary="#1E40AF", background="#DBEAFE"),
        "analytics": dict(primary="#9F1239", background="#FFE4E6"),
        "infrastructure": dict(primary="#57534E", background="#F5F5F4"),
        "datastore": dict(primary="#115E59", background="#CCFBF1"),
        "externalservice": dict(primary="#374151", background="#E5E7EB"),
    }),
    "neon": _liv("Neon", "#FEF2F2", "#EF4444", "#B91C1C", {
        "app": dict(primary="#10B981", background="#ECFDF5"),
        "gateway": dict(primary="#D946EF", background="#FDF4FF"),
        "service": dict(primary="#3B82F6", background="#EFF6FF"),
        "analytics": dict(primary="#F97316", background="#FFF7ED"),
        "infrastructure": dict(primary="#EAB308", background="#FEFCE8", activation_stroke="#A16207"),
        "datastore": dict(primary="#14B8A6", background="#F0FDFA"),
        "externalservice": dict(primary="#94A3B8", background="#F8FAFC"),
    }),
}

def get_theme(name: str) -> Theme:
    return THEMES.get(name, THEMES["default"])
