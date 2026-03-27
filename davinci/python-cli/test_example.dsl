title: Order Processing

theme vivid

actor Customer
participant "Web App" as App
participant "Order Service" as Orders
database "Order DB" as DB
queue "Event Bus" as Bus

layer app Customer, App
layer service Orders
layer datastore DB
layer infrastructure Bus

autoactivate on

Customer -> App: Place order
App -> Orders: Create order
Orders -> DB: Insert order
DB --> Orders: Confirmed
Orders -> Bus: Publish OrderCreated
Bus --> Orders: Ack

alt Payment succeeds
  Orders --> App: Order confirmed
  App --> Customer: Show confirmation
else Payment fails
  Orders --> App: Order failed
  App --> Customer: Show error
end
