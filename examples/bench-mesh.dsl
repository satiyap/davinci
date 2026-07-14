diagram workflow
title: Mesh
direction TD
task "N1" as N1
task "N2" as N2
task "N3" as N3
decision "N4" as N4
task "N5" as N5
task "N6" as N6
task "N7" as N7
decision "N8" as N8
task "N9" as N9
task "N10" as N10
task "N11" as N11
decision "N12" as N12
task "N13" as N13
task "N14" as N14
task "N15" as N15
N1 -> N2
N1 -> N3
N1 -> N4
N2 -> N5
N2 -> N6
N3 -> N6
N3 -> N7
N4 -> N7
N4 -> N8
N5 -> N9
N6 -> N9
N6 -> N10
N7 -> N10
N7 -> N11
N8 -> N11
N9 -> N12
N10 -> N12
N10 -> N13
N11 -> N13
N11 -> N14
N12 -> N15
N13 -> N15
N1 -> N6
N2 -> N7
N3 -> N8
N4 -> N9
N5 -> N10
N6 -> N11
N7 -> N12
N8 -> N13
N9 -> N14
N1 -> N9
N2 -> N11
N3 -> N13
N4 -> N12
N5 -> N14
