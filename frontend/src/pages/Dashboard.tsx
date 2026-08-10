import { useEffect, useState } from "react";
import PageHeader from "../components/PageHeader";
import StatCard from "../components/StatCard";
import BandwidthAreaChart, { type ChartPoint } from "../components/BandwidthAreaChart";
import Legend from "../components/Legend";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import { useLiveStatsContext } from "../context/LiveStatsContext";
import { api } from "../lib/api";
import { formatBitsPerSecond } from "../lib/format";
import type { ApStatus } from "../lib/types";

const MAX_POINTS = 60;

export default function Dashboard() {
  const { snapshot, connected } = useLiveStatsContext();
  const [history, setHistory] = useState<ChartPoint[]>([]);
  const [apStatus, setApStatus] = useState<ApStatus | null>(null);
  const [toggling, setToggling] = useState(false);

  useEffect(() => {
    refreshApStatus();
  }, []);

  useEffect(() => {
    if (!snapshot) return;
    setHistory((prev) => {
      const next = [
        ...prev,
        {
          timestamp: snapshot.timestamp ?? new Date().toISOString(),
          download: snapshot.totals.total_rx_bps,
          upload: snapshot.totals.total_tx_bps,
        },
      ];
      return next.slice(-MAX_POINTS);
    });
    // AP status polling is cheap and rarely changes; a live snapshot arriving
    // is a good proxy for "worth double-checking" without a second interval.
  }, [snapshot]);

  async function refreshApStatus() {
    const res = await api.get<ApStatus>("/api/ap/status");
    setApStatus(res.data);
  }

  async function toggleAp() {
    if (!apStatus) return;
    setToggling(true);
    try {
      const endpoint = apStatus.is_running ? "/api/ap/stop" : "/api/ap/start";
      const res = await api.post<ApStatus>(endpoint);
      setApStatus(res.data);
    } finally {
      setToggling(false);
    }
  }

  const totals = snapshot?.totals ?? { total_rx_bps: 0, total_tx_bps: 0, device_count: 0 };

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle={apStatus ? `${apStatus.ssid} · channel ${apStatus.channel} · ${apStatus.ap_interface}` : undefined}
        actions={
          apStatus && (
            <Button
              onClick={toggleAp}
              disabled={toggling}
              accent={apStatus.is_running ? "var(--accent-pink)" : "var(--accent-green)"}
            >
              {toggling ? "Working…" : apStatus.is_running ? "■ Stop AP" : "▶ Start AP"}
            </Button>
          )
        }
      />

      <div className="px-8 pb-10 space-y-6">
        <div className="grid grid-cols-4 gap-5">
          <StatCard
            label="Access point"
            value={apStatus?.is_running ? "Online" : "Offline"}
            accent={apStatus?.is_running ? "var(--accent-green)" : "var(--accent-pink)"}
            sublabel={apStatus?.ssid}
            tilt="left"
          />
          <StatCard label="Connected devices" value={String(totals.device_count)} accent="var(--accent-violet)" tilt="none" />
          <StatCard
            label="Download"
            value={formatBitsPerSecond(totals.total_rx_bps)}
            accent="var(--accent-blue)"
            sublabel="current throughput"
            tilt="right"
          />
          <StatCard
            label="Upload"
            value={formatBitsPerSecond(totals.total_tx_bps)}
            accent="var(--accent-orange)"
            sublabel="current throughput"
            tilt="none"
          />
        </div>

        <Card className="p-6" accent="var(--accent-yellow)">
          <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
            <h2 className="display-heading text-xl" style={{ color: "var(--text-primary)" }}>
              Live bandwidth
            </h2>
            <Legend
              items={[
                { label: "Download", color: "var(--series-download)" },
                { label: "Upload", color: "var(--series-upload)" },
              ]}
            />
          </div>
          {history.length > 1 ? (
            <BandwidthAreaChart data={history} />
          ) : (
            <div
              className="h-[280px] flex items-center justify-center text-sm font-mono-data"
              style={{ color: "var(--text-muted)" }}
            >
              {connected ? "Waiting for traffic data…" : "Connecting to live feed…"}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
