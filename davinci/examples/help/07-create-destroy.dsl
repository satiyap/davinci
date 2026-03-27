title: Create & Destroy

participant Client
participant Server

Client -> Server: Request
create participant Worker
Server -> Worker: Spawn task
Worker --> Server: Task complete
destroy Worker
Server --> Client: Response
