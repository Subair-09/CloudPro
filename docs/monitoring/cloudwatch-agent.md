# CloudWatch Agent Setup (EC2 Memory & Disk Metrics)

By default, Amazon EC2 emits hypervisor-level metrics (`CPUUtilization`, `NetworkIn`, `NetworkOut`, `StatusCheckFailed`). Guest OS **memory utilization** and **disk usage** require the Amazon CloudWatch Agent running inside the EC2 instance.

## 1. IAM Instance Profile Permission

In `terraform/modules/ec2/main.tf`, pass `enable_cloudwatch_agent = true` so the EC2 IAM role attaches `arn:aws:iam::aws:policy/CloudWatchAgentServerPolicy` (alongside `AmazonSSMManagedInstanceCore`).

## 2. Install & Configure the Agent on Amazon Linux / Ubuntu

```bash
sudo dnf install -y amazon-cloudwatch-agent || sudo apt-get install -y amazon-cloudwatch-agent
```

Save `/opt/aws/amazon-cloudwatch-agent/etc/amazon-cloudwatch-agent.json`:

```json
{
  "agent": {
    "metrics_collection_interval": 60,
    "run_as_user": "cwagent"
  },
  "metrics": {
    "namespace": "CWAgent",
    "append_dimensions": {
      "InstanceId": "${aws:InstanceId}"
    },
    "metrics_collected": {
      "mem": {
        "measurement": ["mem_used_percent"]
      },
      "disk": {
        "measurement": ["disk_used_percent"],
        "resources": ["/"]
      }
    }
  }
}
```

Start the agent:

```bash
sudo /opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl \
  -a fetch-config -m ec2 -s \
  -c file:/opt/aws/amazon-cloudwatch-agent/etc/amazon-cloudwatch-agent.json
```

## 3. Enable in CloudPro Admin Console

Navigate to **Admin -> Monitoring & Alerts**, check **CloudWatch Agent Enabled (`CWAgent` namespace)**, and save (`PATCH /api/monitoring/config` with `"cloudwatchAgentEnabled": true`). CloudPro will then query `mem_used_percent` and `disk_used_percent` alongside standard EC2 metrics.
