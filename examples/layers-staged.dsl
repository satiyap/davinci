diagram architecture
title: Staged Layers & Scoped Arrange
direction TD

external "Upstream" as Up
service "Ingest" as Ingest
service "Enrich" as Enrich

zone "Serving path" as Serve
  service "Pre Process" as Pre
  service "Rank" as Rank
  service "Post Filter" as Post
  gateway "Endpoint" as EP
end zone

database "Feature Store" as Feats
database "Model Metrics" as Metrics

Up --> Ingest: events
Ingest -> Enrich
Enrich -> Feats: write
EP => Pre: request
Pre => Rank: candidates
Rank => Post: ranked
Pre -> Feats: read
Metrics -> Rank: metrics

layer content "Content platform": Up, Ingest, Enrich
layer serving "Reco serving": Pre, Rank, Post
layer data "Data stores": Feats, Metrics

arrange start content
arrange next serving
arrange last data

arrange zone:Serve start EP
arrange zone:Serve next Pre, Rank
arrange zone:Serve last Post
