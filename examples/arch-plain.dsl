diagram architecture
title: Plain Nodes (no zones)

service Alpha as A
service Beta as B
service Gamma as G
database Store

A -> B: call
B -> G: forward
G -> Store: persist
A <-> G: healthcheck