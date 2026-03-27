title: Lifeline & Activation Styles

participant A
participant B
participant C

# Global lifeline style
lifelinestyle #999;1;dashed

# Per-participant lifeline
lifelinestyle B #ff5722;2;dotted

# Global activation color
activecolor #bbdefb #1565c0;2

# Per-participant activation color
activecolor C #c8e6c9 #388e3c;2

A -> B: Request
activate B
B -> C: Forward
activate C
C --> B: Reply
deactivate C
B --> A: Response
deactivate B
