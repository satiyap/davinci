diagram workflow
title: Order Fulfillment
direction TD

start Begin
task "Validate order" as Validate
input "Payment details" as Pay
decision "In stock?" as Stock
task "Ship items" as Ship
subprocess "Backorder flow" as Backorder
wait "Await restock" as Wait
stop Done

Begin -> Validate
Validate -> Pay
Pay -> Stock
Stock -> Ship: yes
Stock -> Backorder: no
Backorder -> Wait
Wait -> Stock: restocked
Ship -> Done