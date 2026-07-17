import type React from 'react';

export function KpiTile({ label, value, sublabel }: { label: string; value: React.ReactNode; sublabel?: string }) {
  return (
    <div className="rounded-md border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
      <div className="text-xs font-medium uppercase tracking-wide text-neutral-500">{label}</div>
      <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-neutral-900 dark:text-white">{value}</div>
      {sublabel && <div className="mt-0.5 text-xs text-neutral-400">{sublabel}</div>}
    </div>
  );
}
