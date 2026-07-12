diagram architecture
title: GCP Analytics Pipeline
iconpack gcp

person User

zone gcp-cloud "Google Cloud"
  zone gcp-project "analytics-prod"
    gcp.compute-engine "Ingest VM" as Ingest
    gcp.pubsub "Pub/Sub" as Bus
    gcp.dataflow "Dataflow" as Flow
    gcp.bigquery "BigQuery" as BQ
    gcp.cloud-storage "Landing (GCS)" as GCS
    gcp.bigtable "Feature Store" as BT
  end zone
end zone

User -> Ingest: events
Ingest -> Bus: publish
Bus -> Flow: subscribe
Flow -> BQ: load
Flow -> GCS: archive
BQ -> BT: features