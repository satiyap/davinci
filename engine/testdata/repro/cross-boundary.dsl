diagram architecture
title: Cross-boundary ordering
direction LR

service "Upstream A" as A
service "Upstream B" as B

zone "Core"
  service "Store One" as S1
  service "Store Two" as S2
end zone

A -> S2: writes
B -> S1: writes
