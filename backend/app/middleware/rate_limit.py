import time
from collections import defaultdict, deque
from threading import Lock
from fastapi import Request, Response
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware
from ..core.config import get_settings


class AuthRateLimitMiddleware(BaseHTTPMiddleware):
    """Sliding-window in-memory rate limiter protecting authentication endpoints."""

    def __init__(self, app, max_requests: int | None = None, window_seconds: int | None = None):
        super().__init__(app)
        settings = get_settings()
        self.max_requests = max_requests or settings.auth_rate_limit_requests
        self.window_seconds = window_seconds or settings.auth_rate_limit_window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()

    async def dispatch(self, request: Request, call_next) -> Response:
        path = request.url.path
        if request.method == "POST" and path in {"/api/auth/login", "/api/auth/refresh"}:
            client_ip = request.client.host if request.client else "unknown"
            key = f"{client_ip}:{path}"
            now = time.monotonic()

            with self._lock:
                bucket = self._hits[key]
                cutoff = now - self.window_seconds
                while bucket and bucket[0] < cutoff:
                    bucket.popleft()

                if len(bucket) >= self.max_requests:
                    return JSONResponse(
                        status_code=429,
                        content={
                            "detail": "Too many authentication attempts. Please wait and try again."
                        },
                    )
                bucket.append(now)

        return await call_next(request)
