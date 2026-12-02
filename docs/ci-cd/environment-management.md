# GitHub Environments, Variables & Secrets Management

## 1. Required GitHub Environments

Configure these Environments in **GitHub Repository → Settings → Environments**:

| Environment | Protection Rule | Purpose |
| :--- | :--- | :--- |
| `development` | Optional reviewer | Dev Terraform plan & app rollout |
| `development-apply` | Optional reviewer | Dev `terraform apply` |
| `development-db-migrate` | Optional reviewer | Dev Alembic migrations |
| `staging` | 1 required reviewer | Staging plan & app rollout |
| `staging-apply` | 1 required reviewer | Staging `terraform apply` |
| `staging-db-migrate` | 1 required reviewer | Staging Alembic migrations |
| `production` | 2 required reviewers, `main` branch only | Production plan & app rollout |
| `production-apply` | 2 required reviewers, `main` branch only | Production `terraform apply` |
| `production-db-migrate` | 2 required reviewers, `main` branch only | Production Alembic migrations |

---

## 2. Configuration Variables & Secrets (No Hardcoded Values)

### Environment / Repository Variables (`vars.*`)
- `AWS_TERRAFORM_ROLE_ARN`: Placeholder `arn:aws:iam::<AWS_ACCOUNT_ID>:role/CloudProGitHubTerraformRole`
- `AWS_ECR_ROLE_ARN`: Placeholder `arn:aws:iam::<AWS_ACCOUNT_ID>:role/CloudProGitHubECRRole`
- `AWS_REGION`: e.g. `eu-west-1`
- `TERRAFORM_STATE_BUCKET`: S3 remote state bucket name
- `TERRAFORM_STATE_REGION`: S3 remote state region
- `ECR_REGISTRY`: `<AWS_ACCOUNT_ID>.dkr.ecr.<REGION>.amazonaws.com`
- `VITE_API_BASE_URL`: Public backend API URL for the target environment
- `APP_HEALTHCHECK_URL`: Public/internal URL for post-deploy `/api/health` check
- `APP_DEPLOY_WEBHOOK_URL`: Configurable deployment target endpoint
- `CLOUDPRO_API_URL`: Optional CloudPro backend URL for workflow status checks

### Encrypted Secrets (`secrets.*`)
- `SUPABASE_DATABASE_URL`: Supabase PostgreSQL connection string (`?sslmode=require`) scoped per Environment
- `JWT_SECRET_KEY`: Environment-specific JWT signing key
- `APP_DEPLOY_TOKEN`: Bearer token for `APP_DEPLOY_WEBHOOK_URL`
- `CLOUDPRO_CI_TOKEN`: Optional authenticated service token for CloudPro callbacks
