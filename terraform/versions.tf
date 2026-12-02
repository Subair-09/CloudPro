terraform {
  required_version = ">= 1.10.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }

  # Remote S3 state backend configured dynamically per deployment via -backend-config:
  #   bucket       = "<cloudpro-tfstate-bucket>"
  #   key          = "deployments/<environment>/<app>/<deployment_id>/terraform.tfstate"
  #   region       = "<state-region>"
  #   encrypt      = true
  #   use_lockfile = true
  backend "s3" {}
}
