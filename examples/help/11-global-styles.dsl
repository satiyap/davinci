title: Global Styles

# Default style for all participants
participantstyle #e8f5e9 #4caf50;2

# Default style for all messages
messagestyle #1565c0

participant Alice
participant Bob
participant Charlie

Alice -> Bob: Styled message
Bob -> Charlie: Also styled
Charlie --> Alice: Return

# Individual styles override globals
participant Special #ffeb3b #f44336;2;dashed
Special -> Alice: From special
