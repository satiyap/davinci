diagram architecture
title: Payments Platform
direction LR

person Customer
external "Stripe" as Stripe

zone "Edge" #E0F2FE
  app "Web App" as Web
  gateway "API Gateway" as GW
end zone

zone "Core" #F0FDF4
  service "Order Service" as Orders
  service "Payment Service" as Pay
  queue "Event Bus" as Bus
  zone "Data"
    database "Orders DB" as DB
    cache Redis
  end zone
end zone

Customer -> Web: HTTPS
Web -> GW: REST
GW -> Orders: gRPC
Orders -> DB: SQL
Orders -> Redis: cache
Orders --> Bus: publish
Bus --> Pay: subscribe
Pay -> Stripe: charge API

layer edge Web, GW
layer data DB, Redis