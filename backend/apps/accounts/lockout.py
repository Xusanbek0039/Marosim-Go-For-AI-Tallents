"""Brute-force protection per account (complements IP throttling).

Keyed by the normalized login identifier (E.164 phone). Two counters:

* **phone + network** — ``MAX_FAILURES`` wrong passwords lock this phone *for that network only*, so a
  stranger who knows a phone number cannot keep its owner signed out from elsewhere;
* **phone, every network** — ``MAX_FAILURES_GLOBAL`` wrong passwords lock the phone for everybody: a
  guessing attack spread over many addresses is still stopped.

The network is the client IP (IPv6: its /64, which one subscriber controls entirely). Only SHA-256
digests reach the cache.
"""

import hashlib
import ipaddress

from django.conf import settings
from django.core.cache import cache

ANY_NETWORK = "*"


def _network(ip: str | None) -> str:
    try:
        address = ipaddress.ip_address((ip or "").strip())
    except ValueError:
        return "unknown"
    if address.version == 6:
        if address.ipv4_mapped:
            return str(address.ipv4_mapped)
        return str(ipaddress.ip_network((address, 64), strict=False))
    return str(address)


def _key(kind: str, identifier: str, network: str) -> str:
    digest = hashlib.sha256(f"{identifier.strip().lower()}|{network}".encode()).hexdigest()
    return f"login:{kind}:{digest}"


def is_locked(identifier: str, ip: str | None) -> bool:
    keys = [_key("lock", identifier, network) for network in (_network(ip), ANY_NETWORK)]
    return bool(cache.get_many(keys))


def _count(identifier: str, network: str, limit: int) -> bool:
    cfg = settings.LOGIN_LOCKOUT
    key = _key("fail", identifier, network)
    cache.add(key, 0, timeout=cfg["WINDOW_SECONDS"])
    try:
        failures = cache.incr(key)
    except ValueError:  # expired between add and incr
        cache.set(key, 1, timeout=cfg["WINDOW_SECONDS"])
        failures = 1
    if failures >= limit:
        cache.set(_key("lock", identifier, network), True, timeout=cfg["LOCK_SECONDS"])
        cache.delete(key)
        return True
    return False


def register_failure(identifier: str, ip: str | None) -> bool:
    """Returns True when this failure locked the account (for this network or for everybody)."""
    cfg = settings.LOGIN_LOCKOUT
    here = _count(identifier, _network(ip), cfg["MAX_FAILURES"])
    everywhere = _count(identifier, ANY_NETWORK, cfg["MAX_FAILURES_GLOBAL"])
    return here or everywhere


def reset(identifier: str, ip: str | None) -> None:
    """After a successful sign-in. The all-networks counter stays: an attack may still be running."""
    network = _network(ip)
    cache.delete_many([_key("fail", identifier, network), _key("lock", identifier, network)])
