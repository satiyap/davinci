title: Authentication Flow

participant User
participant Browser
participant Server
participant Database

User -> Browser: Enter credentials
Browser -> Server: POST /login
activate Server
Server -> Database: Query user
activate Database
Database --> Server: User data
deactivate Database
Server --> Browser: Auth token
deactivate Server
Browser --> User: Login successful
