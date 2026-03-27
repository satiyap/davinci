title: E-Commerce Order Flow\nMicroservices Architecture

participantstyle #f5f5f5 #666;1
messagestyle #333

box "Client" #e3f2fd
  actor Customer
  participant Browser #bbdefb #1565c0;2
end box

box "Services" #fff8e1
  participant Gateway #fff9c4
  participant OrderSvc #fff9c4
  participant PaymentSvc #fff9c4
  participant InventorySvc #fff9c4
end box

box "Data" #fce4ec
  database OrderDB #ffcdd2
  database InventoryDB #ffcdd2
end box

participant NotificationSvc #c8e6c9 #388e3c;2

autonumber

Customer -> Browser: Place order
Browser -> Gateway: POST /orders
activate Gateway

Gateway -> OrderSvc: Create order
activate OrderSvc
OrderSvc -> OrderDB: INSERT order
activate OrderDB
OrderDB --> OrderSvc: Order created
deactivate OrderDB

== Payment Processing ==

par Process in parallel
  OrderSvc -> PaymentSvc: Charge card
  activate PaymentSvc
  note right of PaymentSvc: Stripe API call
  PaymentSvc --> OrderSvc: Payment confirmed
  deactivate PaymentSvc
and
  OrderSvc -> InventorySvc: Reserve items
  activate InventorySvc
  InventorySvc -> InventoryDB: UPDATE stock
  activate InventoryDB
  InventoryDB --> InventorySvc: Stock updated
  deactivate InventoryDB
  InventorySvc --> OrderSvc: Items reserved
  deactivate InventorySvc
end

alt All successful
  OrderSvc -> OrderDB: UPDATE status=confirmed
  OrderSvc ->(2) NotificationSvc: Send confirmation
  rbox over NotificationSvc: Email + SMS\nsent async
  NotificationSvc --> OrderSvc: Queued
  OrderSvc --> Gateway: 201 Created
  Gateway --> Browser: Order confirmed
  Browser --> Customer: Show confirmation
else Payment failed
  OrderSvc -> InventorySvc: Release items
  OrderSvc -> OrderDB: UPDATE status=failed
  OrderSvc --> Gateway: 402 Payment Failed
  Gateway --> Browser: Error response
  Browser --> Customer: Show error
end

deactivate OrderSvc
deactivate Gateway
