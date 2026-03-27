title: Food Delivery Order Flow

layerstyle "Customer" as customer #D97706 #FEF3C7
layerstyle "Mobile App" as mobile #2563EB #DBEAFE
layerstyle "Backend Services" as backend #7C3AED #EDE9FE
layerstyle "Restaurant" as restaurant #059669 #D1FAE5
layerstyle "Payments" as payment #DC2626 #FEE2E2
layerstyle "Logistics" as logistics #0891B2 #CFFAFE

actor Customer
participant MobileApp
participant APIGateway
participant OrderSvc
participant PaymentSvc
participant RestaurantSvc
participant DeliverySvc
database OrderDB

layer customer Customer
layer mobile MobileApp
layer backend APIGateway, OrderSvc
layer payment PaymentSvc
layer restaurant RestaurantSvc
layer logistics DeliverySvc

Customer -> MobileApp: Place order
activate MobileApp
MobileApp -> APIGateway: POST /orders
activate APIGateway
APIGateway -> OrderSvc: Create order
activate OrderSvc
OrderSvc -> OrderDB: INSERT order
activate OrderDB
OrderDB --> OrderSvc: Order created
deactivate OrderDB

par Parallel processing
  OrderSvc -> PaymentSvc: Charge customer
  activate PaymentSvc
  PaymentSvc --> OrderSvc: Payment confirmed
  deactivate PaymentSvc
and
  OrderSvc -> RestaurantSvc: Notify restaurant
  activate RestaurantSvc
  RestaurantSvc --> OrderSvc: Order accepted
  deactivate RestaurantSvc
end

OrderSvc -> DeliverySvc: Assign driver
activate DeliverySvc

loop Track delivery
  DeliverySvc --> MobileApp: Location update
  MobileApp --> Customer: Show on map
end

DeliverySvc --> OrderSvc: Delivered
deactivate DeliverySvc
OrderSvc -> OrderDB: UPDATE status=delivered
OrderSvc --> APIGateway: Order complete
deactivate OrderSvc
APIGateway --> MobileApp: Delivery confirmed
deactivate APIGateway
MobileApp --> Customer: Rate your order
deactivate MobileApp
