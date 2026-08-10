import type { ButtonHTMLAttributes, ReactNode } from "react";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  /** Filled background color. Defaults to the violet accent. */
  accent?: string;
  variant?: "filled" | "outline";
}

export default function Button({
  children,
  accent = "var(--accent-violet)",
  variant = "filled",
  className = "",
  style,
  disabled,
  ...rest
}: ButtonProps) {
  const base =
    "brutal-border brutal-shadow-sm brutal-press rounded-xl px-4 py-2 text-sm font-bold disabled:opacity-50 disabled:pointer-events-none";
  // Accent backgrounds are bright/saturated in both themes, so black text
  // (not the theme-flipping --ink token) keeps contrast consistent.
  const filledStyle = { background: accent, color: "#0a0a0a", ...style };
  const outlineStyle = { background: "var(--surface-1)", color: "var(--text-primary)", ...style };

  return (
    <button
      className={`${base} ${className}`}
      style={variant === "filled" ? filledStyle : outlineStyle}
      disabled={disabled}
      {...rest}
    >
      {children}
    </button>
  );
}
