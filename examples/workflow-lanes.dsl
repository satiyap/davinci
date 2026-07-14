diagram workflow
title: Deployment Pipeline
direction TD

lane Frontend
  start Kickoff
  task "Build UI" as BuildUI
end lane

lane Backend
  task "Build API" as BuildAPI
  task "Run tests" as Tests
end lane

lane Deploy
  task "Deploy" as Deploy
  stop Live
end lane

Kickoff -> BuildUI
Kickoff -> BuildAPI
BuildUI -> Tests
BuildAPI -> Tests
Tests -> Deploy
Deploy -> Live