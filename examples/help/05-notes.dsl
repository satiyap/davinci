title: Note Shapes & Positions

participant Alice
participant Bob
participant Charlie

note left of Alice: Note left\n(folded corner)
note right of Charlie: Note right
note over Bob: Note over one
note over Alice, Charlie: Note over range

box left of Alice: Plain box left
box right of Charlie: Plain box right
box over Bob: Box over one
box over Alice, Charlie: Box over range

abox left of Alice: Hexagonal left
abox over Bob: Hexagonal over
abox over Alice, Charlie: Hex over range

rbox right of Charlie: Rounded right
rbox over Bob: Rounded over
rbox over Alice, Charlie: Rounded over range

note across: Note spanning all participants

# Multiline note
note over Bob
  Line one
  Line two
  Line three
end note
