diagram architecture
title: Resize to straighten
direction LR

service "API" as API
node "W1" as W1
node "W2" as W2

API -> W1: enqueue
API -> W2: enqueue
