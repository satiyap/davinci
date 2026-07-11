title: Layout Options

# Show participants at bottom too
bottomparticipants true

# Spacing: min mode (default)
# Text on arrows can push wider
participantspacing 25

# abs mode: fixed gap, text wraps
# participantspacing abs;25

participant Alice
participant Bob
participant Charlie

Alice -> Bob: Hello with some inline text
Bob -> Charlie: Forward this message along
Charlie --> Alice: Reply back
