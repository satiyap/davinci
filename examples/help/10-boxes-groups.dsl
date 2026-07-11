title: Boxes & Groups

box "Frontend" #e3f2fd
  participant Browser
  participant App
end box

box "Backend" #fff3e0
  participant API
  participant Worker
end box

database DB

Browser -> App: Click
App -> API: Request
API -> Worker: Process
Worker -> DB: Query
DB --> Worker: Data
Worker --> API: Result
API --> App: Response
App --> Browser: Update UI
