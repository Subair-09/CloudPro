import json
import logging
import re
import time
from datetime import datetime, timezone
from typing import Any
from .config import get_settings

REDACTION_PATTERNS = [
    re.compile(r"(AWS_SECRET_ACCESS_KEY\s*[:=]\s*['\"]?)([^'\"\s]+)", re.IGNORECASE),
    re.compile(r"(AWS_ACCESS_KEY_ID\s*[:=]\s*['\"]?)([^'\"\s]+)", re.IGNORECASE),
    re.compile(r"(AWS_SESSION_TOKEN\s*[:=]\s*['\"]?)([^'\"\s]+)", re.IGNORECASE),
    re.compile(r"(Bearer\s+)([A-Za-z0-9\-_\.]+)", re.IGNORECASE),
    re.compile(r"(postgresql(?:\+\w+)?://[^:]+:)([^@]+)(@)", re.IGNORECASE),
    re.compile(r"(password\s*[:=]\s*['\"]?)([^'\"\s,}]+)", re.IGNORECASE),
    re.compile(r"(token\s*[:=]\s*['\"]?)([^'\"\s,}]+)", re.IGNORECASE),
    re.compile(r"\b((?:AKIA|ASIA)[0-9A-Z]{16})\b"),
]


def redact_sensitive_text(text: str) -> str:
    cleaned = text
    for pat in REDACTION_PATTERNS:
        if pat.groups == 3:
            cleaned = pat.sub(r"\1[REDACTED]\3", cleaned)
        elif pat.groups == 2:
            cleaned = pat.sub(r"\1[REDACTED]", cleaned)
        else:
            cleaned = pat.sub("[REDACTED]", cleaned)
    return cleaned


class SecretRedactingFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.msg, str):
            record.msg = redact_sensitive_text(record.msg)
        if record.args:
            record.args = tuple(
                redact_sensitive_text(a) if isinstance(a, str) else a
                for a in record.args
            )
        return True


class JsonStructuredFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": redact_sensitive_text(record.getMessage()),
        }
        for field in (
            "user_id",
            "request_id",
            "deployment_id",
            "resource_type",
            "environment",
            "error_details",
        ):
            val = getattr(record, field, None)
            if val is not None:
                payload[field] = redact_sensitive_text(str(val))
        return json.dumps(payload)


class CloudWatchLogsHandler(logging.Handler):
    """Best-effort CloudWatch Logs shipper that never exposes secrets or breaks app requests."""

    def __init__(self, log_group: str, stream_name: str, region: str) -> None:
        super().__init__()
        self.log_group = log_group
        self.stream_name = stream_name
        self.region = region
        self._client = None

    def _get_client(self):
        if self._client is None:
            import boto3

            self._client = boto3.client("logs", region_name=self.region)
        return self._client

    def emit(self, record: logging.LogRecord) -> None:
        try:
            client = self._get_client()
            msg = self.format(record)
            client.put_log_events(
                logGroupName=self.log_group,
                logStreamName=self.stream_name,
                logEvents=[
                    {
                        "timestamp": int(time.time() * 1000),
                        "message": msg,
                    }
                ],
            )
        except Exception:
            # Never crash application logic if CloudWatch Logs is unconfigured/unreachable
            pass


def configure_logging() -> logging.Logger:
    settings = get_settings()
    logger = logging.getLogger("cloudpro")
    if logger.handlers:
        return logger

    logger.setLevel(logging.INFO)
    formatter = JsonStructuredFormatter()
    secret_filter = SecretRedactingFilter()

    stream_handler = logging.StreamHandler()
    stream_handler.setFormatter(formatter)
    stream_handler.addFilter(secret_filter)
    logger.addHandler(stream_handler)

    if settings.aws_monitoring_enabled:
        cw_handler = CloudWatchLogsHandler(
            log_group=settings.cloudwatch_log_group,
            stream_name=f"fastapi-{settings.app_env}",
            region=settings.aws_default_region,
        )
        cw_handler.setFormatter(formatter)
        cw_handler.addFilter(secret_filter)
        logger.addHandler(cw_handler)

    return logger


platform_logger = configure_logging()
