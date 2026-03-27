title: Notes Example

participant Alice
participant Bob
participant Charlie

note left of Alice: Alice is the sender
note right of Charlie: Charlie is the receiver

Alice -> Bob: Hello
note over Bob: Bob processes the message

Bob -> Charlie: Forward message
note over Alice, Charlie: Message delivered to all parties

Charlie --> Alice: Acknowledgment
