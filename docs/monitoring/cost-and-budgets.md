# Infrastructure Cost Governance & AWS Budgets

CloudPro distinguishes **projected monthly SKU estimates** from **real AWS Cost Explorer billing**:

| Mode | Trigger | `costSource` | Behavior |
|---|---|---|---|
| Estimate Only | `COST_EXPLORER_ENABLED=false` | `ESTIMATE` | Uses configured `AllowedInstanceType.estimated_hourly_usd * 730` + EBS/RDS/S3 GB storage pricing. `actualBilledMonthToDateUsd` is `null`. |
| Live Billing + Estimate | `COST_EXPLORER_ENABLED=true` and `AWS_MONITORING_ENABLED=true` | `AWS_COST_EXPLORER` | Queries AWS Cost Explorer (`us-east-1`, `UnblendedCost` grouped by `SERVICE`) and compares against `monthlyBudgetUsd`. |

## 1. Enabling AWS Cost Explorer

1. In the **AWS Billing and Cost Management** console, enable **Cost Explorer** (one-time per AWS account; data takes up to **24 hours** to populate after activation).
2. Activate **User-Defined Cost Allocation Tags** in AWS Billing Console for the Terraform tags enforced by CloudPro:
   - `Environment` (`Development`, `Staging`, `Production`)
   - `Platform` (`CloudPro`)
   - `Application`
3. Set in `backend/.env`:
   ```env
   AWS_MONITORING_ENABLED=true
   COST_EXPLORER_ENABLED=true
   AWS_BUDGET_NAME=cloudpro-monthly-budget
   MONTHLY_BUDGET_LIMIT_USD=500
   ```

## 2. Important Billing Caveat

AWS Cost Explorer incurs roughly **\$0.01 per API request** (`GetCostAndUsage`) and updates billing figures every ~24 hours. CloudPro isolates `owner_id` views to SKU estimates and only queries Cost Explorer for Super Admin platform-wide cost reviews (`GET /api/monitoring/costs`).
