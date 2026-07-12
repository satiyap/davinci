diagram architecture
title: Observability Stack
iconpack tech

person User

zone "Kubernetes Cluster" #EEF2FF
  tech.nginx "Ingress" as GW
  tech.kubernetes "API" as API
  tech.redis "Cache" as Cache
  tech.kafka "Broker" as Bus
  tech.postgres "Primary DB" as DB
end zone

zone "Observability" #ECFDF5
  tech.prometheus "Metrics" as Prom
  tech.grafana "Dashboards" as Graf
end zone

User -> GW: HTTPS
GW -> Cache: lookup
Cache -> Bus: miss
Bus -> DB: persist
GW -> API: route
API -> DB: query
DB -> Prom: export
Prom -> Graf: query