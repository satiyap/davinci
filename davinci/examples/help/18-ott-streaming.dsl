title: OTT Video Playback

frame "Video Streaming Platform"

actor User
participant App
participant Player
participant Gateway
participant AuthSvc
participant CatalogSvc
participant CDN
participant TranscodeSvc
database MediaDB

layer app User, App, Player
layer gateway Gateway
layer service AuthSvc, CatalogSvc
layer infrastructure CDN, TranscodeSvc
layer datastore MediaDB

User -> App: Select movie
activate App
App -> Gateway: GET /catalog/movie/123
activate Gateway
Gateway -> AuthSvc: Validate token
activate AuthSvc
AuthSvc --> Gateway: Token valid
deactivate AuthSvc

Gateway -> CatalogSvc: Get metadata
activate CatalogSvc
CatalogSvc --> Gateway: Movie details + DRM license
deactivate CatalogSvc
Gateway --> App: Movie info
deactivate Gateway

App -> Player: Initialize playback
activate Player

Player -> CDN: Request manifest (HLS/DASH)
activate CDN
CDN -> TranscodeSvc: Get adaptive bitrate manifest
activate TranscodeSvc
TranscodeSvc -> MediaDB: Fetch encoded segments
activate MediaDB
MediaDB --> TranscodeSvc: Segment URLs
deactivate MediaDB
TranscodeSvc --> CDN: Manifest + segments
deactivate TranscodeSvc
CDN --> Player: Stream manifest
deactivate CDN

loop Adaptive Streaming
  Player -> CDN: Request segment (auto bitrate)
  CDN --> Player: Video chunk
  Player -> App: Update progress
  App -> User: Render frame
end

opt User pauses
  User -> App: Pause
  App -> Player: Pause stream
  Player -> CDN: Stop prefetch
end

par Background tasks
  App -> Gateway: POST /analytics/heartbeat
and
  Player -> CDN: Prefetch next segments
end

User -> App: Stop
App -> Player: Destroy
deactivate Player
App --> User: Back to catalog
deactivate App
