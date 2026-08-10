// Fixed categorical order — never reassigned based on which protocols are
// present, so a color always means the same protocol across sessions/pages.
export const PROTOCOL_COLORS: Record<string, string> = {
  TCP: "var(--series-download)",
  UDP: "var(--series-upload)",
  ICMP: "var(--series-aqua)",
  ARP: "var(--series-violet)",
  OTHER: "var(--text-muted)",
};

export const PROTOCOL_ORDER = ["TCP", "UDP", "ICMP", "ARP", "OTHER"];

export function protocolColor(protocol: string): string {
  return PROTOCOL_COLORS[protocol] ?? PROTOCOL_COLORS.OTHER;
}
