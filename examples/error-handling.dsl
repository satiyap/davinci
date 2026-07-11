title: Error Handling Pattern

participant Client
participant Service
participant Fallback

Client -> Service: Request
activate Service

alt Success
  Service --> Client: 200 OK
else Timeout
  note right of Service: Request timed out
  Client -> Service: Retry request
  alt Retry success
    Service --> Client: 200 OK
  else Retry failed
    Client -> Fallback: Fallback request
    activate Fallback
    Fallback --> Client: Fallback response
    deactivate Fallback
  end
end

deactivate Service
