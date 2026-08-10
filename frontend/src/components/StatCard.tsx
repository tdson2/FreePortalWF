import type { ReactNode } from "react";
import Card from "./ui/Card";

interface StatCardProps {
  label: string;
  value: string;
  sublabel?: string;
  accent?: string;
  icon?: ReactNode;
  tilt?: "none" | "left" | "right";
}

export default function StatCard({ label, value, sublabel, accent = "var(--accent-yellow)", icon, tilt = "none" }: StatCardProps) {
  return (
    <Card tilt={tilt} accent={accent} className="p-4 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="eyebrow" style={{ color: "var(--text-muted)" }}>
          {label}
        </span>
        {icon && <span style={{ color: accent }}>{icon}</span>}
      </div>
      <div className="display-heading text-3xl tabular-nums" style={{ color: "var(--text-primary)" }}>
        {value}
      </div>
      {sublabel && (
        <span className="text-xs font-mono-data" style={{ color: "var(--text-secondary)" }}>
          {sublabel}
        </span>
      )}
    </Card>
  );
}
