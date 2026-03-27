title: Spacing & Dividers

participant A
participant B
participant C

A -> B: First message

# Space (1 line = 45px)
space
A -> B: After 1 line space

space 2
A -> B: After 2 lines space

# Negative space (pulls up)
A -> B: Before negative
space -2
B -> C: Pulled up closer

# Raw pixel spacing
space 100px

# Delay shorthand
A -> B: Before delay
...
A -> B: After delay

# Divider line
== Section Break ==
A -> B: After divider line

# Divider with keyword
divider: Phase 2
A -> B: After keyword divider

# Delay divider
divider delay: Waiting...
A -> B: After delay

# Tear divider
divider tear: Time passes
A -> B: After tear
