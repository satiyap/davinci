diagram workflow
title: Review Loop
direction LR

start Start
task "Draft" as Draft
decision "Approved?" as Approved
task "Publish" as Publish
task "Revise" as Revise
stop Done

Start -> Draft
Draft -> Approved
Approved -> Publish: yes
Approved -> Revise: no
Revise -> Draft
Publish -> Done