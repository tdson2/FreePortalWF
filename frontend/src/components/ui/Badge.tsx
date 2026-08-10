import type { ReactNode } from "react";

interface BadgeProps {
  children: ReactNode;
  color?: string;
  dot?: boolean;
}

export default function Badge({ children, color = "var(--accent-violet)", dot = false }: BadgeProps) {
  return (
    <span
      className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full border-2"
      style={{ borderColor: "var(--border)", background: color, color: "#0a0a0a" }}
    >
      {dot && <span className="w-1.5 h-1.5 rounded-full" style={{ background: "#0a0a0a" }} />}
      {children}
    </span>
  );
}
