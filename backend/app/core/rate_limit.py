"""Small in-process sliding-window rate limiter.

Good enough for a single API instance. When the API is scaled horizontally,
back this with Redis (same interface) so counters are shared.
"""
import threading
import time
from collections import defaultdict, deque


class RateLimiter:
    def __init__(self, limit: int, window_seconds: int, max_keys: int = 20_000):
        self.limit = limit
        self.window = window_seconds
        self.max_keys = max_keys
        self._hits: dict[str, deque] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str, now: float | None = None) -> int:
        """Record a hit. Returns 0 when allowed, else seconds until retry."""
        now = time.monotonic() if now is None else now
        with self._lock:
            if len(self._hits) > self.max_keys:
                self._prune(now)
            hits = self._hits[key]
            cutoff = now - self.window
            while hits and hits[0] <= cutoff:
                hits.popleft()
            if len(hits) >= self.limit:
                return max(1, int(hits[0] + self.window - now) + 1)
            hits.append(now)
            return 0

    def reset(self, key: str | None = None) -> None:
        with self._lock:
            if key is None:
                self._hits.clear()
            else:
                self._hits.pop(key, None)

    def _prune(self, now: float) -> None:
        cutoff = now - self.window
        for key in [k for k, v in self._hits.items() if not v or v[-1] <= cutoff]:
            del self._hits[key]


def resolve_client_ip(
    forwarded_for: str | None,
    peer: str | None,
    trust_proxy: bool,
    hops: int = 1,
) -> str:
    """Return the client address used as a rate-limit key.

    Behind trusted proxies each proxy APPENDS the address it saw, so the trustworthy entry is
    ``hops`` from the right. Anything to its left was supplied by the client and can be forged
    to dodge IP-based limits, so it is ignored.
    """
    if trust_proxy and forwarded_for:
        parts = [p.strip() for p in forwarded_for.split(",") if p.strip()]
        if parts:
            return parts[max(0, len(parts) - max(1, hops))]
    return peer or "unknown"
