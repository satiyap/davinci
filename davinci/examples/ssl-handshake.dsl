title: SSL/TLS Handshake

participant Client
participant Server

# TCP Connection
Client -> Server: ClientHello (TLS version, cipher suites, random)
activate Server
Server --> Client: ServerHello (chosen cipher, random)
Server --> Client: Certificate (server's public key)
Server --> Client: ServerKeyExchange
Server --> Client: ServerHelloDone
deactivate Server

# Key Exchange
activate Client
Client -> Client: Verify server certificate
Client -> Server: ClientKeyExchange (pre-master secret)
Client -> Server: ChangeCipherSpec
Client -> Server: Finished (encrypted)
deactivate Client

# Server Completes Handshake
activate Server
Server -> Server: Derive session keys
Server --> Client: ChangeCipherSpec
Server --> Client: Finished (encrypted)
deactivate Server

# Secure Communication
note over Client, Server: Secure TLS session established
Client -> Server: Application Data (encrypted)
Server --> Client: Application Data (encrypted)
