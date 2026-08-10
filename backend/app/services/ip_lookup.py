"""Resolves a destination IP into something a human recognizes: reverse DNS
hostname plus (for public addresses) the owning organization/ISP and rough
geolocation, the same kind of info a "what is this IP" lookup site shows.

Two sources, both best-effort and independently optional:
  - Reverse DNS (PTR record) via the system resolver — no third party
    involved, works for any IP the resolver can answer for.
  - https://ipwho.is — a free, keyless, HTTPS JSON API for org/ASN/country/
    city. Only ever called for public IPs; private/loopback/link-local/
    multicast addresses are never sent out, both because there's nothing
    useful to look up and to avoid leaking local network structure.

Results are cached in memory (this data barely changes) so repeated views
of the same destination don't re-trigger a lookup or eat into ipwho.is's
rate limit.
"""

import asyncio
import ipaddress
import logging
import socket
import time
from dataclasses import dataclass

import httpx

logger = logging.getLogger("freeportal.ip_lookup")

CACHE_TTL_SECONDS = 3600
REQUEST_TIMEOUT_SECONDS = 4.0


@dataclass
class IpInfo:
    ip: str
    is_private: bool
    hostname: str | None = None
    org: str | None = None
    isp: str | None = None
    asn: str | None = None
    country: str | None = None
    country_code: str | None = None
    city: str | None = None
    error: str | None = None


_cache: dict[str, tuple[float, IpInfo]] = {}


def _is_private(ip: str) -> bool:
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return True  # not a real IP (shouldn't happen) — treat as non-lookupable
    return addr.is_private or addr.is_loopback or addr.is_link_local or addr.is_multicast or addr.is_reserved


async def _reverse_dns(ip: str) -> str | None:
    loop = asyncio.get_running_loop()
    try:
        hostname, _, _ = await asyncio.wait_for(
            loop.run_in_executor(None, socket.gethostbyaddr, ip), timeout=REQUEST_TIMEOUT_SECONDS
        )
        return hostname
    except (socket.herror, socket.gaierror, TimeoutError, asyncio.TimeoutError):
        return None


async def _geo_lookup(ip: str) -> dict:
    async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT_SECONDS) as client:
        response = await client.get(f"https://ipwho.is/{ip}")
        response.raise_for_status()
        return response.json()


async def lookup_ip(ip: str) -> IpInfo:
    cached = _cache.get(ip)
    if cached and cached[0] > time.time():
        return cached[1]

    is_private = _is_private(ip)
    hostname = await _reverse_dns(ip)

    info = IpInfo(ip=ip, is_private=is_private, hostname=hostname)

    if not is_private:
        try:
            data = await _geo_lookup(ip)
            if data.get("success", True):
                connection = data.get("connection") or {}
                info.org = connection.get("org")
                info.isp = connection.get("isp")
                asn = connection.get("asn")
                info.asn = f"AS{asn}" if asn else None
                info.country = data.get("country")
                info.country_code = data.get("country_code")
                info.city = data.get("city")
            else:
                info.error = data.get("message", "lookup failed")
        except (httpx.HTTPError, ValueError) as exc:
            logger.debug("geo lookup failed for %s: %s", ip, exc)
            info.error = "geo lookup unavailable"

    _cache[ip] = (time.time() + CACHE_TTL_SECONDS, info)
    return info
