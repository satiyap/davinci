title: CI/CD Pipeline
theme vivid

actor Developer
participant GitHub
participant Jenkins
participant SonarQube
participant Registry
participant K8s

layer app Developer, GitHub
layer service Jenkins, SonarQube
layer infrastructure Registry, K8s

Developer -> GitHub: Push commit
activate GitHub
GitHub -> Jenkins: Webhook trigger
activate Jenkins

par Build & Scan
  Jenkins -> Jenkins: Build artifact
and
  Jenkins -> SonarQube: Code analysis
  activate SonarQube
  SonarQube --> Jenkins: Quality gate passed
  deactivate SonarQube
end

Jenkins -> Registry: Push Docker image
activate Registry
Registry --> Jenkins: Image stored
deactivate Registry

alt Deploy to staging
  Jenkins -> K8s: kubectl apply (staging)
  activate K8s
  K8s --> Jenkins: Pods healthy
  deactivate K8s
  Jenkins --> GitHub: Status: success
else Tests failed
  Jenkins --> GitHub: Status: failure
  GitHub --> Developer: Notification
end

deactivate Jenkins
deactivate GitHub
