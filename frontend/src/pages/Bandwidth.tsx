import { useEffect, useState } from "react";
import PageHeader from "../components/PageHeader";
import BandwidthAreaChart, { type ChartPoint } from "../components/BandwidthAreaChart";
import Legend from "../components/Legend";
import Card from "../components/ui/Card";
import { api } from "../lib/api";
import { formatBytes } from "../lib/format";
import type { BandwidthHistoryPoint, Device } from "../lib/types";

const RANGES = [
  { label: "1h", hours: 1 },
  { label: "6h", hours: 6 },
  { label: "24h", hours: 24 },
  { label: "7d", hours: 24 * 7 },
];

export default function Bandwidth() {
  const [hours, setHours] = useState(1);
  const [points, setPoints] = useState<ChartPoint[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api
      .get<BandwidthHistoryPoint[]>("/api/bandwidth/history/total", { params: { hours } })
      .then((res) => {
        setPoints(
          res.data.map((p) => ({ timestamp: p.timestamp, download: p.rx_rate_bps, upload: p.tx_rate_bps })),
        );
      })
      .finally(() => setLoading(false));
  }, [hours]);

  useEffect(() => {
    api.get<Device[]>("/api/devices").then((res) => {
      setDevices([...res.data].sort((a, b) => (b.total_rx_bytes + b.total_tx_bytes) - (a.total_rx_bytes + a.total_tx_bytes)));
    });
  }, []);

  const maxTotal = Math.max(1, ...devices.map((d) => d.total_rx_bytes + d.total_tx_bytes));

  return (
    <>
      <PageHeader
        title="Bandwidth"
        subtitle="Historical throughput and top consumers"
        actions={
          <div className="flex rounded-xl brutal-border overflow-hidden brutal-shadow-sm">
            {RANGES.map((r) => (
              <button
                key={r.label}
                onClick={() => setHours(r.hours)}
                className="px-3.5 py-2 text-xs font-bold"
                style={{
                  color: "#0a0a0a",
                  background: hours === r.hours ? "var(--accent-yellow)" : "var(--surface-1)",
                }}
              >
                {r.label}
              </button>
            ))}
          </div>
        }
      />

      <div className="px-8 pb-10 space-y-6">
        <Card className="p-6" accent="var(--accent-yellow)">
          <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
            <h2 className="display-heading text-xl" style={{ color: "var(--text-primary)" }}>
              Total throughput
            </h2>
            <Legend
              items={[
                { label: "Download", color: "var(--series-download)" },
                { label: "Upload", color: "var(--series-upload)" },
              ]}
            />
          </div>
          {loading ? (
            <div className="h-[280px] flex items-center justify-center text-sm font-mono-data" style={{ color: "var(--text-muted)" }}>
              Loading history…
            </div>
          ) : points.length > 1 ? (
            <BandwidthAreaChart data={points} />
          ) : (
            <div className="h-[280px] flex items-center justify-center text-sm font-mono-data" style={{ color: "var(--text-muted)" }}>
              Not enough data yet for this range.
            </div>
          )}
        </Card>

        <Card className="p-6" accent="var(--accent-blue)">
          <h2 className="display-heading text-xl mb-5" style={{ color: "var(--text-primary)" }}>
            Top consumers (all-time)
          </h2>
          <div className="space-y-3">
            {devices.slice(0, 8).map((d) => {
              const total = d.total_rx_bytes + d.total_tx_bytes;
              return (
                <div key={d.id} className="flex items-center gap-3">
                  <div className="w-36 shrink-0 text-sm font-bold truncate" style={{ color: "var(--text-primary)" }}>
                    {d.friendly_name || d.last_hostname || d.mac_address}
                  </div>
                  <div className="flex-1 h-3 rounded-full brutal-border" style={{ background: "var(--surface-2)" }}>
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.max((total / maxTotal) * 100, 2)}%`, background: "var(--series-download)" }}
                    />
                  </div>
                  <div className="w-20 text-right text-xs tabular-nums font-mono-data font-bold" style={{ color: "var(--text-secondary)" }}>
                    {formatBytes(total)}
                  </div>
                </div>
              );
            })}
            {devices.length === 0 && (
              <p className="text-sm font-mono-data" style={{ color: "var(--text-muted)" }}>
                No usage recorded yet.
              </p>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
