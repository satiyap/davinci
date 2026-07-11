diagram architecture
title: Image Pipeline (AWS)
iconpack aws

person User

zone aws-cloud "AWS Cloud"
  zone region "us-east-1"
    zone vpc "Prod VPC"
      zone subnet-public "Public subnet"
        aws.alb "App LB" as ALB
      end zone
      zone subnet-private "Private subnet"
        aws.ecs "API (ECS)" as API
        aws.rds "Postgres (RDS)" as RDS
      end zone
    end zone
    aws.lambda "Thumbnailer" as Thumb
    aws.s3 "Uploads (S3)" as S3
  end zone
end zone

User -> ALB: HTTPS
ALB -> API: HTTP
API -> RDS: SQL
API -> S3: upload
S3 --> Thumb: event