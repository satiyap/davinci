diagram workflow
title: Nested Loops
direction TD
start S
task "A" as A
task "B" as B
task "C" as C
decision "L1?" as L1
task "X" as X
decision "L2?" as L2
task "Y" as Y
decision "L3?" as L3
task "Z" as Z
stop E
S -> A
A -> B
B -> C
C -> L1
L1 -> X: again
L1 -> L2: done
X -> A
L2 -> Y: again
L2 -> L3: done
Y -> B
L3 -> Z: again
L3 -> E: done
Z -> C
