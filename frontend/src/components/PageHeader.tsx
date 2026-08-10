import type { ReactNode } from "react";

export default function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="flex items-end justify-between px-8 pt-10 pb-6 flex-wrap gap-4">
      <div>
        <div className="eyebrow mb-1" style={{ color: "var(--accent-violet)" }}>
          FreePortalWF
        </div>
        <h1 className="display-heading text-4xl md:text-5xl" style={{ color: "var(--text-primary)" }}>
          {title}
        </h1>
        {subtitle && (
          <p className="text-sm mt-2 font-mono-data" style={{ color: "var(--text-secondary)" }}>
            {subtitle}
          </p>
        )}
      </div>
      {actions}
    </div>
  );
}
