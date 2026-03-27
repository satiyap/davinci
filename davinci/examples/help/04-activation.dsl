title: Activations

participant Client
participant Server
participant DB

Client -> Server: Request
activate Server

Server -> DB: Query
activate DB
DB --> Server: Result
deactivate DB

Server --> Client: Response
deactivate Server

# Auto-activate mode
autoactivate on
Client -> Server: Auto activated
Server -> DB: Solid arrow (->) activates the target
DB --> Server: Dashed arrow (-->) deactivates the sender
Server --> Client: Return
autoactivate off
