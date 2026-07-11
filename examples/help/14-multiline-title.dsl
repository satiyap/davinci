title: System Architecture\nMicroservices Communication\nv2.1

participant ServiceA
participant ServiceB
participant ServiceC

ServiceA -> ServiceB: Request
ServiceB -> ServiceC: Forward
ServiceC --> ServiceB: Response
ServiceB --> ServiceA: Aggregate
