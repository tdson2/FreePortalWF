import type { ReactNode } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import PageHeader from "../components/PageHeader";
import Card from "../components/ui/Card";
import IpInfoCard from "../components/IpInfoCard";
import { inferAppProtocol } from "../lib/appProtocol";
import { extractCookies } from "../lib/cookies";
import { formatBytes, formatPacketTime } from "../lib/format";
import { protocolColor } from "../lib/protocolColors";
import type { Packet } from "../lib/types";

interface LocationState {
  packet: Packet;
  deviceLabel: string;
}

export default function PacketDetail() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const state = location.state as LocationState | null;

  if (!state?.packet) {
    return (
      <>
        <PageHeader title="Packet" />
        <div className="px-8 pb-10">
          <Card className="p-8 text-center">
            <p className="text-sm font-mono-data mb-4" style={{ color: "var(--text-muted)" }}>
              No packet selected — packets aren't stored with a permanent ID, so this page only
              works when you arrive here by clicking a row in a device's Live packets table.
            </p>
            <Link
              to={`/devices/${id}`}
              className="inline-block px-4 py-2 rounded-xl text-sm font-bold brutal-border brutal-press"
              style={{ background: "var(--accent-yellow)", color: "#0a0a0a" }}
            >
              ← Back to device
            </Link>
          </Card>
        </div>
      </>
    );
  }

  const { packet, deviceLabel } = state;
  const color = protocolColor(packet.protocol);
  const appProto = inferAppProtocol(packet);
  const cookies = extractCookies(packet.raw_dump);

  return (
    <>
      <PageHeader
        title="Packet detail"
        subtitle={`${deviceLabel} · ${formatPacketTime(packet.timestamp)}`}
        actions={
          <Link
            to={`/devices/${id}`}
            className="px-4 py-2 rounded-lg text-sm font-medium brutal-border brutal-press"
            style={{ color: "var(--text-primary)", background: "var(--surface-1)" }}
          >
            ← Back to device
          </Link>
        }
      />

      <div className="px-8 pb-10 space-y-6 max-w-3xl">
        <Card accent={color} className="p-6">
          <div className="eyebrow mb-2" style={{ color: "var(--text-muted)" }}>
            Raw capture — headers + payload (hex / ASCII)
          </div>
          <pre
            className="font-mono-data text-xs p-4 rounded-xl overflow-x-auto brutal-border leading-relaxed"
            style={{ background: "var(--surface-2)", color: "var(--text-primary)", maxHeight: 420, overflowY: "auto" }}
          >
            {packet.raw_dump ||
              `${packet.timestamp.toFixed(6)} IP ${packet.src_ip}${packet.src_port != null ? `.${packet.src_port}` : ""} > ${packet.dst_ip}${packet.dst_port != null ? `.${packet.dst_port}` : ""}: ${packet.info}\n(no hex dump captured for this packet)`}
          </pre>
          <p className="text-xs mt-2 font-mono-data" style={{ color: "var(--text-muted)" }}>
            Full captured frame, including payload — this is your own network, same as running
            <code> tcpdump -X</code> yourself. For HTTPS/TLS (most modern traffic) the payload bytes
            are ciphertext, not readable content — there's no decryption happening here.
          </p>
        </Card>

        <Card className="p-6" accent="var(--accent-pink)">
          <div className="eyebrow mb-2" style={{ color: "var(--text-muted)" }}>
            Cookies found in this packet
          </div>
          <p className="text-xs mb-4 font-mono-data" style={{ color: "var(--text-muted)" }}>
            Parsed from this packet's "Cookie:"/"Set-Cookie:" header — readable straight off the
            wire because this is plaintext HTTP. On TLS/HTTPS traffic these headers are ciphertext,
            so this stays empty; it's also empty for any packet that just doesn't carry a cookie.
          </p>
          {cookies.length > 0 ? (
            <div className="space-y-2">
              {cookies.map((cookie, i) => (
                <div
                  key={i}
                  className="flex items-start justify-between gap-3 p-3 rounded-xl brutal-border text-xs font-mono-data"
                  style={{ background: "var(--surface-2)" }}
                >
                  <div className="min-w-0">
                    <div className="font-bold break-all" style={{ color: "var(--text-primary)" }}>
                      {cookie.name}
                    </div>
                    <div className="break-all" style={{ color: "var(--text-secondary)" }}>
                      {cookie.value}
                    </div>
                  </div>
                  <span
                    className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full border-2"
                    style={{ borderColor: "var(--border)", color: "#0a0a0a", background: "var(--accent-pink)" }}
                  >
                    {cookie.source}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs font-mono-data" style={{ color: "var(--text-muted)" }}>
              No cookies in this packet.
            </p>
          )}
        </Card>

        <Card className="p-6" accent="var(--accent-blue)">
          <div className="eyebrow mb-4" style={{ color: "var(--text-muted)" }}>
            Parsed fields
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm">
            <Field label="Protocol">
              <span className="font-bold" style={{ color }}>
                {packet.protocol}
              </span>
            </Field>
            <Field label="Application protocol">
              {appProto ?? <span style={{ color: "var(--text-muted)" }}>Unknown / binary</span>}
            </Field>
            <Field label="Direction">
              {packet.direction === "out" ? "↑ Outbound" : packet.direction === "in" ? "↓ Inbound" : "↔ Local"}
            </Field>
            <Field label="Timestamp (epoch)">{packet.timestamp.toFixed(6)}</Field>
            <Field label="Timestamp (local)">{formatPacketTime(packet.timestamp)}</Field>
            <Field label="Source">
              {packet.src_ip}
              {packet.src_port != null ? `:${packet.src_port}` : ""}
            </Field>
            <Field label="Destination">
              {packet.dst_ip}
              {packet.dst_port != null ? `:${packet.dst_port}` : ""}
            </Field>
            <Field label="Length">{formatBytes(packet.length)}</Field>
          </dl>
        </Card>

        <div className="grid grid-cols-2 gap-6">
          <IpInfoCard ip={packet.src_ip} label="Who is the source?" accent="var(--accent-green)" />
          <IpInfoCard ip={packet.dst_ip} label="Who is the destination?" accent="var(--accent-pink)" />
        </div>

        <p className="text-xs font-mono-data" style={{ color: "var(--text-muted)" }}>
          Org/country lookups for public IPs go out to ipwho.is (free, no API key, HTTPS). Private/local
          addresses are never sent anywhere — only reverse DNS is attempted for those, using your own
          network's resolver.
        </p>
      </div>
    </>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="eyebrow mb-1" style={{ color: "var(--text-muted)" }}>
        {label}
      </dt>
      <dd className="font-mono-data tabular-nums font-bold" style={{ color: "var(--text-primary)" }}>
        {children}
      </dd>
    </div>
  );
}
