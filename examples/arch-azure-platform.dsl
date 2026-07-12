diagram architecture
title: Azure Container Platform
iconpack azure

person User

zone azure-cloud "Azure"
  zone resource-group "rg-app"
    azure.front-door "Front Door" as FD
    azure.app-service "Web App" as Web
    azure.api-management "API Mgmt" as APIM
    zone "vnet"
      azure.aks "AKS" as AKS
      azure.load-balancer "Internal LB" as ILB
    end zone
    azure.cosmos-db "Cosmos DB" as DB
    azure.key-vault "Key Vault" as KV
    azure.monitor "Monitor" as Mon
  end zone
end zone

User -> FD: HTTPS
FD -> Web: route
FD -> APIM: api
APIM -> AKS: invoke
AKS -> ILB: internal
AKS -> DB: read/write
AKS -> KV: secrets
AKS -> Mon: metrics