diagram architecture
title: Zones
direction LR
person U
zone "Edge"
  gateway "GW" as GW
  zone "Front"
    app "Web" as Web
    app "Mobile" as Mob
  end zone
end zone
zone "Core"
  service "API" as API
  zone "Data"
    database "DB" as DB
    cache "Cache" as Cache
  end zone
  zone "Jobs"
    queue "Q" as Q
    service "Worker" as Worker
  end zone
end zone
U -> GW: https
GW -> Web: route
GW -> Mob: route
Web -> API: call
Mob -> API: call
API -> DB: sql
API -> Cache: read
API -> Q: enqueue
Q -> Worker: job
Worker -> DB: write
