import type { CSSProperties, ReactNode } from "react";

interface CardProps {
  children: ReactNode;
  className?: string;
  /** Slight rotation for the maximalist "pinned to a corkboard" feel. Use sparingly. */
  tilt?: "none" | "left" | "right";
  /** Accent color for the top strip; omit for a plain card. */
  accent?: string;
  style?: CSSProperties;
}

const TILT: Record<NonNullable<CardProps["tilt"]>, string> = {
  none: "",
  left: "-rotate-1",
  right: "rotate-1",
};

export default function Card({ children, className = "", tilt = "none", accent, style }: CardProps) {
  return (
    <div
      className={`brutal-border brutal-shadow rounded-2xl overflow-hidden ${TILT[tilt]} ${className}`}
      style={{ background: "var(--surface-1)", ...style }}
    >
      {accent && <div style={{ height: 6, background: accent }} />}
      {children}
    </div>
  );
}
