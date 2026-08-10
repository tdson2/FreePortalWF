import { extractPrintablePayload } from "./format";
import type { Packet } from "./types";

/** Best-effort application-layer label, layered on top of the TCP/UDP/ICMP/ARP
 * classification tcpdump already gives us. There's no deep packet inspection
 * here — just two cheap signals: (1) does the printable payload look like an
 * HTTP request/response line (works on any port, and is the only way to tell
 * HTTP apart from other plaintext TCP traffic), (2) well-known port numbers
 * as a fallback, including 443/8443 which we label TLS/HTTPS without trying
 * to parse the handshake — the payload is ciphertext either way. */

const HTTP_REQUEST_RE = /\b(GET|POST|PUT|DELETE|HEAD|OPTIONS|PATCH|CONNECT|TRACE)\s+\S+\s+HTTP\/\d\.\d/;
const HTTP_RESPONSE_RE = /\bHTTP\/\d\.\d\s+\d{3}\b/;

const WELL_KNOWN_PORTS: Record<number, string> = {
  443: "TLS/HTTPS",
  8443: "TLS/HTTPS",
  53: "DNS",
  22: "SSH",
  21: "FTP",
  25: "SMTP",
  587: "SMTP",
  123: "NTP",
  67: "DHCP",
  68: "DHCP",
};

export function inferAppProtocol(packet: Packet): string | null {
  if (packet.protocol !== "TCP" && packet.protocol !== "UDP") return null;

  const printable = extractPrintablePayload(packet.raw_dump);
  if (HTTP_REQUEST_RE.test(printable) || HTTP_RESPONSE_RE.test(printable)) return "HTTP";

  for (const port of [packet.dst_port, packet.src_port]) {
    if (port != null && WELL_KNOWN_PORTS[port]) return WELL_KNOWN_PORTS[port];
  }
  return null;
}
