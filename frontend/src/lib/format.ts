export function formatBitsPerSecond(bps: number): string {
  if (bps < 1000) return `${bps.toFixed(0)} bps`;
  if (bps < 1_000_000) return `${(bps / 1000).toFixed(1)} Kbps`;
  if (bps < 1_000_000_000) return `${(bps / 1_000_000).toFixed(2)} Mbps`;
  return `${(bps / 1_000_000_000).toFixed(2)} Gbps`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(2)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

export function formatPacketTime(epochSeconds: number): string {
  const date = new Date(epochSeconds * 1000);
  const time = date.toLocaleTimeString([], { hour12: false });
  const ms = String(date.getMilliseconds()).padStart(3, "0");
  return `${time}.${ms}`;
}

/** Reads the raw bytes back out of a tcpdump -X hex dump, in on-the-wire
 * order — straight from the hex column rather than tcpdump's own ASCII
 * column, so downstream consumers aren't tripped up by tcpdump's '.'
 * stand-in for non-printable bytes. */
export function parseRawDumpBytes(rawDump: string): number[] {
  if (!rawDump) return [];
  const bytes: number[] = [];
  for (const line of rawDump.split("\n")) {
    const match = line.match(/^\s*0x[0-9a-fA-F]+:\s{2,}(.*)$/);
    if (!match) continue;
    const hexGroups = match[1].split(/\s{2,}/)[0] ?? "";
    const hexDigits = hexGroups.replace(/\s+/g, "");
    if (!hexDigits || !/^[0-9a-fA-F]+$/.test(hexDigits)) continue;
    for (let i = 0; i + 1 < hexDigits.length; i += 2) {
      bytes.push(parseInt(hexDigits.slice(i, i + 2), 16));
    }
  }
  return bytes;
}

/** Concatenates only the printable ASCII bytes (0x20-0x7e), skipping
 * control/binary bytes entirely (no placeholder chars, no line breaks). */
export function extractPrintablePayload(rawDump: string): string {
  return parseRawDumpBytes(rawDump)
    .filter((b) => b >= 0x20 && b <= 0x7e)
    .map((b) => String.fromCharCode(b))
    .join("");
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const diffSec = Math.max(0, Math.round(diffMs / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHour = Math.round(diffMin / 60);
  if (diffHour < 24) return `${diffHour}h ago`;
  return `${Math.round(diffHour / 24)}d ago`;
}
