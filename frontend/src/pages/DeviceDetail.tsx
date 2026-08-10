import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import PageHeader from "../components/PageHeader";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import { Input, Select } from "../components/ui/Input";
import { usePacketStream } from "../hooks/usePacketStream";
import { api } from "../lib/api";
import { inferAppProtocol } from "../lib/appProtocol";
import { extractCookies } from "../lib/cookies";
import { extractPrintablePayload, formatBytes, formatPacketTime } from "../lib/format";
import { PROTOCOL_ORDER, protocolColor } from "../lib/protocolColors";
import type { Device, Packet, PacketCaptureStatus } from "../lib/types";

export default function DeviceDetail() {
  const { id } = useParams<{ id: string }>();
  const deviceId = Number(id);
  const navigate = useNavigate();

  const [device, setDevice] = useState<Device | null>(null);
  const [initialPackets, setInitialPackets] = useState<Packet[]>([]);
  const [protocolCounts, setProtocolCounts] = useState<Record<string, number>>({});
  const [captureStatus, setCaptureStatus] = useState<PacketCaptureStatus | null>(null);
  const [paused, setPaused] = useState(false);
  const [showUdp, setShowUdp] = useState(true);

  const [filterProtocol, setFilterProtocol] = useState("ALL");
  const [filterSource, setFilterSource] = useState("");
  const [filterDest, setFilterDest] = useState("");
  const [filterPayload, setFilterPayload] = useState("");

  const { packets: livePackets, connected, clear } = usePacketStream(device?.last_ip ?? null, paused);

  useEffect(() => {
    api.get<PacketCaptureStatus>("/api/devices/capture/status").then((res) => setCaptureStatus(res.data));
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadDevice() {
      const res = await api.get<Device[]>("/api/devices");
      if (cancelled) return;
      setDevice(res.data.find((d) => d.id === deviceId) ?? null);
    }
    loadDevice();
    const timer = setInterval(loadDevice, 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [deviceId]);

  useEffect(() => {
    if (!device?.last_ip) return;
    api.get<Packet[]>(`/api/devices/${deviceId}/packets`, { params: { limit: 150 } }).then((res) => {
      setInitialPackets(res.data);
    });
  }, [deviceId, device?.last_ip]);

  useEffect(() => {
    if (!device?.last_ip) return;
    let cancelled = false;
    async function loadProtocols() {
      const res = await api.get<Record<string, number>>(`/api/devices/${deviceId}/protocols`);
      if (!cancelled) setProtocolCounts(res.data);
    }
    loadProtocols();
    const timer = setInterval(loadProtocols, 3000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [deviceId, device?.last_ip]);

  const displayPackets = [...livePackets, ...initialPackets].slice(0, 300);
  const totalPackets = Object.values(protocolCounts).reduce((a, b) => a + b, 0);
  const deviceLabel = device ? device.friendly_name || device.last_hostname || device.mac_address : "";

  const sourceQuery = filterSource.trim().toLowerCase();
  const destQuery = filterDest.trim().toLowerCase();
  const payloadQuery = filterPayload.trim().toLowerCase();
  const hasActiveFilters = filterProtocol !== "ALL" || sourceQuery || destQuery || payloadQuery || !showUdp;

  const filteredPackets = displayPackets.filter((packet) => {
    if (!showUdp && packet.protocol === "UDP") return false;
    if (filterProtocol === "HTTP") {
      if (inferAppProtocol(packet) !== "HTTP") return false;
    } else if (filterProtocol !== "ALL" && packet.protocol !== filterProtocol) {
      return false;
    }
    if (sourceQuery) {
      const src = `${packet.src_ip}${packet.src_port != null ? `:${packet.src_port}` : ""}`.toLowerCase();
      if (!src.includes(sourceQuery)) return false;
    }
    if (destQuery) {
      const dst = `${packet.dst_ip}${packet.dst_port != null ? `:${packet.dst_port}` : ""}`.toLowerCase();
      if (!dst.includes(destQuery)) return false;
    }
    if (payloadQuery) {
      const haystack = `${packet.raw_dump}\n${packet.info}`.toLowerCase();
      if (!haystack.includes(payloadQuery)) return false;
    }
    return true;
  });

  function clearFilters() {
    setFilterProtocol("ALL");
    setFilterSource("");
    setFilterDest("");
    setFilterPayload("");
    setShowUdp(true);
  }

  function openPacket(packet: Packet) {
    navigate(`/devices/${deviceId}/packet`, { state: { packet, deviceLabel } });
  }

  if (!device) {
    return (
      <>
        <PageHeader title="Device" />
        <div className="px-8 pb-8 text-sm font-mono-data" style={{ color: "var(--text-muted)" }}>
          Loading device…
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={deviceLabel}
        subtitle={
          device.friendly_name || device.last_hostname
            ? `${device.mac_address} · ${device.last_ip ?? "no IP"}`
            : device.last_ip ?? "no IP"
        }
        actions={
          <Link
            to="/devices"
            className="px-4 py-2 rounded-lg text-sm font-bold brutal-border brutal-press"
            style={{ color: "var(--text-primary)", background: "var(--surface-1)" }}
          >
            ← Back to devices
          </Link>
        }
      />

      <div className="px-8 pb-10 space-y-6">
        {captureStatus && !captureStatus.available && (
          <Card className="p-4" accent="var(--accent-pink)">
            <p className="text-sm font-mono-data" style={{ color: "var(--text-secondary)" }}>
              <strong style={{ color: "var(--text-primary)" }}>Packet capture isn't running.</strong>{" "}
              This needs a one-time sudoers rule for tcpdump — see the README's "Running it" section
              (<code>NOPASSWD: /usr/bin/tcpdump</code>) — then restart the backend.
            </p>
            {captureStatus.last_error && (
              <div className="mt-1 text-xs font-mono-data" style={{ color: "var(--text-muted)" }}>
                {captureStatus.last_error}
              </div>
            )}
          </Card>
        )}

        <Card className="p-6" accent="var(--accent-violet)">
          <h2 className="display-heading text-xl mb-4" style={{ color: "var(--text-primary)" }}>
            Protocol breakdown{totalPackets > 0 && (
              <span className="text-sm font-mono-data font-normal" style={{ color: "var(--text-muted)" }}>
                {" "}
                · {totalPackets} packets seen
              </span>
            )}
          </h2>
          <div className="space-y-3">
            {PROTOCOL_ORDER.filter((p) => protocolCounts[p]).map((protocol) => {
              const count = protocolCounts[protocol] ?? 0;
              const pct = totalPackets > 0 ? (count / totalPackets) * 100 : 0;
              return (
                <div key={protocol} className="flex items-center gap-3">
                  <div className="w-16 shrink-0 text-sm font-bold font-mono-data" style={{ color: protocolColor(protocol) }}>
                    {protocol}
                  </div>
                  <div className="flex-1 h-3 rounded-full brutal-border" style={{ background: "var(--surface-2)" }}>
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.max(pct, 3)}%`, background: protocolColor(protocol) }}
                    />
                  </div>
                  <div className="w-16 text-right text-xs tabular-nums font-mono-data" style={{ color: "var(--text-secondary)" }}>
                    {count}
                  </div>
                </div>
              );
            })}
            {totalPackets === 0 && (
              <p className="text-sm font-mono-data" style={{ color: "var(--text-muted)" }}>
                No packets observed yet for this device.
              </p>
            )}
          </div>
        </Card>

        <Card accent="var(--accent-green)">
          <div className="flex items-center justify-between p-5 pb-3 flex-wrap gap-3">
            <div className="flex items-center gap-3">
              <h2 className="display-heading text-xl" style={{ color: "var(--text-primary)" }}>
                Live packets
              </h2>
              <span
                className="inline-flex items-center gap-1.5 text-xs font-bold px-2 py-1 rounded-full border-2"
                style={{
                  borderColor: "var(--border)",
                  color: "#0a0a0a",
                  background: connected ? "var(--accent-green)" : "var(--surface-2)",
                }}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ background: connected ? "#0a0a0a" : "var(--text-muted)" }}
                />
                {connected ? "LIVE" : "Connecting…"}
              </span>
            </div>
            <div className="flex gap-2">
              <Button
                variant={showUdp ? "outline" : "filled"}
                accent="var(--accent-pink)"
                onClick={() => setShowUdp((v) => !v)}
              >
                {showUdp ? "Hide UDP" : "UDP hidden"}
              </Button>
              <Button variant="outline" accent="var(--surface-1)" onClick={() => setPaused((p) => !p)}>
                {paused ? "Resume" : "Pause"}
              </Button>
              <Button
                variant="outline"
                accent="var(--surface-1)"
                onClick={() => {
                  clear();
                  setInitialPackets([]);
                }}
              >
                Clear
              </Button>
            </div>
          </div>

          <div className="px-5 pb-4 grid grid-cols-2 md:grid-cols-4 gap-3">
            <Select value={filterProtocol} onChange={(e) => setFilterProtocol(e.target.value)}>
              <option value="ALL">All protocols</option>
              <option value="HTTP">HTTP</option>
              {PROTOCOL_ORDER.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </Select>
            <Input
              placeholder="Filter source (ip:port)"
              value={filterSource}
              onChange={(e) => setFilterSource(e.target.value)}
            />
            <Input
              placeholder="Filter destination (ip:port)"
              value={filterDest}
              onChange={(e) => setFilterDest(e.target.value)}
            />
            <Input
              placeholder="Search payload text…"
              value={filterPayload}
              onChange={(e) => setFilterPayload(e.target.value)}
            />
          </div>

          <p className="px-5 pb-3 text-xs font-mono-data flex items-center justify-between gap-3" style={{ color: "var(--text-muted)" }}>
            <span>
              Click any row to see its raw capture (headers + payload) on its own page.
              {hasActiveFilters && ` Showing ${filteredPackets.length} of ${displayPackets.length}.`}
            </span>
            {hasActiveFilters && (
              <button onClick={clearFilters} className="font-bold underline shrink-0" style={{ color: "var(--accent-pink)" }}>
                Clear filters
              </button>
            )}
          </p>

          <div className="overflow-y-auto overflow-x-auto border-t-4" style={{ maxHeight: 420, borderColor: "var(--border)" }}>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b-2 sticky top-0" style={{ borderColor: "var(--border-soft)", background: "var(--surface-1)" }}>
                  {["Time", "Proto", "", "Source", "Destination", "Length", "Readable chars"].map((h) => (
                    <th key={h} className="eyebrow text-left px-4 py-2" style={{ color: "var(--text-muted)" }}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredPackets.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center font-mono-data" style={{ color: "var(--text-muted)" }}>
                      {displayPackets.length === 0 ? "Waiting for traffic…" : "No packets match these filters."}
                    </td>
                  </tr>
                )}
                {filteredPackets.map((packet, i) => {
                  const printable = extractPrintablePayload(packet.raw_dump);
                  const appProto = inferAppProtocol(packet);
                  const hasCookies = extractCookies(packet.raw_dump).length > 0;
                  return (
                    <tr
                      key={i}
                      onClick={() => openPacket(packet)}
                      className="border-b-2 last:border-0 cursor-pointer hover:brightness-95"
                      style={{ borderColor: "var(--border-soft)" }}
                    >
                      <td className="px-4 py-1.5 tabular-nums font-mono-data" style={{ color: "var(--text-muted)" }}>
                        {formatPacketTime(packet.timestamp)}
                      </td>
                      <td className="px-4 py-1.5 font-mono-data">
                        <div className="font-bold" style={{ color: protocolColor(packet.protocol) }}>
                          {packet.protocol}
                        </div>
                        {appProto && (
                          <div className="text-[10px] font-normal flex items-center gap-1" style={{ color: "var(--text-muted)" }}>
                            {appProto}
                            {hasCookies && <span title="Cookie header captured in this packet">🍪</span>}
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-1.5" style={{ color: "var(--text-muted)" }}>
                        {packet.direction === "out" ? "↑" : packet.direction === "in" ? "↓" : "↔"}
                      </td>
                      <td className="px-4 py-1.5 tabular-nums font-mono-data" style={{ color: "var(--text-secondary)" }}>
                        {packet.src_ip}
                        {packet.src_port != null ? `:${packet.src_port}` : ""}
                      </td>
                      <td className="px-4 py-1.5 tabular-nums font-mono-data" style={{ color: "var(--text-secondary)" }}>
                        {packet.dst_ip}
                        {packet.dst_port != null ? `:${packet.dst_port}` : ""}
                      </td>
                      <td className="px-4 py-1.5 tabular-nums font-mono-data text-right" style={{ color: "var(--text-secondary)" }}>
                        {formatBytes(packet.length)}
                      </td>
                      <td
                        className="px-4 py-1.5 font-mono-data whitespace-nowrap overflow-hidden text-ellipsis"
                        style={{ color: "var(--text-secondary)", maxWidth: 260 }}
                        title={printable}
                      >
                        {printable || "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </>
  );
}
