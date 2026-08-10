import Card from "./ui/Card";
import { useIpLookup } from "../hooks/useIpLookup";

function countryFlag(countryCode: string | null): string {
  if (!countryCode || countryCode.length !== 2) return "";
  const codePoints = [...countryCode.toUpperCase()].map((c) => 127397 + c.charCodeAt(0));
  return String.fromCodePoint(...codePoints);
}

export default function IpInfoCard({ ip, label, accent }: { ip: string; label: string; accent: string }) {
  const { info, loading } = useIpLookup(ip);

  return (
    <Card className="p-5" accent={accent}>
      <div className="eyebrow mb-2" style={{ color: "var(--text-muted)" }}>
        {label}
      </div>
      <div className="font-mono-data font-bold text-lg mb-3" style={{ color: "var(--text-primary)" }}>
        {ip}
      </div>

      {loading && (
        <p className="text-xs font-mono-data" style={{ color: "var(--text-muted)" }}>
          Looking up…
        </p>
      )}

      {!loading && info?.is_private && (
        <p className="text-xs font-mono-data font-bold" style={{ color: "var(--accent-green)" }}>
          ● Local network device
        </p>
      )}

      {!loading && info && !info.is_private && (
        <div className="space-y-1.5 text-sm">
          {info.hostname && (
            <div className="font-mono-data" style={{ color: "var(--text-secondary)" }}>
              {info.hostname}
            </div>
          )}
          {(info.org || info.isp) && (
            <div className="font-bold" style={{ color: "var(--text-primary)" }}>
              {info.org || info.isp}
            </div>
          )}
          {(info.city || info.country) && (
            <div className="font-mono-data text-xs" style={{ color: "var(--text-muted)" }}>
              {countryFlag(info.country_code)} {[info.city, info.country].filter(Boolean).join(", ")}
            </div>
          )}
          {info.asn && (
            <div className="font-mono-data text-xs" style={{ color: "var(--text-muted)" }}>
              {info.asn}
            </div>
          )}
          {info.error && !info.org && !info.isp && (
            <p className="text-xs font-mono-data" style={{ color: "var(--text-muted)" }}>
              No org/geo data available ({info.error}).
            </p>
          )}
        </div>
      )}
    </Card>
  );
}
