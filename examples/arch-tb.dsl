diagram architecture
title: Request Path (TD)
direction TD

person User
gateway "Load Balancer" as LB
service "Auth" as Auth
service "API" as API
database Store

User -> LB: HTTPS
LB -> Auth: verify
Auth -> API: token
API -> Store: query