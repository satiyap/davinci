title: API Request Flow

participant Client
participant API
participant Cache
database DB

Client -> API: GET /users/123
activate API

API -> Cache: Check cache
alt cache hit
  Cache --> API: Cached data
  API --> Client: 200 OK (cached)
else cache miss
  API -> DB: SELECT user
  activate DB
  DB --> API: User record
  deactivate DB
  API -> Cache: Store in cache
  API --> Client: 200 OK
end

deactivate API
