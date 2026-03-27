title: Delayed Messages

participant Client
participant Server
database DB

# Delay at arrowhead side
Client ->(3) Server: Slow request
Server ->(2) DB: Query

# Left-pointing with delay
DB (2)<-- Server: Result

# Cross with delay
Client (5)x-- Server: Lost message
