export function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number | string; color?: string }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-neutral-100 bg-white px-3 py-2 text-xs shadow-soft dark:border-neutral-800 dark:bg-neutral-900">
      {label && <div className="mb-1 font-medium capitalize text-neutral-500 dark:text-neutral-400">{label}</div>}
      {payload.map((p, i) => (
        <div key={i} className="flex items-center gap-1.5 font-semibold capitalize text-neutral-800 dark:text-neutral-100">
          {p.color && <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />}
          {p.name}: <span className="tabular-nums">{p.value}</span>
        </div>
      ))}
    </div>
  );
}
