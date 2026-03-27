title: Fragment Types

participant User
participant App
participant API

# Alt (if/else)
alt Success
  App -> API: Request
  API --> App: 200 OK
else Failure
  API --> App: 500 Error
  App --> User: Show error
end

# Opt (optional)
opt Cache available
  App -> App: Use cached data
end

# Loop
loop Every 5 seconds
  App -> API: Poll status
  API --> App: Status update
end

# Par (parallel)
par Fetch data
  App -> API: Get users
and
  App -> API: Get orders
end

# Other types: break, critical, ref, seq,
# strict, neg, ignore, consider, assert,
# region, group, expandable
group Business Logic
  User -> App: Submit form
  App -> API: Process
end
