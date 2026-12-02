# CloudPro Terraform Infrastructure Engine

This directory contains reusable Terraform modules and remote state configuration for provisioning AWS infrastructure approved through the CloudPro platform.

## Architecture

- **Root Stack (`terraform/`)**: Dynamically selects `networking`, `ec2`, `s3`, or `rds` modules based on validated CloudPro request parameters (`resource_type`).
- **Modules (`terraform/modules/`)**:
  - `networking/`: Isolated VPC and private subnets (`map_public_ip_on_launch = false`) or reuse of existing VPC/subnets.
  - `ec2/`: Private EC2 instance, encrypted `gp3` EBS volume, IMDSv2 enforced (`http_tokens = "required"`), SSM IAM instance profile, and security group prohibiting `0.0.0.0/0` SSH exposure.
  - `s3/`: Private S3 bucket with `aws_s3_bucket_public_access_block`, versioning enabled, server-side encryption, TLS-only policy, and globally unique suffix.
  - `rds/`: Private RDS database subnet group, VPC-CIDR-restricted security group, storage encryption, AWS Secrets Manager managed credentials (`manage_master_user_password = true`), production Multi-AZ & deletion protection, and `enable_rds_provisioning = false` safety default.
- **Remote State Bootstrap (`terraform/backend/`)**: Provisions a KMS-encrypted, versioned, public-access-blocked S3 state bucket with `prevent_destroy = true`.

## Remote State Isolation

Every CloudPro deployment gets an isolated S3 state key via `-backend-config`:

```text
deployments/<environment>/<application_name>/<deployment_id>/terraform.tfstate
```

State locking uses Terraform S3 native lockfiles (`use_lockfile = true`, Terraform `>= 1.10`). Never commit `.tfstate`, `.tfplan`, or `.terraform/` directories.

## Bootstrapping the Remote State Bucket

1. Authenticate to AWS using an IAM Identity Center profile or OIDC role.
2. Initialize and apply `terraform/backend/`:
   ```bash
   cd terraform/backend
   terraform init
   terraform apply -var="state_bucket_name=<unique-cloudpro-tfstate-bucket>" -var="aws_region=eu-west-1"
   ```
3. Set `TERRAFORM_STATE_BUCKET=<unique-cloudpro-tfstate-bucket>` and `TERRAFORM_STATE_REGION=eu-west-1` in `backend/.env`.

## Estimated Monthly AWS Costs (Reference Only)

| Resource | Configuration | Est. Monthly Cost (USD) |
| :--- | :--- | :--- |
| EC2 `t3.micro` + 20 GB gp3 | Dev sandbox | ~$9.20 / mo |
| EC2 `t3.medium` + 50 GB gp3 | Staging worker | ~$34.40 / mo |
| S3 Standard (100 GB) | Private bucket | ~$2.30 / mo |
| RDS `db.t3.medium` + 100 GB (Single-AZ) | Staging DB (`enable_rds_provisioning=true`) | ~$61.00 / mo |
| RDS `db.r6g.large` + 250 GB (Multi-AZ) | Prod DB | ~$380.00+ / mo |

## Safely Destroying Test Resources

CloudPro never runs `terraform destroy` automatically. To tear down a test deployment manually:

```bash
cd terraform
terraform init -reconfigure \
  -backend-config="bucket=<state-bucket>" \
  -backend-config="key=deployments/development/<app>/<dep-id>/terraform.tfstate" \
  -backend-config="region=eu-west-1" \
  -backend-config="encrypt=true" \
  -backend-config="use_lockfile=true"

terraform destroy -var-file="<path-to-job-tfvars.json>"
```
