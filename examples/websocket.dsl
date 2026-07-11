title: WebSocket Chat

actor Alice
actor Bob
participant Server

Alice -> Server: Connect WebSocket
Server --> Alice: Connection established

Bob -> Server: Connect WebSocket
Server --> Bob: Connection established

loop Real-time messaging
  Alice -> Server: Send message
  Server -> Bob: Forward message
  note over Server: Message routing
  Bob -> Server: Send reply
  Server -> Alice: Forward reply
end

Alice -> Server: Disconnect
Server --> Alice: Connection closed
