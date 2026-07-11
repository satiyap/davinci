diagram architecture
title: OTT Streaming Platform
direction LR

person Viewer
external "Payment Gateway" as PayGW
external "CDN Edge (Akamai)" as CDN

zone "Client Apps" #E0F2FE
  app "Smart TV App" as TV
  app "Mobile App" as Mobile
  app "Web Player" as Web
end zone

zone "Edge & Delivery" #F5F3FF
  gateway "API Gateway" as GW
  service "Auth Service" as Auth
  cache "Session Cache" as Session
end zone

zone "Core Services" #F0FDF4
  service "Catalog Service" as Catalog
  service "Playback Service" as Playback
  service "Recommendation" as Reco
  service "Billing Service" as Billing
  queue "Event Bus" as Bus

  zone "Data Stores"
    database "Catalog DB" as CatalogDB
    database "User DB" as UserDB
    cache "Reco Cache" as RecoCache
    storage "Media Store (S3)" as Media
  end zone
end zone

zone "Media Processing" #FEF9C3
  service "Ingest" as Ingest
  service "Transcoder" as Transcoder
  function "Thumbnailer" as Thumb
end zone

Viewer -> TV: watch
Viewer -> Mobile: watch
Viewer -> Web: watch

TV -> GW: HTTPS
Mobile -> GW: HTTPS
Web -> GW: HTTPS

GW -> Auth: verify
Auth -> Session: token
GW -> Catalog: browse
GW -> Playback: stream
GW -> Billing: subscribe

Catalog -> CatalogDB: SQL
Auth -> UserDB: SQL
Reco -> RecoCache: read
Playback -> Media: manifest
Playback -> CDN: redirect
CDN -> Viewer: video

Billing -> PayGW: charge
Catalog --> Bus: publish
Bus --> Reco: events
Reco -> Catalog: rank

Ingest -> Transcoder: raw
Transcoder -> Media: rendition
Transcoder --> Thumb: frame
Thumb -> Media: thumbnail

layer edge GW, Auth, Session
layer data CatalogDB, UserDB, RecoCache, Media
