import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import PageHeader from "../components/PageHeader";
import Card from "../components/ui/Card";
import Badge from "../components/ui/Badge";
import { useLiveStatsContext } from "../context/LiveStatsContext";
import { api } from "../lib/api";
import { formatBitsPerSecond, formatBytes, formatRelativeTime } from "../lib/format";
import type { Device } from "../lib/types";

const POLL_MS = 5000;

export default function Devices() {
  const { snapshot } = useLiveStatsContext();
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [nameDraft, setNameDraft] = useState("");

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, POLL_MS);
    return () => clearInterval(id);
  }, []);

  async function refresh() {
    const res = await api.get<Device[]>("/api/devices");
    setDevices(res.data);
    setLoading(false);
  }

  const liveByMac = useMemo(() => {
    const map = new Map<string, { rx_bps: number; tx_bps: number }>();
    snapshot?.devices.forEach((d) => map.set(d.mac_address, { rx_bps: d.rx_bps, tx_bps: d.tx_bps }));
    return map;
  }, [snapshot]);

  async function toggleBlock(device: Device) {
    const res = await api.patch<Device>(`/api/devices/${device.id}/block`, { is_blocked: !device.is_blocked });
    setDevices((prev) => prev.map((d) => (d.id === device.id ? res.data : d)));
  }

  function startRename(device: Device) {
    setEditingId(device.id);
    setNameDraft(device.friendly_name ?? "");
  }

  async function saveRename(device: Device) {
    const trimmed = nameDraft.trim();
    setEditingId(null);
    if (!trimmed || trimmed === device.friendly_name) return;
    const res = await api.patch<Device>(`/api/devices/${device.id}/name`, { friendly_name: trimmed });
    setDevices((prev) => prev.map((d) => (d.id === device.id ? res.data : d)));
  }

  const sorted = [...devices].sort((a, b) => Number(b.is_online) - Number(a.is_online));

  return (
    <>
      <PageHeader title="Devices" subtitle={`${devices.filter((d) => d.is_online).length} online · ${devices.length} known`} />

      <div className="px-8 pb-10">
        <Card className="overflow-hidden" accent="var(--accent-blue)">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b-4" style={{ borderColor: "var(--border)" }}>
                  {["Device", "IP address", "Status", "Guest info", "Download", "Upload", "Total used", "Last seen", ""].map((h) => (
                    <th key={h} className="eyebrow text-left px-4 py-3" style={{ color: "var(--text-muted)" }}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading && (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-sm font-mono-data" style={{ color: "var(--text-muted)" }}>
                      Loading devices…
                    </td>
                  </tr>
                )}
                {!loading && sorted.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-sm font-mono-data" style={{ color: "var(--text-muted)" }}>
                      No devices have connected yet.
                    </td>
                  </tr>
                )}
                {sorted.map((device) => {
                  const live = liveByMac.get(device.mac_address);
                  const rx = live?.rx_bps ?? device.rx_bps;
                  const tx = live?.tx_bps ?? device.tx_bps;
                  return (
                    <tr key={device.id} className="border-b-2 last:border-0" style={{ borderColor: "var(--border-soft)" }}>
                      <td className="px-4 py-3">
                        {editingId === device.id ? (
                          <input
                            autoFocus
                            value={nameDraft}
                            onChange={(e) => setNameDraft(e.target.value)}
                            onBlur={() => saveRename(device)}
                            onKeyDown={(e) => e.key === "Enter" && saveRename(device)}
                            className="px-2 py-1 rounded-lg brutal-border text-sm font-mono-data outline-none w-full"
                            style={{ background: "var(--surface-2)", color: "var(--text-primary)" }}
                          />
                        ) : (
                          <button className="text-left" onClick={() => startRename(device)}>
                            <div className="font-bold" style={{ color: "var(--text-primary)" }}>
                              {device.friendly_name || device.last_hostname || device.mac_address}
                            </div>
                            {(device.friendly_name || device.last_hostname) && (
                              <div className="text-xs font-mono-data" style={{ color: "var(--text-muted)" }}>
                                {device.mac_address}
                              </div>
                            )}
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-3 tabular-nums font-mono-data" style={{ color: "var(--text-secondary)" }}>
                        {device.last_ip ?? "—"}
                      </td>
                      <td className="px-4 py-3">
                        <StatusPill device={device} />
                      </td>
                      <td className="px-4 py-3">
                        {device.is_portal_authorized ? (
                          <div>
                            <div className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>
                              {device.portal_name || "—"}
                            </div>
                            <div className="text-xs font-mono-data" style={{ color: "var(--text-muted)" }}>
                              {device.portal_phone}
                            </div>
                          </div>
                        ) : (
                          <Badge color="var(--accent-yellow)" dot>
                            Pending
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 tabular-nums font-mono-data font-bold" style={{ color: "var(--series-download)" }}>
                        {formatBitsPerSecond(rx)}
                      </td>
                      <td className="px-4 py-3 tabular-nums font-mono-data font-bold" style={{ color: "var(--series-upload)" }}>
                        {formatBitsPerSecond(tx)}
                      </td>
                      <td className="px-4 py-3 tabular-nums font-mono-data" style={{ color: "var(--text-secondary)" }}>
                        {formatBytes(device.total_rx_bytes + device.total_tx_bytes)}
                      </td>
                      <td className="px-4 py-3 font-mono-data" style={{ color: "var(--text-muted)" }}>
                        {formatRelativeTime(device.last_seen)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <Link
                          to={`/devices/${device.id}`}
                          className="inline-block px-3 py-1.5 rounded-lg text-xs font-bold brutal-border brutal-press mr-2"
                          style={{ color: "var(--text-primary)", background: "var(--surface-1)" }}
                        >
                          Details
                        </Link>
                        <button
                          onClick={() => toggleBlock(device)}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold brutal-border brutal-press"
                          style={{
                            color: "#0a0a0a",
                            background: device.is_blocked ? "var(--accent-green)" : "var(--accent-pink)",
                          }}
                        >
                          {device.is_blocked ? "Unblock" : "Block"}
                        </button>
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

function StatusPill({ device }: { device: Device }) {
  if (device.is_blocked) {
    return <Badge color="var(--accent-pink)" dot>Blocked</Badge>;
  }
  if (device.is_online) {
    return <Badge color="var(--accent-green)" dot>Online</Badge>;
  }
  return <Badge color="var(--surface-2)" dot>Offline</Badge>;
}
