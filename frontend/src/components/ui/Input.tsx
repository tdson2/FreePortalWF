import type { InputHTMLAttributes, SelectHTMLAttributes, ReactNode } from "react";

type InputProps = InputHTMLAttributes<HTMLInputElement>;

export function Input(props: InputProps) {
  return (
    <input
      {...props}
      className={`w-full px-3 py-2.5 rounded-xl brutal-border text-sm font-mono-data outline-none focus:brutal-shadow-sm transition-shadow ${props.className ?? ""}`}
      style={{ background: "var(--surface-2)", color: "var(--text-primary)", ...props.style }}
    />
  );
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  children: ReactNode;
}

export function Select({ children, ...props }: SelectProps) {
  return (
    <select
      {...props}
      className={`w-full px-3 py-2.5 rounded-xl brutal-border text-sm font-mono-data outline-none focus:brutal-shadow-sm transition-shadow ${props.className ?? ""}`}
      style={{ background: "var(--surface-2)", color: "var(--text-primary)", ...props.style }}
    >
      {children}
    </select>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return (
    <label className="eyebrow block mb-1.5" style={{ color: "var(--text-secondary)" }}>
      {children}
    </label>
  );
}
