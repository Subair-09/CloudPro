# AWS OIDC Authentication Setup for GitHub Actions

CloudPro uses **OpenID Connect (OIDC)** so GitHub Actions obtains short-lived AWS STS credentials without storing `AWS_ACCESS_KEY_ID` or `AWS_SECRET_ACCESS_KEY` in GitHub Secrets.

---

## 1. Create the GitHub OIDC Identity Provider in AWS IAM

1. Open **AWS IAM → Identity providers → Add provider**.
2. Provider type: **OpenID Connect**.
3. Provider URL: `https://token.actions.githubusercontent.com`
4. Audience: `sts.amazonaws.com`

---

## 2. Create a Dedicated GitHub Actions IAM Role

Create role `CloudProGitHubActionsRole` (replace `<AWS_ACCOUNT_ID>` and `<GITHUB_ORG>/<GITHUB_REPO>` with your real values):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::<AWS_ACCOUNT_ID>:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com"
        },
        "StringLike": {
          "token.actions.githubusercontent.com:sub": [
            "repo:<GITHUB_ORG>/<GITHUB_REPO>:environment:development",
            "repo:<GITHUB_ORG>/<GITHUB_REPO>:environment:development-apply",
            "repo:<GITHUB_ORG>/<GITHUB_REPO>:environment:staging",
            "repo:<GITHUB_ORG>/<GITHUB_REPO>:environment:staging-apply",
            "repo:<GITHUB_ORG>/<GITHUB_REPO>:environment:production",
            "repo:<GITHUB_ORG>/<GITHUB_REPO>:environment:production-apply"
          ]
        }
      }
    }
  ]
}
```

### Why Restrict `sub` to Environments?
Restricting `token.actions.githubusercontent.com:sub` to specific GitHub Environments prevents forked PRs or unprotected branches from assuming the deployment IAM role.

---

## 3. Attach Least-Privilege Permissions

- **Terraform Role (`AWS_TERRAFORM_ROLE_ARN`)**:
  - S3 remote state bucket access scoped strictly to `arn:aws:s3:::<TERRAFORM_STATE_BUCKET>/*` and lockfiles.
  - Scoped EC2/VPC/S3/RDS/IAM PassRole (`cp-*`) permissions restricted by `aws:RequestedRegion`.
- **ECR Push Role (`AWS_ECR_ROLE_ARN`)**:
  - `ecr:GetAuthorizationToken` plus push/pull actions scoped strictly to `arn:aws:ecr:<REGION>:<AWS_ACCOUNT_ID>:repository/cloudpro-*`.

Never attach `AdministratorAccess` to GitHub Actions roles.
