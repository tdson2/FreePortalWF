import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatBitsPerSecond } from "../lib/format";

export interface ChartPoint {
  timestamp: string;
  download: number;
  upload: number;
}

function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div
      className="rounded-xl brutal-border brutal-shadow-sm px-3 py-2 text-xs font-mono-data"
      style={{ background: "var(--surface-1)" }}
    >
      <div className="mb-1 font-bold" style={{ color: "var(--text-muted)" }}>
        {new Date(label).toLocaleTimeString()}
      </div>
      {payload.map((entry: any) => (
        <div key={entry.dataKey} className="flex items-center gap-2 tabular-nums">
          <span className="w-2.5 h-2.5 rounded-full border-2" style={{ background: entry.color, borderColor: "var(--border)" }} />
          <span style={{ color: "var(--text-secondary)" }}>{entry.name}:</span>
          <span className="font-bold" style={{ color: "var(--text-primary)" }}>{formatBitsPerSecond(entry.value)}</span>
        </div>
      ))}
    </div>
  );
}

export default function BandwidthAreaChart({ data }: { data: ChartPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
        <defs>
          <linearGradient id="fillDownload" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--series-download)" stopOpacity={0.25} />
            <stop offset="100%" stopColor="var(--series-download)" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="fillUpload" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--series-upload)" stopOpacity={0.25} />
            <stop offset="100%" stopColor="var(--series-upload)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="var(--gridline)" strokeDasharray="4 4" vertical={false} />
        <XAxis
          dataKey="timestamp"
          tickFormatter={(v) => new Date(v).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          stroke="var(--baseline)"
          tick={{ fill: "var(--text-muted)", fontSize: 11 }}
          tickLine={false}
          axisLine={false}
          minTickGap={40}
        />
        <YAxis
          tickFormatter={(v) => formatBitsPerSecond(v)}
          stroke="var(--baseline)"
          tick={{ fill: "var(--text-muted)", fontSize: 11 }}
          tickLine={false}
          axisLine={false}
          width={70}
        />
        <Tooltip content={<ChartTooltip />} />
        <Area
          type="monotone"
          dataKey="download"
          name="Download"
          stroke="var(--series-download)"
          strokeWidth={3}
          fill="url(#fillDownload)"
          dot={false}
          isAnimationActive={false}
        />
        <Area
          type="monotone"
          dataKey="upload"
          name="Upload"
          stroke="var(--series-upload)"
          strokeWidth={3}
          fill="url(#fillUpload)"
          dot={false}
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
