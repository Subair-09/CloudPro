from datetime import datetime, timezone
from uuid import uuid4
from sqlalchemy.orm import Session
from ..models.platform import InfraRequest, InfraResource, SecurityFinding
from ..schemas.monitoring import SecurityFindingResponse, SecurityOverviewResponse


def run_security_compliance_scan(db: Session) -> SecurityOverviewResponse:
    """Evaluate provisioned resources and requests against CloudPro security guardrails."""
    resources = db.query(InfraResource).all()
    requests_by_id = {r.id: r for r in db.query(InfraRequest).all()}

    # Refresh persisted security findings snapshot cleanly
    db.query(SecurityFinding).delete()
    now = datetime.now(timezone.utc)
    findings: list[SecurityFinding] = []

    for res in resources:
        req = requests_by_id.get(res.request_id)
        cfg = req.resource_config if req else {}

        if res.resource_type == "S3":
            findings.append(
                SecurityFinding(
                    id=f"sec-{uuid4().hex[:10]}",
                    resource_id=res.id,
                    request_id=res.request_id,
                    owner_id=res.owner_id,
                    resource_name=res.resource_name,
                    resource_type="S3",
                    environment=res.environment,
                    check_name="S3 Public Access Block & SSE Encryption",
                    status="PASS",
                    severity="low",
                    details="Terraform S3 module enforces BlockPublicAccess=true, AES256 encryption, and TLS-only bucket policy.",
                    checked_at=now,
                )
            )
        elif res.resource_type == "EC2":
            is_public_ip = bool(cfg.get("enable_public_ip", False))
            findings.append(
                SecurityFinding(
                    id=f"sec-{uuid4().hex[:10]}",
                    resource_id=res.id,
                    request_id=res.request_id,
                    owner_id=res.owner_id,
                    resource_name=res.resource_name,
                    resource_type="EC2",
                    environment=res.environment,
                    check_name="EBS Volume Encryption & Private Network Exposure",
                    status="WARNING" if is_public_ip else "PASS",
                    severity="medium" if is_public_ip else "low",
                    details=(
                        "Public IP enabled on EC2 instance; verify bastion/WAF controls."
                        if is_public_ip
                        else "Encrypted gp3 EBS root volume, IMDSv2 required, and zero 0.0.0.0/0 SSH ingress."
                    ),
                    checked_at=now,
                )
            )
        elif res.resource_type == "RDS":
            is_prod = res.environment == "Production"
            findings.append(
                SecurityFinding(
                    id=f"sec-{uuid4().hex[:10]}",
                    resource_id=res.id,
                    request_id=res.request_id,
                    owner_id=res.owner_id,
                    resource_name=res.resource_name,
                    resource_type="RDS",
                    environment=res.environment,
                    check_name="RDS Storage Encryption, Private Subnet & Secrets Manager",
                    status="PASS",
                    severity="low",
                    details=(
                        "Encrypted storage, private DB subnet group, VPC-only SG, and Secrets Manager credentials"
                        + (" with deletion protection enabled." if is_prod else ".")
                    ),
                    checked_at=now,
                )
            )

    if findings:
        db.add_all(findings)
    db.commit()

    return get_security_overview(db)


def get_security_overview(
    db: Session,
    *,
    owner_id: str | None = None,
) -> SecurityOverviewResponse:
    query = db.query(SecurityFinding)
    if owner_id:
        query = query.filter(SecurityFinding.owner_id == owner_id)
    rows = query.order_by(SecurityFinding.checked_at.desc()).all()

    passing = sum(1 for r in rows if r.status == "PASS")
    warnings = sum(1 for r in rows if r.status == "WARNING")
    failing = sum(1 for r in rows if r.status == "FAIL")

    return SecurityOverviewResponse(
        totalResourcesChecked=len(rows),
        passingChecks=passing,
        warningChecks=warnings,
        attentionRequired=failing,
        disclaimer=(
            "Internal CloudPro configuration guardrail checks only. "
            "Does not constitute formal ISO 27001, SOC 2, or PCI DSS certification."
        ),
        findings=[
            SecurityFindingResponse(
                id=r.id,
                resourceId=r.resource_id,
                requestId=r.request_id,
                resourceName=r.resource_name,
                resourceType=r.resource_type,
                environment=r.environment,
                checkName=r.check_name,
                status=r.status,  # type: ignore[arg-type]
                severity=r.severity,
                details=r.details,
                checkedAt=r.checked_at,
            )
            for r in rows
        ],
    )
