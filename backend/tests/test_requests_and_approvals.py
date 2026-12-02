from tests.conftest import auth_headers_for


def test_ec2_s3_rds_request_validation_rejects_invalid_inputs(client):
    dev_headers = auth_headers_for(client, "subair@company.com", "DevPass!123", "developer")

    # 1. Unsupported resource type
    bad_type = client.post(
        "/api/requests",
        headers=dev_headers,
        json={
            "resourceType": "LAMBDA",
            "environment": "Development",
            "region": "eu-west-1",
            "businessJustification": "Unsupported resource type test case.",
            "spec": {"kind": "EC2", "applicationName": "x", "instanceType": "t3.medium", "storageSizeGb": 20},
        },
    )
    assert bad_type.status_code == 422

    # 2. Unapproved AWS region
    bad_region = client.post(
        "/api/requests",
        headers=dev_headers,
        json={
            "resourceType": "EC2",
            "environment": "Development",
            "region": "ap-south-99",
            "businessJustification": "Testing unapproved AWS region rejection.",
            "spec": {
                "kind": "EC2",
                "applicationName": "payments-api",
                "instanceType": "t3.medium",
                "storageSizeGb": 40,
            },
        },
    )
    assert bad_region.status_code == 422

    # 3. Disabled / unapproved EC2 instance type (m6i.2xlarge is seeded disabled)
    bad_sku = client.post(
        "/api/requests",
        headers=dev_headers,
        json={
            "resourceType": "EC2",
            "environment": "Production",
            "region": "eu-west-1",
            "businessJustification": "Testing disabled instance type rejection.",
            "spec": {
                "kind": "EC2",
                "applicationName": "payments-api",
                "instanceType": "m6i.2xlarge",
                "storageSizeGb": 80,
            },
        },
    )
    assert bad_sku.status_code == 422

    # 4. Restricted instance environment (t3.micro is not allowed in Production)
    restricted_env = client.post(
        "/api/requests",
        headers=dev_headers,
        json={
            "resourceType": "EC2",
            "environment": "Production",
            "region": "eu-west-1",
            "businessJustification": "Testing environment restriction for t3.micro.",
            "spec": {
                "kind": "EC2",
                "applicationName": "payments-api",
                "instanceType": "t3.micro",
                "storageSizeGb": 30,
            },
        },
    )
    assert restricted_env.status_code == 422

    # 5. Invalid S3 bucket name
    bad_bucket = client.post(
        "/api/requests",
        headers=dev_headers,
        json={
            "resourceType": "S3",
            "environment": "Staging",
            "region": "eu-west-1",
            "businessJustification": "Testing invalid uppercase S3 bucket name.",
            "spec": {
                "kind": "S3",
                "bucketName": "INVALID_BUCKET",
                "storageRequirementGb": 100,
                "storageTier": "Standard (S3)",
            },
        },
    )
    assert bad_bucket.status_code == 422

    # 6. Storage exceeding environment quota limit (Development max_storage_gb is 4000)
    oversized = client.post(
        "/api/requests",
        headers=dev_headers,
        json={
            "resourceType": "S3",
            "environment": "Development",
            "region": "eu-west-1",
            "businessJustification": "Testing excessive storage limit enforcement.",
            "spec": {
                "kind": "S3",
                "bucketName": "valid-bucket-name",
                "storageRequirementGb": 12000,
                "storageTier": "Standard (S3)",
            },
        },
    )
    assert oversized.status_code == 422


def test_quota_exceeded_rejection(client):
    admin_headers = auth_headers_for(client, "admin@company.com", "AdminPass!123", "admin")
    dev_headers = auth_headers_for(client, "subair@company.com", "DevPass!123", "developer")

    # Lower Development EC2 quota to 1
    patch_resp = client.patch(
        "/api/admin/policies",
        headers=admin_headers,
        json={
            "quota": {
                "environment": "Development",
                "maxEc2Instances": 1,
                "maxS3Buckets": 40,
                "maxRdsDatabases": 15,
                "maxStorageGb": 4000,
                "requireAdminApproval": True,
            }
        },
    )
    assert patch_resp.status_code == 200

    payload = {
        "resourceType": "EC2",
        "environment": "Development",
        "region": "eu-west-1",
        "businessJustification": "First EC2 node within quota.",
        "spec": {
            "kind": "EC2",
            "applicationName": "worker-node-1",
            "instanceType": "t3.medium",
            "storageSizeGb": 40,
        },
    }
    first = client.post("/api/requests", headers=dev_headers, json=payload)
    assert first.status_code == 201

    second = client.post(
        "/api/requests",
        headers=dev_headers,
        json={
            **payload,
            "spec": {**payload["spec"], "applicationName": "worker-node-2"},
        },
    )
    assert second.status_code == 422
    assert "quota exceeded" in second.json()["detail"].lower()


def test_approval_and_rejection_workflow_and_isolation(client):
    dev1_headers = auth_headers_for(client, "subair@company.com", "DevPass!123", "developer")
    dev2_headers = auth_headers_for(client, "ahmed@company.com", "DevPass!456", "developer")
    admin_headers = auth_headers_for(client, "admin@company.com", "AdminPass!123", "admin")

    # Developer 1 submits EC2 request
    create_ec2 = client.post(
        "/api/requests",
        headers=dev1_headers,
        json={
            "resourceType": "EC2",
            "environment": "Staging",
            "region": "eu-west-1",
            "businessJustification": "Staging API worker for payment webhook processing.",
            "spec": {
                "kind": "EC2",
                "applicationName": "payments-staging-worker",
                "instanceType": "t3.medium",
                "storageSizeGb": 60,
            },
        },
    )
    assert create_ec2.status_code == 201
    ec2_req = create_ec2.json()
    assert ec2_req["approvalStatus"] == "PENDING_APPROVAL"
    assert ec2_req["deploymentStatus"] == "PENDING_APPROVAL"

    # Developer 2 cannot view Developer 1's request
    forbidden = client.get(f"/api/requests/{ec2_req['id']}", headers=dev2_headers)
    assert forbidden.status_code == 403

    # Admin sees request in pending list and approves it -> APPROVED + triggers plan -> PLAN_REVIEW
    pending = client.get("/api/admin/requests/pending", headers=admin_headers)
    assert pending.status_code == 200
    assert any(r["id"] == ec2_req["id"] for r in pending.json()["items"])

    approved = client.patch(
        f"/api/admin/requests/{ec2_req['id']}/approve",
        headers=admin_headers,
    )
    assert approved.status_code == 200
    approved_body = approved.json()
    assert approved_body["approvalStatus"] == "APPROVED"
    assert approved_body["deploymentStatus"] == "PLAN_REVIEW"
    assert approved_body["status"] == "Plan Review"
    assert approved_body["reviewedBy"] == "Test Admin"
    assert approved_body["deploymentId"] is not None
    assert approved_body["provisionedResourceId"] is None

    # Developer sees updated status
    dev_view = client.get(f"/api/requests/{ec2_req['id']}", headers=dev1_headers)
    assert dev_view.status_code == 200
    assert dev_view.json()["approvalStatus"] == "APPROVED"
    assert dev_view.json()["deploymentStatus"] == "PLAN_REVIEW"

    # Developer 1 submits RDS request and Admin rejects it
    create_rds = client.post(
        "/api/requests",
        headers=dev1_headers,
        json={
            "resourceType": "RDS",
            "environment": "Production",
            "region": "us-east-1",
            "businessJustification": "Production PostgreSQL database for ledger archival.",
            "spec": {
                "kind": "RDS",
                "databaseName": "ledger-prod-db",
                "databaseEngine": "PostgreSQL",
                "instanceSize": "db.r6g.large",
                "storageSizeGb": 250,
            },
        },
    )
    assert create_rds.status_code == 201
    rds_id = create_rds.json()["id"]

    rejected = client.patch(
        f"/api/admin/requests/{rds_id}/reject",
        headers=admin_headers,
        json={"reason": "Consolidate with existing regional cluster."},
    )
    assert rejected.status_code == 200
    assert rejected.json()["approvalStatus"] == "REJECTED"
    assert rejected.json()["deploymentStatus"] == "REJECTED"

    # Rejected requests MUST NOT be approvable
    approve_rejected = client.patch(
        f"/api/admin/requests/{rds_id}/approve",
        headers=admin_headers,
    )
    assert approve_rejected.status_code == 409

    # Audit logs record submission, approval, and rejection
    audits = client.get("/api/admin/audit-logs", headers=admin_headers)
    assert audits.status_code == 200
    actions = {a["action"] for a in audits.json()}
    assert {"REQUEST_SUBMITTED", "REQUEST_APPROVED", "REQUEST_REJECTED"}.issubset(actions)
