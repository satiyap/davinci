diagram architecture
title: Layers & Bands
direction TD
layers auto

person "Customer" as Cust
app "Web App" as Web

gateway "API Gateway" as GW
service "Orders" as Orders
service "Payments" as Pay
aws.lambda "Fraud Check" as Fraud

layer services Fraud

database "Orders DB" as OrdersDB
cache "Session Cache" as Cache
queue "Event Bus" as Bus

Cust -> Web
Web => GW: request
GW -> Orders
GW -> Pay
Orders -> OrdersDB
Orders -> Bus
Pay -> Fraud
Web -> Cache

arrange start clients
arrange next services
arrange last data
