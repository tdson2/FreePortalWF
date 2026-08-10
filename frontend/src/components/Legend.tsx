export interface LegendItem {
  label: string;
  color: string;
}

export default function Legend({ items }: { items: LegendItem[] }) {
  return (
    <div className="flex items-center gap-2 flex-wrap">
      {items.map((item) => (
        <div
          key={item.label}
          className="flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full border-2"
          style={{ borderColor: "var(--border)", color: "var(--text-primary)", background: "var(--surface-1)" }}
        >
          <span className="w-2.5 h-2.5 rounded-full border-2" style={{ background: item.color, borderColor: "var(--border)" }} />
          {item.label}
        </div>
      ))}
    </div>
  );
}
