title: Order Processing

participant Customer
participant OrderService
participant PaymentService
participant InventoryService
participant NotificationService

Customer -> OrderService: Place order
activate OrderService

par Process payment and check inventory
  OrderService -> PaymentService: Process payment
  activate PaymentService
  PaymentService --> OrderService: Payment confirmed
  deactivate PaymentService
and
  OrderService -> InventoryService: Reserve items
  activate InventoryService
  InventoryService --> OrderService: Items reserved
  deactivate InventoryService
end

OrderService -> NotificationService: Send confirmation
NotificationService --> Customer: Order confirmed email

OrderService --> Customer: Order placed successfully
deactivate OrderService
