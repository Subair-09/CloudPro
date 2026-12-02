provider "aws" {
  region = var.aws_region

  default_tags {
    tags = merge(
      {
        ManagedBy   = "Terraform"
        Platform    = "CloudPro"
        Environment = var.environment
        Application = var.application_name
        RequestId   = var.request_id
      },
      var.tags
    )
  }
}
