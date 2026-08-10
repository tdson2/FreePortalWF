"""Live packet capture for the per-device detail page — headers (protocol,
source/destination IP:port, length, timestamp) for every packet, plus a
hex+ASCII dump of the full captured frame (`tcpdump -X`) so payload content
can be inspected on the Packet Detail page.

This is a deliberate scope choice: full-frame capture, not just metadata.
It's the operator's own network — the same capability Wireshark/tcpdump give
any admin at the command line — but it does mean this app can now show the
literal bytes of anyone's unencrypted traffic on the shared WiFi (HTTPS/TLS,
which is most modern traffic, only ever shows as ciphertext here — there's
no decryption, just what was on the wire).

Implementation: a single long-running `tcpdump -q -n -l -X` subprocess reads
the whole AP interface once. tcpdump prints one summary line per packet
(protocol, src/dst, length) immediately followed by its indented hex-dump
lines; a small state machine accumulates those into one `Packet` each,
flushed as soon as the next packet's summary line arrives (that's the only
signal tcpdump's streaming text format gives that a packet's dump is
complete — so the very last packet of a burst shows up one packet late).
Packets fan out into small per-IP ring buffers plus an asyncio.Queue per
live subscriber (the /ws/packets route). tcpdump needs CAP_NET_RAW, so —
like iptables elsewhere in this app — it's run under `sudo -n` when not
already root; see README for the sudoers rule.
"""

import asyncio
import logging
import os
import re
import time
from collections import Counter, deque
from dataclasses import dataclass, field

logger = logging.getLogger("freeportal.packet_capture")

_IP_LINE_RE = re.compile(r"^(?P<ts>\d+\.\d+)\s+IP6?\s+(?P<src>\S+)\s+>\s+(?P<dst>\S+):\s+(?P<info>.*)$")
_ARP_LINE_RE = re.compile(r"^(?P<ts>\d+\.\d+)\s+ARP,\s+(?P<info>.*)$")
_HEADER_LINE_RE = re.compile(r"^\d+\.\d+\s+(IP6?|ARP)")
_HEXDUMP_LINE_RE = re.compile(r"^\s+0x[0-9a-fA-F]+:")
_LENGTH_RE = re.compile(r"length (\d+)")
_TCP_TRAILING_LEN_RE = re.compile(r"\btcp\s+(\d+)\s*$")
_IPV4_RE = re.compile(r"\d{1,3}(?:\.\d{1,3}){3}")

GLOBAL_BUFFER_SIZE = 2000
# Hard safety net regardless of the configured retention window — without
# this, a long retention_hours under heavy traffic could grow a per-IP
# buffer unboundedly. recent_packets() still enforces retention_hours as
# the real cutoff; this just stops memory from running away in between.
HARD_CAP_PER_IP = 5000
MAX_RAW_DUMP_CHARS = 12_000  # generous headroom for a full ~1500-byte frame's hex+ASCII dump
DEFAULT_RETENTION_HOURS = 1.0


@dataclass
class Packet:
    timestamp: float
    protocol: str  # TCP, UDP, ICMP, ARP, OTHER
    src_ip: str
    src_port: int | None
    dst_ip: str
    dst_port: int | None
    length: int
    info: str
    raw_dump: str = field(default="")  # full tcpdump -X text: summary line + hex/ASCII dump


def _parse_host_port(token: str) -> tuple[str, int | None]:
    """tcpdump renders "ip.port" for IPv4 (5 dot-separated numeric parts);
    a bare IPv4 address (4 parts) has no port. IPv6+port isn't handled by
    this heuristic — acceptable here since the AP subnet is IPv4-only."""
    parts = token.split(".")
    if len(parts) == 5 and all(p.isdigit() for p in parts):
        return ".".join(parts[:4]), int(parts[4])
    return token, None


def _classify(info: str) -> str:
    lowered = info.lower()
    if lowered.startswith("tcp"):
        return "TCP"
    if lowered.startswith("udp"):
        return "UDP"
    if lowered.startswith("icmp"):
        return "ICMP"
    return "OTHER"


def _extract_length(info: str) -> int:
    match = _LENGTH_RE.search(info)
    if match:
        return int(match.group(1))
    match = _TCP_TRAILING_LEN_RE.search(info)
    if match:
        return int(match.group(1))
    return 0


def parse_header_line(line: str) -> Packet | None:
    """Parse just the tcpdump summary line into a Packet (raw_dump filled
    in separately as hex-dump lines arrive)."""
    match = _IP_LINE_RE.match(line)
    if match:
        info = match.group("info")
        src_ip, src_port = _parse_host_port(match.group("src"))
        dst_ip, dst_port = _parse_host_port(match.group("dst"))
        return Packet(
            timestamp=float(match.group("ts")),
            protocol=_classify(info),
            src_ip=src_ip,
            src_port=src_port,
            dst_ip=dst_ip,
            dst_port=dst_port,
            length=_extract_length(info),
            info=info[:200],
        )

    match = _ARP_LINE_RE.match(line)
    if match:
        info = match.group("info")
        ips = _IPV4_RE.findall(info)
        # "Request who-has <dst> tell <src>" / "Reply <src> is-at <mac>"
        src_ip = ips[1] if len(ips) > 1 else (ips[0] if ips else "")
        dst_ip = ips[0] if ips else ""
        return Packet(
            timestamp=float(match.group("ts")),
            protocol="ARP",
            src_ip=src_ip,
            src_port=None,
            dst_ip=dst_ip,
            dst_port=None,
            length=_extract_length(info),
            info=info[:200],
        )

    return None


# Backwards-compatible alias (used by existing unit tests / callers).
parse_line = parse_header_line


class PacketCaptureService:
    def __init__(self) -> None:
        self._per_ip_buffer: dict[str, deque[Packet]] = {}
        self._per_ip_protocol_counts: dict[str, Counter] = {}
        self._subscribers: dict[str, set[asyncio.Queue]] = {}
        self._proc: asyncio.subprocess.Process | None = None
        self._read_task: asyncio.Task | None = None
        self.available = False
        self.last_error: str | None = None

        # Admin-editable capture policy — see app/services/capture_settings.py,
        # which loads these from the DB at startup and on every settings update.
        self.retention_hours: float = DEFAULT_RETENTION_HOURS
        self.capture_udp: bool = True

        self._pending: Packet | None = None
        self._pending_lines: list[str] = []

    async def start(self, interface: str) -> None:
        argv = ["tcpdump", "-i", interface, "-n", "-l", "-q", "-X", "-tt"]
        if os.geteuid() != 0:
            argv = ["sudo", "-n", *argv]

        try:
            self._proc = await asyncio.create_subprocess_exec(
                *argv,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
        except FileNotFoundError as exc:
            self.last_error = f"tcpdump not installed: {exc}"
            logger.warning("packet capture disabled: %s", self.last_error)
            return

        # tcpdump fails fast (missing sudoers rule, no such interface, etc.)
        # — give it a moment before declaring victory.
        await asyncio.sleep(0.3)
        if self._proc.returncode is not None:
            stderr = b""
            if self._proc.stderr:
                stderr = await self._proc.stderr.read()
            self.last_error = stderr.decode(errors="replace").strip() or "tcpdump exited immediately"
            logger.warning("packet capture disabled: %s", self.last_error)
            return

        self.available = True
        self._read_task = asyncio.create_task(self._read_loop())
        logger.info("packet capture started on %s (headers + payload)", interface)

    async def _read_loop(self) -> None:
        assert self._proc is not None and self._proc.stdout is not None
        try:
            async for raw_line in self._proc.stdout:
                line = raw_line.decode(errors="replace").rstrip("\n")
                if not line:
                    continue

                if _HEADER_LINE_RE.match(line):
                    self._flush_pending()
                    packet = parse_header_line(line)
                    if packet is not None:
                        self._pending = packet
                        self._pending_lines = [line]
                elif _HEXDUMP_LINE_RE.match(line) and self._pending is not None:
                    self._pending_lines.append(line)
                # else: stray/unrecognized line (e.g. tcpdump banner) — ignored
        except Exception:
            logger.exception("packet capture read loop crashed")
        finally:
            self._flush_pending()
            self.available = False

    def _flush_pending(self) -> None:
        if self._pending is None:
            return
        self._pending.raw_dump = "\n".join(self._pending_lines)[:MAX_RAW_DUMP_CHARS]
        # When UDP capture is switched off, drop it here rather than in
        # _record — it never touches a buffer, a live subscriber queue, or
        # the protocol-breakdown counters, i.e. the app genuinely stops
        # listening for it, not just hiding it in the UI.
        if self.capture_udp or self._pending.protocol != "UDP":
            self._record(self._pending)
        self._pending = None
        self._pending_lines = []

    def _record(self, packet: Packet) -> None:
        cutoff = packet.timestamp - self.retention_hours * 3600
        for ip in {packet.src_ip, packet.dst_ip}:
            if not ip:
                continue
            buf = self._per_ip_buffer.setdefault(ip, deque(maxlen=HARD_CAP_PER_IP))
            buf.append(packet)
            while buf and buf[0].timestamp < cutoff:
                buf.popleft()
            self._per_ip_protocol_counts.setdefault(ip, Counter())[packet.protocol] += 1
            for queue in self._subscribers.get(ip, ()):
                try:
                    queue.put_nowait(packet)
                except asyncio.QueueFull:
                    pass  # slow consumer — drop rather than block capture

    def subscribe(self, ip: str) -> asyncio.Queue:
        queue: asyncio.Queue = asyncio.Queue(maxsize=200)
        self._subscribers.setdefault(ip, set()).add(queue)
        return queue

    def unsubscribe(self, ip: str, queue: asyncio.Queue) -> None:
        subs = self._subscribers.get(ip)
        if not subs:
            return
        subs.discard(queue)
        if not subs:
            self._subscribers.pop(ip, None)

    def recent_packets(self, ip: str, limit: int = 100) -> list[Packet]:
        buf = self._per_ip_buffer.get(ip)
        if not buf:
            return []
        cutoff = time.time() - self.retention_hours * 3600
        packets = [p for p in buf if p.timestamp >= cutoff]
        return packets[-limit:]

    def protocol_breakdown(self, ip: str) -> dict[str, int]:
        counts = self._per_ip_protocol_counts.get(ip)
        return dict(counts) if counts else {}

    async def stop(self) -> None:
        if self._read_task:
            self._read_task.cancel()
        if self._proc and self._proc.returncode is None:
            self._proc.terminate()


capture_service = PacketCaptureService()
