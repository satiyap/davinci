title: Frame Example

frame "System Boundary" #f5f5f5

participant Client
participant Server
participant DB

Client -> Server: Request
activate Server
Server -> DB: Query
activate DB
DB --> Server: Data
deactivate DB
Server --> Client: Response
deactivate Server

end frame
