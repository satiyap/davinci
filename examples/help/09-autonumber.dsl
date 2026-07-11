title: Autonumbering

participant A
participant B
participant C

autonumber
A -> B: First
B -> C: Second
C -> A: Third

autonumber off
A -> B: Not numbered

autonumber resume
B -> C: Continues from 4

# Start from specific number
autonumber 10
A -> B: Number 10
B -> C: Number 11

# Start with increment
autonumber 100 10
A -> B: Number 100
B -> C: Number 110
